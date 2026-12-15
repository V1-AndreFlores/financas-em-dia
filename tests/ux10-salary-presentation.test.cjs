const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { salaryComposition, salaryCashSummary, salaryFirstPaymentPreview } = require('../src/presentation/models/salaryPresentation');

test('UX10 salário: composição não presume bruto, soma descontos em centavos e exclui receitas complementares', () => {
  const a = Object.freeze({ grossInCents: 520001, deductions: Object.freeze({inss: 52001, irrf: 13000, payroll: 100000, other: 30000}), receipts: [] });
  const b = Object.freeze({ grossInCents: 100000, deductions: Object.freeze({inss: 10000, irrf: 0, payroll: 0, other: 0}), receipts: [] });
  const extra = {...a, complement:{kind:'thirteenth'}};
  assert.equal(salaryComposition([]), null);
  assert.equal(salaryComposition([extra]), null);
  assert.deepEqual(salaryComposition([a,b,extra]), {count:2,gross:620001,deductions:{inss:62001,irrf:13000,payroll:100000,other:30000},deductionTotal:205001,net:415000});
  assert.equal(a.grossInCents,520001);
});

test('UX10 salário: lançamento recebido e previsão ficam separados; prévia do dia 31 respeita mês curto e ano bissexto', () => {
  const items = Object.freeze([Object.freeze({status:'paid',amountInCents:162001}),Object.freeze({status:'pending',amountInCents:161999})]);
  assert.deepEqual(salaryCashSummary(items), {received:162001,pending:161999,total:324000});
  assert.deepEqual(salaryCashSummary([]), {received:0,pending:0,total:0});
  assert.equal(salaryFirstPaymentPreview('2027-02','31'),'2027-02-28');
  assert.equal(salaryFirstPaymentPreview('2028-02','31'),'2028-02-29');
  assert.equal(salaryFirstPaymentPreview('2026-12','15'),'2026-12-15');
  for (const day of ['', '0','32','1e1','1.5','-1']) assert.equal(salaryFirstPaymentPreview('2026-12',day),null);
  assert.equal(salaryFirstPaymentPreview('2026-13','15'),null);
  assert.equal(items[1].status,'pending');
});

const { salaryMonthChoices, salaryMonthLabel } = require('../src/presentation/models/salaryPresentation');
const { parseIsoDate } = require('../src/shared/utils/date');

test('UX10 salário: seletor de competência mantém 12 meses válidos, rótulos em português e identificadores AAAA-MM', () => {
  const choices = salaryMonthChoices('2028');
  assert.equal(choices.length, 12);
  assert.equal(new Set(choices.map(choice => choice.id)).size, 12);
  assert.deepEqual(choices[0], { id: '2028-01', label: 'Janeiro' });
  assert.deepEqual(choices[11], { id: '2028-12', label: 'Dezembro' });
  for (const { id, label } of choices) {
    assert.ok(parseIsoDate(`${id}-01`));
    assert.equal(salaryMonthLabel(id), `${label} de 2028`);
  }
  for (const year of ['', '0', '0099', '202', '20280', '20a8', ' 2028', '-100']) assert.deepEqual(salaryMonthChoices(year), []);
  for (const year of ['0100', '2026', '9999']) assert.equal(salaryMonthChoices(year).length, 12);
});
