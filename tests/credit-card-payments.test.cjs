const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { calculateCardInvoices } = require('../src/domain/services/creditCardPurchases');
const { calculateInvoiceBalances, calculatePaidCardLimit, planCardPayment, ensurePaidInvoicesUnchanged, withCardPaymentTransactions } = require('../src/domain/services/creditCardPayments');
const { calculateFinancialBalanceSummary, calculateAccountBalances } = require('../src/domain/services/financialBalance');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const now = '2026-02-01T12:00:00Z';
const today = '2026-02-01';
const base = createInitialSnapshot();
const accounts = [base.accounts[0], {...base.accounts[0],id:'account-cash',name:'Dinheiro',type:'cash',isDefault:false}].map(a => ({...a, initialBalanceInCents: 100000}));
const card = {id:'card',name:'Principal',limitInCents:50000,closingDay:20,dueDay:5,isActive:true,createdAt:now,updatedAt:now};
const purchase = {id:'purchase',cardId:card.id,categoryId:'category-food',description:'Compra',amountInCents:10001,purchaseDate:'2026-01-19',installments:3,createdAt:now,updatedAt:now};
const invoices = calculateCardInvoices([card],[purchase]);
const payment = {id:'payment',cardId:card.id,dueDate:'2026-02-05',accountId:accounts[0].id,amountInCents:1000,paymentDate:'2026-01-25',createdAt:now};
const pay = (items, draft=payment, list=accounts) => planCardPayment(items,list,invoices,{type:'pay',payment:draft},today);
const snapshot = {...base,accounts,creditCards:[card],creditCardPurchases:[purchase]};
const clone = value => JSON.parse(JSON.stringify(value));

test('faturas: pagamento parcial e total liberam limite proporcionalmente e preservam demais parcelas', () => {
  const partial = pay([]);
  assert.equal(calculateInvoiceBalances(invoices,partial,today)[0].outstandingInCents,2334);
  assert.equal(calculatePaidCardLimit(card,[purchase],partial,today).usedInCents,9001);
  const full = pay(partial,{...payment,id:'p2',amountInCents:2334});
  const balances = calculateInvoiceBalances(invoices,full,today);
  assert.deepEqual(balances.map(i => i.outstandingInCents),[0,3334,3333]);
  assert.equal(balances[0].status,'paid');
  assert.equal(calculatePaidCardLimit(card,[purchase],full,today).availableInCents,43333);
});

test('faturas: status e saldo respeitam data de referência e vencimento', () => {
  const paid = pay([]);
  assert.equal(calculateInvoiceBalances(invoices,paid,'2026-01-19')[0].status,'open');
  assert.equal(calculateInvoiceBalances(invoices,paid,'2026-01-22')[0].paidInCents,0);
  assert.equal(calculateInvoiceBalances(invoices,paid,'2026-02-05')[0].status,'closed');
  assert.equal(calculateInvoiceBalances(invoices,paid,'2026-02-06')[0].status,'overdue');
});

test('faturas: rejeita duplicidade de ID, excesso, conta benefício ou inativa, data futura ou anterior ao fechamento', () => {
  for (const changes of [{amountInCents:3335},{amountInCents:0},{amountInCents:1.5},{paymentDate:'2026-02-02'},{paymentDate:'2026-01-19'},
    {paymentDate:'2026-02-30'},{dueDate:'2026-03-05'},{accountId:'missing'},{cardId:'missing'}]) assert.throws(() => pay([],{...payment,...changes}));
  assert.throws(() => pay(pay([])));
  assert.throws(() => pay([] ,payment,[{...accounts[0],isActive:false}]));
  assert.throws(() => pay([] ,payment,[{...accounts[0],type:'benefit'}]));
  assert.throws(() => pay([] ,payment,[{...accounts[0],initialBalanceDate:'2026-01-26'}]));
});

test('faturas: baixa bancária única e estorno de registro restauram saldo e limite', () => {
  const payments = pay([]);
  const cash = withCardPaymentTransactions([],payments,[card]);
  assert.equal(cash.length,1);
  assert.equal(cash[0].cardPaymentId,payment.id);
  assert.equal(calculateAccountBalances(accounts,cash,today)[0].balanceInCents,99000);
  assert.equal(calculateFinancialBalanceSummary(accounts,cash,today).consolidatedBalanceInCents,199000);
  assert.equal(calculateAccountBalances(accounts,cash,'2026-01-24')[0].balanceInCents,100000);
  const reversed = planCardPayment(payments,accounts,invoices,{type:'reverse',id:payment.id},today);
  assert.equal(calculateAccountBalances(accounts,withCardPaymentTransactions([],reversed,[card]),today)[0].balanceInCents,100000);
  assert.equal(calculatePaidCardLimit(card,[purchase],reversed,today).usedInCents,10001);
});

test('faturas: bloqueia alterações de compras em fatura com pagamento sem afetar outros ciclos', () => {
  const payments=pay([]);
  assert.throws(() => ensurePaidInvoicesUnchanged(invoices,[],payments));
  assert.throws(() => ensurePaidInvoicesUnchanged(invoices,calculateCardInvoices([card],[{...purchase,amountInCents:10002,description:'Outra'}]),payments));
  assert.doesNotThrow(() => ensurePaidInvoicesUnchanged(invoices,calculateCardInvoices([card],[purchase,{...purchase,id:'later',purchaseDate:'2026-02-21'}]),payments));
});

test('faturas: backup conserva pagamentos, rejeita inconsistências e mantém histórico de contas inativas', () => {
  const updated={...snapshot,creditCardPayments:pay([])};
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(updated))).snapshot,updated);
  assert.deepEqual(normalizeAppSnapshot(snapshot),snapshot);
  assert.equal(clearFinancialTransactions(updated).creditCardPayments,undefined);
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...updated,creditCardPurchases:[]}))));
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...updated,creditCardPayments:[{...payment,amountInCents:5000}]}))));
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...updated,creditCardPayments:[{...payment,secret:'x'}]}))));
  assert.equal(normalizeAppSnapshot({...updated,accounts:accounts.map(a=>({...a,isActive:false}))}).creditCardPayments.length,1);
});

test('faturas: persistência atômica, revisão obsoleta, proteção dos cadastros e limpeza', async () => {
  let persisted, fail=false;
  const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value){if(fail&&value.creditCardPayments?.length)throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return {notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced,accountDeleted}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {creditCardsReplaced}=require('../src/features/creditCards/creditCardsSlice');
  const {creditCardPurchasesReplaced}=require('../src/features/creditCards/creditCardPurchasesSlice');
  const {creditCardPaymentsReplaced}=require('../src/features/creditCards/creditCardPaymentsSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitCardPayment,commitCreditCardPurchase,commitAccount,replaceLocalData,restoreExternalRecoveryBackup}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));
  store.dispatch(creditCardsReplaced([card]));store.dispatch(creditCardPurchasesReplaced([purchase]));store.dispatch(appHydrated());
  const before=store.getState(), op={type:'pay',payment};
  await assert.rejects(commitCardPayment(op,{...before,creditCardPayments:{items:[]}}));
  fail=true; await assert.rejects(commitCardPayment(op,before));
  assert.equal(store.getState().creditCardPayments,before.creditCardPayments);
  assert.equal(persisted.creditCardPayments,undefined);
  fail=false; await commitCardPayment(op,before);
  assert.deepEqual(persisted.creditCardPayments,[payment]);assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commitCardPayment(op,before));
  const after=store.getState();
  await assert.rejects(commitCreditCardPurchase({type:'delete',id:purchase.id},after.creditCardPurchases.items,after.creditCards.items,after.categories.items));
  await assert.rejects(commitAccount({...accounts[0],type:'benefit'},after.accounts.items,after.transactions.items));
  store.dispatch(accountDeleted(payment.accountId));assert.equal(store.getState().accounts.items.length,accounts.length);
  store.dispatch(creditCardPaymentsReplaced([]));assert.equal(store.getState().creditCardPayments.items.length,1);
  await commitCardPayment({type:'reverse',id:payment.id},store.getState());assert.equal(persisted.creditCardPayments,undefined);
  await restoreExternalRecoveryBackup(clone(createRecoveryBackup({...snapshot,creditCardPayments:[payment]})));
  assert.equal(store.getState().creditCardPayments.items.length,1);
  await replaceLocalData('transactions');assert.equal(store.getState().creditCardPayments.items.length,0);
});
