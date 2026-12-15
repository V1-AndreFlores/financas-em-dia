const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planCreditCardPurchase, calculateCardInvoices, calculateCardLimit, validateCreditCardPurchases } = require('../src/domain/services/creditCardPurchases');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const snapshot = createInitialSnapshot();
const clone = value => JSON.parse(JSON.stringify(value));
const now = '2026-12-13T12:00:00.000Z';
const card = { id: 'card-1', name: 'Principal', limitInCents: 300000, closingDay: 20, dueDay: 5,
  isActive: true, createdAt: now, updatedAt: now };
const other = { ...card, id: 'card-2' };
const cards = [card, other];
const purchase = { id: 'purchase-1', cardId: card.id, categoryId: 'category-food', description: 'Compra',
  amountInCents: 10001, purchaseDate: '2026-12-19', installments: 3, createdAt: now, updatedAt: now };
const save = (items, draft, list = cards, categories = snapshot.categories) => planCreditCardPurchase(items, list, categories, { type: 'save', draft });

test('compras: parcelas em centavos preservam o total e a competência nominal', () => {
  const invoices = calculateCardInvoices(cards, save([], purchase));
  assert.deepEqual(invoices.map(i => i.dueDate), ['2027-01-05', '2027-02-05', '2027-03-05']);
  assert.deepEqual(invoices.map(i => i.totalInCents), [3334,3334,3333]);
  assert.deepEqual(invoices.map(i => i.items[0].installment), [1,2,3]);
  assert.equal(invoices.reduce((sum, i) => sum + i.totalInCents, 0), purchase.amountInCents);
});

test('compras: agrupa faturas do mesmo cartão e vencimento, sem misturar cartões', () => {
  const items = [purchase, {...purchase, id: 'purchase-2', installments: 1, amountInCents: 500},
    {...purchase, id: 'purchase-3', cardId: other.id, installments: 1, amountInCents: 200},
    {...purchase, id: 'purchase-4', purchaseDate: '2026-12-20', installments: 1, amountInCents: 100}];
  const invoices = calculateCardInvoices(cards, validateCreditCardPurchases(items, cards, snapshot.categories));
  assert.deepEqual(invoices.map(i => [i.cardId,i.dueDate,i.totalInCents]), [
    [card.id,'2027-01-05',3834],[other.id,'2027-01-05',200],[card.id,'2027-02-05',3434],[card.id,'2027-03-05',3333]]);
  assert.equal(invoices[0].items[0].categoryId, purchase.categoryId);
});

test('compras: editar e excluir recalculam faturas e limite, sem alterar outros cartões', () => {
  const item2 = {...purchase, id: 'p2', cardId: other.id};
  const initial = save(save([], purchase), item2);
  assert.deepEqual(calculateCardLimit(card, initial), {usedInCents:10001,availableInCents:289999,exceededInCents:0});
  const edited = save(initial, {...purchase, amountInCents: 310000, installments: 1, createdAt: '2027-01-01T00:00:00Z'});
  assert.equal(edited[0].createdAt, now);
  assert.deepEqual(calculateCardLimit(card, edited), {usedInCents:310000,availableInCents:0,exceededInCents:10000});
  const removed = planCreditCardPurchase(edited, cards, snapshot.categories, {type:'delete', id:purchase.id});
  assert.deepEqual(removed, [item2]);
  assert.equal(calculateCardInvoices(cards, removed).every(i => i.cardId === other.id), true);
  assert.throws(() => planCreditCardPurchase(removed, cards, snapshot.categories, {type:'delete', id:purchase.id}));
});

test('compras: valida referências, datas, valores, parcelas e cartão inativo', () => {
  for (const changes of [{ cardId: 'invalid' }, { categoryId: 'invalid' }, { purchaseDate: '2027-02-30' },
    { installments: 0 }, { installments: 361 }, { installments: 1.5 }, { amountInCents: 2 }, { amountInCents: Infinity },
    { amountInCents: Number.MAX_SAFE_INTEGER + 1 }, { description: '' }, { id: '' }]) {
    assert.throws(() => save([], {...purchase, ...changes}));
  }
  const inactive = [{...card, isActive:false}, other];
  assert.throws(() => save([], purchase, inactive));
  assert.equal(save([purchase], {...purchase, description:'Corrigida'}, inactive)[0].description, 'Corrigida');
  const income = snapshot.categories.map(c => c.id === purchase.categoryId ? {...c, type:'income'} : c);
  assert.throws(() => save([], purchase, cards, income));
  assert.throws(() => validateCreditCardPurchases([purchase,purchase],cards,snapshot.categories));
  assert.throws(() => validateCreditCardPurchases(Array.from({length: 279}, (_, i) => ({...purchase, id:`p${i}`, installments:360})),cards,snapshot.categories));
});

test('compras: meses curtos e bissextos, limite independente dos saldos bancários', () => {
  const febCard = {...card, closingDay:30,dueDay:31};
  const items = save([], {...purchase,purchaseDate:'2028-02-01'}, [febCard]);
  assert.deepEqual(calculateCardInvoices([febCard], items).map(i => i.dueDate), ['2028-02-29','2028-03-31','2028-04-30']);
  const updated = {...snapshot, creditCards:[febCard], creditCardPurchases:items};
  assert.deepEqual(calculateFinancialBalanceSummary(updated.accounts,updated.transactions,'2028-02-29'),
    calculateFinancialBalanceSummary(snapshot.accounts,snapshot.transactions,'2028-02-29'));
});

test('compras: backup preserva compras, rejeita órfãos e campos indevidos; limpeza mantém cartões', () => {
  const updated = {...snapshot,creditCards:cards,creditCardPurchases:[purchase]};
  assert.deepEqual(normalizeAppSnapshot(snapshot),snapshot);
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(updated))).snapshot,updated);
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...updated, creditCards:[other]}))));
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...updated, creditCardPurchases:[{...purchase,cvv:'123'}]}))));
  assert.throws(() => normalizeAppSnapshot({...updated,creditCardPurchases:null}));
  const cleared = clearFinancialTransactions(updated);
  assert.deepEqual(cleared.creditCards,cards);
  assert.equal(cleared.creditCardPurchases,undefined);
});

test('compras: persistência antes do Redux, falha, revisão obsoleta, integridade de cadastros e restauração', async () => {
  let persisted; let fail = false;
  const load = Module._load;
  Module._load = function(request,...args) {
    if (request.endsWith('/persistence/appDataRepository')) return {appDataRepository:{async save(value) {
      if (fail && value.creditCardPurchases?.length) throw Error('storage failure');
      persisted = clone(value);
    },async resetToFactory(value){persisted=clone(value);}}};
    if (request.endsWith('/notifications/notificationService')) return {notificationService:{sync:async()=>{}}};
    if (request.endsWith('/security/securityService')) return {securityService:{clearPin:async()=>{}}};
    return load.call(this,request,...args);
  };
  let api; try {api=require('../src/application/store');} finally {Module._load=load;}
  const {accountsReplaced}=require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced,categoryDeleted,categoryUpdated}=require('../src/features/categories/categoriesSlice');
  const {settingsReplaced}=require('../src/features/settings/settingsSlice');
  const {creditCardsReplaced}=require('../src/features/creditCards/creditCardsSlice');
  const {creditCardPurchasesReplaced}=require('../src/features/creditCards/creditCardPurchasesSlice');
  const {appHydrated}=require('../src/features/app/appSlice');
  const {store,commitCreditCardPurchase,commitCreditCard,replaceLocalData,restoreExternalRecoveryBackup}=api;
  store.dispatch(accountsReplaced(snapshot.accounts)); store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings)); store.dispatch(creditCardsReplaced(cards)); store.dispatch(appHydrated());
  const state=store.getState(); const op={type:'save',draft:purchase};
  await assert.rejects(commitCreditCardPurchase(op,[],state.creditCards.items,state.categories.items));
  fail=true;
  await assert.rejects(commitCreditCardPurchase(op,state.creditCardPurchases.items,state.creditCards.items,state.categories.items));
  assert.equal(store.getState().creditCardPurchases.items,state.creditCardPurchases.items);
  assert.equal(persisted.creditCardPurchases,undefined);
  fail=false;
  await commitCreditCardPurchase(op,state.creditCardPurchases.items,state.creditCards.items,state.categories.items);
  assert.deepEqual(persisted.creditCardPurchases,[purchase]);
  assert.deepEqual(store.getState().transactions.items,state.transactions.items);
  await assert.rejects(commitCreditCard({...card,dueDay:6},store.getState().creditCards.items));
  store.dispatch(categoryDeleted(purchase.categoryId));
  store.dispatch(categoryUpdated({...snapshot.categories.find(c=>c.id===purchase.categoryId),type:'income'}));
  assert.equal(store.getState().categories.items.find(c=>c.id===purchase.categoryId).type,'expense');
  store.dispatch(creditCardPurchasesReplaced([]));
  assert.deepEqual(store.getState().creditCardPurchases.items,[purchase]);
  await replaceLocalData('transactions');
  assert.deepEqual(store.getState().creditCardPurchases.items,[]);
  assert.deepEqual(persisted.creditCards,cards);
  await restoreExternalRecoveryBackup(clone(createRecoveryBackup({...snapshot,creditCards:cards,creditCardPurchases:[purchase]})));
  assert.deepEqual(store.getState().creditCardPurchases.items,[purchase]);
  await replaceLocalData('factory');
  assert.deepEqual(store.getState().creditCardPurchases.items,[]);
  assert.equal(persisted.creditCardPurchases,undefined);
});
