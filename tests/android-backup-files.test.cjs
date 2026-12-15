const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(output.outputText, filename);
};
const { serializeEnvelope, MAX_BACKUP_FILE_BYTES } = require('../src/infrastructure/backup/portableBackupFormat.ts');
const content = serializeEnvelope(Buffer.alloc(40, 7).toString('base64'));
const source = 'content://documents/document/backup';
const directoryPath = 'file:///cache/fed-protected-backups';

// Exercita a lógica de arquivos/sessão com doubles das três APIs do Android.
// Criptografia real e interoperabilidade são cobertas pelos testes AES existentes.
function fixture(t) {
  const files = new Map();
  let directoryExists = false;
  let nextPick = { canceled: false, assets: [{ uri: source }] };
  let lastOptions;
  let opens = 0;
  let closes = 0;
  let failShare = false;
  let failDelete = false;
  let available = true;
  let lastShare;
  let maxRead = 0;
  let now = 1760000000000;
  const timers = new Map();
  let timerId = 0;
  const originalNow = Date.now;
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  Date.now = () => now;
  global.setTimeout = (fn, delay) => { timers.set(++timerId, { fn, time: now + delay }); return timerId; };
  global.clearTimeout = (id) => timers.delete(id);
  t.after(() => { Date.now = originalNow; global.setTimeout = originalSetTimeout; global.clearTimeout = originalClearTimeout; });
  const advance = (ms) => {
    now += ms;
    for (const [id, timer] of timers) if (timer.time <= now) { timers.delete(id); timer.fn(); }
  };
  class File {
    constructor(parent, name) { this.uri = name ? `${parent.uri}/${name}` : parent; }
    get name() { return this.uri.split('/').pop(); }
    get exists() { return files.has(this.uri); }
    get modificationTime() { return files.get(this.uri)?.time ?? null; }
    open(mode) {
      assert.equal(mode, 'r');
      opens++;
      const entry = files.get(this.uri);
      if (!entry) throw Error('not found');
      let offset = 0;
      return {
        get size() { return entry.size ?? entry.bytes.length; },
        get offset() { return offset; },
        readBytes(length) {
          maxRead = Math.max(maxRead, length);
          const bytes = Uint8Array.from(entry.bytes.subarray(offset, offset + length));
          offset += bytes.length;
          return bytes;
        },
        close() { closes++; },
      };
    }
    create() { assert.ok(!this.exists); files.set(this.uri, { bytes: Buffer.alloc(0), time: now }); }
    write(value) { files.set(this.uri, { bytes: Buffer.from(value), time: now }); }
    delete() { assert.ok(this.uri.startsWith(directoryPath + '/')); if (failDelete) throw Error('delete failed'); files.delete(this.uri); }
  }
  class Directory {
    constructor(parent, name) { this.uri = name ? `${parent.uri}/${name}` : parent; }
    get exists() { return directoryExists; }
    create() { directoryExists = true; }
    list() { return [...files.keys()].filter(uri => uri.startsWith(this.uri + '/')).map(uri => new File(uri)); }
  }
  const servicePath = require.resolve('../src/infrastructure/backup/androidBackupFiles.native.ts');
  delete require.cache[servicePath];
  const originalLoad = Module._load;
  let service;
  try {
    Module._load = function(request, parent, isMain) {
      if (request === 'expo-document-picker') return { getDocumentAsync: async options => { lastOptions = options; return nextPick; } };
      if (request === 'expo-file-system') return { File, Directory, Paths: { cache: { uri: 'file:///cache' } }, FileMode: { ReadOnly: 'r' } };
      if (request === 'expo-sharing') return {
        isAvailableAsync: async () => available,
        shareAsync: async (uri, options) => { lastShare = { uri, options, content: files.get(uri).bytes.toString() }; if (failShare) throw Error('share failed'); },
      };
      if (request === 'react-native') return { Platform: { OS: 'android' } };
      return originalLoad.call(this, request, parent, isMain);
    };
    service = require(servicePath);
  } finally { Module._load = originalLoad; }
  const putSource = (value, size) => files.set(source, { bytes: Buffer.from(value), size, time: now });
  putSource(content);
  return { service, files, advance, putSource, setPick: value => { nextPick = value; },
    failShare: () => { failShare = true; }, failDelete: () => { failDelete = true; }, unavailable: () => { available = false; },
    get lastOptions() { return lastOptions; }, get opens() { return opens; }, get closes() { return closes; }, get maxRead() { return maxRead; }, get lastShare() { return lastShare; } };
}

test('Android: seletor único sem cópia em cache; sessão criptografada expira e não retém campos extras', async t => {
  const f = fixture(t);
  f.putSource(JSON.stringify({ ...JSON.parse(content), ignored: 'dados extras' }));
  const events = [];
  const unsubscribe = f.service.subscribeAndroidBackup(() => events.push(f.service.getAndroidBackupStatus()));
  assert.equal(await f.service.selectAndroidBackup(), true);
  assert.deepEqual(f.lastOptions, { type: '*/*', multiple: false, copyToCacheDirectory: false });
  assert.equal(f.service.getSelectedAndroidBackup(), content);
  assert.equal(f.opens, 1); assert.equal(f.closes, 1);
  assert.ok(events.includes('selecting')); assert.equal(events.at(-1), 'selected');
  assert.equal(f.files.size, 1);
  f.advance(5 * 60_000 + 1);
  assert.equal(f.service.getSelectedAndroidBackup(), null);
  assert.equal(f.service.getAndroidBackupStatus(), 'idle');
  unsubscribe();
});

test('Android: cancelamento, seleção concorrente e descarte durante seletor', async t => {
  const f = fixture(t);
  f.setPick({ canceled: true, assets: null });
  assert.equal(await f.service.selectAndroidBackup(), false);
  assert.equal(f.opens, 0);
  let resolve;
  f.setPick(new Promise(r => { resolve = r; }));
  const pending = f.service.selectAndroidBackup();
  await assert.rejects(f.service.selectAndroidBackup());
  f.service.clearAndroidBackupArtifacts();
  resolve({ canceled: false, assets: [{ uri: source }] });
  assert.equal(await pending, false);
  assert.equal(f.service.getSelectedAndroidBackup(), null);
  assert.equal(f.opens, 0);
});

test('Android: rejeita URI, tamanho, leitura truncada e envelope inválidos; fecha o handle', async t => {
  const f = fixture(t);
  f.setPick({ canceled: false, assets: [{ uri: 'file:///private/other' }] });
  await assert.rejects(f.service.selectAndroidBackup());
  f.setPick({ canceled: false, assets: [{ uri: source, size: MAX_BACKUP_FILE_BYTES + 1 }] });
  await assert.rejects(f.service.selectAndroidBackup());
  assert.equal(f.opens, 0);
  f.setPick({ canceled: false, assets: [{ uri: source }] });
  f.putSource(content, MAX_BACKUP_FILE_BYTES + 1);
  await assert.rejects(f.service.selectAndroidBackup());
  f.putSource(content, Buffer.byteLength(content) + 1);
  await assert.rejects(f.service.selectAndroidBackup());
  f.putSource('not a backup');
  await assert.rejects(f.service.selectAndroidBackup());
  assert.equal(f.opens, 3); assert.equal(f.closes, 3);
  assert.equal(f.service.getSelectedAndroidBackup(), null);
  assert.equal(f.service.getAndroidBackupStatus(), 'selection-error');
  assert.ok(f.maxRead <= 256 * 1024);
});

test('Android: exporta somente envelope para cache privado e remove após prazo; não remove documento original', async t => {
  const f = fixture(t);
  await f.service.shareAndroidBackup(JSON.stringify({ ...JSON.parse(content), recoveryKey: 'do not write' }), () => true);
  assert.match(f.lastShare.uri, /fed-protected-backups\/financas-em-dia-\d+-\d+\.fedbackup$/);
  assert.equal(f.lastShare.content, content);
  assert.equal(f.lastShare.options.mimeType, 'application/octet-stream');
  assert.equal(f.service.getAndroidBackupStatus(), 'share-finished');
  f.advance(14 * 60_000);
  assert.equal(f.files.size, 2);
  f.advance(60_001);
  assert.equal(f.files.size, 1);
  assert.ok(f.files.has(source));
});

test('Android: não compartilha sem autorização; limpa em falha e restauração de fábrica', async t => {
  const f = fixture(t);
  await assert.rejects(f.service.shareAndroidBackup(content, () => false));
  let checks = 0;
  await assert.rejects(f.service.shareAndroidBackup(content, () => ++checks === 1));
  assert.equal(f.lastShare, undefined); assert.equal(f.files.size, 1);
  await f.service.shareAndroidBackup(content, () => true);
  assert.equal(f.files.size, 2);
  await f.service.selectAndroidBackup();
  assert.equal(f.service.clearAndroidBackupArtifacts(), true);
  assert.equal(f.service.getSelectedAndroidBackup(), null);
  assert.equal(f.files.size, 1);
  f.failShare();
  await assert.rejects(f.service.shareAndroidBackup(content, () => true));
  assert.equal(f.files.size, 1);
  assert.equal(f.service.getAndroidBackupStatus(), 'share-error');
});

test('Android: limita a quantidade de arquivos temporários; sinaliza falha de exclusão', async t => {
  const f = fixture(t);
  for (let i = 0; i < 4; i++) await f.service.shareAndroidBackup(content, () => true);
  await assert.rejects(f.service.shareAndroidBackup(content, () => true));
  assert.equal(f.files.size, 5);
  f.failDelete();
  assert.equal(f.service.clearAndroidBackupArtifacts(), false);
  assert.equal(f.files.size, 5);
});
