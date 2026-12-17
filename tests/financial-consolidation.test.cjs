const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildConsolidatedMovements } = require('../src/domain/services/financialConsolidation');
const { buildFinancialDashboard } = require('../src/domain/services/financialDashboard');
const { buildFinancialAnalytics } = require('../src/domain/services/financialAnalytics');
const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const { buildHousingHealth } = require('../src/domain/services/housingHealth');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { transactionListSummary, transactionDisplayStatus } = require('../src/presentation/models/transactionList');
const { dashboardExpenseView } = require('../src/presentation/models/dashboardExpenses');
const { duplicateEntryDraft, dueDestination } = require('../src/presentation/models/dailyExperience');
const today = '2026-12-16', now = `${today}T12:00:00.000Z`, seed = createInitialSnapshot();
const period = {start:'2026-12-01',end:'2026-12-31'};
const bank = {...seed.accounts[0], id:'bank', type:'checking', initialBalanceDate:'2026-12-01', initialBalanceInCents:54115};
const card = {id:'card',name:'Cartão A',controlMode:'invoice',limitInCents:1000000,closingDay:11,dueDay:20,isActive:true,createdAt:now,updatedAt:now};
const invoice = {id:'invoice',cardId:card.id,categoryId:'category-other',description:'Fatura 2026-12',amountInCents:243379,purchaseDate:'2026-12-11',installments:1,consolidatedInvoice:{closingDate:'2026-12-11',dueDate:'2026-12-20'},createdAt:now,updatedAt:now};
const t=(id,type,amountInCents,date,status='pending',accountId='bank',extra={})=>({id,type,amountInCents,date,status,accountId,description:id,categoryId:'category-other',createdAt:now,updatedAt:now,...extra});
const pay = (id,amount,date=today)=>({id,cardId:card.id,dueDate:'2026-12-20',accountId:'bank',amountInCents:amount,paymentDate:date,createdAt:now});
const debt = (id,extra={})=>({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:90000,balanceDate:'2026-12-01',nextDueDate:'2026-12-20',remainingInstallments:3,installmentAmountInCents:30000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const data=extra=>({...seed,accounts:[bank],transactions:[],creditCards:[card],creditCardPurchases:[invoice],creditCardPayments:[],debts:[],incomeRecords:[],...extra});
const dashboard=(d,p=period)=>buildFinancialDashboard(d,p,today);
const analytics=(d,p=period)=>buildFinancialAnalytics(d,{endCycleStart:p.start,cycles:1,asOf:today,scope:'bank'});
const statement=(d,p=period)=>buildFinancialStatement(d,{...p,asOf:today,financialMonthStartDay:1,projectionCycles:3});
const table=(s,id)=>s.tables.find(t=>t.id===id).rows;
const metric=(s,id,label)=>table(s,id).find(r=>r[0]===label)[1];
const inCycle=(m,p=period)=>m.filter(t=>t.date>=p.start&&t.date<=p.end);

test('UX10M18: fatura pendente integra todos os totais do exemplo de regressão, sem alterar saldo efetivo ou registros persistidos',()=>{
  const d=data({transactions:[t('receita','income',330992,'2026-12-30'),t('despesa','expense',276953,'2026-12-20')]});
  const before=JSON.stringify(d), home=dashboard(d), a=analytics(d), s=statement(d), c=buildConsolidatedMovements(d,today), h=buildHousingHealth(d,today,1);
  assert.equal(home.position.bankBalanceInCents,54115);assert.equal(home.projectedBank,-135225);
  assert.equal(home.bank.pendingIncome,330992);assert.equal(home.bank.pendingExpenses,520332);assert.equal(home.bank.expenses,520332);assert.equal(home.bank.result,-189340);
  assert.equal(home.upcomingItems.filter(i=>i.kind==='card').length,1);
  assert.equal(a.total.expenses,home.bank.expenses);assert.equal(a.rows[0].projectedBalance,home.projectedBank);
  assert.equal(dashboardExpenseView(d.categories,a.paidCategoryDetails,a.pendingCategoryDetails,'forecast',false,'all','all').chart.total,520332);
  assert.equal(dashboardExpenseView(d.categories,a.paidCategoryDetails,a.pendingCategoryDetails,'realized',false,'all','all').chart.total,0);
  assert.deepEqual(transactionListSummary(inCycle(c.movements)),{income:330992,expense:520332});
  assert.equal(c.cash.length,2);assert.equal(c.pending.length,1);assert.equal(c.pending[0].accountId,'bank');assert.equal(c.pending[0].commitment.accountSource,'primary');assert.equal(c.pending[0].status,'pending');
  assert.equal(duplicateEntryDraft(c.pending[0]),null);assert.deepEqual(dueDestination(c.pending[0].commitment.key),{module:'cards',cardId:'card',dueDate:'2026-12-20'});
  assert.equal(metric(s,'flow-summary','Despesas bancárias previstas / data futura'),520332);assert.equal(metric(s,'flow-summary','Resultado bancário (efetivado + previsto)'),-189340);
  assert.equal(metric(s,'position-summary','Saldo bancário previsto no fim do período'),-135225);
  assert.equal(table(s,'movements').find(r=>r[6]==='Fatura em aberto')[7],243379);assert.equal(table(s,'planning')[0][7],-135225);
  assert.equal(h.expense,520332);assert.equal(h.remaining,-189340);assert.equal(JSON.stringify(d),before);
});

test('UX10M18: pagamento parcial, total e estorno preservam total do ciclo e debitam o caixa uma única vez',()=>{
  for(const [payments,paid,remaining] of [[[],0,243379],[[pay('p',100000)],100000,143379],[[pay('p',100000),pay('last',143379)],243379,0],[[pay('last',143379)],143379,100000]]){
    const d=data({creditCardPayments:payments}), c=buildConsolidatedMovements(d,today), h=dashboard(d), a=analytics(d);
    assert.equal(h.position.bankBalanceInCents,54115-paid);assert.equal(h.projectedBank,54115-243379);
    assert.equal(h.bank.paidExpenses,paid);assert.equal(h.bank.pendingExpenses,remaining);assert.equal(h.bank.expenses,243379);
    assert.equal(c.pending.length,remaining?1:0);assert.equal(c.cash.length,payments.length);assert.equal(h.upcoming.card,remaining);
    assert.equal(a.total.paidExpenses,paid);assert.equal(a.total.pendingExpenses,remaining);
    assert.equal(transactionListSummary(c.movements).expense,243379);
  }
});

test('UX10M18: compras parceladas viram compromissos por fatura e vencimento; cartão inativo mantém dívida',()=>{
  const detailed={...card,controlMode:'purchase',isActive:false};
  const p={...invoice,consolidatedInvoice:undefined,description:'Compra',purchaseDate:'2026-12-01',installments:3,amountInCents:90001};
  const d=data({creditCards:[detailed],creditCardPurchases:[p]});
  const c=buildConsolidatedMovements(d,today);assert.deepEqual(c.pending.map(t=>t.date),['2026-12-20','2027-01-20','2027-02-20']);
  assert.equal(c.pending.reduce((n,t)=>n+t.amountInCents,0),90001);assert.equal(dashboard(d).bank.expenses,30001);assert.equal(dashboard(d).cardAvailable,0);
  const jan={start:'2027-01-01',end:'2027-01-31'};assert.equal(dashboard(d,jan).bank.expenses,30000);assert.equal(dashboard(d,jan).projectedBank,54115-60001);
  assert.equal(analytics(d,jan).total.expenses,30000);
  const filtered=buildFinancialAnalytics(d,{endCycleStart:period.start,cycles:1,asOf:today,scope:'account',accountId:'bank'});
  assert.equal(filtered.total.expenses,0);assert.equal(filtered.rows[0].projectedBalance,54115);
});

test('UX10M18: parcelas diretas, desconto em folha, pagamentos informativos, dívidas sem cronograma e propostas não duplicam o caixa',()=>{
  const direct=debt('direct',{archived:true,payments:[{id:'paid',installment:1,paymentDate:today,amountInCents:10000,principalReductionInCents:10000,mode:'bank',accountId:'bank',createdAt:now}]});
  const payroll=debt('payroll',{kind:'payroll',isPayrollDeducted:true});
  const informational=debt('record',{payments:[{id:'recorded',installment:1,paymentDate:today,amountInCents:30000,principalReductionInCents:30000,mode:'recordOnly',createdAt:now}]});
  const open=debt('unscheduled',{nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined,payoffOffer:{amountInCents:10000,balanceInCents:90000,recordedOn:today,source:'serasa'}});
  const d=data({creditCardPurchases:[],debts:[direct,payroll,informational,open]});const h=dashboard(d), c=buildConsolidatedMovements(d,today);
  assert.equal(h.position.bankBalanceInCents,44115);assert.equal(h.projectedBank,24115);assert.equal(h.bank.expenses,30000);assert.equal(h.bank.pendingExpenses,20000);
  assert.equal(h.upcoming.payroll,30000);assert.equal(h.upcoming.debt,20000);assert.equal(h.unscheduledDebts,1);
  assert.equal(inCycle(c.pending).length,1);assert.equal(c.cash.length,1);assert.equal(c.pending[0].commitment.kind,'debt');
  assert.deepEqual(dueDestination(c.pending[0].commitment.key),{module:'debts',debtId:'direct',installment:1});
  assert.equal(buildHousingHealth(d,today,1).expense,30000);
});

test('UX10M18: atrasos preservam data original e entram no saldo previsto; faturas futuras fora do ciclo não antecipam saídas',()=>{
  const late={...invoice,id:'late',amountInCents:10000,purchaseDate:'2026-11-11',consolidatedInvoice:{closingDate:'2026-11-11',dueDate:'2026-11-20'}};
  const future={...invoice,id:'future',amountInCents:20000,purchaseDate:'2027-01-11',consolidatedInvoice:{closingDate:'2027-01-11',dueDate:'2027-01-20'}};
  const d=data({creditCardPurchases:[late,future],transactions:[t('old','expense',5000,'2026-11-30')]});const h=dashboard(d), c=buildConsolidatedMovements(d,today), a=analytics(d), s=statement(d);
  assert.equal(h.bank.expenses,0);assert.equal(h.projectedBank,39115);assert.equal(a.rows[0].projectedBalance,39115);assert.equal(h.overdue.card,10000);
  assert.equal(transactionDisplayStatus(c.pending[0],today).label,'Em atraso');assert.equal(c.pending[0].date,'2026-11-20');
  assert.equal(table(s,'pending-outside-period').filter(r=>r[6]==='Fatura em aberto').length,2);assert.equal(table(s,'planning')[0][6],0);assert.equal(table(s,'planning')[0][7],39115);
  const jan={start:'2027-01-01',end:'2027-01-31'};assert.equal(dashboard(d,jan).projectedBank,19115);assert.equal(dashboard(d,jan).bank.expenses,20000);
});

test('UX10M18: compromissos não dependem de uma conta ativa; benefícios e transferências não são recursos bancários',()=>{
  const benefit={...bank,id:'benefit',type:'benefit',initialBalanceInCents:100000};const d=data({accounts:[benefit],transactions:[t('benefit','income',50000,today,'paid','benefit')]});
  const h=dashboard(d), c=buildConsolidatedMovements(d,today);
  assert.equal(h.position.bankBalanceInCents,0);assert.equal(h.projectedBank,-243379);assert.equal(h.bank.income,0);assert.equal(h.bank.expenses,243379);assert.equal(h.benefit.income,50000);
  assert.equal(c.pending[0].accountId,'');assert.equal(analytics(d).total.expenses,243379);
});
