const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildFinancialDashboard } = require('../src/domain/services/financialDashboard');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { getFinancialPeriod, getFinancialPeriodReferenceDate } = require('../src/shared/utils/financialPeriod');
const { getCreditCardInvoiceDates } = require('../src/domain/services/creditCardManagement');
const now = '2026-12-13T12:00:00Z', today = '2026-12-13';
const seed = createInitialSnapshot();
const bank = {...seed.accounts[0], id:'bank', type:'checking', initialBalanceInCents:100000, initialBalanceDate:'2026-01-01', overdraftLimitInCents:100000};
const bank2 = {...bank, id:'bank2', initialBalanceInCents:0, isActive:false};
const benefit = {...bank, id:'benefit', type:'benefit', initialBalanceInCents:30000};
const t = (id,type,amountInCents,date,status='pending',accountId='bank',extra={}) => ({id,type,amountInCents,date,status,accountId,categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
const data = extra => ({accounts:[bank,bank2,benefit],categories:seed.categories,transactions:[],...extra});
const dashboard = (extra, period={start:'2026-12-01',end:'2026-12-31'}) => buildFinancialDashboard(data(extra),period,today);
const debt = (id,extra={}) => ({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:50000,balanceDate:'2026-10-01',nextDueDate:'2026-11-20',remainingInstallments:4,installmentAmountInCents:20000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase={id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:30000,purchaseDate:'2026-11-01',installments:3,createdAt:now,updatedAt:now};
const receipt=(id,amountInCents,date,status,accountId='bank',kind='salary')=>({id,kind,description:id,amountInCents,date,status,accountId});
const salary={id:'salary',source:'Empresa',month:'2026-12',grossInCents:100000,deductions:{inss:10000,irrf:5000,payroll:20000,other:0},receipts:[receipt('net',65000,'2026-12-30','pending'),receipt('benefit',10000,'2026-12-15','pending','benefit','benefit')],createdAt:now,updatedAt:now};

test('dashboard: posição atual independente do ciclo; data futura não é receita efetivada hoje',()=>{
  const input={transactions:[t('paid','income',20000,'2026-12-05','paid'),t('future','income',10000,'2026-12-20','paid'),t('old','expense',3000,'2026-11-20'),t('jan','expense',4000,'2027-01-10')]};
  const d=dashboard(input), next=dashboard(input,{start:'2027-01-01',end:'2027-01-31'});
  assert.equal(d.position.bankBalanceInCents,120000); assert.deepEqual(next.position,d.position);
  assert.equal(d.bank.paidIncome,20000); assert.equal(d.bank.pendingIncome,10000);
  assert.equal(d.projectedBank,127000); assert.equal(next.projectedBank,123000);
  assert.equal(next.bank.expenses,4000); assert.equal(next.overdue.bank,3000);
});
test('dashboard: benefícios, contas inativas, limite e transferências não confundem resultado bancário',()=>{
  const d=dashboard({transactions:[t('b','income',5000,'2026-12-10','paid','benefit'),t('out','expense',10000,'2026-12-10','paid','bank',{transferId:'x'}),t('in','income',10000,'2026-12-10','paid','bank2',{transferId:'x'}),t('expense','expense',95000,'2026-12-11','paid')]});
  assert.equal(d.bank.expenses,95000); assert.equal(d.bank.income,0); assert.equal(d.bank.ratio,null);
  assert.equal(d.position.bankBalanceInCents,5000); assert.equal(d.position.availableOwnFundsInCents,0);
  assert.equal(d.position.overdraftUsedInCents,5000); assert.equal(d.position.benefitBalanceInCents,35000); assert.equal(d.benefit.paidIncome,5000);
});
test('dashboard: pagamento parcial de fatura é saída única, saldo devedor separado e cartão inativo não disponibiliza crédito',()=>{
  const payment={id:'pay',cardId:card.id,dueDate:getCreditCardInvoiceDates(card,purchase.purchaseDate).dueDate,accountId:'bank',amountInCents:4000,paymentDate:'2026-11-10',createdAt:now};
  const d=dashboard({creditCards:[card,{...card,id:'inactive',isActive:false}],creditCardPurchases:[purchase,{...purchase,id:'future',purchaseDate:'2026-12-20'}],creditCardPayments:[payment]});
  assert.equal(d.position.bankBalanceInCents,96000); assert.equal(d.projectedBank,80000); assert.equal(d.bank.pendingExpenses,10000);
  assert.equal(d.cardUsed,26000); assert.equal(d.cardAvailable,74000); assert.equal(d.cardLimits[1].available,0);
  assert.equal(d.overdue.card,6000); assert.equal(d.upcoming.card,10000); assert.equal(d.commitments.card,16000);
});
test('dashboard: vencimentos de hoje e próximos 30 dias, vencidos anteriores, resumo completo e lista limitada',()=>{
  const tx=[...Array.from({length:7},(_,i)=>t('old'+i,'expense',100,'2026-11-01')),t('today','expense',200,today),t('edge','expense',300,'2027-01-12'),t('outside','expense',400,'2027-01-13'),t('benefit','expense',500,'2026-12-10','pending','benefit'),t('paid','expense',600,'2026-12-10','paid'),t('transfer','expense',700,'2026-12-10','pending','bank',{transferId:'x'})];
  const d=dashboard({transactions:tx}); assert.equal(d.overdue.count,8); assert.equal(d.overdueItems.length,5); assert.equal(d.overdue.bank,700); assert.equal(d.overdue.benefit,500);
  assert.equal(d.upcoming.count,2); assert.equal(d.upcoming.bank,500); assert.deepEqual(d.upcomingItems.map(x=>x.date),[today,'2027-01-12']);
});
test('dashboard: dívidas renegociadas, sem cronograma, consignados e receitas já contabilizadas',()=>{
  const old=debt('old',{settlement:{id:'s',kind:'renegotiation',date:'2026-12-10',amountInCents:0,discountInCents:0,chargesInCents:0,balanceAfterInCents:50000,mode:'recordOnly',successorId:'new',createdAt:now}});
  const next=debt('new',{balanceDate:'2026-12-10',nextDueDate:'2027-01-05',isNegativated:true});
  const payroll=debt('payroll',{kind:'payroll',isPayrollDeducted:true});
  const unscheduled=debt('unscheduled',{nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined});
  const d=dashboard({debts:[old,next,payroll,unscheduled],incomeRecords:[salary]});
  assert.equal(d.debtBalance,150000); assert.equal(d.negativeDebtBalance,50000); assert.equal(d.unscheduledDebts,1);
  assert.equal(d.overdue.payroll,20000); assert.equal(d.upcoming.payroll,20000); assert.equal(d.upcoming.debt,20000);
  assert.equal(d.bank.income,65000); assert.equal(d.benefit.income,10000); assert.equal(d.projectedBank,165000);
  const only=dashboard({incomeRecords:[{...salary,receipts:salary.receipts.map(r=>({...r,status:'recordOnly'}))}]}); assert.equal(only.bank.income,0);
});
test('dashboard: projeção deficitária, abertura futura, dados imutáveis e validação de período',()=>{
  const input=data({accounts:[bank,{...bank,id:'future',initialBalanceDate:'2027-01-01'}],transactions:[t('rent','expense',150000,'2026-12-20')]});
  const before=JSON.stringify(input), d=buildFinancialDashboard(input,{start:'2026-12-01',end:'2026-12-31'},today);
  assert.equal(d.projectedBank,-50000); assert.equal(d.position.unknownAccountCount,1); assert.equal(d.unknownEndAccounts,1); assert.equal(JSON.stringify(input),before);
  assert.throws(()=>buildFinancialDashboard(input,{start:'2026-12-31',end:'2026-12-01'},today));
});
test('dashboard: seletor preserva ciclo atual personalizado e navega meses curtos e virada de ano',()=>{
  const cycle=(offset,date)=>getFinancialPeriod(getFinancialPeriodReferenceDate(offset,date),20);
  assert.equal(cycle(0,new Date(2026,11,25)).start,'2026-12-20');
  assert.equal(cycle(1,new Date(2026,11,25)).start,'2027-01-20');
  assert.equal(cycle(-1,new Date(2026,11,13)).start,'2026-10-20');
  assert.equal(cycle(1,new Date(2027,0,31)).start,'2027-02-20');
});
