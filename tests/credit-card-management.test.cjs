const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planCreditCardSave, getCreditCardInvoiceDates } = require('../src/domain/services/creditCardManagement');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const snapshot = createInitialSnapshot();
const clone = value => JSON.parse(JSON.stringify(value));
const card = { id: 'card-1', name: 'Principal', limitInCents: 300000, closingDay: 20, dueDay: 5,
  isActive: true, createdAt: '2026-12-13T12:00:00.000Z', updatedAt: '2026-12-13T12:00:00.000Z' };

test('cartões: cadastro, edição e inativação preservam identidade e demais cartões', () => {
  const other = { ...card, id: 'card-2' };
  const cards = planCreditCardSave([other], card);
  assert.deepEqual(cards, [other, card]);
  const edited = planCreditCardSave(cards, { ...card, name: 'Novo nome', limitInCents: 0, isActive: false,
    createdAt: '2026-12-14T00:00:00.000Z' });
  assert.equal(edited[0], other);
  assert.equal(edited[1].createdAt, card.createdAt);
  assert.equal(edited[1].isActive, false);
  assert.equal(planCreditCardSave(edited, { ...edited[1], isActive: true })[1].isActive, true);
});

test('cartões: rejeita dias, limites, nomes e identificadores inválidos', () => {
  for (const changes of [{ closingDay: 0 }, { dueDay: 32 }, { dueDay: 20 }, { closingDay: 2.5 },
    { limitInCents: -1 }, { limitInCents: 1.1 }, { limitInCents: Infinity }, { name: ' ' }, { id: '' }]) {
    assert.throws(() => planCreditCardSave([], { ...card, ...changes }));
  }
  assert.throws(() => normalizeAppSnapshot({ ...snapshot, creditCards: [card, card] }));
});

test('cartões: datas de fechamento e vencimento respeitam fronteira, ano e parcelas', () => {
  assert.deepEqual(getCreditCardInvoiceDates(card, '2026-12-19'), { closingDate: '2026-12-20', dueDate: '2027-01-05' });
  assert.deepEqual(getCreditCardInvoiceDates(card, '2026-12-20'), { closingDate: '2027-01-20', dueDate: '2027-02-05' });
  assert.deepEqual(getCreditCardInvoiceDates(card, '2026-12-21', 2), { closingDate: '2027-03-20', dueDate: '2027-04-05' });
  assert.deepEqual(getCreditCardInvoiceDates({ closingDay: 5, dueDay: 15 }, '2026-12-04'), { closingDate: '2026-12-05', dueDate: '2026-12-15' });
  assert.throws(() => getCreditCardInvoiceDates(card, '2026-02-30'));
  assert.throws(() => getCreditCardInvoiceDates(card, '2026-12-01', -1));
});

test('cartões: meses curtos e anos bissextos preservam a competência nominal', () => {
  assert.deepEqual(getCreditCardInvoiceDates({ closingDay: 31, dueDay: 5 }, '2027-02-27'), { closingDate: '2027-02-28', dueDate: '2027-03-05' });
  assert.deepEqual(getCreditCardInvoiceDates({ closingDay: 31, dueDay: 5 }, '2028-02-28'), { closingDate: '2028-02-29', dueDate: '2028-03-05' });
  assert.deepEqual(getCreditCardInvoiceDates({ closingDay: 30, dueDay: 31 }, '2027-02-01'), { closingDate: '2027-02-28', dueDate: '2027-02-28' });
});

test('cartões: backups anteriores e novos, limpeza parcial e saldo sem limite de crédito', () => {
  assert.deepEqual(normalizeAppSnapshot(snapshot), snapshot);
  const updated = { ...snapshot, creditCards: [card] };
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(updated))).snapshot, updated);
  assert.deepEqual(clearFinancialTransactions(updated).creditCards, [card]);
  assert.equal(createInitialSnapshot().creditCards, undefined);
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({ ...updated, creditCards: [{ ...card, cvv: '123' }] }))));
  assert.throws(() => normalizeAppSnapshot({ ...updated, creditCards: null }));
  assert.deepEqual(calculateFinancialBalanceSummary(updated.accounts, updated.transactions, '2026-12-13'),
    calculateFinancialBalanceSummary(snapshot.accounts, snapshot.transactions, '2026-12-13'));
});

test('cartões: persistência antes do Redux, revisão obsoleta, restauração e limpeza de fábrica', async () => {
  let persisted;
  let fail = false;
  const load = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: { async save(value) {
      if (fail && value.creditCards?.some(item => item.name === 'Alterado')) throw Error('storage failure');
      persisted = clone(value);
    }, async resetToFactory(value) { persisted = clone(value); } } };
    if (request.endsWith('/notifications/notificationService')) return { notificationService: { sync: async () => {} } };
    if (request.endsWith('/security/securityService')) return { securityService: { clearPin: async () => {} } };
    return load.call(this, request, ...args);
  };
  let api;
  try { api = require('../src/application/store'); } finally { Module._load = load; }
  const { accountsReplaced } = require('../src/features/accounts/accountsSlice');
  const { categoriesReplaced } = require('../src/features/categories/categoriesSlice');
  const { settingsReplaced } = require('../src/features/settings/settingsSlice');
  const { creditCardsReplaced } = require('../src/features/creditCards/creditCardsSlice');
  const { appHydrated } = require('../src/features/app/appSlice');
  const { store, commitCreditCard, replaceLocalData, restoreExternalRecoveryBackup } = api;
  store.dispatch(accountsReplaced(snapshot.accounts)); store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings)); store.dispatch(creditCardsReplaced([card])); store.dispatch(appHydrated());
  const state = store.getState();
  const draft = { ...card, name: 'Alterado' };
  await assert.rejects(commitCreditCard(draft, [...state.creditCards.items]));
  fail = true;
  await assert.rejects(commitCreditCard(draft, state.creditCards.items));
  assert.equal(store.getState().creditCards.items, state.creditCards.items);
  assert.deepEqual(persisted.creditCards, [card]);
  fail = false;
  await commitCreditCard(draft, state.creditCards.items);
  assert.deepEqual(persisted.creditCards, [draft]);
  assert.deepEqual(store.getState().creditCards.items, [draft]);
  await replaceLocalData('transactions');
  assert.deepEqual(store.getState().creditCards.items, [draft]);
  await restoreExternalRecoveryBackup(clone(createRecoveryBackup({ ...snapshot, creditCards: [card] })));
  assert.deepEqual(store.getState().creditCards.items, [card]);
  await replaceLocalData('factory');
  assert.deepEqual(store.getState().creditCards.items, []);
  assert.equal(persisted.creditCards, undefined);
});
