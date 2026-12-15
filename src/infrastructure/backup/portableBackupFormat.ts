/** Contrato do arquivo portátil v1, compartilhado entre plataformas. */
export const FORMAT = 'financas-em-dia.backup';
export const VERSION = 1;
export const ALGORITHM = 'AES-256-GCM';
export const AAD_TEXT = `${FORMAT}:${VERSION}:${ALGORITHM}`;
export const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;
export const MAX_BACKUP_FILE_BYTES = 24 * 1024 * 1024;

export interface PortableBackupExport {
  content: string;
  recoveryKey: string;
}

export function isRecoveryKey(value: string): boolean {
  return /^[a-fA-F0-9]{64}$/.test(value.trim());
}

export function serializeEnvelope(sealed: string): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, algorithm: ALGORITHM, sealed });
}

export function readEnvelope(content: string): string {
  if (content.length > MAX_BACKUP_FILE_BYTES) throw new Error('Arquivo muito grande.');
  const envelope = JSON.parse(content);
  if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION || envelope.algorithm !== ALGORITHM ||
      typeof envelope.sealed !== 'string' || envelope.sealed.length < 40 || envelope.sealed.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.sealed)) throw new Error('Formato incompatível.');
  const padding = envelope.sealed.endsWith('==') ? 2 : envelope.sealed.endsWith('=') ? 1 : 0;
  const length = envelope.sealed.length / 4 * 3 - padding;
  if (length <= 28 || length > MAX_PAYLOAD_BYTES + 28) throw new Error('Tamanho inválido.');
  return envelope.sealed;
}
