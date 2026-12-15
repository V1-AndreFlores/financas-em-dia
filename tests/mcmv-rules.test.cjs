const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { parseMcmvRules, mcmvRulesStatus, classifyMcmvIncome, mcmvInterestRange, MCMV_MAX_JSON_BYTES, MCMV_RULES_URL } = require('../src/domain/services/mcmvRules');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const raw = require('../src/infrastructure/configuration/mcmv.json');
const day = '2026-12-13';
const rules = loadBundledMcmvRules();
const edit = mutate => { const copy = JSON.parse(JSON.stringify(raw)); mutate(copy); return JSON.stringify(copy); };
const match = income => classifyMcmvIncome(rules, income, day);
const rate = (income, region, status) => mcmvInterestRange(rules, income, day, region, status);

test('MCMV: parâmetros iniciais reproduzem faixas, prazo, limites municipais e nacionais e revisão', () => {
  assert.deepEqual(rules, raw);
  assert.equal(rules.maxTermMonths, 420);
  assert.equal(rules.incomeCommitmentReferenceBps, 3000);
  assert.deepEqual(rules.bands.map(b => [b.minIncomeInCents,b.maxIncomeInCents,b.propertyLimit.kind,b.propertyLimit.minInCents,b.propertyLimit.maxInCents]), [
    [1,320000,'municipal',21000000,27500000], [320001,500000,'municipal',21000000,27500000],
    [500001,960000,'national',40000000,40000000], [960001,1300000,'national',60000000,60000000],
  ]);
  assert.deepEqual(rules.subsidy, {maxIncomeInCents:500000,northMaxInCents:6500000,otherRegionsMaxInCents:5500000});
  assert.deepEqual(rules.classMediaProgramLtv, {usedSouthSoutheastBps:6000,otherPriceBps:8000,otherSacBps:9000});
  assert.equal(MCMV_RULES_URL, 'https://v1-andreflores.github.io/financas-em-dia/configuracoes/mcmv.json');
});
test('MCMV: enquadramento de renda em centavos e ausência de renda ou renda acima do limite', () => {
  for (const [income, id] of [[1,1],[320000,1],[320001,2],[500000,2],[500001,3],[960000,3],[960001,4],[1300000,4]]) {
    assert.equal(match(income).band.id,id);
  }
  assert.deepEqual(match(0), {status:'incomeUnavailable'});
  assert.deepEqual(match(1300001), {status:'aboveLimit'});
  for (const invalid of [-1, 1.5, NaN, Infinity, '960000']) assert.throws(() => match(invalid));
});
test('MCMV: oito subfaixas de juros, fronteiras e as quatro combinações de região e cotista', () => {
  const table = [[1,216000,400,425,450,475],[216001,285000,425,450,475,500],[285001,320000,450,475,500,525],
    [320001,350000,475,500,525,550],[350001,400000,550,550,600,600],[400001,500000,650,650,700,700],
    [500001,960000,766,766,816,816],[960001,1300000,1000,1000,1000,1000]];
  for (const [lo,hi,a,b,c,d] of table) for (const income of [lo,hi]) {
    for (const [region,status,bps] of [['north','holder',a],['northeast','holder',a],['south','holder',b],['southeast','nonHolder',d],['centralWest','nonHolder',d],['north','nonHolder',c]]) {
      assert.deepEqual(rate(income,region,status),{minBps:bps,maxBps:bps});
    }
  }
});
test('MCMV: condição FGTS ou região desconhecida não presume a menor taxa', () => {
  assert.deepEqual(rate(300000,null,'unknown'),{minBps:450,maxBps:525});
  assert.deepEqual(rate(300000,'south','unknown'),{minBps:475,maxBps:525});
  assert.deepEqual(rate(300000,null,'nonHolder'),{minBps:500,maxBps:525});
  assert.equal(rate(0,'south','holder'),null);
  assert.equal(rate(1300001,null,'unknown'),null);
  assert.throws(() => rate(300000,'invalid','holder'));
  assert.throws(() => rate(300000,'south','invalid'));
});
test('MCMV: rejeita versões, escopo, moeda, campos extras, URLs externas e números inválidos', () => {
  for (const mutate of [d=>d.schemaVersion=2,d=>d.revision=0,d=>d.currency='USD',d=>d.scope='rural',d=>d.extra='x',
    d=>d.maxTermMonths=601,d=>d.incomeCommitmentReferenceBps=10001,d=>d.subsidy.northMaxInCents=-1,d=>d.classMediaProgramLtv.otherSacBps=10001,
    d=>d.sources.financedLine='https://www.gov.br.evil.example/',d=>d.sources.officialSimulator='http://www.caixa.gov.br/',d=>d.sources.officialSimulator='https://www.caixa.gov.br@evil.example/',
    d=>d.interestTiers[0].annualNominalRateBps.northNortheastFgtsHolder=4.5,d=>d.bands[0].maxIncomeInCents='320000',d=>d.bands[0].propertyLimit.minInCents=9999999999999999]) {
    assert.throws(()=>parseMcmvRules(edit(mutate)));
  }
  for (const value of ['','{','null','[]',' '.repeat(MCMV_MAX_JSON_BYTES+1), 'é']) assert.throws(()=>parseMcmvRules(value));
});
test('MCMV: rejeita faixas e subfaixas com lacunas, sobreposições, inversões ou vínculos incoerentes', () => {
  for (const mutate of [d=>d.bands.pop(),d=>d.bands[1].minIncomeInCents++,d=>d.bands[1].minIncomeInCents--,
    d=>d.bands[1].id=1,d=>d.bands[0].propertyLimit.minInCents=d.bands[0].propertyLimit.maxInCents+1,
    d=>d.bands[2].propertyLimit.minInCents--,d=>d.interestTiers[1].minIncomeInCents++,d=>d.interestTiers[1].minIncomeInCents--,
    d=>d.interestTiers[1].bandId=2,d=>d.interestTiers[2].maxIncomeInCents=320001,d=>d.interestTiers.pop(),
    d=>delete d.interestTiers[0].annualNominalRateBps.otherRegionsNonHolder]) assert.throws(()=>parseMcmvRules(edit(mutate)));
});
test('MCMV: vigência local e revisão não são confundidas com validade legal; regras antigas não classificam', () => {
  assert.equal(mcmvRulesStatus(rules,'2026-12-12'),'notYetEffective');
  assert.equal(mcmvRulesStatus(rules,day),'current');
  assert.equal(mcmvRulesStatus(rules,'2027-03-13'),'current');
  assert.equal(mcmvRulesStatus(rules,'2027-03-14'),'reviewRequired');
  assert.deepEqual(classifyMcmvIncome(rules,300000,'2027-03-14'),{status:'rulesUnavailable'});
  assert.equal(mcmvInterestRange(rules,300000,'2026-12-12','north','holder'),null);
  for (const mutate of [d=>d.reviewedAt='2026-02-30',d=>d.validFrom='2026-12-12',d=>d.reviewBy='2026-12-12',d=>d.reviewBy='2028-01-01']) assert.throws(()=>parseMcmvRules(edit(mutate)));
  assert.equal(mcmvRulesStatus(rules,'2026-13-01'),'reviewRequired');
});
test('MCMV: cópias independentes e novas revisões de parâmetros aceitas sem alterar fórmulas', () => {
  const local = loadBundledMcmvRules();
  local.bands[0].propertyLimit.maxInCents = 1;
  assert.equal(loadBundledMcmvRules().bands[0].propertyLimit.maxInCents,27500000);
  const matched = match(300000);
  matched.band.propertyLimit.maxInCents = 1;
  assert.equal(match(300000).band.propertyLimit.maxInCents,27500000);
  const newer = parseMcmvRules(edit(d=>{d.revision=2; d.bands[3].maxIncomeInCents=1400000; d.interestTiers[7].maxIncomeInCents=1400000;}));
  assert.equal(classifyMcmvIncome(newer,1400000,day).band.id,4);
  assert.equal(match(1400000).status,'aboveLimit');
});

test('MCMV revisão: relógio fora do intervalo do esquema não libera enquadramento nem lança exceção', () => {
  for (const reference of ['1970-01-01','1999-12-31','2100-01-01','2026-02-30','invalid','']) {
    assert.notEqual(mcmvRulesStatus(rules,reference),'current');
    assert.equal(classifyMcmvIncome(rules,300000,reference).status,'rulesUnavailable');
  }
  assert.equal(mcmvRulesStatus(rules,'1970-01-01'),'notYetEffective');
  assert.equal(mcmvRulesStatus(rules,'2100-01-01'),'reviewRequired');
  assert.throws(()=>parseMcmvRules(edit(d=>d.reviewedAt='1970-01-01')));
});
