import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { MAX_BACKUP_FILE_BYTES, readEnvelope, serializeEnvelope } from './portableBackupFormat';

const IMPORT_TTL_MS = 5 * 60_000;
const SHARE_TTL_MS = 15 * 60_000;
const MAX_SHARED_FILES = 4;
const CHUNK_BYTES = 256 * 1024;
const FILE_PATTERN = /^financas-em-dia-\d{13}-\d+\.fedbackup$/;
// Assim como expo-crypto, a resolução de tipos do SDK 57 via moduleSuffixes
// omite membros herdados. Expõe somente os membros públicos usados aqui.
type AndroidFile = File & {
  readonly uri: string;
  readonly exists: boolean;
  readonly modificationTime: number | null;
  open(mode: FileMode): FileHandle;
  create(): void;
  write(content: string): void;
  delete(): void;
};
type AndroidDirectory = Directory & {
  readonly exists: boolean;
  create(options: { idempotent: boolean; intermediates: boolean }): void;
};
type Status = 'idle' | 'selecting' | 'selected' | 'sharing' | 'selection-error' | 'share-finished' | 'share-error';
let outcome: Status = 'idle';
const retainedUntil = new Map<string, number>();
let selecting = false;
let sharing = false;
let selection: { content: string; expiresAt: number } | null = null;
let selectionTimer: ReturnType<typeof setTimeout> | undefined;
let selectionRevision = 0;
let sequence = 0;
const listeners = new Set<() => void>();

function notify(): void { listeners.forEach((listener) => listener()); }
export function subscribeAndroidBackup(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function getAndroidBackupStatus(): Status {
  if (selecting) return 'selecting';
  if (sharing) return 'sharing';
  return selection && selection.expiresAt > Date.now() ? 'selected' : outcome;
}
export function discardAndroidBackupSelection(): void {
  selectionRevision += 1;
  selection = null;
  outcome = 'idle';
  if (selectionTimer !== undefined) clearTimeout(selectionTimer);
  selectionTimer = undefined;
  notify();
}
export function getSelectedAndroidBackup(): string | null {
  if (!selection) return null;
  if (selection.expiresAt <= Date.now()) {
    discardAndroidBackupSelection();
    return null;
  }
  return selection.content;
}

/** Read only the selected SAF document, without copying it to cache. */
function readSelectedDocument(uri: string, reportedSize?: number): string {
  if (!uri.startsWith('content://')) throw new Error('Documento inválido.');
  if (reportedSize !== undefined && (!Number.isSafeInteger(reportedSize) || reportedSize <= 0 || reportedSize > MAX_BACKUP_FILE_BYTES)) {
    throw new Error('Tamanho inválido.');
  }
  const handle = (new File(uri) as AndroidFile).open(FileMode.ReadOnly);
  try {
    const size = handle.size;
    if (size === null || !Number.isSafeInteger(size) || size <= 0 || size > MAX_BACKUP_FILE_BYTES) throw new Error('Tamanho inválido.');
    const bytes = new Uint8Array(size);
    try {
      let offset = 0;
      while (offset < size) {
        const count = Math.min(CHUNK_BYTES, size - offset);
        const chunk = handle.readBytes(count);
        try {
          if (chunk.length !== count || handle.offset !== offset + count) throw new Error('Leitura incompleta.');
          bytes.set(chunk, offset);
        } finally { chunk.fill(0); }
        offset += count;
      }
      if (handle.size !== size || handle.readBytes(1).length !== 0) throw new Error('Documento alterado durante a leitura.');
      // O envelope v1 contém apenas ASCII. Nunca retém campos adicionais do arquivo.
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return serializeEnvelope(readEnvelope(content));
    } finally { bytes.fill(0); }
  } finally { handle.close(); }
}

/** Only the encrypted envelope survives unmount when the app locks for the picker. */
export async function selectAndroidBackup(): Promise<boolean> {
  if (Platform.OS !== 'android' || selecting || sharing) throw new Error('Operação indisponível.');
  discardAndroidBackupSelection();
  const revision = selectionRevision;
  selecting = true;
  notify();
  try {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: false, copyToCacheDirectory: false });
    if (result.canceled || revision !== selectionRevision) return false;
    const asset = result.assets[0];
    if (!asset || result.assets.length !== 1) throw new Error('Seleção inválida.');
    const content = readSelectedDocument(asset.uri, asset.size);
    if (revision !== selectionRevision) return false;
    selection = { content, expiresAt: Date.now() + IMPORT_TTL_MS };
    selectionTimer = setTimeout(discardAndroidBackupSelection, IMPORT_TTL_MS);
    return true;
  } catch (error) {
    if (revision === selectionRevision) outcome = 'selection-error';
    throw error;
  } finally { selecting = false; notify(); }
}

function cacheDirectory(): AndroidDirectory { return new Directory(Paths.cache, 'fed-protected-backups') as AndroidDirectory; }

/** Remove only files owned by this feature; never touch a user-selected source. */
export function cleanupAndroidBackupFiles(all = false): boolean {
  if (Platform.OS !== 'android') return true;
  if (sharing && !all) return true;
  let success = true;
  try {
    const directory = cacheDirectory();
    if (!directory.exists) return true;
    for (const entry of directory.list()) {
      if (!(entry instanceof File) || !FILE_PATTERN.test(entry.name)) continue;
      const file = entry as AndroidFile;
      const time = file.modificationTime;
      const until = retainedUntil.get(file.uri) ?? 0;
      if (all || (Date.now() >= until && (time === null || Date.now() - time >= SHARE_TTL_MS))) {
        try { file.delete(); retainedUntil.delete(file.uri); } catch { success = false; }
      }
    }
  } catch { return false; }
  return success;
}

export function clearAndroidBackupArtifacts(): boolean {
  discardAndroidBackupSelection();
  return cleanupAndroidBackupFiles(true);
}

/** The chooser does not confirm delivery. Leave ciphertext briefly for delayed readers. */
export async function shareAndroidBackup(content: string, isAuthorized: () => boolean): Promise<void> {
  if (Platform.OS !== 'android' || selecting || sharing || !isAuthorized()) throw new Error('Operação indisponível.');
  const canonical = serializeEnvelope(readEnvelope(content));
  if (!cleanupAndroidBackupFiles()) throw new Error('Não foi possível limpar arquivos temporários.');
  outcome = 'idle';
  sharing = true;
  notify();
  let file: AndroidFile | undefined;
  let chooserCompleted = false;
  try {
    if (!(await Sharing.isAvailableAsync()) || !isAuthorized()) throw new Error('Compartilhamento indisponível.');
    const directory = cacheDirectory();
    directory.create({ idempotent: true, intermediates: true });
    if (directory.list().filter((entry) => entry instanceof File && FILE_PATTERN.test(entry.name)).length >= MAX_SHARED_FILES) {
      throw new Error('Limite de arquivos temporários atingido.');
    }
    // Não reutilize nomes, inclusive após reiniciar o processo.
    do { file = new File(directory, `financas-em-dia-${Date.now()}-${++sequence}.fedbackup`) as AndroidFile; } while (file.exists);
    file.create();
    file.write(canonical);
    if (!isAuthorized()) throw new Error('Operação interrompida.');
    await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', dialogTitle: 'Salvar ou compartilhar backup protegido' });
    chooserCompleted = true;
    retainedUntil.set(file.uri, Date.now() + SHARE_TTL_MS);
    outcome = 'share-finished';
  } catch (error) {
    outcome = 'share-error';
    throw error;
  } finally {
    sharing = false;
    if (file && !chooserCompleted) {
      try { if (file.exists) file.delete(); } catch { /* Nova tentativa na limpeza do cache. */ }
    }
    if (chooserCompleted) setTimeout(() => { cleanupAndroidBackupFiles(); }, SHARE_TTL_MS);
    notify();
  }
}
