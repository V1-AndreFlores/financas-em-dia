import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { MAX_STATEMENT_PDF_BYTES } from './statementPdf';

const TTL = 2 * 60_000;
const PATTERN = /^financas-em-dia-extrato-\d{13}-\d+\.pdf$/;
type LocalFile = File & { readonly uri: string; readonly exists: boolean; create(): void; write(content: string): void; delete(): void };
type LocalDirectory = Directory & { readonly exists: boolean; create(options: { idempotent: boolean; intermediates: boolean }): void };
const directory = () => new Directory(Paths.cache, 'fed-financial-statements') as LocalDirectory;
let sequence = 0;
let busy = false;
const retained = new Map<string, number>();

/** Remove somente arquivos desta funcionalidade. Após reinício não há retenção. */
export function cleanupStatementFiles(all = false): boolean {
  if (Platform.OS !== 'android') return true;
  if (busy) return !all;
  let success = true;
  try {
    const dir = directory();
    if (!dir.exists) return true;
    for (const entry of dir.list()) {
      if (!(entry instanceof File) || !PATTERN.test(entry.name)) continue;
      const file = entry as LocalFile;
      if (!all && (retained.get(file.uri) ?? 0) > Date.now()) continue;
      try { file.delete(); retained.delete(file.uri); } catch { success = false; }
    }
  } catch { return false; }
  return success;
}

/** O arquivo não é um backup criptografado. O seletor não confirma entrega. */
export async function shareStatementFile(build: () => string, authorized: () => boolean): Promise<void> {
  if (Platform.OS !== 'android' || busy || !authorized()) throw new Error('Exportação indisponível.');
  if (!cleanupStatementFiles()) throw new Error('Não foi possível limpar os extratos temporários.');
  busy = true;
  let file: LocalFile | undefined;
  let finished = false;
  try {
    if (!(await Sharing.isAvailableAsync()) || !authorized()) throw new Error('Compartilhamento indisponível ou interrompido.');
    const dir = directory();
    dir.create({ idempotent: true, intermediates: true });
    if (dir.list().filter(entry => entry instanceof File && PATTERN.test(entry.name)).length >= 2) throw new Error('Limite de extratos temporários atingido. Aguarde a limpeza do cache.');
    const pdf = build();
    if (!pdf.startsWith('%PDF-1.4\n') || !pdf.endsWith('%%EOF\n') || pdf.length > MAX_STATEMENT_PDF_BYTES || /[^\x00-\x7F]/.test(pdf)) throw new Error('PDF inválido ou muito extenso.');
    if (!authorized()) throw new Error('Exportação interrompida.');
    do { file = new File(dir, `financas-em-dia-extrato-${Date.now()}-${++sequence}.pdf`) as LocalFile; } while (file.exists);
    file.create(); file.write(pdf);
    if (!authorized()) throw new Error('Exportação interrompida.');
    await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Salvar ou compartilhar extrato financeiro' });
    retained.set(file.uri, Date.now() + TTL);
    finished = true;
  } finally {
    busy = false;
    if (file && !finished) { try { if (file.exists) file.delete(); } catch { /* Limpeza na próxima abertura ou exportação. */ } }
    if (finished) setTimeout(() => { cleanupStatementFiles(); }, TTL);
  }
}
