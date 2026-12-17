const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planTransactionTiming, validateTransactionTiming } = require('../src/domain/services/transactionTiming');
const { planTransactionEdit } = require('../src/domain/services/transactionEditing');
const { planTransactionBatch } = require('../src/domain/services/transactionBatch');
const { createSingleTransaction, createOpenEndedRecurringTransactions, extendOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { buildFinancialDashboard } = require('../src/domain/services/financialDashboard');
const { buildDailyFinancialProjection } = require('../src/domain/services/dailyFinancialProjection');
const { buildConsolidatedMovements } = require('../src/domain/services/financialConsolidation');
const { buildFinancialRiskAlert } = require('../src/domain/services/financialRiskAlert');
const { createConsolidatedInvoice, calculateCardInvoices, validateCreditCardPurchases } = require('../src/domain/services/creditCardPurchases');
const { calculateInvoiceBalances, planCardPayment } = require('../src/domain/services/creditCardPayments');
const { planInvoicePaymentDate, planInvoicePaymentAccount } = require('../src/domain/services/invoicePaymentPlanning');
const { transactionDisplayStatus } = require('../src/presentation/models/transactionList');

const today = '2026-12-16', now = today + 'T12:00:00.000Z';
const seed = createInitialSnapshot();
const account = {...seed.accounts[0], initialBalanceDate:'2026-12-01', initialBalanceInCents: 50000};
const data = {...seed, accounts:[account]};
const input = {type:'expense', description:'Internet', amountInCents:30000, date:'2026-12-20', accountId:account.id, categoryId:'category-home', status:'pending', estimatedAmount:true};
const change = (item, op, reference = today) => planTransactionTiming(item, op, reference);
const edit = (items, draft, scope='single') => planTransactionEdit(items,draft,scope,data.accounts,data.categories);
const december = {start:'2026-12-01',end:'2026-12-31'};
const january = {start:'2027-01-01',end:'2027-01-31'};
const card = {id:'card',name:'Cartão A',limitInCents:100000,closingDay:9,dueDay:20,controlMode:'invoice',isActive:true,createdAt:now,updatedAt:now};
const invoice = createConsolidatedInvoice(card,'2026-12',30000,'invoice',now,today,undefined,true);
const invoiceData = {...data,creditCards:[card],creditCardPurchases:[invoice],creditCardPayments:[]};
const balances = d => calculateInvoiceBalances(calculateCardInvoices(d.creditCards,d.creditCardPurchases),d.creditCardPayments,today);
const roundtrip = snapshot => validateRecoveryBackup(JSON.parse(JSON.stringify(createRecoveryBackup(snapshot)))).snapshot;

test('UX10M22: adiamento entre ciclos mantém vencimento, status, valor estimado e saldo efetivo', () => {
  const item = createSingleTransaction(input);
  const draft = change(item,{kind:'delay',date:'2027-01-15'});
  const [saved] = edit([item],draft).items;
  assert.equal(saved.originalDueDate,'2026-12-20');
  assert.equal(saved.plannedPaymentDate,'2027-01-15');
  assert.equal(saved.date,'2027-01-15');
  assert.equal(saved.status,'pending');
  assert.equal(saved.estimatedAmount,true);
  assert.equal(item.date,input.date);
  const d = {...data,transactions:[saved]};
  const dec = buildFinancialDashboard(d,december,today), jan = buildFinancialDashboard(d,january,today);
  assert.equal(dec.projectedBank,50000);
  assert.equal(dec.bank.pendingExpenses,0);
  assert.equal(jan.projectedBank,20000);
  assert.equal(jan.bank.pendingExpenses,30000);
  assert.equal(jan.upcomingItems[0].date,'2026-12-20');
  assert.equal(jan.upcomingItems[0].plannedPaymentDate,'2027-01-15');
  assert.equal(transactionDisplayStatus(saved,'2026-12-21').label,'Em atraso');
  assert.equal(buildDailyFinancialProjection(d,today,'2027-01-15').finalBalance,20000);
});

test('UX10M22: confirmação substitui estimativa, registra data efetiva, mantém vencimento e plano; reabertura restaura previsão', () => {
  const item = createSingleTransaction(input);
  const planned = change(item,{kind:'delay',date:'2027-01-15'});
  const paid = change(planned,{kind:'confirm',date:'2027-01-10',amountInCents:32000},'2027-01-10');
  assert.equal(paid.date,'2027-01-10'); assert.equal(paid.originalDueDate,input.date);
  assert.equal(paid.plannedPaymentDate,'2027-01-15'); assert.equal(paid.amountInCents,32000); assert.equal(paid.estimatedAmount,undefined);
  const [saved] = edit([planned],paid).items;
  const d = {...data,transactions:[saved]};
  assert.equal(buildFinancialDashboard(d,january,'2027-01-10').bank.paidExpenses,32000);
  assert.equal(buildFinancialDashboard(d,january,'2027-01-10').projectedBank,18000);
  const reopened = change(saved,{kind:'reopen'},'2027-01-10');
  assert.equal(reopened.date,'2027-01-15');
  assert.equal(reopened.status,'pending');
  assert.equal(change(reopened,{kind:'delay',date:null},'2027-01-10').date,input.date);
});

test('UX10M22: rejeita data inválida, adiamento de receita, confirmação futura, zero e transferência', () => {
  const item = createSingleTransaction(input);
  for (const date of ['2026-12-15','2026-12-20','2027-02-30']) assert.throws(()=>change(item,{kind:'delay',date}));
  assert.throws(()=>change(item,{kind:'confirm',date:'2026-12-17',amountInCents:100}));
  assert.throws(()=>change(item,{kind:'confirm',date:today,amountInCents:0}));
  assert.throws(()=>change({...item,type:'income'},{kind:'delay',date:'2027-01-15'}));
  assert.throws(()=>change({...item,transferId:'x'},{kind:'delay',date:'2027-01-15'}));
  assert.throws(()=>validateTransactionTiming({...item,estimatedAmount:true,status:'paid'}));
  assert.throws(()=>validateTransactionTiming({...item,plannedPaymentDate:'2027-01-15'}));
});

test('UX10M22: exceção em recorrência não altera demais datas nem modelo ou estimativas futuras', () => {
  const series = createOpenEndedRecurringTransactions(input,'monthly');
  const last = series.at(-1);
  const draft = change(last,{kind:'delay',date:'2028-01-15'});
  assert.throws(()=>edit(series,draft,'all'),/somente neste/);
  const updated = edit(series,draft).items;
  const expected = extendOpenEndedRecurringTransactions(series,'2028-02-01');
  const next = extendOpenEndedRecurringTransactions(updated,'2028-02-01');
  assert.equal(next[0].date,expected[0].date);
  assert.equal(next[0].originalDueDate,undefined);
  assert.equal(next[0].plannedPaymentDate,undefined);
  assert.equal(next[0].estimatedAmount,true);
  assert.equal(updated[0].date,series[0].date);
  assert.deepEqual(roundtrip({...data,transactions:updated}).transactions.at(-1).recurring.template, updated.at(-1).recurring.template);
});

test('UX10M22: lote não confirma estimativa sem valor efetivo e não sobrescreve datas planejadas', () => {
  const item = change(createSingleTransaction(input),{kind:'delay',date:'2027-01-15'});
  assert.throws(()=>planTransactionBatch([item],[item.id],{kind:'status',status:'paid'},data.accounts,data.categories),/individualmente/);
  assert.throws(()=>planTransactionBatch([item],[item.id],{kind:'edit',changes:{date:'2027-01-16'}},data.accounts,data.categories),/inválidos/);
});

test('UX10M22: fatura estimada adiada mantém vínculo de conta e identidade; pagamento não duplicado', () => {
  let cards = planInvoicePaymentDate([card],balances(invoiceData),card.id,'2026-12-20','2027-01-15',today,now);
  cards = planInvoicePaymentAccount(cards,data.accounts,balances({...invoiceData,creditCards:cards}),card.id,'2026-12-20',account.id,today,now);
  const d = {...invoiceData,creditCards:cards};
  const consolidated = buildConsolidatedMovements(d,today).pending[0];
  assert.equal(consolidated.date,'2027-01-15'); assert.equal(consolidated.originalDueDate,'2026-12-20');
  assert.equal(consolidated.estimatedAmount,true);
  assert.equal(consolidated.accountId,account.id);
  assert.equal(buildFinancialDashboard(d,december,today).projectedBank,50000);
  assert.equal(buildFinancialDashboard(d,january,today).projectedBank,20000);
  assert.equal(roundtrip(d).creditCards[0].plannedPayments[0].plannedPaymentDate,'2027-01-15');
  assert.equal(roundtrip(d).creditCardPurchases[0].consolidatedInvoice.estimatedAmount,true);
  const payment = {id:'payment',cardId:card.id,dueDate:'2026-12-20',accountId:account.id,amountInCents:31000,paymentDate:'2027-01-15',createdAt:now};
  assert.throws(()=>planCardPayment([],data.accounts,calculateCardInvoices(cards,[invoice]),{type:'pay',payment},'2027-01-15'),/Confirme o valor/);
  const confirmed = createConsolidatedInvoice(card,'2026-12',31000,'unused',now,today,invoice,false);
  const payments = planCardPayment([],data.accounts,calculateCardInvoices(cards,[confirmed]),{type:'pay',payment},'2027-01-15');
  const paid = {...d,creditCardPurchases:[confirmed],creditCardPayments:payments};
  assert.equal(buildConsolidatedMovements(paid,'2027-01-15').pending.length,0);
  assert.equal(buildFinancialDashboard(paid,january,'2027-01-15').bank.expenses,31000);
  assert.equal(buildFinancialDashboard(paid,january,'2027-01-15').projectedBank,19000);
});

test('UX10M22: retirar conta ou data da fatura não elimina a outra informação', () => {
  const d = {...invoiceData,creditCards:[{...card,plannedPayments:[{dueDate:'2026-12-20',accountId:account.id,plannedPaymentDate:'2027-01-15'}]}]};
  const noAccount = planInvoicePaymentAccount(d.creditCards,data.accounts,balances(d),card.id,'2026-12-20',null,today,now);
  assert.deepEqual(noAccount[0].plannedPayments,[{dueDate:'2026-12-20',plannedPaymentDate:'2027-01-15'}]);
  const noDate = planInvoicePaymentDate(d.creditCards,balances(d),card.id,'2026-12-20',null,today,now);
  assert.deepEqual(noDate[0].plannedPayments,[{dueDate:'2026-12-20',accountId:account.id}]);
  assert.throws(()=>planInvoicePaymentDate(d.creditCards,balances(d),card.id,'2026-12-20','2026-12-19',today,now));
});

test('UX10M22: alerta usa a data planejada e identifica valores estimados sem ocultar o registro', () => {
  const item = change(createSingleTransaction({...input,amountInCents:70000}),{kind:'delay',date:'2027-01-15'});
  const alert = buildFinancialRiskAlert({...data,transactions:[item]},today);
  assert.equal(alert.date,'2027-01-15');
  assert.equal(alert.hasEstimates,true);
  assert.equal(alert.commitments[0].estimated,true);
  assert.equal(alert.commitments[0].originalDueDate,input.date);
  assert.equal(alert.commitments[0].projected,undefined);
});

test('UX10M22: validação de fatura e backup rejeita estimativa malformada e conserva legado', () => {
  assert.throws(()=>validateCreditCardPurchases([{...invoice,consolidatedInvoice:{...invoice.consolidatedInvoice,estimatedAmount:'sim'}}],[card],data.categories));
  const legacy = createSingleTransaction({...input,estimatedAmount:undefined});
  const result = roundtrip({...data,transactions:[legacy]}).transactions[0];
  assert.equal(result.originalDueDate,undefined); assert.equal(result.plannedPaymentDate,undefined); assert.equal(result.estimatedAmount,undefined);
  const planned = change(createSingleTransaction(input),{kind:'delay',date:'2027-01-15'});
  const restored = roundtrip({...data,transactions:[planned]}).transactions[0];
  assert.equal(restored.plannedPaymentDate,'2027-01-15'); assert.equal(restored.originalDueDate,input.date); assert.equal(restored.estimatedAmount,true);
  assert.throws(()=>roundtrip({...data,transactions:[{...planned,date:'2027-01-16'}]}));
});
