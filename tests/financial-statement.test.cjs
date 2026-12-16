const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { buildFinancialPlan } = require('../src/domain/services/financialPlanning');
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
const debt = (id,extra={}) => ({id,creditor:'Credor',description:id,kind:'personal',reportedBalanceInCents:50000,balanceDate:'2026-10-01',nextDueDate:'2026-11-20',remainingInstallments:4,installmentAmountInCents:20000,isPayrollDeducted:false,isNegativated:false,priority:'normal',createdAt:now,updatedAt:now,...extra});
const card={id:'card',name:'Cartão',limitInCents:100000,closingDay:5,dueDay:15,isActive:true,createdAt:now,updatedAt:now};
const purchase={id:'purchase',cardId:'card',categoryId:'category-other',description:'Compra',amountInCents:30000,purchaseDate:'2026-11-01',installments:3,createdAt:now,updatedAt:now};
const receipt=(id,amountInCents,date,status,accountId='bank',kind='salary')=>({id,kind,description:id,amountInCents,date,status,accountId});
const salary={id:'salary',source:'Empresa',month:'2026-12',grossInCents:100000,deductions:{inss:10000,irrf:5000,payroll:20000,other:0},receipts:[receipt('net',65000,'2026-12-30','pending'),receipt('benefit',10000,'2026-12-15','pending','benefit','benefit')],createdAt:now,updatedAt:now};

const { buildFinancialStatement } = require('../src/domain/services/financialStatement');
const options = {start:'2026-12-01',end:'2026-12-31',asOf:today,financialMonthStartDay:1,projectionCycles:12};
const statement = (extra={}, overrides={}) => buildFinancialStatement(data(extra), {...options,...overrides});
const rows = (r,id) => r.tables.find(t=>t.id===id).rows;
const metric = (r,id,label) => rows(r,id).find(row=>row[0]===label)[1];

test('extrato: período do fluxo e posição independentes; benefícios e transferências separados',()=>{
  const r=statement({transactions:[t('old','expense',5000,'2026-11-20','paid'),t('pay','income',20000,'2026-12-05','paid'),t('expected','income',10000,'2026-12-20'),t('future','expense',2000,'2026-12-31','paid'),t('benefit','income',8000,'2026-12-05','paid','benefit'),t('out','expense',10000,'2026-12-06','paid','bank',{transferId:'x'}),t('in','income',10000,'2026-12-06','paid','bank2',{transferId:'x'})]});
  assert.equal(metric(r,'flow-summary','Receitas bancárias efetivadas'),20000);
  assert.equal(metric(r,'flow-summary','Despesas bancárias efetivadas'),0);
  assert.equal(metric(r,'flow-summary','Despesas bancárias previstas / data futura'),2000);
  assert.equal(metric(r,'flow-summary','Créditos de benefícios efetivados'),8000);
  assert.equal(metric(r,'position-summary','Saldo bancário contábil (inclui inativas)'),115000);
  assert.equal(metric(r,'position-summary','Saldo de benefícios (separado)'),38000);
  assert.equal(rows(r,'movements').length,6);
  assert.deepEqual(rows(r,'movements').filter(x=>x[6].startsWith('Transferência')).map(x=>x[6]),['Transferência T1','Transferência T1']);
  assert.equal(rows(r,'movements').find(x=>x[1]==='future')[5],'Efetivado com data futura');
  assert.equal(rows(r,'category-totals').length,3);
});
test('extrato: contas sem abertura apresentam valor ausente e não confundem limite com patrimônio',()=>{
  const r=statement({accounts:[bank,bank2,benefit,{...bank,id:'future',initialBalanceDate:'2027-01-01',initialBalanceInCents:5000}]});
  assert.equal(rows(r,'accounts')[3][5],null);
  assert.equal(rows(r,'accounts')[3][8],null);
  assert.equal(rows(r,'accounts')[2][9],null);
  assert.equal(metric(r,'position-summary','Saldo bancário contábil (inclui inativas)'),100000);
  assert.ok(r.notices.some(n=>n.includes('saldo consolidado parcial')));
});
test('extrato: composição integral, adiantamentos, descontos e crédito já contabilizado sem duplicação',()=>{
  const record={...salary,receipts:[receipt('advance',30000,'2026-11-30','paid'),receipt('net',35000,'2026-12-10','recordOnly'),receipt('benefit',10000,'2026-12-15','pending','benefit','benefit')]};
  const r=statement({incomeRecords:[record],transactions:[t('manual','income',35000,'2026-12-10','paid')]});
  assert.deepEqual(rows(r,'income-composition')[0].slice(4,10),[100000,10000,5000,20000,0,65000]);
  assert.equal(rows(r,'income-receipts').length,3);
  assert.equal(metric(r,'flow-summary','Receitas bancárias efetivadas'),35000);
  assert.equal(metric(r,'flow-summary','Créditos de benefícios previstos / data futura'),10000);
  assert.equal(rows(r,'movements').length,2);
});
test('extrato: faturas, compras e antecipações preservam vencimentos; pagamento é única saída de caixa',()=>{
  const firstDue=getCreditCardInvoiceDates(card,purchase.purchaseDate).dueDate;
  const p={...purchase,anticipations:[{id:'anticipation',date:'2026-11-20',installments:[3],discountInCents:100}]};
  const payment={id:'payment',cardId:card.id,dueDate:firstDue,accountId:'bank',amountInCents:4000,paymentDate:'2026-12-10',createdAt:now};
  const r=statement({creditCards:[card],creditCardPurchases:[p],creditCardPayments:[payment]});
  assert.equal(rows(r,'card-limits')[0][5],25900);
  assert.equal(rows(r,'purchases')[0][4],30000);
  assert.equal(rows(r,'card-payments')[0][4],4000);
  assert.equal(rows(r,'card-anticipations')[0][4],100);
  const anticipated=rows(r,'invoice-items').find(x=>x[4]==='3/3');
  assert.equal(anticipated[5],'2027-01-15'); assert.equal(anticipated[6],'2026-11-20'); assert.equal(anticipated[8],9900);
  assert.equal(metric(r,'flow-summary','Despesas bancárias efetivadas'),4000);
  assert.equal(rows(r,'movements').length,2);
  assert.equal(metric(r,'flow-summary','Despesas bancárias previstas / data futura'),19900);
  assert.equal(rows(r,'movements').find(x=>x[6]==='Fatura em aberto')[7],19900);
});
test('extrato: dívida renegociada preserva histórico, sucessor e consignado não duplica caixa',()=>{
  const old=debt('old',{settlement:{id:'settle',kind:'renegotiation',date:'2026-12-10',amountInCents:0,discountInCents:0,chargesInCents:0,balanceAfterInCents:47000,mode:'recordOnly',successorId:'new',createdAt:now},payments:[{id:'p',installment:1,mode:'bank',accountId:'bank',paymentDate:'2026-12-02',amountInCents:5000,principalReductionInCents:3000,createdAt:now}]});
  const successor=debt('new',{reportedBalanceInCents:47000,balanceDate:'2026-12-10',nextDueDate:'2027-01-20'});
  const payroll=debt('payroll',{kind:'payroll',isPayrollDeducted:true,payments:[{id:'payroll',installment:1,mode:'recordOnly',paymentDate:'2026-12-05',amountInCents:10000,principalReductionInCents:6000,createdAt:now}]});
  const r=statement({debts:[old,successor,payroll]});
  assert.equal(metric(r,'position-summary','Saldo devedor atualizado informado'),91000);
  assert.equal(rows(r,'debts')[0][13],'Encerrado');
  assert.equal(rows(r,'debt-settlements')[0][9],rows(r,'debts')[1][0]);
  assert.ok(rows(r,'debt-installments').every(x=>x[0]!==rows(r,'debts')[0][0]));
  assert.equal(rows(r,'debt-payments').length,2);
  assert.equal(metric(r,'flow-summary','Despesas bancárias efetivadas'),5000);
});
test('extrato: séries, pendências fora do período e projeção reaproveitam cálculos sem alterar registros',()=>{
  const series=createOpenEndedRecurringTransactions({type:'expense',description:'Internet',amountInCents:1000,date:'2026-03-15',categoryId:'category-other',accountId:'bank',status:'pending'},'monthly');
  const input=data({transactions:[...series,t('parcel','expense',100,'2026-12-20','pending','bank',{installment:{groupId:'private-series-id',current:1,total:2}})]});
  const before=JSON.stringify(input);
  const r=buildFinancialStatement(input,options), p=buildFinancialPlan(input,today,1,12);
  assert.equal(JSON.stringify(input),before);
  assert.equal(rows(r,'planning').length,12);
  assert.deepEqual(rows(r,'planning').map(x=>x[7]),p.rows.map(x=>x.baseline));
  assert.ok(rows(r,'movements').some(x=>x[6].startsWith('Parcelamento S')));
  assert.ok(rows(r,'pending-outside-period').some(x=>x[6].startsWith('Recorrência S')));
  assert.ok(r.notices.some(x=>x.includes('estimadas em memória')));
});
test('extrato: não exporta IDs internos, notas ou configurações; formato estável e vazio explícito',()=>{
  const input={...data({transactions:[t('private-transaction-id','expense',100,'2026-12-12','paid','bank',{description:'Descrição permitida',notes:'SECRET_NOTE'})]}),settings:{appLockMode:'pin',pin:'SECRET_PIN'}};
  const r=buildFinancialStatement(input,{...options,secret:'SECRET_OPTION'});
  const json=JSON.stringify(r);
  for(const forbidden of ['private-transaction-id','SECRET_NOTE','SECRET_PIN','SECRET_OPTION','appLockMode']) assert.ok(!json.includes(forbidden));
  assert.ok(json.includes('Descrição permitida'));
  assert.deepEqual(r,buildFinancialStatement(input,options));
  assert.equal(r.schemaVersion,1);
  assert.equal(rows(r,'invoices').length,0);
  for(const table of r.tables) for(const row of table.rows) assert.equal(row.length,table.columns.length);
  assert.equal(new Set(r.tables.map(t=>t.id)).size,r.tables.length);
});
test('extrato: rejeita datas, período invertido e horizonte inválidos',()=>{
  for(const o of [{start:'2026-02-30'},{end:'2026-11-30'},{asOf:'invalid'},{projectionCycles:13},{financialMonthStartDay:29}]) assert.throws(()=>statement({},o));
});
