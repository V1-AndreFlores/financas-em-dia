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
const { planTransactionDeletion } = require('../src/domain/services/transactionDeletion');
const { createOpenEndedRecurringTransactions, createRecurringTransactions, createInstallmentTransactions,
  createSingleTransaction, extendOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const input = { type: 'expense', description: 'Teste', amountInCents: 12345, date: '2026-01-15',
  categoryId: 'category-home', accountId: 'account-main', status: 'paid' };
const clone = (value) => JSON.parse(JSON.stringify(value));

test('exclusão individual de parcela mantém os demais registros e a numeração', () => {
  const items = createInstallmentTransactions(input, 5, 2);
  const original = clone(items);
  const plan = planTransactionDeletion(items, items[1].id, 'single');
  assert.equal(plan.deletedCount, 1);
  assert.deepEqual(plan.items, [items[0], items[2], items[3]]);
  assert.deepEqual(clone(items), original);
});

test('exclusão coletiva usa posição na série, preserva efetivados e não afeta outras séries', () => {
  const items = createInstallmentTransactions(input, 5, 1);
  items[3] = { ...items[3], status: 'paid', date: '2025-01-15' };
  items[1] = { ...items[1], date: '2028-01-15' };
  const unrelated = createSingleTransaction(input);
  const all = [...items, unrelated];
  const following = planTransactionDeletion(all, items[2].id, 'following');
  assert.deepEqual(following.items, [items[0], items[1], items[3], unrelated]);
  assert.equal(following.deletedCount, 2);
  assert.equal(following.preservedPaidCount, 1);
  const entire = planTransactionDeletion(all, items[2].id, 'all');
  assert.deepEqual(entire.items, [items[0], items[3], unrelated]);
  assert.equal(entire.preservedPaidCount, 2);
});

test('recorrência finita mantém metadados e não altera efetivados', () => {
  const items = createRecurringTransactions(input, 'monthly', 5);
  const plan = planTransactionDeletion(items, items[2].id, 'following');
  assert.deepEqual(plan.items, items.slice(0, 2));
  assert.equal(plan.endsRecurrence, false);
  assert.equal(plan.items[0].recurring.total, 5);
});

test('exclusões individuais em recorrência aberta não são regeneradas, inclusive no final', () => {
  let items = createOpenEndedRecurringTransactions(input, 'monthly');
  const firstDeleted = items[10];
  const lastDeleted = items[11];
  items = planTransactionDeletion(items, firstDeleted.id, 'single').items;
  items = planTransactionDeletion(items, lastDeleted.id, 'single').items;
  const generated = extendOpenEndedRecurringTransactions(items, '2027-03-01');
  assert.ok(generated.length > 0);
  assert.equal(generated[0].recurring.current, 13);
  assert.ok(generated.every((item) => ![11, 12].includes(item.recurring.current)));
  assert.deepEqual(generated[0].recurring.excludedOccurrences, [11, 12]);
  assert.equal(generated[0].date, '2027-01-15');
});

test('encerramento preserva histórico mesmo com efetivado posterior e sobrevive ao backup', () => {
  const items = createOpenEndedRecurringTransactions(input, 'monthly');
  items[9] = { ...items[9], status: 'paid' };
  const plan = planTransactionDeletion(items, items[4].id, 'following');
  assert.equal(plan.endsRecurrence, true);
  assert.deepEqual(plan.items.map((item) => item.id), [...items.slice(0, 4), items[9]].map((item) => item.id));
  assert.ok(plan.items.every((item) => !item.recurring.isOpenEnded && item.recurring.total === 10));
  const backup = validateRecoveryBackup(clone(createRecoveryBackup({ ...createInitialSnapshot(), transactions: plan.items })));
  assert.equal(extendOpenEndedRecurringTransactions(backup.snapshot.transactions, '2030-01-01').length, 0);
  assert.equal(backup.snapshot.transactions.at(-1).status, 'paid');
  assert.equal(backup.snapshot.transactions.at(-1).amountInCents, items[9].amountInCents);
});

test('última ocorrência aberta não é removida isoladamente e encerramento vazio é permitido', () => {
  const items = [createOpenEndedRecurringTransactions({ ...input, status: 'pending' }, 'monthly')[0]];
  assert.throws(() => planTransactionDeletion(items, items[0].id, 'single'));
  assert.deepEqual(planTransactionDeletion(items, items[0].id, 'all').items, []);
  const paid = [{ ...items[0], status: 'paid' }];
  const plan = planTransactionDeletion(paid, paid[0].id, 'all');
  assert.equal(plan.deletedCount, 0);
  assert.equal(plan.endsRecurrence, true);
  assert.equal(plan.items[0].status, 'paid');
  assert.equal(plan.items[0].recurring.isOpenEnded, false);
});

test('persistência: falha mantém Redux, confirmação obsoleta é rejeitada e sucesso mantém ciclo', async () => {
  let active;
  let fail = false;
  let notificationCount = 0;
  const originalLoad = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: {
      async save(snapshot) {
        if (fail && snapshot.transactions.length < 4) throw Error('storage failure');
        active = clone(snapshot);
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
  const { store, deleteTransactionScope } = api;
  const snapshot = createInitialSnapshot();
  const items = createInstallmentTransactions(input, 4, 1);
  store.dispatch(accountsReplaced(snapshot.accounts));
  store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings));
  store.dispatch(transactionsReplaced(items));
  store.dispatch(appHydrated());
  store.dispatch(financialPeriodChanged(2));
  const before = store.getState().transactions.items;
  await assert.rejects(deleteTransactionScope(items[1].id, 'all', [...before]));
  fail = true;
  await assert.rejects(deleteTransactionScope(items[1].id, 'all', before));
  assert.equal(store.getState().transactions.items, before);
  assert.equal(active.transactions.length, 4);
  assert.equal(notificationCount, 0);
  fail = false;
  const result = await deleteTransactionScope(items[1].id, 'all', before);
  assert.equal(result.deletedCount, 3);
  assert.equal(store.getState().transactions.items.length, 1);
  assert.deepEqual(active.transactions, clone(store.getState().transactions.items));
  assert.equal(store.getState().financialPeriod.monthOffset, 2);
  assert.equal(notificationCount, 1);
});
