const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, dirname, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const script = resolve(__dirname, '../scripts/generate-project-manifest.mjs');

function fixture(t, entries) {
  const cwd = mkdtempSync(join(tmpdir(), 'financas-manifest-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(entries)) {
    const file = join(cwd, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return cwd;
}
function generate(cwd) {
  execFileSync(process.execPath, [script], { cwd });
  return JSON.parse(readFileSync(join(cwd, 'MANIFESTO_PROJETO.json'), 'utf8'));
}

test('manifesto: ignora patches e arquivos auxiliares UX na raiz, sem excluir textos legítimos', t => {
  const entries = {
    'financas-em-dia-etapa-UX10F.patch': 'patch',
    'UX10F-caminhos-esperados.txt': 'lista',
    'ux10e2-CAMINHOS-ESPERADOS.TXT': 'lista anterior',
    'tmp/entrega.PATCH': 'patch aninhado',
    'docs/UX10F-caminhos-esperados.txt': 'texto interno legítimo',
    'docs/guia.txt': 'documentação',
    'tests/fixture.txt': 'dados de teste',
    'UX10F-notas.txt': 'notas do projeto',
    'src/App.tsx': 'export {};',
    'node_modules/foo/index.js': 'dependência',
    '.expo/cache.txt': 'cache',
    'dist-android/build.txt': 'build',
    'MANIFESTO_PROJETO.json': '{}',
  };
  const cwd = fixture(t, entries);
  const result = generate(cwd);
  const expected = ['docs/UX10F-caminhos-esperados.txt', 'docs/guia.txt', 'tests/fixture.txt', 'UX10F-notas.txt', 'src/App.tsx'];
  assert.deepEqual(result.files.map(f => f.path).sort(), expected.sort());
  assert.equal(result.fileCount, expected.length);
  for (const file of result.files) {
    assert.equal(file.size, Buffer.byteLength(entries[file.path]));
    assert.equal(file.sha256, createHash('sha256').update(entries[file.path]).digest('hex'));
  }
  assert.equal(readFileSync(join(cwd, 'UX10F-caminhos-esperados.txt'), 'utf8'), 'lista');
  assert.equal(readFileSync(join(cwd, 'financas-em-dia-etapa-UX10F.patch'), 'utf8'), 'patch');
});

test('manifesto: regeração não incorpora o próprio manifesto nem modifica a lista de caminhos e hashes', t => {
  const cwd = fixture(t, { 'src/test.ts': 'export {};', 'docs/readme.md': 'documento', 'UX10G-caminhos-esperados.txt': 'auxiliar' });
  const first = generate(cwd);
  const second = generate(cwd);
  assert.equal(first.fileCount, 2);
  assert.equal(second.fileCount, first.fileCount);
  assert.deepEqual(second.files, first.files);
});
