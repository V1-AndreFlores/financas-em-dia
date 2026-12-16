const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildFinancialAnalytics } = require('../src/domain/services/financialAnalytics');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { getCreditCardInvoiceDates } = require('../src/domain/services/creditCardManagement');
const now = '2026-12-13T12:00:00Z', today = '2026-12-13';
const seed = createInitialSnapshot();
const bank = {...seed.accounts[0], id:'bank', type:'checking', initialBalanceInCents:100000, initialBalanceDate:'2026-01-01', overdraftLimitInCents:100000};
const bank2 = {...bank, id:'bank2', initialBalanceInCents:0, isActive:false};
const benefit = {...bank, id:'benefit', type:'benefit', initialBalanceInCents:30000};
const t = (id,type,amountInCents,date,status='pending',accountId='bank',extra={}) => ({id,type,amountInCents,date,status,accountId,categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
const data = extra => ({accounts:[bank,bank2,benefit],categories:seed.categories,transactions:[],...extra});
const analytics = (extra, filter={}) => buildFinancialAnalytics(data(extra),{endCycleStart:'2026-12-01',cycles:1,asOf:today,scope:'bank',...filter});
const debt = (id,extra={}) => ({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:50000,balanceDate:'2026-10-01',nextDueDate:'2026-11-20',remainingInstallments:4,installmentAmountInCents:20000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase={id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:30000,purchaseDate:'2026-11-01',installments:3,createdAt:now,updatedAt:now};
const receipt=(id,amountInCents,date,status,accountId='bank',kind='salary')=>({id,kind,description:id,amountInCents,date,status,accountId});
const salary={id:'salary',source:'Empresa',month:'2026-12',grossInCents:100000,deductions:{inss:10000,irrf:5000,payroll:20000,other:0},receipts:[receipt('net',65000,'2026-12-30','pending'),receipt('benefit',10000,'2026-12-15','pending','benefit','benefit')],createdAt:now,updatedAt:now};

test('indicadores: ciclos personalizados, virada anual e comparação de 12 ciclos sem sobreposição', () => {
  const r=analytics({transactions:[t('previous','income',1000,'2025-12-19','paid'),t('first','income',2000,'2025-12-20','paid'),t('last','expense',3000,'2026-12-19')]},{endCycleStart:'2026-11-20',cycles:12});
  assert.equal(r.first,'2025-12-20'); assert.equal(r.end,'2026-12-19'); assert.equal(r.previousStart,'2024-12-20'); assert.equal(r.previousEnd,'2025-12-19');
  assert.equal(r.rows.length,12); assert.equal(r.total.paidIncome,2000); assert.equal(r.comparison.paidIncome,1000); assert.equal(r.paidResultDifference,1000); assert.equal(r.rows.at(-1).pendingExpenses,3000);
});
test('indicadores: efetivados, previstos, resultado, percentuais e categorias em centavos', () => {
  const r=analytics({transactions:[t('a','income',10000,'2026-12-01','paid'),t('b','income',1000,'2026-12-20','paid'),t('c','expense',3000,'2026-12-03','paid'),t('d','expense',1000,'2026-12-02','paid','bank',{categoryId:'category-food'}),t('e','expense',500,'2026-12-21')]});
  assert.equal(r.total.paidIncome,10000); assert.equal(r.total.pendingIncome,1000); assert.equal(r.total.paidExpenses,4000); assert.equal(r.total.pendingExpenses,500); assert.equal(r.total.paidResult,6000); assert.equal(r.total.result,6500); assert.equal(r.total.ratio,4500/11000); assert.equal(r.total.savingsRate,6500/11000); assert.equal(r.paidCategories[0].ratio,.75); assert.equal(r.pendingCategories[0].amount,500);
});
test('indicadores: filtros separam benefícios, conta inativa e categoria sem alterar saldo', () => {
  const extra={transactions:[t('bank','expense',1000,'2026-12-01','paid'),t('other','expense',2000,'2026-12-02','paid','bank2'),t('benefit','expense',3000,'2026-12-03','paid','benefit'),t('othercat','expense',4000,'2026-12-04','paid','bank',{categoryId:'category-food'})]};
  const all=analytics(extra), filtered=analytics(extra,{scope:'account',accountId:'bank',categoryId:'category-other'});
  assert.equal(all.total.expenses,7000); assert.equal(filtered.total.expenses,1000); assert.equal(filtered.rows[0].balance,95000); assert.equal(analytics(extra,{scope:'benefit'}).total.expenses,3000); assert.equal(analytics(extra,{scope:'account',accountId:'bank2'}).total.expenses,2000);
});
test('indicadores: transferências afetam posições individuais sem criar receitas ou despesas', () => {
  const extra={transactions:[t('out','expense',10000,'2026-12-01','paid','bank',{transferId:'x'}),t('in','income',10000,'2026-12-01','paid','bank2',{transferId:'x'})]};
  assert.equal(analytics(extra).rows[0].balance,100000); const r=analytics(extra,{scope:'account',accountId:'bank'}); assert.equal(r.total.expenses,0); assert.equal(r.total.ratio,null); assert.equal(r.rows[0].balance,90000);
});
test('indicadores: compras brutas, antecipação, pagamentos e posição histórica não duplicam caixa', () => {
  const pay={id:'pay',cardId:'card',dueDate:getCreditCardInvoiceDates(card,purchase.purchaseDate).dueDate,accountId:'bank',amountInCents:4000,paymentDate:'2026-11-10',createdAt:now};
  const advanced={...purchase,anticipations:[{id:'a',date:'2026-12-01',installments:[3],discountInCents:1000,createdAt:now}]};
  const r=analytics({creditCards:[card],creditCardPurchases:[advanced],creditCardPayments:[pay]},{cycles:3});
  assert.equal(r.total.paidExpenses,4000); assert.equal(r.total.pendingExpenses,25000); assert.equal(r.total.expenses,29000); assert.equal(r.cardPurchasesTotal,30000); assert.equal(r.cardPurchaseCategories[0].amount,30000); assert.equal(r.rows[0].cardOutstanding,0); assert.equal(r.rows[1].cardOutstanding,26000); assert.equal(r.rows[2].cardOutstanding,25000); assert.equal(r.cardOutstanding,25000); assert.equal(r.cardLimits[0].available,75000); assert.equal(r.rows[2].cardDue,19000); assert.equal(r.overdue.card,6000);
});
test('indicadores: contratos encerrados, sucessores e consignados sem desconto bancário duplicado', () => {
  const old=debt('old',{settlement:{id:'s',kind:'renegotiation',date:'2026-12-10',amountInCents:0,discountInCents:0,chargesInCents:0,balanceAfterInCents:50000,mode:'recordOnly',successorId:'new',createdAt:now}});
  const successor=debt('new',{balanceDate:'2026-12-10',reportedBalanceInCents:40000,nextDueDate:'2027-01-05'});
  const payroll=debt('payroll',{kind:'payroll',isPayrollDeducted:true});
  const r=analytics({debts:[old,successor,payroll],incomeRecords:[salary]},{cycles:3});
  assert.equal(r.rows[1].debtOutstanding,100000); assert.equal(r.rows[2].debtOutstanding,90000); assert.equal(r.debtOutstanding,90000); assert.equal(r.rows[2].payrollDue,20000); assert.equal(r.rows[2].debtDue,0); assert.equal(r.total.expenses,0); assert.equal(r.total.income,65000);
  assert.equal(analytics({incomeRecords:[{...salary,receipts:salary.receipts.map(p=>({...p,status:'recordOnly'}))}]}).total.income,0);
});
test('indicadores: abertura futura, saldo negativo e período futuro sem posição efetivada', () => {
  const extra={accounts:[bank,{...bank,id:'future',initialBalanceDate:'2027-01-01'}],transactions:[t('over','expense',150000,'2026-12-01','paid'),t('pending','income',10000,'2026-12-20')]};
  const r=analytics(extra,{endCycleStart:'2027-01-01',cycles:3}); assert.equal(r.rows[1].balance,-50000); assert.equal(r.rows[1].projectedBalance,-40000); assert.equal(r.rows[1].unknownAccounts,1); assert.equal(r.rows[2].balance,null); assert.equal(r.rows[2].cardOutstanding,null); assert.equal(r.rows[2].projectedBalance,60000); assert.equal(r.rows[2].projectedUnknownAccounts,0);
});
test('indicadores: consulta vazia, dados imutáveis, filtros inválidos e limites numéricos', () => {
  const input=data({accounts:[],categories:[],transactions:[]}), filter={endCycleStart:'2026-12-01',cycles:1,asOf:today,scope:'bank'};
  const before=JSON.stringify(input), r=buildFinancialAnalytics(input,filter); assert.equal(r.total.result,0); assert.equal(r.total.ratio,null); assert.deepEqual(r.paidCategories,[]); assert.equal(JSON.stringify(input),before);
  for(const invalid of [{cycles:2},{endCycleStart:'2026-02-29'},{endCycleStart:'2026-12-29'},{asOf:'invalid'},{scope:'account',accountId:'missing'},{categoryId:'missing'}]) assert.throws(()=>buildFinancialAnalytics(input,{...filter,...invalid}));
  assert.throws(()=>analytics({transactions:[t('huge','income',Number.MAX_SAFE_INTEGER,'2026-12-01','paid'),t('one','income',1,'2026-12-01','paid')]}));
});
