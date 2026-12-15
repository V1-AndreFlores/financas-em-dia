const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const web = require('react-native-web');

// Load the actual component using the project's Web renderer.
const oldTsx = require.extensions['.tsx'];
const original = Module._load;
let FinancialHealthArc;
try {
  require.extensions['.tsx'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  Module._load = function(request, ...args) {
    return request === 'react-native' ? web : original.call(this, request, ...args);
  };
  ({ FinancialHealthArc } = require('../src/presentation/components/FinancialHealthArc'));
} finally {
  Module._load = original;
  if (oldTsx) require.extensions['.tsx'] = oldTsx;
  else delete require.extensions['.tsx'];
}

function render(ratio) {
  return renderToStaticMarkup(React.createElement(FinancialHealthArc, { ratio, trackColor: '#344653', progressColor: '#53c2f1' }));
}

test('UX10M15: o indicador utiliza dois anéis contínuos e apenas as tampas das extremidades', () => {
  const html = render(.45);
  assert.ok(Math.abs(Number(html.match(/rotate\(([-.\d]+)deg\)/)[1]) + 99) < 1e-9);
  assert.match(html, /border-top-color:rgba\(52,70,83,1\.00\)/);
  assert.match(html, /border-top-color:rgba\(83,194,241,1\.00\)/);
  assert.equal((html.match(/<div\b/g) || []).length, 10);
  assert.equal((html.match(/background-color:rgba\(83,194,241,1\.00\)/g) || []).length, 2);
});

test('UX10M15: zero, ausência de renda, valores inválidos e percentuais acima de 100% não deformam o arco', () => {
  const empty = render(0);
  for (const ratio of [null, -0.2, NaN, Infinity]) assert.equal(render(ratio), empty);
  assert.doesNotMatch(empty, /83,194,241/);
  assert.match(render(1), /rotate\(0deg\)/);
  assert.equal(render(1.5), render(1));
  assert.match(render(.5), /rotate\(-90deg\)/);
});
