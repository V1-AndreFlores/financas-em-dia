const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { createHousingDraft, getHousingIncomeMatch, calculateHousingComparison, visibleHousingComparison, housingSchedulePage, HOUSING_SCHEDULE_PAGE_SIZE } = require('../src/presentation/models/housingSimulationForm');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const { parseMcmvRules } = require('../src/domain/services/mcmvRules');
const rules = loadBundledMcmvRules();
const day = '2026-12-13';
const draft = { ...createHousingDraft(rules.maxTermMonths), grossIncomeInCents: 800000, propertyValueInCents: 25000000, cashDownPaymentInCents: 7000000, region: 'south', fgtsStatus: 'holder', propertyKind: 'new' };
const calculate = (changes = {}, config = rules, date = day) => calculateHousingComparison(config, {...draft, ...changes}, date);

test('MCMV interface: formulário inicial independente, sem dados presumidos ou persistência', () => {
  const a = createHousingDraft(420), b = createHousingDraft(360);
  assert.equal(a.termText, '420'); assert.equal(b.termText, '360');
  assert.equal(a.grossIncomeInCents, 0); assert.equal(a.propertyValueInCents, 0);
  assert.equal(a.region, null); assert.equal(a.fgtsStatus, 'unknown'); assert.equal(a.propertyKind, 'unknown');
  assert.equal(a.subsidyInCents, 0); assert.equal(a.sustainableCapacityKnown, false);
  a.cashDownPaymentInCents = 5000; assert.equal(b.cashDownPaymentInCents, 0);
});
test('MCMV interface: enquadramento por renda atualiza por centavos, sem aprovar crédito', () => {
  assert.equal(getHousingIncomeMatch(rules, 320000, day).band.id, 1);
  assert.equal(getHousingIncomeMatch(rules, 320001, day).band.id, 2);
  assert.equal(getHousingIncomeMatch(rules, 960001, day).band.id, 4);
  assert.equal(getHousingIncomeMatch(rules, 1300001, day).status, 'aboveLimit');
  assert.equal(getHousingIncomeMatch(rules, 0, day).status, 'incomeUnavailable');
  assert.equal(getHousingIncomeMatch(rules, Infinity, day), null);
  assert.equal(getHousingIncomeMatch(rules, 1.5, day), null);
  assert.equal(getHousingIncomeMatch(rules, 800000, '2027-03-14').status, 'rulesUnavailable');
});
test('MCMV interface: compara SAC e Price no mesmo cenário e sem alterar formulário ou regras', () => {
  const snapshot = JSON.stringify({draft, rules});
  const result = calculate();
  assert.equal(result.sac.status, 'estimated'); assert.equal(result.price.status, 'estimated');
  assert.equal(result.sac.schedule.system, 'sac'); assert.equal(result.price.schedule.system, 'price');
  assert.equal(result.sac.schedule.principalInCents, 18000000); assert.equal(result.price.schedule.principalInCents, 18000000);
  assert.equal(result.sac.schedule.annualNominalRateBps, 766); assert.equal(result.price.schedule.annualNominalRateBps, 766);
  assert.equal(result.sac.schedule.firstPaymentInCents, 157758);
  assert.ok(result.price.schedule.firstPaymentInCents < result.sac.schedule.firstPaymentInCents);
  assert.ok(result.price.schedule.totalInterestInCents > result.sac.schedule.totalInterestInCents);
  assert.equal(JSON.stringify({draft, rules}), snapshot);
});
test('MCMV interface: capacidade não informada difere de zero confirmado e limita ambas as prestações', () => {
  const unknown = calculate({sustainableCapacityKnown:false, sustainablePaymentInCents:100});
  assert.equal(unknown.input.sustainablePaymentInCents, null);
  assert.equal(unknown.sac.paymentCapInCents, 240000); assert.equal(unknown.sac.sustainableCapacityKnown,false);
  const zero = calculate({sustainableCapacityKnown:true, sustainablePaymentInCents:0});
  assert.equal(zero.input.sustainablePaymentInCents, 0); assert.equal(zero.price.paymentCapInCents,0);
  assert.equal(zero.price.fitsPaymentCap,false); assert.equal(zero.price.maxPrincipalByPaymentInCents,0);
  const cap = calculate({sustainableCapacityKnown:true, sustainablePaymentInCents:150000});
  assert.equal(cap.sac.fitsPaymentCap,false); assert.equal(cap.price.fitsPaymentCap,true);
});
test('MCMV interface: valida prazo digitado, recursos, renda e imóvel sem aceitar dados parciais', () => {
  for(const termText of ['', '0', '421', '1.5', '12e1', '-1', '1,5']) assert.throws(()=>calculate({termText}));
  assert.equal(calculate({termText:' 240 '}).input.termMonths,240);
  for(const changes of [{grossIncomeInCents:0},{propertyValueInCents:0},{cashDownPaymentInCents:25000001},{fgtsInCents:-1},{subsidyInCents:1},{monthlyChargesInCents:Infinity}]) assert.throws(()=>calculate(changes));
  assert.equal(calculate({grossIncomeInCents:1300001}).sac.status,'aboveLimit');
});
test('MCMV interface: teto municipal opcional, FGTS e subsídio explícitos e cota diferenciada por sistema', () => {
  const low = calculate({grossIncomeInCents:450000, fgtsInCents:1000000, subsidyInCents:1000000});
  assert.equal(low.input.municipalLimitInCents,null); assert.equal(low.sac.propertyLimitStatus,'confirmationRequired');
  assert.equal(low.sac.schedule.principalInCents,16000000);
  assert.equal(calculate({grossIncomeInCents:450000, municipalLimitInCents:26000000}).sac.propertyLimitStatus,'withinKnownLimit');
  assert.throws(()=>calculate({municipalLimitInCents:26000000}));
  const upper = calculate({grossIncomeInCents:1000000, cashDownPaymentInCents:3000000});
  assert.equal(upper.sac.ltvStatus,'withinKnownLimit'); assert.equal(upper.price.ltvStatus,'outsideKnownLimit');
});
test('MCMV interface: resultado fica indisponível após revisão, troca de data ou regras ausentes', () => {
  const comparison = calculate();
  const calculated = {comparison, revision:rules.revision, date:day};
  assert.equal(visibleHousingComparison(calculated,rules,day),comparison);
  assert.equal(visibleHousingComparison(null,rules,day),null);
  assert.equal(visibleHousingComparison(calculated,undefined,day),null);
  assert.equal(visibleHousingComparison(calculated,rules,'2026-12-14'),null);
  const next = parseMcmvRules(JSON.stringify({...rules,revision:2,maxTermMonths:360}));
  assert.equal(visibleHousingComparison(calculated,next,day),null);
  assert.throws(()=>calculate({},next));
  assert.equal(calculate({termText:'360'},next).sac.rulesRevision,2);
  assert.equal(calculate({},rules,'2027-03-14').price.status,'rulesUnavailable');
});
test('MCMV interface: paginação acessa todas as parcelas sem duplicar ou renderizar todo o cronograma', () => {
  for(const scenario of [calculate().sac,calculate().price]) {
    const schedule = scenario.schedule;
    const first = housingSchedulePage(schedule,-1);
    assert.equal(first.page,0); assert.equal(first.rows.length,HOUSING_SCHEDULE_PAGE_SIZE);
    const rows = Array.from({length:first.pageCount},(_,i)=>housingSchedulePage(schedule,i).rows).flat();
    assert.deepEqual(rows,schedule.installments);
    const last = housingSchedulePage(schedule,10000);
    assert.equal(last.rows.at(-1).closingBalanceInCents,0); assert.equal(last.page,first.pageCount-1);
    assert.equal(housingSchedulePage(schedule,NaN).page,0);
  }
  const zero = calculate({cashDownPaymentInCents:draft.propertyValueInCents}).sac.schedule;
  assert.deepEqual(housingSchedulePage(zero,2),{page:0,pageCount:1,rows:[]});
});

test('MCMV revisão: capacidade importada não reaparece ao alternar para preenchimento manual',()=>{
  const {updateHousingDraft}=require('../src/presentation/models/housingSimulationForm');
  const imported={...draft,sustainableCapacityKnown:true,sustainablePaymentInCents:150000};
  const off=updateHousingDraft(imported,{sustainableCapacityKnown:false},true);
  assert.equal(off.sustainablePaymentInCents,0);assert.equal(off.sustainableCapacityKnown,false);
  const manual=updateHousingDraft(off,{sustainableCapacityKnown:true},false);
  assert.equal(manual.sustainablePaymentInCents,0);
  const changedIncome=updateHousingDraft(imported,{grossIncomeInCents:900000},true);
  assert.equal(changedIncome.sustainableCapacityKnown,false);assert.equal(changedIncome.sustainablePaymentInCents,0);
  assert.equal(updateHousingDraft(imported,{sustainablePaymentInCents:80000},true).sustainablePaymentInCents,80000);
  assert.equal(updateHousingDraft(imported,{propertyValueInCents:20000000},true).sustainablePaymentInCents,150000);
  assert.equal(imported.sustainablePaymentInCents,150000);
});
