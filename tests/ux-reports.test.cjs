const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { flowGroups, groupChartScale, categoryChart, combinedCategories, ringSamples, progressPercent, planningBalanceGroups } = require('../src/presentation/models/reportPresentation');
const row = (id, amount) => Object.freeze({ id, name: id, amount, ratio: 0 });

test('UX relatórios: realizado e previsto preservam centavos, sinal e ciclo financeiro personalizado', () => {
  const data = Object.freeze([Object.freeze({ start: '2026-12-15', end: '2027-01-14', paidIncome: 10000, paidExpenses: 13000, paidResult: -3000, income: 21000, expenses: 15000, result: 6000 })]);
  const realized = flowGroups(data, 'realized'), forecast = flowGroups(data, 'forecast');
  assert.deepEqual(realized, [{ id: '2026-12-15', label: '12/26', end: '2027-01-14', values: [10000, 13000, -3000] }]);
  assert.deepEqual(forecast[0].values, [21000, 15000, 6000]);
  assert.equal(data[0].paidResult, -3000);
});
test('UX relatórios: escala comum representa saldo negativo, zero e dado indisponível sem confundir os valores', () => {
  const groups = [{id:'a',label:'a',end:'a',values:[100,-50,0]}, {id:'b',label:'b',end:'b',values:[50,null,-100]}];
  const scale = groupChartScale(groups, 120);
  assert.equal(scale.above, 60); assert.equal(scale.below, 60);
  assert.deepEqual(scale.groups, [[{above:60,below:0},{above:0,below:30},{above:0,below:0}],[{above:30,below:0},null,{above:0,below:60}]]);
  assert.equal(groupChartScale([{id:'z',label:'z',end:'z',values:[0,null]}],120).below,0);
});
test('UX relatórios: categorias efetivadas e pendentes conciliam por ID, sem duplicar ou alterar os registros', () => {
  const paid = Object.freeze([row('Moradia', 10001), row('Alimentação', 20000)]);
  const pending = Object.freeze([row('Moradia', 2222), row('Outros', 3333)]);
  const result = combinedCategories(paid, pending);
  assert.deepEqual(result.map(x=>[x.id,x.amount]), [['Moradia',12223],['Alimentação',20000],['Outros',3333]]);
  assert.equal(result.reduce((n,x)=>n+x.amount,0),35556);
  assert.ok(Math.abs(result.reduce((n,x)=>n+x.ratio,0)-1)<1e-10);
  assert.equal(paid[0].amount,10001);
});
test('UX relatórios: distribuição mantém total exato, agrupa excedentes e aproxima apenas a geometria circular', () => {
  const rows = Object.freeze([row('a', 100), row('b', 200), row('c', 300), row('d', 400), row('e', 500), row('f', 600), row('g', 700), row('zero',0)]);
  const result = categoryChart(rows);
  assert.equal(result.total,2800); assert.equal(result.rows.length,6);
  assert.deepEqual(result.rows.map(x=>x.amount),[700,600,500,400,300,300]);
  assert.equal(result.rows[5].name,'Demais categorias'); assert.equal(rows[0].amount,100);
  assert.deepEqual(categoryChart([]),{total:0,rows:[]});
  assert.equal(categoryChart(rows.slice(0,6)).rows.length,6);
  const samples = ringSamples([50,25,25],96);
  assert.deepEqual([0,1,2].map(i=>samples.filter(n=>n===i).length),[48,24,24]);
  assert.deepEqual(ringSamples([0,100,0],8),Array(8).fill(1));
  for(const values of [[],[0],[NaN],[-1,2]])assert.deepEqual(ringSamples(values),[]);
});
test('UX relatórios: barras de metas e orçamentos limitam apenas a escala, não o percentual de excesso', () => {
  assert.equal(progressPercent(0.75),75);
  assert.equal(progressPercent(1.5),100);
  assert.equal(progressPercent(-0.1),0);
  assert.equal(progressPercent(NaN),0);
});

test('UX10H planejamento: compara saldos base e simulado em centavos, com sinal, zero e ciclo personalizado', () => {
  const rows = Object.freeze([
    Object.freeze({ start: '2026-12-15', end: '2027-01-14', baseline: -120001, scenarioBalance: 0 }),
    Object.freeze({ start: '2027-01-15', end: '2027-02-14', baseline: 0, scenarioBalance: 50001 }),
  ]);
  const groups = planningBalanceGroups(rows);
  assert.deepEqual(groups, [
    { id: '2026-12-15', label: '12/26', end: '2027-01-14', values: [-120001, 0] },
    { id: '2027-01-15', label: '01/27', end: '2027-02-14', values: [0, 50001] },
  ]);
  const scale = groupChartScale(groups, 116);
  assert.ok(scale.above > 0 && scale.below > 0);
  assert.equal(scale.groups[0][0].above, 0);
  assert.equal(scale.groups[1][1].below, 0);
  assert.equal(rows[0].baseline, -120001);
  assert.deepEqual(planningBalanceGroups([]), []);
});

const { budgetRemainingLabel, financialComparisonText, planningOverview, statementPreset } = require('../src/presentation/models/reportPresentation');
const { formatCurrency } = require('../src/shared/utils/currency');
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { selectStatementTables } = require('../src/domain/services/statementExport');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');

test('UX10M5: orçamento distingue saldo disponível, limite atingido e excesso em centavos', () => {
  assert.equal(budgetRemainingLabel(12345), `Ainda disponível: ${formatCurrency(12345)}`);
  assert.equal(budgetRemainingLabel(0), `Ainda disponível: ${formatCurrency(0)}`);
  assert.equal(budgetRemainingLabel(-1), `Limite excedido em ${formatCurrency(1)}`);
});
test('UX10M5: comparação em linguagem natural usa diferenças absolutas de valores pagos e recebidos, inclusive zero', () => {
  const now=Object.freeze({paidIncome:12345,paidExpenses:200});
  const before=Object.freeze({paidIncome:12344,paidExpenses:201});
  assert.deepEqual(financialComparisonText(now,before), [
    `Recebimentos: ${formatCurrency(1)} a mais que no período anterior.`,
    `Pagamentos: ${formatCurrency(1)} a menos que no período anterior.`,
  ]);
  assert.deepEqual(financialComparisonText({paidIncome:0,paidExpenses:0},{paidIncome:0,paidExpenses:0}), [
    'Recebimentos: mesmo valor registrado no período anterior.',
    'Pagamentos: mesmo valor registrado no período anterior.',
  ]);
  assert.deepEqual(now,{paidIncome:12345,paidExpenses:200});
});
test('UX10M5: previsão simples diferencia cenário simulado, saldo parcial, déficit e datas personalizadas', () => {
  const rows=Object.freeze([
    Object.freeze({start:'2026-12-15',end:'2027-01-14',baseline:-100,scenarioBalance:-300,unknownAccounts:1}),
    Object.freeze({start:'2027-01-15',end:'2027-02-14',baseline:500,scenarioBalance:-200,unknownAccounts:0}),
    Object.freeze({start:'2027-02-15',end:'2027-03-14',baseline:0,scenarioBalance:100,unknownAccounts:0}),
  ]);
  assert.deepEqual(planningOverview(rows,false),{final:0,finalPartial:false,partial:true,firstNegative:null});
  assert.deepEqual(planningOverview(rows,true),{final:100,finalPartial:false,partial:true,firstNegative:'15/01/2027 a 14/02/2027'});
  assert.deepEqual(planningOverview(rows.slice(0,1),false),{final:-100,finalPartial:true,partial:true,firstNegative:null});
  assert.deepEqual(planningOverview([],false),{final:null,finalPartial:false,partial:false,firstNegative:null});
  assert.equal(rows[0].baseline,-100);
});
test('UX10M5: PDF resumido e detalhado selecionam apenas seções autorizadas e não compartilham listas mutáveis', () => {
  const statement=buildFinancialStatement(createInitialSnapshot(),{start:'2026-12-01',end:'2026-12-31',asOf:'2026-12-13',financialMonthStartDay:1,projectionCycles:6});
  const summary=statementPreset('summary'), detailed=statementPreset('full');
  assert.deepEqual(summary,{detail:'summary',sections:['summary']});
  assert.deepEqual(detailed,{detail:'full',sections:['summary','movements']});
  assert.deepEqual(selectStatementTables(statement,summary.sections,summary.detail).map(t=>t.id),['flow-summary','position-summary']);
  const selected=selectStatementTables(statement,detailed.sections,detailed.detail);
  assert.ok(selected.some(t=>t.id==='movements'));
  assert.ok(selected.some(t=>t.id==='pending-outside-period'));
  assert.ok(selected.every(t=>t.section==='summary'||t.section==='movements'));
  detailed.sections.push('debts');
  assert.deepEqual(statementPreset('full').sections,['summary','movements']);
});
