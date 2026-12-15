const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { buildHousingCapacityBasis, calculateHousingCapacity, createHousingCapacityAdjustments, housingSalaryMonths } = require('../src/domain/services/housingCapacity');
const { createHousingDraft, applyHousingCapacity, calculateHousingComparison } = require('../src/presentation/models/housingSimulationForm');
const { loadBundledMcmvRules } = require('../src/infrastructure/configuration/bundledMcmvRules');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { addMissingSubcategories } = require('../src/domain/services/subcategoryCatalog');
const { createOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { buildFinancialPlan } = require('../src/domain/services/financialPlanning');
const date = '2026-12-13', now = '2026-12-13T12:00:00Z';
const seed = createInitialSnapshot();
const bank = {...seed.accounts[0], id:'bank', type:'checking', initialBalanceInCents:9000000, initialBalanceDate:'2026-01-01', overdraftLimitInCents:500000};
const inactive = {...bank,id:'inactive',isActive:false};
const benefit = {...bank,id:'benefit',type:'benefit'};
const t = (id,type,amountInCents,date,status='pending',accountId='bank',extra={}) => ({id,type,amountInCents,date,status,accountId,categoryId:'category-other',description:id,createdAt:now,updatedAt:now,...extra});
const receipt = (id,amountInCents,kind='salary',status='paid',accountId='bank') => ({id,kind,description:id,amountInCents,date:'2026-12-10',accountId,status});
const salary = (id,month,grossInCents,netInCents,payroll=0,extra={}) => ({id,source:id,month,grossInCents,deductions:{inss:grossInCents-netInCents-payroll,irrf:0,payroll,other:0},receipts:netInCents?[receipt(id+'-net',netInCents)]:[],createdAt:now,updatedAt:now,...extra});
const debt = (id,extra={}) => ({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:100000,balanceDate:'2026-11-01',nextDueDate:'2026-12-10',remainingInstallments:3,installmentAmountInCents:40000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const card = {id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase = {id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:90000,purchaseDate:'2026-11-10',installments:3,createdAt:now,updatedAt:now};
const payment = {id:'payment',cardId:'card',dueDate:'2026-12-15',accountId:'bank',amountInCents:10000,paymentDate:'2026-12-10',createdAt:now};
const data = (extra={}) => ({accounts:[bank,inactive,benefit],categories:seed.categories,transactions:[],incomeRecords:[],...extra});
const basis = (extra={},month='2026-12',startDay=1,asOf=date) => buildHousingCapacityBasis(data(extra),asOf,startDay,month);
const estimate = (b,changes={}) => calculateHousingCapacity(b,{...createHousingCapacityAdjustments(b),...changes});
const mainSalary = salary('regular','2026-12',800000,650000,100000,{receipts:[receipt('salary-net',650000,'salary','recordOnly'),receipt('meal',50000,'benefit','paid','benefit')]});

test('MCMV capacidade: competências sem mesclar fontes de meses diferentes, renda líquida e folha sem complementos',()=>{
  const records=[mainSalary,salary('spouse','2026-12',150000,140000),salary('old','2026-11',300000,250000),salary('future','2027-01',1000000,900000),salary('bonus','2026-12',100000,90000,0,{complement:{kind:'thirteenth',reference:'13'}})];
  assert.deepEqual(housingSalaryMonths(records,date),['2026-12','2026-11']);
  const b=basis({incomeRecords:records});
  assert.deepEqual([b.salarySources,b.gross,b.net,b.payrollDeductions,b.benefits],[2,950000,790000,100000,50000]);
  assert.equal(basis({incomeRecords:records},'2026-11').net,250000);
  assert.equal(basis({incomeRecords:records},null).gross,0);
  assert.throws(()=>basis({incomeRecords:records},'2027-01'));
  assert.throws(()=>basis({},'2026-13'));
});
test('MCMV capacidade: despesas do ciclo e anteriores pendentes, transferências e benefícios excluídos',()=>{
  const b=basis({incomeRecords:[mainSalary],transactions:[
    t('rent','expense',200000,'2026-12-05','paid'),t('food','expense',50000,'2026-12-20'),t('old','expense',10000,'2026-11-20'),t('old-paid','expense',20000,'2026-11-21','paid'),
    t('inactive','expense',5000,'2026-12-06','paid','inactive'),t('benefit','expense',10000,'2026-12-10','paid','benefit'),t('transfer','expense',30000,'2026-12-10','paid','bank',{transferId:'x'}),
    t('manual-salary','income',650000,'2026-12-10','paid'),t('future','expense',40000,'2027-01-02')]});
  assert.equal(b.currentManualExpenses,255000);assert.equal(b.priorPendingExpenses,10000);assert.equal(b.manualIncome,650000);
  assert.equal(estimate(b).sustainablePaymentInCents,385000);
  const custom=basis({},'2026-12',20);
  assert.deepEqual([custom.start,custom.end],['2026-11-20','2026-12-19']);
});
test('MCMV capacidade: pagamentos e saldos de cartões e dívidas, sem compras duplicadas nem consignado novamente',()=>{
  const direct=debt('direct',{payments:[{id:'dp',installment:1,mode:'bank',accountId:'bank',paymentDate:'2026-12-10',amountInCents:10000,principalReductionInCents:5000,createdAt:now}]});
  const payroll=debt('payroll',{isPayrollDeducted:true,kind:'payroll',installmentAmountInCents:100000});
  const input={incomeRecords:[mainSalary],creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[payment],debts:[direct,payroll],transactions:[t('rent','expense',200000,'2026-12-05','paid')]};
  const b=basis(input), plan=buildFinancialPlan(data(input),date,1,1);
  assert.deepEqual([b.cardPaid,b.cardOutstanding,b.debtPaid,b.debtOutstandingInCycle,b.payrollOutstanding],[10000,20000,10000,30000,100000]);
  const r=estimate(b);assert.equal(r.expenses,270000);assert.equal(r.sustainablePaymentInCents,380000);
  assert.equal(r.expenses,plan.rows[0].expenses+plan.rows[0].card+plan.rows[0].directDebt);
});
test('MCMV capacidade: conciliação explícita de valores duplicados, aluguel substituído e margem sem sobreposição',()=>{
  const b=basis({incomeRecords:[mainSalary],creditCards:[card],creditCardPurchases:[purchase],creditCardPayments:[payment],debts:[debt('direct')],transactions:[t('rent','expense',200000,'2026-12-05'),t('manual-card','expense',30000,'2026-12-15'),t('manual-debt','expense',40000,'2026-12-10')]});
  const result=estimate(b,{cardOverlapInCents:30000,debtOverlapInCents:40000,replacedRentInCents:200000,additionalExpensesInCents:15000,safetyMarginInCents:100000});
  assert.deepEqual([result.expenses,result.cardAdditional,result.debtAdditional,result.sustainablePaymentInCents],[85000,0,0,465000]);
  assert.throws(()=>estimate(b,{cardOverlapInCents:30001}));assert.throws(()=>estimate(b,{debtOverlapInCents:40001}));
  assert.throws(()=>estimate(b,{replacedRentInCents:270001}));
  assert.throws(()=>estimate(b,{cardOverlapInCents:30000,debtOverlapInCents:40000,replacedRentInCents:200001}));
});
test('MCMV capacidade: dívidas sem cronograma, registro informativo e contratos encerrados sinalizados sem inventar parcelas',()=>{
  const old=debt('old',{settlement:{id:'settle',kind:'renegotiation',date:'2026-12-11',amountInCents:0,discountInCents:0,chargesInCents:0,balanceAfterInCents:100000,mode:'recordOnly',successorId:'next',createdAt:now}});
  const successor=debt('next',{balanceDate:'2026-12-11',nextDueDate:'2027-01-10'});
  const unscheduled=debt('unscheduled',{nextDueDate:undefined,remainingInstallments:undefined,installmentAmountInCents:undefined,isNegativated:true,payments:[{id:'info',mode:'recordOnly',paymentDate:'2026-12-05',amountInCents:10000,principalReductionInCents:5000,createdAt:now}]});
  const b=basis({incomeRecords:[mainSalary],debts:[old,successor,unscheduled]});
  assert.deepEqual([b.unscheduledDebts,b.negativatedDebts,b.recordOnlyDirect,b.debtOutstandingInCycle,b.debtPaid],[1,1,10000,0,0]);
  assert.equal(estimate(b,{additionalExpensesInCents:10000}).sustainablePaymentInCents,640000);
});
test('MCMV capacidade: despesas recorrentes futuras projetadas apenas em memória e exclusões preservadas',()=>{
  const series=createOpenEndedRecurringTransactions({description:'Aluguel',type:'expense',amountInCents:200000,date:'2026-01-05',accountId:'bank',categoryId:'category-other',status:'pending'},'monthly');
  const first={...series[0],status:'paid',recurring:{...series[0].recurring,excludedOccurrences:[12]}};
  const snapshot=data({transactions:[first],incomeRecords:[mainSalary]});
  const before=JSON.stringify(snapshot);
  const b=buildHousingCapacityBasis(snapshot,date,1,'2026-12');
  assert.equal(b.currentManualExpenses,0);assert.equal(b.priorPendingExpenses,2000000);assert.ok(b.estimatedRecurrences>0);
  const january=buildHousingCapacityBasis(snapshot,'2027-01-13',1,'2026-12');assert.equal(january.currentManualExpenses,200000);
  assert.equal(JSON.stringify(snapshot),before);
});
test('MCMV capacidade: renda ausente não presume valor bruto, zero confirmado e entradas inválidas',()=>{
  const b=basis({transactions:[t('manual','income',100000,'2026-12-10','paid'),t('expense','expense',200000,'2026-12-15')]},null);
  assert.equal(b.gross,0);assert.equal(b.net,0);assert.equal(b.manualIncome,100000);assert.throws(()=>estimate(b));
  const r=estimate(b,{grossIncomeInCents:300000,netIncomeInCents:100000});assert.equal(r.remaining,-100000);assert.equal(r.sustainablePaymentInCents,0);
  assert.equal(estimate(b,{grossIncomeInCents:300000,netIncomeInCents:0}).sustainablePaymentInCents,0);
  for(const changes of [{grossIncomeInCents:300000,netIncomeInCents:300001},{grossIncomeInCents:300000,netIncomeInCents:-1},{grossIncomeInCents:300000,netIncomeInCents:100000,safetyMarginInCents:NaN},{grossIncomeInCents:300000,netIncomeInCents:100000,additionalExpensesInCents:0.5}]) assert.throws(()=>estimate(b,changes));
  assert.throws(()=>basis({},null,0));
});
test('MCMV capacidade: dados revisados transferidos ao simulador, teto de renda independente e sem mutação',()=>{
  const b=basis({incomeRecords:[mainSalary],transactions:[t('rent','expense',400000,'2026-12-05','paid')]});
  const result=estimate(b,{safetyMarginInCents:100000});assert.equal(result.sustainablePaymentInCents,150000);
  const rules=loadBundledMcmvRules();const draft={...createHousingDraft(rules.maxTermMonths),propertyValueInCents:25000000,cashDownPaymentInCents:7000000,region:'south',fgtsStatus:'holder',propertyKind:'new',municipalLimitInCents:25000000};
  const before=JSON.stringify({draft,result,b});const applied=applyHousingCapacity(draft,result);
  assert.equal(applied.municipalLimitInCents,0);assert.equal(applied.sustainableCapacityKnown,true);assert.equal(applied.grossIncomeInCents,800000);assert.equal(applied.sustainablePaymentInCents,150000);
  const calculation=calculateHousingComparison(rules,applied,date);assert.equal(calculation.sac.incomeReferenceInCents,240000);assert.equal(calculation.sac.paymentCapInCents,150000);assert.equal(calculation.sac.fitsPaymentCap,false);assert.equal(calculation.price.fitsPaymentCap,true);
  const zero=applyHousingCapacity(draft,estimate(b,{safetyMarginInCents:250000}));assert.equal(calculateHousingComparison(rules,zero,date).price.paymentCapInCents,0);
  assert.equal(JSON.stringify({draft,result,b}),before);
});

test('UX10M: renda líquida sugerida pelos salários normais, sem presumir bruto, somar extras ou duplicar composição antiga',()=>{
  const transactions=[t('advance','income',387600,'2026-12-15','pending','bank',{categoryId:'subcategory-salary-advance'}),
    t('final','income',165992,'2026-12-31','pending','bank',{categoryId:'subcategory-salary-monthly'}),
    t('extra','income',50000,'2026-12-20','pending','bank',{categoryId:'subcategory-extra-income-thirteenth'}),
    t('overtime','income',20000,'2026-12-20','pending','bank',{categoryId:'subcategory-salary-overtime'}),
    t('benefit','income',40000,'2026-12-15','paid','benefit',{categoryId:'category-salary'}),
    t('transfer','income',10000,'2026-12-15','paid','bank',{categoryId:'category-salary',transferId:'x'})];
  const categories=addMissingSubcategories(seed.categories);
  const b=basis({transactions,categories},null);const a=createHousingCapacityAdjustments(b);
  assert.equal(a.grossIncomeInCents,0);assert.equal(a.netIncomeInCents,553592);assert.equal(b.ordinarySalaryIncome,553592);
  assert.throws(()=>calculateHousingCapacity(b,a));
  assert.equal(calculateHousingCapacity(b,{...a,grossIncomeInCents:969000}).sustainablePaymentInCents,553592);
  const legacy=basis({transactions,categories,incomeRecords:[mainSalary]});
  assert.equal(createHousingCapacityAdjustments(legacy).netIncomeInCents,650000);
  assert.equal(legacy.ordinarySalaryIncome,553592);
});
