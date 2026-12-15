const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { entryOptionColumns, entryOptionRows, entryPaidLabel, addTabVisual } = require('../src/presentation/models/entryPresentation');

test('UX10 cadastro: opções preservam ordem e se redistribuem em telas estreitas e fontes ampliadas', () => {
  const modes = Object.freeze(['single', 'recurring', 'installment']);
  assert.deepEqual(entryOptionRows(modes, 331, 1, 3), [modes]);
  assert.deepEqual(entryOptionRows(modes, 300, 1, 3), [['single', 'recurring'], ['installment']]);
  assert.deepEqual(entryOptionRows(modes, 331, 2, 3), [['single'], ['recurring'], ['installment']]);
  assert.deepEqual(entryOptionRows([], 331, 1, 3), []);
  assert.equal(entryOptionColumns(361, 1, 2, 152), 2);
  assert.equal(entryOptionColumns(280, 1, 2, 152), 1);
  for (const width of [180, 240, 280, 320, 331, 361, 430]) {
    for (const scale of [1, 1.3, 1.5, 2, 3]) {
      const rows = entryOptionRows(modes, width, scale, 3);
      assert.deepEqual(rows.flat(), modes);
      assert.ok(rows.every(row => row.length >= 1 && row.length <= 3));
    }
  }
});

test('UX10 cadastro: situação efetivada tem rótulo coerente e botão central mantém alvo visual separado', () => {
  assert.equal(entryPaidLabel('expense'), 'Pago');
  assert.equal(entryPaidLabel('income'), 'Recebido');
  assert.equal(addTabVisual.touchSize, 60);
  assert.equal(addTabVisual.strokeWidth, 4);
  assert.ok(addTabVisual.strokeWidth < addTabVisual.iconSize);
  assert.equal(addTabVisual.diameter, 56);
  assert.equal(addTabVisual.iconSize, 32);
  assert.ok(addTabVisual.iconSize < addTabVisual.diameter);
  assert.ok(addTabVisual.diameter < addTabVisual.touchSize);
});
