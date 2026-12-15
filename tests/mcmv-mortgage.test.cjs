const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { buildMortgageSchedule, maxMortgagePrincipal, simulateMcmvMortgage, compareMcmvMortgages } = require('../src/domain/services/mcmvMortgage');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const { parseMcmvRules } = require('../src/domain/services/mcmvRules');
const rules = loadBundledMcmvRules();
const input = { referenceDate:'2026-12-13', grossIncomeInCents:800000, region:'south', fgtsStatus:'holder', propertyKind:'new', propertyValueInCents:25000000, cashDownPaymentInCents:7000000, fgtsInCents:0, subsidyInCents:0, municipalLimitInCents:null, termMonths:420, system:'sac', monthlyChargesInCents:0, acquisitionCostsInCents:0, sustainablePaymentInCents:160000 };
const simulate = changes => simulateMcmvMortgage(rules,{...input,...changes});
const terms = {principalInCents:18000000, annualNominalRateBps:766, termMonths:420, system:'sac', monthlyChargesInCents:0};
function reconcile(s) {
  let balance=s.principalInCents, principal=0, interest=0, charges=0, payments=0;
  for (const [i,row] of s.installments.entries()) {
    assert.equal(row.month,i+1); assert.equal(row.openingBalanceInCents,balance);
    assert.ok(row.principalInCents>=0); assert.ok(row.closingBalanceInCents>=0);
    assert.equal(row.closingBalanceInCents,balance-row.principalInCents);
    assert.equal(row.paymentInCents,row.principalInCents+row.interestInCents+row.chargesInCents);
    assert.equal(row.interestInCents,Math.round(balance*s.annualNominalRateBps/120000));
    for(const val of Object.values(row)) assert.ok(Number.isSafeInteger(val));
    balance=row.closingBalanceInCents; principal+=row.principalInCents; interest+=row.interestInCents; charges+=row.chargesInCents; payments+=row.paymentInCents;
  }
  assert.equal(balance,0); assert.equal(principal,s.principalInCents); assert.equal(interest,s.totalInterestInCents); assert.equal(charges,s.totalChargesInCents); assert.equal(payments,s.totalPaymentsInCents); assert.equal(payments,principal+interest+charges);
  assert.equal(s.peakPaymentInCents,Math.max(0,...s.installments.map(r=>r.paymentInCents)));
  assert.ok(s.installments.length<=s.termMonths);
}
test('MCMV financiamento: SAC concilia centavos, encargos e amortização decrescente',()=>{
  const s=buildMortgageSchedule(terms); reconcile(s);
  assert.equal(s.firstPaymentInCents,157758); assert.equal(s.installments.length,420);
  assert.ok(s.lastPaymentInCents<s.firstPaymentInCents);
  for(let i=1;i<s.installments.length;i++) assert.ok(s.installments[i].paymentInCents<=s.installments[i-1].paymentInCents);
  const charged=buildMortgageSchedule({...terms,monthlyChargesInCents:12500}); reconcile(charged);
  assert.equal(charged.firstPaymentInCents,s.firstPaymentInCents+12500); assert.equal(charged.totalChargesInCents,420*12500);
});
test('MCMV financiamento: Price aproxima fórmula independente, corrige última parcela e concilia saldo',()=>{
  const s=buildMortgageSchedule({...terms,system:'price'}); reconcile(s);
  const rate=766/120000; const exact=18000000*rate/(1-Math.pow(1+rate,-420));
  assert.ok(Math.abs(s.firstPaymentInCents-exact)<=2);
  assert.ok(s.totalInterestInCents>buildMortgageSchedule(terms).totalInterestInCents);
  assert.ok(s.installments.slice(0,-1).every(r=>r.paymentInCents===s.firstPaymentInCents));
  assert.ok(s.lastPaymentInCents<=s.firstPaymentInCents);
});
test('MCMV financiamento: juros zero, quitação em um mês, financiamento zero e valores mínimos',()=>{
  for(const system of ['sac','price']) for(const principal of [0,1,7,1000,100000000000]) for(const months of [1,3,420,600]) {
    const s=buildMortgageSchedule({...terms,system,principalInCents:principal,termMonths:months,annualNominalRateBps:0,monthlyChargesInCents:10}); reconcile(s); assert.equal(s.totalInterestInCents,0);
    if(!principal) assert.equal(s.totalPaymentsInCents,0);
  }
  for(const system of ['sac','price']) {const s=buildMortgageSchedule({...terms,system,termMonths:1}); reconcile(s); assert.equal(s.firstPaymentInCents,18114900);}
});
test('MCMV financiamento: capacidade inversa respeita maior prestação inclusive arredondamento',()=>{
  for(const system of ['sac','price']) for(const rate of [0,1,425,766,1000,10000]) for(const cap of [0,10,11,100,160000,300000]) {
    const t={...terms,system,annualNominalRateBps:rate,monthlyChargesInCents:10};
    const max=maxMortgagePrincipal(t,cap,100000000);
    const actual=buildMortgageSchedule({...t,principalInCents:max}); reconcile(actual); assert.ok(actual.peakPaymentInCents<=cap);
    if(max<100000000) assert.ok(buildMortgageSchedule({...t,principalInCents:max+1}).peakPaymentInCents>cap,JSON.stringify({system,rate,cap,max}));
  }
});
test('MCMV financiamento: renda e limite sustentável independentes, entrada FGTS e custos separados',()=>{
  const r=simulate({cashDownPaymentInCents:6000000,fgtsInCents:1000000,acquisitionCostsInCents:500000,monthlyChargesInCents:20000});
  assert.equal(r.status,'estimated'); assert.equal(r.bandId,3); assert.equal(r.schedule.principalInCents,18000000);
  assert.equal(r.incomeReferenceInCents,240000); assert.equal(r.paymentCapInCents,160000); assert.equal(r.fitsPaymentCap,false);
  assert.equal(r.cashRequiredUpfrontInCents,6500000); assert.equal(r.totalPersonalOutlayInCents,7500000+r.schedule.totalPaymentsInCents);
  assert.equal(r.ltvStatus,'unavailable'); assert.ok(r.extraFundingNeededInCents>0);
  assert.equal(simulate({sustainablePaymentInCents:null}).sustainableCapacityKnown,false);
  assert.equal(simulate({sustainablePaymentInCents:0}).maxPrincipalByPaymentInCents,0);
  assert.equal(simulate({sustainablePaymentInCents:900000}).paymentCapInCents,240000);
});
test('MCMV financiamento: limites municipais desconhecidos e teto nacional não são aprovação',()=>{
  const lower={grossIncomeInCents:300000,propertyValueInCents:25000000};
  assert.equal(simulate(lower).propertyLimitStatus,'confirmationRequired'); assert.equal(simulate(lower).maxPrincipalForPropertyInCents,null);
  assert.equal(simulate({...lower,municipalLimitInCents:25000000}).propertyLimitStatus,'withinKnownLimit');
  assert.equal(simulate({...lower,municipalLimitInCents:24000000}).propertyLimitStatus,'outsideKnownLimit');
  assert.equal(simulate({...lower,propertyValueInCents:21000000}).propertyLimitStatus,'withinKnownLimit');
  assert.equal(simulate({...lower,propertyValueInCents:27500001}).propertyLimitStatus,'outsideKnownLimit');
  assert.equal(simulate({propertyValueInCents:40000001}).extraFundingNeededInCents,null);
});
test('MCMV financiamento: Classe Média, cotas por região, imóvel e amortização, incerteza explícita',()=>{
  const x={grossIncomeInCents:1000000,propertyValueInCents:30000000,cashDownPaymentInCents:9000000,propertyKind:'used'};
  const s=simulate(x); assert.equal(s.ltvStatus,'outsideKnownLimit'); assert.deepEqual(s.ltvRangeBps,{minBps:6000,maxBps:6000});
  assert.deepEqual(simulate({...x,region:'southeast',system:'price'}).ltvRangeBps,{minBps:6000,maxBps:6000});
  assert.equal(simulate({...x,region:'north',system:'price'}).ltvRangeBps.maxBps,8000);
  assert.equal(simulate({...x,propertyKind:'new'}).ltvRangeBps.maxBps,9000);
  const unknown=simulate({...x,region:null}); assert.equal(unknown.ltvStatus,'confirmationRequired'); assert.deepEqual(unknown.ltvRangeBps,{minBps:6000,maxBps:9000});
  assert.equal(simulate({...x,cashDownPaymentInCents:12000000}).ltvStatus,'withinKnownLimit');
});
test('MCMV financiamento: subsídio explícito e taxa conservadora sem presumir direito',()=>{
  const x={grossIncomeInCents:300000,region:null,fgtsStatus:'unknown',propertyValueInCents:20000000};
  const r=simulate({...x,subsidyInCents:5000000}); assert.equal(r.schedule.principalInCents,8000000); assert.deepEqual(r.rateRange,{minBps:450,maxBps:525}); assert.equal(r.schedule.annualNominalRateBps,525);
  assert.equal(r.subsidyCeilingInCents,5500000); assert.equal(simulate({...x,region:'north',subsidyInCents:6500000}).subsidyCeilingInCents,6500000);
  assert.throws(()=>simulate({...x,subsidyInCents:5500001})); assert.throws(()=>simulate({subsidyInCents:1}));
  assert.equal(simulate({...x,subsidyInCents:0}).schedule.principalInCents,13000000);
});
test('MCMV financiamento: parâmetros revisados, vigência, prazo e renda sem classificação',()=>{
  assert.deepEqual(simulate({referenceDate:'2027-03-14'}),{status:'rulesUnavailable'});
  assert.deepEqual(simulate({referenceDate:'2026-12-12'}),{status:'rulesUnavailable'});
  assert.deepEqual(simulate({grossIncomeInCents:0}),{status:'incomeUnavailable'});
  assert.deepEqual(simulate({grossIncomeInCents:1300001}),{status:'aboveLimit'});
  const raw=loadBundledMcmvRules(); raw.revision=2; raw.maxTermMonths=360; raw.incomeCommitmentReferenceBps=2500; raw.interestTiers[6].annualNominalRateBps.otherRegionsFgtsHolder=800;
  const updated=parseMcmvRules(JSON.stringify(raw)); assert.throws(()=>simulateMcmvMortgage(updated,input));
  const r=simulateMcmvMortgage(updated,{...input,termMonths:360}); assert.equal(r.rulesRevision,2); assert.equal(r.incomeReferenceInCents,200000); assert.equal(r.schedule.annualNominalRateBps,800);
});
test('MCMV financiamento: cenários independentes, entradas inválidas, sem mutação ou persistência',()=>{
  const before=JSON.stringify([rules,input]); const results=compareMcmvMortgages(rules,input,[{system:'sac',termMonths:420},{system:'price',termMonths:420},{system:'price',termMonths:240}]);
  assert.equal(results.length,3); assert.ok(results[1].schedule.firstPaymentInCents<results[0].schedule.firstPaymentInCents); assert.ok(results[2].schedule.totalInterestInCents<results[1].schedule.totalInterestInCents);
  assert.equal(JSON.stringify([rules,input]),before);
  for(const bad of [{propertyValueInCents:0},{cashDownPaymentInCents:-1},{fgtsInCents:1.5},{cashDownPaymentInCents:25000001},{termMonths:421},{termMonths:0},{system:'invalid'},{propertyKind:'invalid'},{municipalLimitInCents:40000000},{monthlyChargesInCents:Infinity},{acquisitionCostsInCents:NaN},{sustainablePaymentInCents:-1},{region:'invalid'},{fgtsStatus:'invalid'}]) assert.throws(()=>simulate(bad),JSON.stringify(bad));
  assert.throws(()=>compareMcmvMortgages(rules,input,Array(13).fill({system:'sac',termMonths:420})));
  assert.throws(()=>buildMortgageSchedule({...terms,annualNominalRateBps:10001}));
  assert.throws(()=>maxMortgagePrincipal(terms,-1,100));
});
test('MCMV financiamento: matriz de arredondamento Price e SAC não deixa saldo residual nem ultrapassa prestação máxima',()=>{
  for(const system of ['sac','price']) for(const principal of [1,17,999,10001,999999,18000001,100000000000]) for(const rate of [0,1,766,1000,10000]) for(const months of [1,2,36,420,600]) {
    const s=buildMortgageSchedule({principalInCents:principal,annualNominalRateBps:rate,termMonths:months,system,monthlyChargesInCents:31});
    reconcile(s);
    assert.equal(s.peakPaymentInCents,s.firstPaymentInCents);
  }
});
