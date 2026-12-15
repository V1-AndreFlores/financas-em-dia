const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildFinancialPlan, BASE_PLANNING_SCENARIO } = require('../src/domain/services/financialPlanning');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { getCreditCardInvoiceDates } = require('../src/domain/services/creditCardManagement');
const now = '2026-12-13T12:00:00Z', today = '2026-12-13';
const seed = createInitialSnapshot();
const bank = {...seed.accounts[0], id:'bank', type:'checking', initialBalanceInCents:100000, initialBalanceDate:'2026-01-01', overdraftLimitInCents:100000};
const bank2 = {...bank, id:'bank2', initialBalanceInCents:0, isActive:false};
const benefit = {...bank, id:'benefit', type:'benefit', initialBalanceInCents:30000};
const t = (id,type,amountInCents,date,status='pending',accountId='bank',extra={}) => ({id,type,amountInCents,date,status,accountId,categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
const data = extra => ({accounts:[bank,bank2,benefit],categories:seed.categories,transactions:[],...extra});
const plan = (extra, scenario={}, months=3, startDay=1) => buildFinancialPlan(data(extra),today,startDay,months,{...BASE_PLANNING_SCENARIO,...scenario});
const debt = (id,extra={}) => ({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:50000,balanceDate:'2026-10-01',nextDueDate:'2026-11-20',remainingInstallments:4,installmentAmountInCents:20000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase={id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:30000,purchaseDate:'2026-11-01',installments:3,createdAt:now,updatedAt:now};
const receipt=(id,amountInCents,date,status,accountId='bank',kind='salary')=>({id,kind,description:id,amountInCents,date,status,accountId});
const salary={id:'salary',source:'Empresa',month:'2026-12',grossInCents:100000,deductions:{inss:10000,irrf:5000,payroll:20000,other:0},receipts:[receipt('net',65000,'2026-12-30','pending'),receipt('benefit',10000,'2026-12-15','pending','benefit','benefit')],createdAt:now,updatedAt:now};

test('planejamento: ciclos customizados, virada anual e horizonte de 12 meses',()=>{
  const p=plan({}, {}, 12, 20);
  assert.equal(p.rows.length,12);
  assert.deepEqual([p.rows[0].start,p.rows[0].end],['2026-11-20','2026-12-19']);
  assert.deepEqual([p.rows[1].start,p.rows[1].end],['2026-12-20','2027-01-19']);
  assert.equal(p.horizonEnd,'2027-11-19');
  assert.equal(p.income,0);
  assert.equal(p.rows[0].commitmentRatio,null);
});
test('planejamento: realizado e previsto, pendências anteriores carregadas uma vez e transferências neutras',()=>{
  const p=plan({transactions:[t('old','expense',5000,'2026-11-20'),t('paid','income',20000,'2026-12-05','paid'),t('pending','income',10000,'2026-12-20'),t('expense','expense',3000,'2026-12-31'),t('out','expense',10000,'2026-12-06','paid','bank',{transferId:'x'}),t('in','income',10000,'2026-12-06','paid','bank2',{transferId:'x'}),t('jan','expense',4000,'2027-01-10')]});
  assert.equal(p.currentBankBalance,120000);
  assert.equal(p.priorPendingExpenses,5000);
  assert.equal(p.rows[0].income,30000); assert.equal(p.rows[0].expenses,3000);
  assert.equal(p.rows[0].baseline,122000); assert.equal(p.rows[1].baseline,118000);
  assert.equal(p.income,30000); assert.equal(p.expenses,7000);
});
test('planejamento: benefícios, abertura futura, contas inativas e limites não se confundem com caixa',()=>{
  const p=plan({accounts:[bank,bank2,benefit,{...bank,id:'future',initialBalanceDate:'2027-01-01',initialBalanceInCents:5000}],transactions:[t('benefit','income',8000,'2026-12-20','pending','benefit'),t('inactive','income',3000,'2026-12-10','paid','bank2')]});
  assert.equal(p.rows[0].baseline,103000); assert.equal(p.rows[0].benefitBalance,38000); assert.equal(p.rows[0].income,3000);
  assert.equal(p.rows[0].unknownAccounts,1); assert.equal(p.rows[1].unknownAccounts,0); assert.equal(p.rows[1].baseline,108000);
});
test('planejamento: fatura parcialmente paga e parcelas de dívida separadas, cenário sem duplicar folha',()=>{
  const firstDue=getCreditCardInvoiceDates(card,purchase.purchaseDate).dueDate;
  const payment={id:'p',cardId:card.id,dueDate:firstDue,accountId:'bank',amountInCents:4000,paymentDate:'2026-11-10',createdAt:now};
  const direct=debt('d',{payments:[{id:'d1',installment:1,mode:'bank',accountId:'bank',paymentDate:'2026-11-20',amountInCents:5000,principalReductionInCents:3000,createdAt:now}]});
  const payroll=debt('payroll',{kind:'payroll',isPayrollDeducted:true});
  const input={creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[payment],debts:[direct,payroll],incomeRecords:[salary]};
  const base=plan(input), alternative=plan(input,{includeCardCommitments:true,includeDirectDebtCommitments:true});
  assert.equal(base.currentBankBalance,91000);
  assert.equal(base.rows[0].baseline,156000);
  assert.equal(base.rows[0].income,65000); assert.equal(base.rows[0].payroll,40000);
  assert.equal(base.rows[0].card,16000); assert.equal(base.rows[0].directDebt,35000); assert.equal(base.rows[0].beforeCycle,21000);
  assert.equal(base.rows[1].card,10000); assert.equal(base.rows[1].directDebt,20000);
  assert.equal(alternative.rows[0].scenarioBalance,105000); assert.equal(alternative.rows[1].scenarioBalance,75000);
  assert.equal(alternative.rows[2].scenarioBalance,55000); assert.equal(base.debtBalance,97000);
  assert.equal(base.lastDebtDue,'2027-02-20'); assert.equal(base.lastCardDue,'2027-01-15');
  assert.equal(base.rows[0].cardAfterCycle,10000); assert.equal(base.rows[0].debtAfterCycle,80000);
});
test('planejamento: contratos encerrados e sucessores, dívidas sem cronograma e vencimentos além do horizonte',()=>{
  const old=debt('old',{settlement:{id:'settle',kind:'renegotiation',date:'2026-12-10',amountInCents:0,discountInCents:0,chargesInCents:0,balanceAfterInCents:50000,mode:'recordOnly',successorId:'new',createdAt:now}});
  const successor=debt('new',{balanceDate:'2026-12-10',nextDueDate:'2027-01-20',remainingInstallments:6,installmentAmountInCents:10000});
  const unscheduled=debt('unscheduled',{nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined});
  const p=plan({debts:[old,successor,unscheduled]});
  assert.equal(p.debtBalance,100000); assert.equal(p.unscheduledDebts,1); assert.equal(p.debtCommitmentsRemaining,60000);
  assert.equal(p.rows[0].directDebt,0); assert.equal(p.rows[1].directDebt,10000); assert.equal(p.commitmentsAfterHorizon,40000); assert.equal(p.lastDebtDue,'2027-06-20');
});
test('planejamento: extensão em memória respeita exclusões e não altera as recorrências salvas',()=>{
  const series=createOpenEndedRecurringTransactions({type:'expense',description:'Internet',amountInCents:1000,date:'2026-03-15',categoryId:'category-other',accountId:'bank',status:'pending'},'monthly');
  const last=series.at(-1); last.recurring.excludedOccurrences=[13];
  const transactions=[...series,t('finite','expense',700,'2027-03-20','pending','bank',{installment:{groupId:'finite',current:2,total:2}})];
  const input=data({transactions}); const before=JSON.stringify(input);
  const p=buildFinancialPlan(input,today,1,12);
  assert.equal(JSON.stringify(input),before);
  assert.ok(p.estimatedRecurrences>0); assert.equal(p.rows.find(r=>r.start==='2027-03-01').expenses,700);
  assert.equal(p.rows.find(r=>r.start==='2027-04-01').expenses,1000); assert.equal(p.lastManualInstallmentDue,'2027-03-20');
  assert.deepEqual(buildFinancialPlan(input,today,1,12).rows,p.rows);
});
test('planejamento: ajustes de cenário cumulativos, reduções limitadas a pendências e indicador de déficit',()=>{
  const input={transactions:[t('paid','income',10000,'2026-12-02','paid'),t('pending','income',5000,'2026-12-20'),t('expense','expense',3000,'2026-12-20')]};
  const p=plan(input,{extraIncomeInCents:2000,extraExpenseInCents:60000,incomeReductionInCents:10000,expenseReductionInCents:10000});
  assert.equal(p.rows[0].scenarioIncome,12000); assert.equal(p.rows[0].scenarioExpenses,60000);
  assert.equal(p.rows[0].scenarioResult,-48000); assert.equal(p.rows[0].commitmentRatio,5);
  assert.equal(p.rows[0].scenarioBalance,52000); assert.equal(p.rows[1].scenarioBalance,-6000); assert.equal(p.rows[2].scenarioBalance,-64000);
  assert.equal(p.deficitCycles,2); assert.equal(p.negativeResultCycles,3);
  assert.equal(p.scenarioIncome,16000); assert.equal(p.scenarioExpenses,180000);
});
test('planejamento: receitas já contabilizadas e consignado não geram nova movimentação; parâmetros inválidos rejeitados',()=>{
  const recordOnly={...salary,receipts:salary.receipts.map(r=>({...r,status:'recordOnly'}))};
  const p=plan({incomeRecords:[recordOnly],transactions:[t('manual','income',65000,'2026-12-10','paid')]});
  assert.equal(p.rows[0].income,65000); assert.equal(p.rows[0].baseline,165000); assert.equal(p.rows[0].benefitBalance,30000);
  for(const invalid of [0,13,1.5]) assert.throws(()=>buildFinancialPlan(data({}),today,1,invalid));
  assert.throws(()=>buildFinancialPlan(data({}),'2026-02-30',1));
  assert.throws(()=>plan({}, {extraExpenseInCents:-1}));
  assert.throws(()=>plan({}, {extraIncomeInCents:1.5}));
});
