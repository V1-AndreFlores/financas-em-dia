const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { webcrypto, createCipheriv } = require('node:crypto');

require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(output.outputText, filename);
};
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

// Usa o wrapper AES e o backend Web reais do Expo instalado. A fronteira de
// fromCombined reproduz o contrato Android (ByteArray); a criptografia é real.
const aesDir = path.join(path.dirname(require.resolve('expo-crypto/package.json')), 'src', 'aes');
const originalLoad = Module._load;
let native;
try {
  Module._load = function(request, parent, isMain) {
    if (request === 'expo-crypto') return require(path.join(aesDir, 'index.ts'));
    if (parent?.filename?.startsWith(aesDir + path.sep)) {
      if (request === './ExpoCryptoAES') return require(path.join(aesDir, 'ExpoCryptoAES.web.ts'));
      if (request === 'expo') return { NativeModule: class {}, registerWebModule: (Ctor) => {
        const instance = new Ctor();
        const originalFromCombined = instance.SealedData.fromCombined;
        instance.SealedData.fromCombined = function(combined, config) {
          assert.ok(combined instanceof Uint8Array, 'Expo Android fromCombined exige Uint8Array (ByteArray)');
          return originalFromCombined.call(this, combined, config);
        };
        return instance;
      } };
      // Expo Crypto 57.0.4 usa CodedError; importe a classe real sem o barrel
      // do Expo Modules Core, que carrega React Native (Flow) dentro do Node.
      if (request === 'expo-modules-core') {
        const coreDir = path.dirname(require.resolve('expo-modules-core/package.json'));
        return require(path.join(coreDir, 'src', 'errors', 'CodedError.ts'));
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  native = require('../src/infrastructure/backup/portableBackup.native.ts');
} finally { Module._load = originalLoad; }
const web = require('../src/infrastructure/backup/portableBackup.web.ts');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { createSingleTransaction } = require('../src/shared/utils/transactionSeries');
const clone = (value) => JSON.parse(JSON.stringify(value));
function sample() {
  const snapshot = createInitialSnapshot();
  snapshot.settings.appLockMode = 'pin';
  snapshot.transactions = [createSingleTransaction({ type: 'expense', description: 'São Paulo — teste 🔒', amountInCents: 2599, date: '2026-12-10', accountId: 'account-main', categoryId: 'category-home', status: 'pending' })];
  return createRecoveryBackup(snapshot);
}

test('adaptador Expo AES: ida e volta Web/Expo, Unicode e chave independente', async () => {
  const backup = sample();
  const a = await native.encryptPortableBackup(backup);
  const b = await web.encryptPortableBackup(backup);
  const c = await native.encryptPortableBackup(backup);
  assert.match(a.recoveryKey, /^[a-f0-9]{64}$/i);
  assert.notEqual(a.recoveryKey, c.recoveryKey);
  assert.ok(!a.content.includes(a.recoveryKey));
  assert.ok(!a.content.includes('São Paulo'));
  assert.deepEqual(clone(await web.decryptPortableBackup(a.content, a.recoveryKey)), clone(backup));
  assert.deepEqual(clone(await native.decryptPortableBackup(b.content, b.recoveryKey.toUpperCase())), clone(backup));
  assert.deepEqual(clone(await native.decryptPortableBackup(a.content, a.recoveryKey)), clone(backup));
});

test('adaptador Expo AES: rejeita adulteração, chave incorreta, formato e tamanho inválidos', async () => {
  const a = await native.encryptPortableBackup(sample());
  const envelope = JSON.parse(a.content);
  const bytes = Buffer.from(envelope.sealed, 'base64');
  bytes[12] ^= 1;
  await assert.rejects(native.decryptPortableBackup(JSON.stringify({ ...envelope, sealed: bytes.toString('base64') }), a.recoveryKey));
  await assert.rejects(native.decryptPortableBackup(a.content, '0'.repeat(64)));
  await assert.rejects(native.decryptPortableBackup(a.content, '123'));
  await assert.rejects(native.decryptPortableBackup(JSON.stringify({ ...envelope, version: 2 }), a.recoveryKey));
  await assert.rejects(native.decryptPortableBackup(JSON.stringify({ ...envelope, sealed: Buffer.alloc(28).toString('base64') }), a.recoveryKey));
  await assert.rejects(native.decryptPortableBackup('x'.repeat(native.MAX_BACKUP_FILE_BYTES + 1), a.recoveryKey));
});

test('adaptador Expo AES: rejeita payload inválido autenticado, inclusive UTF-8 inválido', async () => {
  const key = Buffer.alloc(32, 5);
  function seal(payload) {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('financas-em-dia.backup:1:AES-256-GCM'));
    const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
    return JSON.stringify({ format: 'financas-em-dia.backup', version: 1, algorithm: 'AES-256-GCM', sealed: Buffer.concat([iv, encrypted, cipher.getAuthTag()]).toString('base64') });
  }
  const invalid = sample();
  invalid.snapshot.transactions[0].accountId = 'inexistente';
  await assert.rejects(native.decryptPortableBackup(seal(Buffer.from(JSON.stringify(invalid))), key.toString('hex')));
  await assert.rejects(native.encryptPortableBackup(invalid));
  await assert.rejects(native.decryptPortableBackup(seal(Buffer.from([0xc0, 0xaf])), key.toString('hex')));
});

test('UX10M30: restaura arquivos v1 com todos os paddings Base64 na fronteira Android', async () => {
  const paddings = new Set();
  const seed = sample();
  for (let i = 0; i < 3; i++) {
    const backup = clone(seed);
    backup.snapshot.transactions[0].description = 'Compra fictícia' + 'x'.repeat(i);
    const { content, recoveryKey } = await web.encryptPortableBackup(backup);
    const { sealed } = JSON.parse(content);
    paddings.add(sealed.endsWith('==') ? 2 : sealed.endsWith('=') ? 1 : 0);
    assert.deepEqual(clone(await native.decryptPortableBackup(content, recoveryKey)), clone(backup));
  }
  assert.deepEqual([...paddings].sort(), [0, 1, 2]);
});
