const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { housingProfileError, housingPaymentBars, housingStepPresentation, housingCapacityMessage, housingQuotaReference } = require('../src/presentation/models/housingWizard');
const { createHousingDraft, updateHousingDraft, calculateHousingComparison, visibleHousingComparison, housingSchedulePage } = require('../src/presentation/models/housingSimulationForm');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const rules = loadBundledMcmvRules();
const date = '2026-12-13';
const base = {...createHousingDraft(rules.maxTermMonths), grossIncomeInCents: 800000};

test('UX habitação: perfil rejeita renda ausente ou acima do teto, regras vencidas e capacidade importada desatualizada', () => {
  assert.equal(housingProfileError(rules, base, date, false), null);
  for (const income of [0,-1,1.5,Infinity,1300001]) assert.ok(housingProfileError(rules, {...base,grossIncomeInCents:income}, date, false));
  assert.ok(housingProfileError(undefined,base,date,false));
  assert.ok(housingProfileError(rules,base,'2027-03-14',false));
  assert.ok(housingProfileError(rules,base,date,true));
});
test('UX habitação: capacidade não informada é distinta de zero confirmado; validação final preserva regras do imóvel', () => {
  const manual = {...base,sustainableCapacityKnown:true,sustainablePaymentInCents:0};
  assert.equal(housingProfileError(rules,manual,date,false),null);
  for (const value of [-1,NaN,Infinity,0.1,100000000001]) assert.ok(housingProfileError(rules,{...manual,sustainablePaymentInCents:value},date,false));
  assert.equal(housingProfileError(rules,{...manual,sustainableCapacityKnown:false},date,false),null);
  assert.throws(()=>calculateHousingComparison(rules,manual,date),/imóvel/);
  const property = {...manual,propertyValueInCents:25000000,cashDownPaymentInCents:7000000};
  assert.equal(calculateHousingComparison(rules,property,date).sac.paymentCapInCents,0);
  assert.throws(()=>calculateHousingComparison(rules,{...property,termText:'421'},date));
});
test('UX habitação: comparação visual conserva parcelas, limite zero e escala comum sem alterar simulação', () => {
  const property = {...base,propertyValueInCents:25000000,cashDownPaymentInCents:7000000,region:'south',fgtsStatus:'holder',propertyKind:'new'};
  const result = calculateHousingComparison(rules,property,date);
  const snapshot=JSON.stringify(result);
  const {sac,price}=result;
  const bars=housingPaymentBars(sac.schedule,price.schedule,sac.paymentCapInCents);
  assert.deepEqual(bars.map(row=>row.amount),[sac.schedule.firstPaymentInCents,sac.schedule.lastPaymentInCents,price.schedule.firstPaymentInCents,price.schedule.lastPaymentInCents,sac.paymentCapInCents]);
  const max=Math.max(sac.schedule.peakPaymentInCents,price.schedule.peakPaymentInCents,sac.paymentCapInCents);
  assert.deepEqual(bars.map(row=>row.ratio),bars.map(row=>row.amount/max));
  assert.equal(housingPaymentBars(sac.schedule,price.schedule,0).at(-1).ratio,0);
  assert.equal(JSON.stringify(result),snapshot);
});
test('UX habitação: financiamento zero, alteração de renda e invalidação por data mantêm a revisão segura', () => {
  const draft={...base,propertyValueInCents:25000000,cashDownPaymentInCents:25000000,sustainableCapacityKnown:true,sustainablePaymentInCents:0};
  const result=calculateHousingComparison(rules,draft,date);
  assert.ok(housingPaymentBars(result.sac.schedule,result.price.schedule,0).every(row=>row.amount===0&&row.ratio===0));
  const modified=updateHousingDraft(draft,{grossIncomeInCents:900000},true);
  assert.equal(modified.sustainableCapacityKnown,false); assert.equal(modified.propertyValueInCents,draft.propertyValueInCents);
  const calculation={comparison:result,revision:rules.revision,date};
  assert.equal(visibleHousingComparison(calculation,rules,'2026-12-14'),null);
  assert.equal(visibleHousingComparison(calculation,rules,date),result);
});

test('UX10I: progresso visual acompanha as três etapas e o retorno sem inferir aprovação', () => {
  assert.deepEqual(housingStepPresentation(1), {label:'Etapa 1 de 3 · Perfil financeiro', segments:[true,false,false]});
  assert.deepEqual(housingStepPresentation(2), {label:'Etapa 2 de 3 · Imóvel e financiamento', segments:[true,true,false]});
  assert.deepEqual(housingStepPresentation(3), {label:'Etapa 3 de 3 · Resultado', segments:[true,true,true]});
  assert.deepEqual(housingStepPresentation(2).segments,[true,true,false]);
});


test('UX10J: mensagem distingue capacidade desconhecida, zero confirmado e valor informado', () => {
  assert.match(housingCapacityMessage(false, 300000), /^Sem capacidade mensal informada/);
  assert.match(housingCapacityMessage(true, 0), /será zero/);
  assert.match(housingCapacityMessage(true, 300000), /menor entre a capacidade informada/);
  assert.doesNotMatch(housingCapacityMessage(true, 300000), /^Sem capacidade/);
});
test('UX10J: cota de referência distingue valor único, intervalo e ausência sem duplicar percentuais', () => {
  assert.equal(housingQuotaReference({minBps:9000,maxBps:9000}), 'Cota máxima de referência: 90,00%.');
  assert.equal(housingQuotaReference({minBps:8000,maxBps:8000}), 'Cota máxima de referência: 80,00%.');
  assert.match(housingQuotaReference({minBps:6000,maxBps:9000}), /60,00% a 90,00%/);
  assert.equal(housingQuotaReference(null), null);
});
test('UX10J: cronograma compacto de 420 prestações acessa primeira, próxima e última página de ambos os sistemas', () => {
  const draft={...base,grossIncomeInCents:1000000,propertyValueInCents:35000000,cashDownPaymentInCents:7000000,region:'south',fgtsStatus:'holder',propertyKind:'new',monthlyChargesInCents:10000,termText:'420'};
  const result=calculateHousingComparison(rules,draft,date);
  for (const {schedule} of [result.sac,result.price]) {
    const first=housingSchedulePage(schedule,0);
    assert.equal(first.pageCount,70);
    assert.deepEqual(first.rows.map(row=>row.month),[1,2,3,4,5,6]);
    assert.equal(housingSchedulePage(schedule,1).rows[0].month,7);
    const last=housingSchedulePage(schedule,first.pageCount-1);
    assert.equal(last.rows[0].month,415);
    assert.equal(last.rows.at(-1).month,420);
    assert.equal(last.rows.at(-1).closingBalanceInCents,0);
    assert.deepEqual(Array.from({length:first.pageCount},(_,i)=>housingSchedulePage(schedule,i).rows).flat(),schedule.installments);
  }
});
