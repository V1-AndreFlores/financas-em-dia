const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planTransfer, validateTransferPairs } = require('../src/domain/services/transferManagement');
const { calculateAccountBalances, calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const { planTransactionBatch } = require('../src/domain/services/transactionBatch');
const { planTransactionDeletion } = require('../src/domain/services/transactionDeletion');
const { planTransactionEdit } = require('../src/domain/services/transactionEditing');
const { planAccountSave } = require('../src/domain/services/accountManagement');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { todayIsoDate, addDaysToIso } = require('../src/shared/utils/date');
const snapshot = createInitialSnapshot();
const date = todayIsoDate();
const accounts = [
  { ...snapshot.accounts[0], id: 'source', type: 'checking', initialBalanceDate: date, initialBalanceInCents: 100000 },
  { ...snapshot.accounts[0], id: 'destination', type: 'cash', isDefault:false, initialBalanceDate: date, initialBalanceInCents: 25000 },
];
const draft = { sourceId: 'source', destinationId: 'destination', date, amountInCents: 30000, status: 'paid', description: 'Transferência teste' };
const clone = value => JSON.parse(JSON.stringify(value));
const save = (changes = {}, items = [], transferId) => planTransfer(items, accounts, { kind: 'save', transferId, draft: { ...draft, ...changes } });

test('transferência: movimenta as duas contas com saldo consolidado invariável', () => {
  const items = save();
  assert.equal(items.length, 2);
  assert.equal(items[0].transferId, items[1].transferId);
  const balances = calculateAccountBalances(accounts, items, date);
  assert.equal(balances[0].balanceInCents, 70000);
  assert.equal(balances[1].balanceInCents, 55000);
  assert.equal(calculateFinancialBalanceSummary(accounts, items, date).consolidatedBalanceInCents, 125000);
  validateTransferPairs(items, accounts);
});

test('transferência: pendência altera somente projeções individuais, não receitas e despesas consolidadas', () => {
  const items = save({ status: 'pending', date: addDaysToIso(date, 1) });
  const end = addDaysToIso(date, 2);
  const balances = calculateAccountBalances(accounts, items, end);
  assert.deepEqual(balances.map(b => b.balanceInCents), [100000, 25000]);
  assert.deepEqual(balances.map(b => b.projectedBalanceInCents), [70000, 55000]);
  const summary = calculateFinancialBalanceSummary(accounts, items, end);
  assert.equal(summary.pendingIncomeThroughPeriodEndInCents, 0);
  assert.equal(summary.pendingExpensesThroughPeriodEndInCents, 0);
  assert.equal(summary.projectedBalanceInCents, 125000);
});

test('transferência: edição, efetivação e exclusão mantêm identificadores e contrapartidas', () => {
  const initial = save({ status: 'pending' });
  const updated = save({ amountInCents: 5000 }, initial, initial[0].transferId);
  assert.deepEqual(updated.map(item => item.id), initial.map(item => item.id));
  assert.ok(updated.every(item => item.status === 'paid' && item.amountInCents === 5000));
  assert.deepEqual(planTransfer(updated, accounts, { kind: 'delete', transferId: initial[0].transferId }), []);
});

test('transferência: rejeita contas iguais, inativas, benefícios, valor e datas inválidos', () => {
  for (const changes of [{ destinationId: 'source' }, { destinationId: 'unknown' }, { amountInCents: 0 }, { amountInCents: 1.5 }, { amountInCents: Infinity }, { date: '2026-02-30' }, { date: addDaysToIso(date, -1) }, { date: addDaysToIso(date, 1) }, { status: 'invalid' }]) assert.throws(() => save(changes));
  for (const changes of [{ isActive: false }, { type: 'benefit' }]) assert.throws(() => planTransfer([], [accounts[0], { ...accounts[1], ...changes }], { kind: 'save', draft }));
});

test('transferência: operações comuns e alterações incompatíveis de conta são bloqueadas', () => {
  const items = save();
  const first = items[0];
  assert.throws(() => planTransactionDeletion(items, first.id, 'single'));
  assert.throws(() => planTransactionEdit(items, { ...first, amountInCents: 1 }, 'single', accounts, snapshot.categories));
  assert.throws(() => planTransactionBatch(items, items.map(item => item.id), { kind: 'status', status: 'pending' }, accounts, snapshot.categories));
  assert.throws(() => planAccountSave(accounts, items, { ...accounts[0], type: 'benefit' }));
  assert.throws(() => planAccountSave(accounts, items, { ...accounts[0], initialBalanceDate: addDaysToIso(date, 1) }));
  assert.doesNotThrow(() => planAccountSave(accounts, items, { ...accounts[0], isActive: false }));
});

test('transferência: backup preserva pares, rejeita órfãos, divergências e metadados indevidos', () => {
  const items = save();
  const data = { ...snapshot, accounts, transactions: items };
  assert.deepEqual(clone(normalizeAppSnapshot(data)), clone(data));
  assert.deepEqual(clone(validateRecoveryBackup(clone(createRecoveryBackup(data))).snapshot), clone(data));
  for (const transactions of [[items[0]], [...items, { ...items[0], id: 'extra' }], [items[0], { ...items[1], amountInCents: 1 }], [items[0], { ...items[1], status: 'pending' }], [items[0], { ...items[1], accountId: items[0].accountId }], [items[0], { ...items[1], transferId: undefined }]]) {
    assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({ ...data, transactions }))));
  }
  assert.doesNotThrow(() => validateRecoveryBackup(clone(createRecoveryBackup(snapshot))));
});

test('transferência: persistência em pares, falha de gravação, revisão obsoleta e bloqueio de exclusão unilateral', async () => {
  let active, fail = false;
  const load = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: { async save(value) {
      if (fail && value.transactions.length) throw Error('storage failure');
      active = clone(value);
    } } };
    if (request.endsWith('/notifications/notificationService')) return { notificationService: { sync: async () => {} } };
    if (request.endsWith('/security/securityService')) return { securityService: {} };
    return load.call(this, request, ...args);
  };
  let api; try { api = require('../src/application/store'); } finally { Module._load = load; }
  const { accountsReplaced, accountDeleted } = require('../src/features/accounts/accountsSlice');
  const { categoriesReplaced } = require('../src/features/categories/categoriesSlice');
  const { transactionsReplaced, transactionDeleted, transactionsDeletedByAccountId, transactionStatusChanged } = require('../src/features/transactions/transactionsSlice');
  const { settingsReplaced } = require('../src/features/settings/settingsSlice');
  const { financialPeriodChanged } = require('../src/features/financialPeriod/financialPeriodSlice');
  const { appHydrated } = require('../src/features/app/appSlice');
  const { store, commitTransfer } = api;
  store.dispatch(accountsReplaced(accounts)); store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings)); store.dispatch(transactionsReplaced([]));
  store.dispatch(appHydrated()); store.dispatch(financialPeriodChanged(2));
  const state = store.getState(); const operation = { kind: 'save', draft };
  await assert.rejects(commitTransfer(operation, [], state.accounts.items), /mudaram/);
  fail = true;
  await assert.rejects(commitTransfer(operation, state.transactions.items, state.accounts.items));
  assert.equal(store.getState().transactions.items, state.transactions.items);
  assert.equal(active.transactions.length, 0);
  fail = false;
  await commitTransfer(operation, state.transactions.items, state.accounts.items);
  const updated = store.getState();
  assert.equal(updated.financialPeriod.monthOffset, 2);
  assert.equal(updated.transactions.items.length, 2);
  assert.deepEqual(active.transactions, clone(updated.transactions.items));
  const id = updated.transactions.items[0].id;
  store.dispatch(transactionDeleted(id)); store.dispatch(transactionStatusChanged({ id, status: 'pending' }));
  store.dispatch(transactionsDeletedByAccountId('source')); store.dispatch(accountDeleted('source'));
  assert.equal(store.getState().transactions.items, updated.transactions.items);
  assert.equal(store.getState().accounts.items, updated.accounts.items);
});
