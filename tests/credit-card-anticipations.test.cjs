const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { calculateCardInvoices, eligibleCardInstallments, planCreditCardPurchase } = require('../src/domain/services/creditCardPurchases');
const { calculateInvoiceBalances, calculatePaidCardLimit, planCardPayment, ensurePaidInvoicesUnchanged, withCardPaymentTransactions } = require('../src/domain/services/creditCardPayments');
const { calculateAccountBalances } = require('../src/domain/services/financialBalance');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const now = '2026-01-15T12:00:00Z';
const today = '2026-01-15';
const base = createInitialSnapshot();
const accounts = base.accounts.map(a => ({...a, initialBalanceDate:'2026-01-01',initialBalanceInCents: 100000}));
const card = {id:'card',name:'Principal',limitInCents:50000,closingDay:20,dueDay:5,isActive:true,createdAt:now,updatedAt:now};
const purchase = {id:'purchase',cardId:card.id,categoryId:'category-food',description:'Compra',amountInCents:10001,purchaseDate:'2026-01-10',installments:3,createdAt:now,updatedAt:now};
const event = {id:'event',date:today,installments:[2,3],discountInCents:101};
const operation = {type:'anticipate',id:purchase.id,anticipation:event};
const plan = (purchases, op=operation, cards=[card]) => planCreditCardPurchase(purchases,cards,base.categories,op,today);
const invoices = calculateCardInvoices([card],[purchase]);
const clone = value => JSON.parse(JSON.stringify(value));

test('antecipação: move parcelas uma única vez, preserva valor original e distribui desconto em centavos', () => {
  assert.deepEqual(eligibleCardInstallments(card,purchase,today).map(i=>i.installment),[2,3]);
  const result=plan([purchase]);
  assert.equal(result[0].amountInCents,10001);
  assert.equal(result[0].purchaseDate,purchase.purchaseDate);
  const after=calculateCardInvoices([card],result);
  assert.equal(after.length,1);
  assert.equal(after[0].dueDate,'2026-02-05');
  assert.equal(after[0].totalInCents,9900);
  assert.deepEqual(after[0].items.map(i=>i.amountInCents),[3334,3283,3283]);
  assert.deepEqual(after[0].items.map(i=>i.originalDueDate),[undefined,'2026-03-05','2026-04-05']);
  assert.deepEqual(after[0].items.map(i=>i.discountInCents),[undefined,51,50]);
  assert.deepEqual(calculateCardInvoices([card],result,'2026-01-14'),invoices);
  assert.equal(calculatePaidCardLimit(card,result,[],'2026-01-14').usedInCents,10001);
  assert.equal(calculatePaidCardLimit(card,result,[],today).usedInCents,9900);
});

test('antecipação: seleção parcial, novo evento independente e reversão sem afetar demais parcelas', () => {
  const first=plan([purchase],{...operation,anticipation:{...event,installments:[3],discountInCents:0}});
  assert.deepEqual(calculateCardInvoices([card],first).map(i=>i.totalInCents),[6667,3334]);
  const next=plan(first,{...operation,anticipation:{...event,id:'another',installments:[2],discountInCents:7}});
  const corrected=plan(next,{type:'reverse-anticipation',id:purchase.id,anticipationId:'another'});
  assert.deepEqual(calculateCardInvoices([card],corrected),calculateCardInvoices([card],first));
  const original=plan(corrected,{type:'reverse-anticipation',id:purchase.id,anticipationId:event.id});
  assert.equal(original[0].anticipations,undefined);
  assert.deepEqual(calculateCardInvoices([card],original),invoices);
});

test('antecipação: rejeita repetição, parcela do ciclo atual, desconto excessivo, data inválida e cartão inativo', () => {
  for(const change of [{installments:[1]},{installments:[2,2]},{installments:[4]},{installments:[]},{discountInCents:6666},{discountInCents:-1},{discountInCents:0.5},{date:'2026-01-16'},{date:'2026-01-09'},{date:'2026-02-30'}]) {
    assert.throws(()=>plan([purchase],{...operation,anticipation:{...event,...change}}));
  }
  assert.throws(()=>plan([purchase],operation,[{...card,isActive:false}]));
  const after=plan([purchase]);
  assert.throws(()=>plan(after,{...operation,anticipation:{...event,id:'another'}}));
  assert.throws(()=>plan(after,{type:'save',draft:{...purchase,description:'Outra'}}));
  assert.throws(()=>plan(after,{type:'delete',id:purchase.id}));
  assert.throws(()=>plan([],{type:'save',draft:after[0]}));
  assert.throws(()=>plan(after,{type:'reverse-anticipation',id:purchase.id,anticipationId:'unknown'}));
  const tiny={...purchase,amountInCents:5,installments:3};
  const tinyAfter=plan([tiny],{...operation,anticipation:{...event,installments:[3,2],discountInCents:1}});
  assert.deepEqual(calculateCardInvoices([card],tinyAfter)[0].items.map(i=>i.amountInCents),[2,1,1]);
});

test('antecipação: pagamento posterior baixa caixa somente uma vez e impede correção do histórico pago', () => {
  const after=plan([purchase]);
  const moved=calculateCardInvoices([card],after);
  const payment={id:'p',cardId:card.id,dueDate:'2026-02-05',accountId:accounts[0].id,amountInCents:9900,paymentDate:'2026-01-21',createdAt:now};
  const payments=planCardPayment([],accounts,moved,{type:'pay',payment},'2026-01-21');
  assert.equal(calculateInvoiceBalances(moved,payments,'2026-01-21')[0].status,'paid');
  assert.equal(calculatePaidCardLimit(card,after,payments,'2026-01-21').usedInCents,0);
  assert.equal(calculateAccountBalances(accounts,withCardPaymentTransactions([],payments,[card]),'2026-01-21')[0].balanceInCents,90100);
  assert.throws(()=>ensurePaidInvoicesUnchanged(moved,invoices,payments));
  const paidBefore=planCardPayment([],accounts,invoices,{type:'pay',payment:{...payment,amountInCents:3334}},'2026-01-21');
  assert.throws(()=>ensurePaidInvoicesUnchanged(invoices,moved,paidBefore));
  const paidSource=planCardPayment([],accounts,invoices,{type:'pay',payment:{...payment,dueDate:'2026-03-05',paymentDate:'2026-02-21',amountInCents:3334}},'2026-02-21');
  assert.throws(()=>ensurePaidInvoicesUnchanged(invoices,moved,paidSource));
});

test('antecipação: datas de fechamento e vencimentos originais em mês curto e ano bissexto', () => {
  const short={...card,closingDay:30,dueDay:31};
  const leap={...purchase,purchaseDate:'2028-01-29',installments:3};
  const op={...operation,anticipation:{...event,date:'2028-01-30',installments:[3],discountInCents:1}};
  const after=planCreditCardPurchase([leap],[short],base.categories,op,'2028-01-30');
  const moved=calculateCardInvoices([short],after);
  assert.deepEqual(moved.map(i=>i.dueDate),['2028-01-31','2028-02-29']);
  assert.equal(moved[1].items[1].originalDueDate,'2028-03-31');
  assert.equal(moved[1].closingDate,'2028-02-29');
});

test('antecipação: backup mantém datas, desconto e seleção; rejeita campos extras e duplicidade', () => {
  const snapshot={...base,accounts,creditCards:[card],creditCardPurchases:plan([purchase])};
  const validated=validateRecoveryBackup(clone(createRecoveryBackup(snapshot))).snapshot;
  assert.deepEqual(validated,snapshot);
  assert.equal(clearFinancialTransactions(snapshot).creditCardPurchases,undefined);
  for(const invalid of [{...event,installments:[2,2]},{...event,discountInCents:999999},{...event,secret:'x'}]) {
    assert.throws(()=>validateRecoveryBackup(clone(createRecoveryBackup({...snapshot,creditCardPurchases:[{...purchase,anticipations:[invalid]}]}))));
  }
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup({...snapshot,creditCardPurchases:[purchase]}))).snapshot.creditCardPurchases,[purchase]);
});

test('antecipação: persistência mantém dados em falha, rejeita revisão obsoleta e protege faturas pagas', async () => {
  let persisted, fail=false;
  const load=Module._load;
  Module._load=function(request,...args){
    if(request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value){if(fail&&value.creditCardPurchases?.some(p=>p.anticipations))throw Error('storage failure');persisted=clone(value);},async resetToFactory(value){persisted=clone(value);}}};
    if(request.endsWith('/notifications/notificationService'))return {notificationService:{sync:async()=>{}}};
    if(request.endsWith('/security/securityService'))return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api;try{api=require('../src/application/store');}finally{Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {creditCardsReplaced}=require('../src/features/creditCards/creditCardsSlice');
  const {creditCardPurchasesReplaced}=require('../src/features/creditCards/creditCardPurchasesSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitCardPayment,commitCreditCardPurchase}=api;
  store.dispatch(accountsReplaced(accounts));store.dispatch(categoriesReplaced(base.categories));store.dispatch(settingsReplaced(base.settings));
  store.dispatch(creditCardsReplaced([card]));store.dispatch(creditCardPurchasesReplaced([purchase]));store.dispatch(appHydrated());
  const before=store.getState();
  const commit=(op,expected=before)=>commitCreditCardPurchase(op,expected.creditCardPurchases.items,expected.creditCards.items,expected.categories.items,expected.creditCardPayments.items);
  await assert.rejects(commitCreditCardPurchase(operation,before.creditCardPurchases.items,before.creditCards.items,before.categories.items,[]));
  fail=true; await assert.rejects(commit(operation),/storage failure/);
  assert.equal(store.getState().creditCardPurchases,before.creditCardPurchases);
  assert.equal(persisted.creditCardPurchases[0].anticipations,undefined);
  fail=false; await commit(operation);
  assert.deepEqual(persisted.creditCardPurchases[0].anticipations,[event]);
  assert.deepEqual(persisted.transactions,[]);
  await assert.rejects(commit(operation),/dados mudaram/);
  const payment={id:'p',cardId:card.id,dueDate:'2026-02-05',accountId:accounts[0].id,amountInCents:9900,paymentDate:'2026-01-21',createdAt:now};
  const after=store.getState();
  await commitCardPayment({type:'pay',payment},after);
  const correction={type:'reverse-anticipation',id:purchase.id,anticipationId:event.id};
  await assert.rejects(commit(correction,after),/dados mudaram/);
  await assert.rejects(commit(correction,store.getState()),/fatura com pagamento/);
  await commitCardPayment({type:'reverse',id:payment.id},store.getState());
  await commit(correction,store.getState());
  assert.equal(persisted.creditCardPurchases[0].anticipations,undefined);
});
