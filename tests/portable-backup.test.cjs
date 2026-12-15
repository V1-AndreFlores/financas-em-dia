const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { webcrypto, createCipheriv } = require('node:crypto');

require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(output.outputText, filename);
};
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { createSingleTransaction } = require('../src/shared/utils/transactionSeries');
const { encryptPortableBackup, decryptPortableBackup, isRecoveryKey, MAX_BACKUP_FILE_BYTES } = require('../src/infrastructure/backup/portableBackup.web.ts');
const clone = (value) => JSON.parse(JSON.stringify(value));
function sample() {
  const snapshot = createInitialSnapshot();
  snapshot.settings.appLockMode = 'pin';
  snapshot.transactions = [createSingleTransaction({ type: 'expense', description: 'Alimentação — teste 🔒', amountInCents: 2599, date: '2026-12-10', accountId: 'account-main', categoryId: 'category-home', status: 'pending' })];
  return createRecoveryBackup(snapshot);
}

test('AES-GCM real: round trip Unicode, chave exclusiva, sem dados em claro ou PIN', async () => {
  const backup = sample();
  const a = await encryptPortableBackup(backup);
  const b = await encryptPortableBackup(backup);
  assert.ok(isRecoveryKey(a.recoveryKey));
  assert.notEqual(a.recoveryKey, b.recoveryKey);
  assert.notEqual(a.content, b.content);
  assert.ok(!a.content.includes(a.recoveryKey));
  assert.ok(!a.content.includes('Alimentação'));
  assert.deepEqual(clone(await decryptPortableBackup(a.content, a.recoveryKey.toUpperCase())), clone(backup));
  assert.equal((await decryptPortableBackup(a.content, a.recoveryKey)).snapshot.settings.appLockMode, 'none');
});

test('rejeita chave incorreta, conteúdo adulterado, truncado e versão desconhecida', async () => {
  const { content, recoveryKey } = await encryptPortableBackup(sample());
  const envelope = JSON.parse(content);
  const bytes = Buffer.from(envelope.sealed, 'base64');
  bytes[12] ^= 1;
  await assert.rejects(decryptPortableBackup(JSON.stringify({ ...envelope, sealed: bytes.toString('base64') }), recoveryKey));
  await assert.rejects(decryptPortableBackup(content, '0'.repeat(64)));
  await assert.rejects(decryptPortableBackup(content, '1234'));
  await assert.rejects(decryptPortableBackup(content.slice(0, -5), recoveryKey));
  await assert.rejects(decryptPortableBackup(JSON.stringify({ ...envelope, version: 2 }), recoveryKey));
  await assert.rejects(decryptPortableBackup('x'.repeat(MAX_BACKUP_FILE_BYTES + 1), recoveryKey));
});

test('formato interoperável com Node AES-GCM; rejeita snapshot inválido mesmo autenticado', async () => {
  const backup = sample();
  const key = Buffer.alloc(32, 5);
  const iv = Buffer.alloc(12, 7);
  function envelope(value) {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('financas-em-dia.backup:1:AES-256-GCM'));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return JSON.stringify({ format: 'financas-em-dia.backup', version: 1, algorithm: 'AES-256-GCM', sealed: Buffer.concat([iv, encrypted, cipher.getAuthTag()]).toString('base64') });
  }
  assert.deepEqual(clone(await decryptPortableBackup(envelope(backup), key.toString('hex'))), clone(backup));
  const invalid = clone(backup);
  invalid.snapshot.transactions[0].accountId = 'inexistente';
  await assert.rejects(decryptPortableBackup(envelope(invalid), key.toString('hex')));
  await assert.rejects(encryptPortableBackup(invalid));
});
