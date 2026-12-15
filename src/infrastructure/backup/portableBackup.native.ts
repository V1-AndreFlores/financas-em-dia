import { AESEncryptionKey, AESKeySize, AESSealedData, aesEncryptAsync, aesDecryptAsync } from 'expo-crypto';
import type { LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import { validateRecoveryBackup } from '../seed/validateRecoveryBackup';
import { AAD_TEXT, MAX_PAYLOAD_BYTES, MAX_BACKUP_FILE_BYTES, isRecoveryKey, readEnvelope, serializeEnvelope, type PortableBackupExport } from './portableBackupFormat';
export { MAX_BACKUP_FILE_BYTES, isRecoveryKey, type PortableBackupExport } from './portableBackupFormat';

const AAD = new TextEncoder().encode(AAD_TEXT);

// SDK 57: a resolução de declarações .web pelo moduleSuffixes do projeto
// perde os membros herdados das classes AES. Restringe a adaptação ao contrato
// público da biblioteca, sem alterar o tsconfig ou os tipos globais.
type NativeKey = AESEncryptionKey & { encoded(encoding: 'hex'): Promise<string> };
type NativeSealed = AESSealedData & {
  readonly ivSize: number;
  readonly tagSize: number;
  readonly combinedSize: number;
  combined(encoding: 'base64'): Promise<string>;
};
const Key = AESEncryptionKey as unknown as {
  generate(size: AESKeySize): Promise<NativeKey>;
  import(value: string, encoding: 'hex'): Promise<NativeKey>;
};

/** Expo Crypto gera a chave e o IV através da implementação criptográfica nativa. */
export async function encryptPortableBackup(backup: LocalRecoveryBackup): Promise<PortableBackupExport> {
  const payload = new TextEncoder().encode(JSON.stringify(validateRecoveryBackup(backup)));
  try {
    if (payload.byteLength > MAX_PAYLOAD_BYTES) throw new Error('Backup excede o limite de tamanho.');
    const key = await Key.generate(AESKeySize.AES256);
    const sealed = await aesEncryptAsync(payload, key, { nonce: { length: 12 }, tagLength: 16, additionalData: AAD }) as NativeSealed;
    if (sealed.ivSize !== 12 || sealed.tagSize !== 16 || sealed.combinedSize !== payload.byteLength + 28) throw new Error('Formato criptográfico inválido.');
    return { content: serializeEnvelope(await sealed.combined('base64')), recoveryKey: await key.encoded('hex') };
  } finally { payload.fill(0); }
}

export async function decryptPortableBackup(content: string, recoveryKey: string): Promise<LocalRecoveryBackup> {
  if (!isRecoveryKey(recoveryKey) || content.length > MAX_BACKUP_FILE_BYTES) throw new Error('Arquivo ou chave inválidos.');
  let plaintext: Uint8Array | undefined;
  try {
    const sealed = AESSealedData.fromCombined(readEnvelope(content), { ivLength: 12, tagLength: 16 }) as NativeSealed;
    if (sealed.combinedSize <= 28 || sealed.combinedSize > MAX_PAYLOAD_BYTES + 28) throw new Error('Tamanho inválido.');
    const key = await Key.import(recoveryKey.trim().toLowerCase(), 'hex');
    plaintext = await aesDecryptAsync(sealed, key, { additionalData: AAD, output: 'bytes' });
    if (plaintext.byteLength > MAX_PAYLOAD_BYTES) throw new Error('Backup excede o limite de tamanho.');
    return validateRecoveryBackup(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)));
  } catch {
    throw new Error('Não foi possível abrir o backup. Confira a chave, o arquivo e a versão.');
  } finally { plaintext?.fill(0); }
}
