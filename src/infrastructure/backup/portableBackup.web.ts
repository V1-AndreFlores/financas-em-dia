import type { LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import { validateRecoveryBackup } from '../seed/validateRecoveryBackup';

import { AAD_TEXT, MAX_PAYLOAD_BYTES, MAX_BACKUP_FILE_BYTES, isRecoveryKey, readEnvelope, serializeEnvelope, type PortableBackupExport } from './portableBackupFormat';
export { MAX_BACKUP_FILE_BYTES, isRecoveryKey, type PortableBackupExport } from './portableBackupFormat';

const AAD = new TextEncoder().encode(AAD_TEXT);

function encodeBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(''));
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

/** A chave é aleatória, exclusiva do arquivo, e nunca integra o envelope. */
export async function encryptPortableBackup(backup: LocalRecoveryBackup): Promise<PortableBackupExport> {
  const payload = new TextEncoder().encode(JSON.stringify(validateRecoveryBackup(backup)));
  try {
    if (payload.byteLength > MAX_PAYLOAD_BYTES) throw new Error('Backup excede o limite de tamanho.');
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128, additionalData: AAD }, key, payload));
    const combined = new Uint8Array(iv.length + ciphertext.length);
    combined.set(iv);
    combined.set(ciphertext, iv.length);
    const keyBytes = new Uint8Array(await crypto.subtle.exportKey('raw', key));
    try {
      return {
        content: serializeEnvelope(encodeBase64(combined)),
        recoveryKey: Array.from(keyBytes, (byte) => byte.toString(16).padStart(2, '0')).join(''),
      };
    } finally { keyBytes.fill(0); }
  } finally { payload.fill(0); }
}

export async function decryptPortableBackup(content: string, recoveryKey: string): Promise<LocalRecoveryBackup> {
  if (!isRecoveryKey(recoveryKey) || content.length > MAX_BACKUP_FILE_BYTES) throw new Error('Arquivo ou chave inválidos.');
  let plaintext: Uint8Array | undefined;
  try {
    const sealed = decodeBase64(readEnvelope(content));
    if (sealed.length <= 28 || sealed.length > MAX_PAYLOAD_BYTES + 28) throw new Error('Tamanho inválido.');
    const keyBytes = Uint8Array.from(recoveryKey.trim().match(/.{2}/g) ?? [], (pair) => parseInt(pair, 16));
    try {
      const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
      plaintext = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.subarray(0, 12), tagLength: 128, additionalData: AAD }, key, sealed.subarray(12)));
      return validateRecoveryBackup(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)));
    } finally { keyBytes.fill(0); }
  } catch {
    throw new Error('Não foi possível abrir o backup. Confira a chave, o arquivo e a versão.');
  } finally { plaintext?.fill(0); }
}
