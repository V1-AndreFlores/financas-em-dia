const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
};
const { planTransactionEdit } = require('../src/domain/services/transactionEditing');
const { planTransactionDeletion } = require('../src/domain/services/transactionDeletion');
const { createOpenEndedRecurringTransactions, createRecurringTransactions, createInstallmentTransactions,
  createSingleTransaction, extendOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const snapshot = createInitialSnapshot();
snapshot.accounts.push({ ...snapshot.accounts[0], id: 'account-cash', name: 'Dinheiro', type: 'cash' });
const input = { type: 'expense', description: 'Teste', amountInCents: 12345, date: '2026-01-31',
  categoryId: 'category-home', accountId: 'account-main', status: 'paid' };
const clone = (value) => JSON.parse(JSON.stringify(value));
const edit = (items, draft, scope) => planTransactionEdit(items, draft, scope, snapshot.accounts, snapshot.categories);

test('edição coletiva por posição mantém efetivados, campos não alterados e outras séries', () => {
  const items = createInstallmentTransactions(input, 5, 1);
  items[2] = { ...items[2], notes: 'diferente', amountInCents: 777, date: '2028-01-01' };
  items[3] = { ...items[3], status: 'paid' };
  const unrelated = createSingleTransaction(input);
  const all = [...items, unrelated];
  const before = clone(all);
  const result = edit(all, { ...items[1], description: 'Novo', accountId: 'account-cash' }, 'following');
  assert.equal(result.editedCount, 3);
  assert.equal(result.preservedPaidCount, 1);
  assert.equal(result.items[2].amountInCents, 777);
  assert.equal(result.items[2].notes, 'diferente');
  assert.equal(result.items[2].date, '2028-01-01');
  assert.equal(result.items[2].description, 'Novo');
  assert.equal(result.items[2].accountId, 'account-cash');
  assert.equal(result.items[3], items[3]);
  assert.equal(result.items[0], items[0]);
  assert.equal(result.items[5], unrelated);
  assert.deepEqual(clone(all), before);
});

test('datas coletivas respeitam posição, meses curtos e ocorrências anteriores no escopo todos', () => {
  const items = createInstallmentTransactions(input, 5, 1);
  const plan = edit(items, { ...items[2], date: '2026-03-30' }, 'all');
  assert.deepEqual(plan.items.map(item => item.date), ['2026-01-31', '2026-02-28', '2026-03-30', '2026-04-30', '2026-05-30']);
  assert.deepEqual(plan.items.map(item => item.installment.current), [1, 2, 3, 4, 5]);
  const weekly = createRecurringTransactions(input, 'weekly', 3);
  assert.deepEqual(edit(weekly, { ...weekly[1], date: '2026-02-10' }, 'following').items.map(item => item.date),
    ['2026-01-31', '2026-02-10', '2026-02-17']);
});

test('edição individual da última ocorrência não altera modelo futuro, mesmo depois de backup e exclusão', () => {
  let items = createOpenEndedRecurringTransactions(input, 'monthly');
  const originalNext = extendOpenEndedRecurringTransactions(items, '2027-02-01')[0];
  const last = items.at(-1);
  items = edit(items, { ...last, amountInCents: 9900, description: 'Exceção', date: '2029-01-01', accountId: 'account-cash', status: 'paid' }, 'single').items;
  const restored = validateRecoveryBackup(clone(createRecoveryBackup({ ...snapshot, transactions: items }))).snapshot.transactions;
  let next = extendOpenEndedRecurringTransactions(restored, '2027-02-01')[0];
  assert.equal(next.date, originalNext.date);
  assert.equal(next.amountInCents, originalNext.amountInCents);
  assert.equal(next.accountId, originalNext.accountId);
  assert.equal(next.description, originalNext.description);
  assert.equal(next.status, 'pending');
  const remaining = planTransactionDeletion(restored, last.id, 'single').items;
  next = extendOpenEndedRecurringTransactions(remaining, '2027-02-01')[0];
  assert.equal(next.recurring.current, 13);
  assert.equal(next.date, originalNext.date);
});

test('edição coletiva atualiza modelo futuro mesmo com última ocorrência efetivada', () => {
  const items = createOpenEndedRecurringTransactions(input, 'monthly');
  items[11] = { ...items[11], status: 'paid' };
  const plan = edit(items, { ...items[3], amountInCents: 20000, date: '2026-04-27', categoryId: 'category-food' }, 'following');
  assert.equal(plan.updatesFuture, true);
  assert.equal(plan.items[11].amountInCents, input.amountInCents);
  assert.equal(plan.items[11].date, items[11].date);
  const next = extendOpenEndedRecurringTransactions(plan.items, '2027-01-28')[0];
  assert.equal(next.date, '2027-01-27');
  assert.equal(next.amountInCents, 20000);
  assert.equal(next.categoryId, 'category-food');
  assert.equal(next.status, 'pending');
  const ended = planTransactionDeletion(plan.items, items[4].id, 'following').items;
  assert.ok(ended.every(item => !item.recurring.template));
  assert.deepEqual(extendOpenEndedRecurringTransactions(ended, '2028-01-01'), []);
});

test('validação rejeita conta/categoria inválida, datas inválidas e situação coletiva; sem alteração não grava', () => {
  const items = createInstallmentTransactions(input, 3, 1);
  assert.throws(() => edit(items, { ...items[1], categoryId: 'category-salary' }, 'all'));
  assert.throws(() => edit(items, { ...items[1], accountId: 'not-found' }, 'all'));
  assert.throws(() => edit(items, { ...items[1], date: '2026-02-30' }, 'all'));
  assert.throws(() => edit(items, { ...items[1], status: 'paid' }, 'all'));
  assert.equal(edit(items, items[1], 'all').items, items);
  assert.equal(edit(items, { ...items[1], status: 'paid' }, 'single').items[1].status, 'paid');
});

test('backup rejeita modelo inválido e preserva modelo na realocação de categoria', () => {
  const items = createOpenEndedRecurringTransactions(input, 'monthly');
  const updated = edit(items, { ...items[1], description: 'Nova descrição' }, 'all').items;
  const backup = clone(createRecoveryBackup({ ...snapshot, transactions: updated }));
  backup.snapshot.transactions[0].recurring.template.accountId = 'not-found';
  assert.throws(() => validateRecoveryBackup(backup));
  const { transactionsReducer, transactionsReplaced, transactionsCategoryReassigned } = require('../src/features/transactions/transactionsSlice');
  const state = transactionsReducer(undefined, transactionsReplaced(updated));
  const next = transactionsReducer(state, transactionsCategoryReassigned({ fromCategoryId: 'category-home', toCategoryId: 'category-food' }));
  assert.ok(next.items.every(item => item.recurring.template.categoryId === 'category-food'));
  assert.ok(updated.every(item => item.recurring.template.categoryId === 'category-home'));
});

test('persistência atômica: falha mantém Redux, revisão obsoleta é rejeitada e sucesso preserva ciclo', async () => {
  let active;
  let fail = false;
  let notificationCount = 0;
  const originalLoad = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: {
      async save(value) {
        if (fail && value.transactions.some(item => item.description === 'Mudou')) throw Error('storage failure');
        active = clone(value);
      },
    } };
    if (request.endsWith('/notifications/notificationService')) return { notificationService: { sync: async () => { notificationCount++; } } };
    if (request.endsWith('/security/securityService')) return { securityService: {} };
    return originalLoad.call(this, request, ...args);
  };
  let api;
  try { api = require('../src/application/store'); } finally { Module._load = originalLoad; }
  const { accountsReplaced } = require('../src/features/accounts/accountsSlice');
  const { categoriesReplaced } = require('../src/features/categories/categoriesSlice');
  const { transactionsReplaced } = require('../src/features/transactions/transactionsSlice');
  const { settingsReplaced } = require('../src/features/settings/settingsSlice');
  const { financialPeriodChanged } = require('../src/features/financialPeriod/financialPeriodSlice');
  const { appHydrated } = require('../src/features/app/appSlice');
  const { store, editTransactionScope } = api;
  const items = createInstallmentTransactions(input, 4, 1);
  store.dispatch(accountsReplaced(snapshot.accounts));
  store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings));
  store.dispatch(transactionsReplaced(items));
  store.dispatch(appHydrated());
  store.dispatch(financialPeriodChanged(2));
  const state = store.getState();
  const before = state.transactions.items;
  const draft = { ...items[1], description: 'Mudou' };
  const args = [draft, 'all', before, state.accounts.items, state.categories.items];
  await assert.rejects(editTransactionScope(draft, 'all', [...before], state.accounts.items, state.categories.items));
  await assert.rejects(editTransactionScope(draft, 'all', before, [...state.accounts.items], state.categories.items));
  fail = true;
  await assert.rejects(editTransactionScope(...args));
  assert.equal(store.getState().transactions.items, before);
  assert.deepEqual(active.transactions, clone(before));
  assert.equal(notificationCount, 0);
  fail = false;
  const result = await editTransactionScope(...args);
  assert.equal(result.editedCount, 3);
  assert.deepEqual(active.transactions, clone(store.getState().transactions.items));
  assert.equal(store.getState().financialPeriod.monthOffset, 2);
  assert.equal(notificationCount, 1);
});
