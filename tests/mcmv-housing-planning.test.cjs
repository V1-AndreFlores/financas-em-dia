const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { buildHousingProjection, housingEntryProgress } = require('../src/domain/services/housingProjection');
const { buildHousingReport } = require('../src/domain/services/housingReport');
const { renderHousingPdf } = require('../src/infrastructure/reports/housingPdf');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { simulateMcmvMortgage, buildMortgageSchedule } = require('../src/domain/services/mcmvMortgage');
const { housingFinancialSource, sameHousingSource } = require('../src/presentation/models/housingFinancialSource');
const asOf = '2026-12-13', now = '2026-12-13T12:00:00Z', rules = loadBundledMcmvRules();
const seed = createInitialSnapshot();
const bank = {...seed.accounts[0], id:'bank', type:'checking', initialBalanceInCents:9000000, initialBalanceDate:'2026-01-01'};
const benefit = {...bank,id:'benefit',type:'benefit'};
const t = (id,amountInCents,date,extra={}) => ({id,type:'expense',amountInCents,date,status:'pending',accountId:'bank',categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
const debt = (id,extra={}) => ({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:100000,balanceDate:'2026-11-01',nextDueDate:'2026-12-10',remainingInstallments:3,installmentAmountInCents:40000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const card = {id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase = {id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:90000,purchaseDate:'2026-11-10',installments:3,createdAt:now,updatedAt:now};
const payment = {id:'payment',cardId:'card',dueDate:'2026-12-15',accountId:'bank',amountInCents:10000,paymentDate:'2026-12-10',createdAt:now};
const goal = {id:'private-goal-id',name:'Nome privado da meta',kind:'home',startDate:'2026-10-01',deadline:null,targetInCents:9000000,monthlyInCents:100000,contributions:[{id:'private-deposit-id',date:'2026-11-10',kind:'deposit',amountInCents:6800000},{id:'private-withdrawal-id',date:'2026-12-01',kind:'withdrawal',amountInCents:100000}]};
const data = (extra={}) => ({accounts:[bank,benefit],categories:seed.categories,transactions:[],incomeRecords:[],...extra});
const input = { referenceDate:asOf,grossIncomeInCents:800000,region:'south',fgtsStatus:'holder',propertyKind:'new',propertyValueInCents:25000000,cashDownPaymentInCents:7000000,fgtsInCents:0,subsidyInCents:0,municipalLimitInCents:null,termMonths:420,system:'sac',monthlyChargesInCents:10000,acquisitionCostsInCents:300000,sustainablePaymentInCents:150000 };
const options = {cycles:3,financialMonthStartDay:1,netIncomeInCents:650000,manualExpenseFloorInCents:350000,additionalExpensesInCents:20000,safetyMarginInCents:50000,goalId:null};
const project = (extra={},changes={},scenario=input) => buildHousingProjection(data(extra),rules,scenario,{...options,...changes});
function extractHex(pdf) { return [...pdf.matchAll(/<([0-9a-f]*)> Tj/g)].map(m=>new TextDecoder('windows-1252').decode(Buffer.from(m[1],'hex'))).join('\n'); }

test('MCMV projeção: próximos ciclos completos, 3/6/12 meses, ciclo personalizado e regras da data-base',()=>{
  const p = project(); assert.deepEqual(p.rows.map(r=>[r.start,r.end]),[['2027-01-01','2027-01-31'],['2027-02-01','2027-02-28'],['2027-03-01','2027-03-31']]);
  assert.equal(project({}, {cycles:6}).rows.length,6);
  const year = project({}, {cycles:12, financialMonthStartDay:15});
  assert.equal(year.rows[0].start,'2026-12-15'); assert.equal(year.rows[11].end,'2027-12-14');
  assert.equal(year.rulesRevision,rules.revision); assert.ok(year.rows.every(r=>r.cap===230000));
});
test('MCMV projeção: despesas manuais usam piso, excluem benefícios e transferências e não repetem pendências anteriores',()=>{
  const p=project({transactions:[t('old',10000,'2026-11-20'),t('current',30000,'2026-12-25'),t('paid',40000,'2026-12-01',{status:'paid'}),t('jan',400000,'2027-01-03'),t('feb',100000,'2027-02-03'),t('benefit',900000,'2027-01-04',{accountId:'benefit'}),t('transfer',800000,'2027-01-03',{transferId:'transfer'}),t('income',10000000,'2027-01-03',{type:'income'})]});
  assert.equal(p.priorManual,40000); assert.deepEqual(p.rows.map(r=>r.manualExpenses),[400000,350000,350000]);
  assert.deepEqual(p.rows.map(r=>r.cap),[180000,230000,230000]);
});
test('MCMV projeção: faturas e parcelas conhecidas encerram no prazo, consignado não aumenta renda líquida',()=>{
  const p=project({creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[payment],debts:[debt('direct'),debt('payroll',{isPayrollDeducted:true,kind:'payroll'})]});
  assert.equal(p.priorDirect,60000); assert.deepEqual(p.rows.map(r=>r.card),[30000,30000,0]);
  assert.deepEqual(p.rows.map(r=>r.directDebt),[40000,40000,0]); assert.deepEqual(p.rows.map(r=>r.payroll),[40000,40000,0]);
  assert.deepEqual(p.rows.map(r=>r.cap),[160000,160000,230000]);
  assert.ok(p.rows[2].sac.principal>p.rows[0].sac.principal);
});
test('MCMV projeção: encerramento contratual, dívida sem cronograma e pagamentos antecipados respeitam data-base',()=>{
  const paid = debt('paid',{payments:[{id:'p',installment:2,amountInCents:30000,advanceDiscountInCents:10000,principalReductionInCents:30000,paymentDate:'2026-12-12',mode:'recordOnly',createdAt:now}]});
  const closed = debt('closed',{settlement:{date:'2026-12-10',kind:'payoff',amountInCents:100000,principalReductionInCents:100000,mode:'recordOnly'}});
  const unscheduled = debt('unscheduled',{nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined});
  const p=project({debts:[paid,closed,unscheduled]});
  assert.deepEqual(p.rows.map(r=>r.directDebt),[0,40000,0]); assert.equal(p.unscheduledDebts,1);
});
test('MCMV projeção: recorrências futuras em memória respeitam exclusões e base permanece imutável',()=>{
  const series=createOpenEndedRecurringTransactions({description:'Aluguel',type:'expense',amountInCents:200000,date:'2026-01-05',accountId:'bank',categoryId:'category-other',status:'pending'},'monthly');
  const first={...series[0],status:'paid',recurring:{...series[0].recurring,excludedOccurrences:[13]}};
  const snapshot=data({transactions:[first]}); const before=JSON.stringify(snapshot);
  const p=buildHousingProjection(snapshot,rules,input,{...options,manualExpenseFloorInCents:0});
  assert.deepEqual(p.rows.map(r=>r.scheduled),[0,200000,200000]); assert.equal(JSON.stringify(snapshot),before);
});
test('MCMV projeção: meta selecionada não altera caixa, aporte limitado à sobra e ao alvo de entrada mais custos',()=>{
  const p=project({goals:[goal]},{goalId:goal.id,manualExpenseFloorInCents:540000});
  assert.equal(p.entry.accumulated,6700000); assert.equal(p.entry.remaining,600000);
  assert.deepEqual(p.rows.map(r=>r.contribution),[40000,40000,40000]); assert.equal(p.goalRemaining,480000); assert.equal(p.goalTargetDate,null);
  assert.deepEqual(p.rows.map(r=>r.goalBalance),[6740000,6780000,6820000]);
  const near={...goal,contributions:[{id:'near',kind:'deposit',date:'2026-11-10',amountInCents:7250000}]};
  const reached=project({goals:[near]},{goalId:near.id}); assert.deepEqual(reached.rows.map(r=>r.contribution),[50000,0,0]); assert.equal(reached.goalTargetDate,'2027-01-31');
  assert.throws(()=>housingEntryProgress(data({goals:[{...goal,kind:'vehicle'}]}),asOf,goal.id,1000));
  assert.equal(project({goals:[goal]}).entry,null);
});
test('MCMV projeção: limite bruto, capacidade zero e cotas conservadoras do imóvel',()=>{
  const p=project({}, {netIncomeInCents:800000,manualExpenseFloorInCents:0,additionalExpensesInCents:0,safetyMarginInCents:0}); assert.equal(p.rows[0].cap,240000); assert.equal(p.ltvUnknown,true);
  const row=p.rows[0]; const sac=simulateMcmvMortgage(rules,input); const {system,termMonths,monthlyChargesInCents,annualNominalRateBps}=sac.schedule;
  assert.ok(buildMortgageSchedule({system,termMonths,monthlyChargesInCents,annualNominalRateBps,principalInCents:row.sac.principal}).peakPaymentInCents<=row.cap);
  const zero=project({}, {netIncomeInCents:0}); assert.equal(zero.rows[0].sac.principal,0); assert.equal(zero.rows[0].price.principal,0);
  const cm=project({}, {netIncomeInCents:1000000,manualExpenseFloorInCents:0}, {...input,grossIncomeInCents:1100000,propertyKind:'used',cashDownPaymentInCents:4000000});
  assert.equal(cm.ltvUnknown,false); assert.ok(cm.rows.every(r=>r.sac.property<=10000000&&r.price.property<=10000000));
});
test('MCMV projeção: rejeita opções inválidas, meta ausente e regras fora da revisão',()=>{
  for(const changes of [{cycles:4},{financialMonthStartDay:29},{netIncomeInCents:900000},{manualExpenseFloorInCents:-1},{additionalExpensesInCents:0.5},{goalId:'missing'}]) assert.throws(()=>project({},changes));
  assert.throws(()=>project({}, {}, {...input,referenceDate:'2027-03-14'}));
});
test('MCMV PDF: relatório isolado, seleção explícita de projeção, sem dados individuais e sem mutação',()=>{
  const snapshot=data({goals:[goal],transactions:[t('private-transaction',100000,'2027-01-01')]});
  const p=buildHousingProjection(snapshot,rules,input,{...options,goalId:goal.id}); const before=JSON.stringify([input,rules,p,snapshot]);
  const basic=buildHousingReport(rules,input,null); const full=buildHousingReport(rules,input,p);
  assert.ok(!basic.tables.some(t=>t.id==='housing-projection'||t.id==='housing-entry')); assert.ok(full.tables.some(t=>t.id==='housing-projection'));
  const pdf=renderHousingPdf(full), txt=extractHex(pdf), basicText=extractHex(renderHousingPdf(basic));
  assert.match(pdf,/^%PDF-1\.4\n/); assert.match(pdf,/%%EOF\n$/); assert.ok(!/[^\x00-\x7f]/.test(pdf));
  const xref=Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);assert.ok(pdf.slice(xref).startsWith('xref\n'));
  assert.ok(txt.includes('Simulação habitacional independente')); assert.ok(txt.includes('R$ 180.000,00')); assert.ok(txt.includes('31/03/2027'));
  assert.ok(!basicText.includes('Capacidade e poder de compra por ciclo'));
  for(const privateValue of [goal.name,goal.id,'private-deposit-id','private-transaction']) { assert.ok(!txt.includes(privateValue)); assert.ok(!JSON.stringify(full).includes(privateValue)); }
  assert.equal(JSON.stringify([input,rules,p,snapshot]),before); assert.throws(()=>buildHousingReport(rules,{...input,termMonths:360},p));
  assert.throws(()=>buildHousingReport({...rules,revision:2},input,p));
  if(process.env.HOUSING_PDF_SAMPLE) fs.writeFileSync(process.env.HOUSING_PDF_SAMPLE,pdf);
});
test('MCMV planejamento: comparação de referências invalida prévia após edição, restauração e mudança de ciclo',()=>{
  const items=()=>({items:[]}); const s={accounts:items(),categories:items(),transactions:items(),creditCards:items(),creditCardPurchases:items(),creditCardPayments:items(),debts:items(),income:items(),goals:items(),settings:{financialMonthStartDay:1,appLockMode:'none'},app:{isHydrated:true}};
  const a=housingFinancialSource(s); assert.ok(sameHousingSource(a,housingFinancialSource({...s}))); assert.ok(!sameHousingSource(a,housingFinancialSource({...s,goals:items()}))); assert.ok(!sameHousingSource(a,housingFinancialSource({...s,settings:{...s.settings,financialMonthStartDay:15}}))); assert.ok(!sameHousingSource(a,housingFinancialSource({...s,app:{isHydrated:false}})));
});

test('MCMV revisão: confirmação das premissas é invalidada por registros, cenário ou revisão diferentes',()=>{
  const {housingPremisesConfirmed}=require('../src/presentation/models/housingFinancialSource');
  const items=()=>({items:[]});const s={accounts:items(),categories:items(),transactions:items(),creditCards:items(),creditCardPurchases:items(),creditCardPayments:items(),debts:items(),income:items(),goals:items(),settings:{financialMonthStartDay:1,appLockMode:'none'},app:{isHydrated:true}};
  const source=housingFinancialSource(s), scenarioKey=JSON.stringify(input), confirmation={source,scenarioKey,revision:rules.revision};
  assert.ok(housingPremisesConfirmed(confirmation,housingFinancialSource({...s}),scenarioKey,rules.revision));
  assert.ok(!housingPremisesConfirmed(null,source,scenarioKey,rules.revision));
  assert.ok(!housingPremisesConfirmed(confirmation,housingFinancialSource({...s,transactions:items()}),scenarioKey,rules.revision));
  assert.ok(!housingPremisesConfirmed(confirmation,source,JSON.stringify({...input,termMonths:360}),rules.revision));
  assert.ok(!housingPremisesConfirmed(confirmation,source,scenarioKey,rules.revision+1));
});
