const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { homeFlowAxis, homePeriodLabel, homeFlowInlineLabels, homeHeadingInline, compactCycleLabel, cycleControlWidth, cycleHeadingInline } = require('../src/presentation/models/homeOverview');
const { getFinancialPeriod } = require('../src/shared/utils/financialPeriod');

test('UX10 dashboard: mês completo é compacto, ciclo personalizado preserva as datas e ano bissexto', () => {
  assert.equal(homePeriodLabel(getFinancialPeriod(new Date(2026, 11, 14), 1)), 'Dezembro 2026');
  assert.equal(homePeriodLabel(getFinancialPeriod(new Date(2028, 1, 29), 1)), 'Fevereiro 2028');
  const custom = getFinancialPeriod(new Date(2026, 0, 2), 15);
  assert.equal(homePeriodLabel(custom), custom.label);
  const partial = { start: '2026-12-01', end: '2026-12-15', label: 'Período parcial' };
  assert.equal(homePeriodLabel(partial), partial.label);
});
test('UX10 dashboard: eixo proporcional mantém centavos, resultado negativo, linha zero e intervalos comuns', () => {
  const values = [100000, 200000, -100000];
  const axis = homeFlowAxis(values);
  const range = axis.ticks[0].value - axis.ticks.at(-1).value;
  for (const [index, bar] of axis.bars.entries()) {
    assert.ok(Math.abs(bar.height * range - Math.abs(values[index])) < 0.00001);
    assert.ok(bar.top >= 0 && bar.top + bar.height <= 1 + Number.EPSILON);
    assert.ok(Math.abs((values[index] < 0 ? bar.top : bar.top + bar.height) - axis.zero) < 0.00001);
  }
  assert.equal(axis.ticks.find(tick => tick.value === 0).fraction, axis.zero);
  assert.equal(axis.bars[0].height, axis.bars[2].height);
});
test('UX10 dashboard: valores zerados não desenham barras e montantes extremos não distorcem o eixo', () => {
  assert.equal(homeFlowAxis([0, 0, 0]), null);
  assert.equal(homeFlowAxis([NaN, 0, 0]), null);
  for (const values of [[1, 0, 1], [0, 1, -1], [900000000000, 100, 899999999900]]) {
    const axis = homeFlowAxis(values);
    assert.ok(axis.ticks.length <= 6);
    for (const [index, bar] of axis.bars.entries()) {
      assert.ok(Number.isFinite(bar.height));
      assert.ok(bar.top >= 0 && bar.top + bar.height <= 1 + Number.EPSILON);
      if (values[index] === 0) assert.equal(bar.height, 0);
    }
  }
});

test('UX10 dashboard: valores exatos acima das barras somente quando cabem na largura medida', () => {
  const labels = ['R$ 5.000,00', 'R$ 2.250,00', 'R$ 2.750,00'];
  assert.equal(homeFlowInlineLabels(280, 1, labels), true);
  assert.equal(homeFlowInlineLabels(200, 1, labels), false);
  assert.equal(homeFlowInlineLabels(280, 1.6, labels), false);
  assert.equal(homeFlowInlineLabels(280, 1, ['R$ 1,00', 'R$ 0,01', '-R$ 9.999.999,99']), false);
  assert.equal(homeFlowInlineLabels(0, 1, labels), false);
  assert.equal(homeFlowInlineLabels(280, NaN, labels), false);
});


test('UX10 dashboard: cabeçalho compacto preserva espaço para datas personalizadas e texto ampliado', () => {
  const month = getFinancialPeriod(new Date(2026, 11, 14), 1);
  const custom = getFinancialPeriod(new Date(2026, 11, 14), 15);
  assert.equal(homeHeadingInline(393, 1, month), true);
  assert.equal(homeHeadingInline(360, 1, month), false);
  assert.equal(homeHeadingInline(393, 1.25, month), false);
  assert.equal(homeHeadingInline(600, 1, custom), false);
  assert.equal(homeHeadingInline(393, NaN, month), false);
  assert.equal(homeHeadingInline(393, 0, month), false);
});

test('UX10M: seletor compartilhado abrevia meses completos, preserva ciclos customizados e reage à largura útil', () => {
  const month = getFinancialPeriod(new Date(2026, 11, 14), 1);
  const custom = getFinancialPeriod(new Date(2026, 11, 14), 15);
  assert.equal(compactCycleLabel(month), 'Dez. 2026');
  assert.equal(compactCycleLabel(custom), custom.label);
  assert.equal(compactCycleLabel(getFinancialPeriod(new Date(2028, 1, 29), 1)), 'Fev. 2028');
  assert.equal(cycleHeadingInline(336, 1.2, month, 'Registros'), true);
  assert.equal(cycleHeadingInline(260, 1, month, 'Registros'), false);
  assert.equal(cycleHeadingInline(328, 1.6, month, 'Registros'), false);
  assert.equal(cycleHeadingInline(800, 1, custom, 'Registros'), false);
});

test('UX10M27: título longo vence a disputa de espaço sem reduzir fonte ou ocultar período', () => {
  const month = getFinancialPeriod(new Date(2026, 11, 17), 1);
  const custom = getFinancialPeriod(new Date(2026, 11, 17), 15);
  const title = 'Sua visão financeira';
  assert.ok(cycleControlWidth(1.6, month) > cycleControlWidth(1, month));
  assert.ok(cycleControlWidth(1, month) >= 2 * 44 + 74);
  for (const width of [296, 336, 361]) {
    assert.equal(cycleHeadingInline(width, 1, month, title), false);
  }
  assert.equal(cycleHeadingInline(336, 1, month, 'Registros'), true);
  assert.equal(cycleHeadingInline(480, 1, month, title), true);
  assert.equal(cycleHeadingInline(480, 1.5, month, title), false);
  assert.equal(cycleHeadingInline(800, 1, custom, title), false);
  assert.equal(cycleHeadingInline(NaN, 1, month, title), false);
  assert.equal(cycleHeadingInline(480, 0, month, title), false);
});
