const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');

// Transpila apenas para os testes Node, sem importar módulos nativos.
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(output.outputText, filename);
};
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { clearFinancialTransactions, createRecoveryBackup, restoreRecoverySnapshot } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createSingleTransaction, createOpenEndedRecurringTransactions, createRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { accountsReplaced } = require('../src/features/accounts/accountsSlice');
const { categoriesReplaced } = require('../src/features/categories/categoriesSlice');
const { transactionsReplaced, transactionAdded } = require('../src/features/transactions/transactionsSlice');
const { settingsReplaced } = require('../src/features/settings/settingsSlice');
const { appHydrated } = require('../src/features/app/appSlice');
const clone = (value) => JSON.parse(JSON.stringify(value));
function sample() {
  const snapshot = createInitialSnapshot();
  snapshot.accounts[0].initialBalanceInCents = 12345;
  snapshot.settings.appLockMode = 'pin';
  const input = { type: 'expense', description: 'Teste', amountInCents: 100, date: '2026-12-10', accountId: 'account-main', categoryId: 'category-home', status: 'pending' };
  snapshot.transactions = [createSingleTransaction(input), ...createRecurringTransactions(input, 'monthly', 4), ...createOpenEndedRecurringTransactions(input, 'monthly')];
  return snapshot;
}

test('limpeza parcial mantém cadastros, saldos iniciais e proteção', () => {
  const snapshot = sample();
  const next = clearFinancialTransactions(snapshot);
  assert.deepEqual(next, { ...snapshot, transactions: [] });
  assert.equal(snapshot.transactions.length, 17);
});

test('cópia e restauração preservam registros e proteção do dispositivo', () => {
  const snapshot = sample();
  const backup = validateRecoveryBackup(clone(createRecoveryBackup(snapshot)));
  assert.equal(backup.snapshot.settings.appLockMode, 'none');
  assert.deepEqual(clone(restoreRecoverySnapshot(backup, snapshot)), clone(snapshot));
});

test('cópias inválidas são rejeitadas sem normalização destrutiva', () => {
  const backup = clone(createRecoveryBackup(sample()));
  const cases = [null, { ...backup, formatVersion: 99 }, { ...backup, snapshot: { ...backup.snapshot, version: 99 } },
    { ...backup, snapshot: { ...backup.snapshot, transactions: [{}] } },
    { ...backup, snapshot: { ...backup.snapshot, transactions: [backup.snapshot.transactions[0], backup.snapshot.transactions[0]] } },
    { ...backup, snapshot: { ...backup.snapshot, transactions: [{ ...backup.snapshot.transactions[0], accountId: 'missing' }] } }];
  for (const value of cases) assert.throws(() => validateRecoveryBackup(value));
});

test('Redux: falha de gravação, backup, restauração, debounce e reset de fábrica', async () => {
  let active = null;
  let recovery = null;
  let failEmpty = false;
  let pinCleared = false;
  const repository = {
    async save(snapshot) {
      if (failEmpty && !snapshot.transactions.length) throw Error('storage failure');
      active = clone(snapshot);
    },
    async loadRecoveryBackup() { return recovery; },
    async saveRecoveryBackup(backup) { recovery = clone(backup); },
    async deleteRecoveryBackup() { recovery = null; },
    async resetToFactory(snapshot) { active = clone(snapshot); recovery = null; },
  };
  const originalLoad = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: repository };
    if (request.endsWith('/notifications/notificationService')) return { notificationService: { sync: async () => {} } };
    if (request.endsWith('/security/securityService')) return { securityService: { clearPin: async () => { pinCleared = true; } } };
    return originalLoad.call(this, request, ...args);
  };
  let api;
  try { api = require('../src/application/store/index'); } finally { Module._load = originalLoad; }
  const { store, replaceLocalData, loadLocalRecoveryBackup } = api;
  const snapshot = sample();
  store.dispatch(accountsReplaced(snapshot.accounts));
  store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(transactionsReplaced(snapshot.transactions));
  store.dispatch(settingsReplaced(snapshot.settings));
  store.dispatch(appHydrated());
  failEmpty = true;
  await assert.rejects(replaceLocalData('transactions', true));
  assert.equal(store.getState().transactions.items.length, active.transactions.length);
  assert.ok(active.transactions.length > 0);
  failEmpty = false;
  const extra = createSingleTransaction({ ...snapshot.transactions[0], description: 'Edição pendente' });
  store.dispatch(transactionAdded(extra));
  await replaceLocalData('transactions', true);
  assert.equal(store.getState().transactions.items.length, 0);
  assert.equal(store.getState().settings.appLockMode, 'pin');
  const saved = await loadLocalRecoveryBackup();
  assert.ok(saved.snapshot.transactions.some((item) => item.id === extra.id));
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(active.transactions.length, 0);
  await replaceLocalData('restore');
  assert.equal(active.transactions.length, saved.snapshot.transactions.length);
  assert.equal(store.getState().settings.appLockMode, 'pin');
  const exported = api.captureRecoveryBackup();
  assert.equal(exported.snapshot.settings.appLockMode, 'none');
  await replaceLocalData('transactions');
  await api.restoreExternalRecoveryBackup(exported);
  assert.deepEqual(active.transactions, clone(exported.snapshot.transactions));
  assert.equal(store.getState().settings.appLockMode, 'pin');
  assert.deepEqual(recovery, clone(saved));
  await assert.rejects(api.restoreExternalRecoveryBackup({ ...exported, formatVersion: 99 }));
  assert.deepEqual(active.transactions, clone(exported.snapshot.transactions));
  await replaceLocalData('transactions');
  failEmpty = false;
  const persisted = clone(active);
  // A falha de armazenamento ocorre antes de modificar o Redux.
  const originalSave = repository.save;
  repository.save = async (value) => {
    if (value.transactions.length) throw Error('storage failure');
    await originalSave(value);
  };
  await assert.rejects(api.restoreExternalRecoveryBackup(exported));
  assert.deepEqual(active, persisted);
  assert.equal(store.getState().transactions.items.length, 0);
  repository.save = originalSave;
  await replaceLocalData('factory');
  assert.deepEqual(active, require('../src/domain/services/subcategoryCatalog').upgradeSubcategoryCatalog(createInitialSnapshot()));
  assert.equal(recovery, null);
  assert.equal(pinCleared, true);
});
