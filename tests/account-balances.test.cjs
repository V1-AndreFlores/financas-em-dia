const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { calculateAccountBalances, calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const { accountHasTransactionLinks, planAccountDelete, planAccountSave } = require('../src/domain/services/accountManagement');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createSingleTransaction, createOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const snapshot = createInitialSnapshot();
const clone = value => JSON.parse(JSON.stringify(value));
const bank = { ...snapshot.accounts[0], initialBalanceDate: '2026-06-01', initialBalanceInCents: 10000, overdraftLimitInCents: 50000 };
const benefit = { ...bank, id: 'benefit', type: 'benefit', isDefault:false, overdraftLimitInCents: undefined, initialBalanceInCents: 20000 };
const cash = { ...snapshot.accounts[0], id: 'account-cash', name: 'Dinheiro', type: 'cash', isDefault:false, initialBalanceDate: '2026-06-01', initialBalanceInCents: 1000 };
const entry = (changes = {}) => createSingleTransaction({ type: 'expense', description: 'Teste', amountInCents: 1000,
  date: '2026-06-02', categoryId: 'category-home', accountId: bank.id, status: 'paid', ...changes });

test('contas: saldo inicial é abertura da data; efetivados anteriores não duplicam, pendências anteriores permanecem', () => {
  const entries = [entry({ date: '2026-05-30' }), entry({ date: '2026-06-01', type: 'income', categoryId: 'category-salary', amountInCents: 5000 }),
    entry(), entry({ date: '2026-05-30', status: 'pending', amountInCents: 2000 }), entry({ date: '2026-07-01' })];
  const [balance] = calculateAccountBalances([bank], entries, '2026-06-30');
  assert.equal(balance.balanceInCents, 14000);
  assert.equal(balance.projectedBalanceInCents, 12000);
  assert.equal(balance.pendingExpensesInCents, 2000);
  const before = calculateFinancialBalanceSummary([bank], entries, '2026-05-31');
  assert.equal(before.unknownAccountCount, 1);
  assert.equal(before.consolidatedBalanceInCents, 0);
  assert.equal(before.overdraftAvailableInCents, 0);
});

test('contas: benefícios, recursos próprios e crédito não se confundem; limite excedido não gera crédito negativo', () => {
  const accounts = [bank, benefit, cash];
  const entries = [entry({ amountInCents: 25000 }), entry({ accountId: benefit.id, amountInCents: 3000 })];
  const balance = calculateFinancialBalanceSummary(accounts, entries, '2026-06-30');
  assert.equal(balance.bankBalanceInCents, -14000);
  assert.equal(balance.benefitBalanceInCents, 17000);
  assert.equal(balance.consolidatedBalanceInCents, 3000);
  assert.equal(balance.availableOwnFundsInCents, 1000);
  assert.equal(balance.availableBenefitsInCents, 17000);
  assert.equal(balance.overdraftUsedInCents, 15000);
  assert.equal(balance.overdraftAvailableInCents, 35000);
  const over = calculateAccountBalances([bank], [entry({ amountInCents: 100000 })], '2026-06-30')[0];
  assert.equal(over.overdraftUsedInCents, 50000);
  assert.equal(over.overdraftAvailableInCents, 0);
  assert.equal(over.balanceInCents, -90000);
});

test('contas: inativação mantém histórico e saldo contábil, retira disponibilidade; reativação restaura', () => {
  const entries = [entry()];
  const archived = planAccountSave([bank, cash], entries, { ...bank, isActive: false });
  const before = calculateFinancialBalanceSummary([bank, cash], entries, '2026-06-30');
  const after = calculateFinancialBalanceSummary(archived, entries, '2026-06-30');
  assert.equal(after.consolidatedBalanceInCents, before.consolidatedBalanceInCents);
  assert.equal(after.availableOwnFundsInCents, 1000);
  assert.equal(after.overdraftAvailableInCents, 0);
  assert.deepEqual(archived[1], {...cash,isDefault:true});
  assert.equal(archived[0].isDefault,false);
  assert.deepEqual(planAccountSave(archived, entries, {...archived[0],isActive:true}), [{...bank,isDefault:false}, {...cash,isDefault:true}]);
});

test('contas: bloqueia inativação com pendências ou recorrência aberta, inclusive modelo de outra conta', () => {
  const draft = { ...bank, isActive: false };
  assert.throws(() => planAccountSave([bank], [entry({ status: 'pending' })], draft), /pendentes/);
  const series = createOpenEndedRecurringTransactions({ ...entry(), status: 'paid' }, 'monthly');
  assert.throws(() => planAccountSave([bank], series, draft), /recorrências/);
  const occurrence = { ...series[0], accountId: cash.id, recurring: { ...series[0].recurring, template: {
    anchorOccurrence: 1, date: series[0].date, type: 'expense', description: 'Teste', amountInCents: 1000,
    categoryId: 'category-home', accountId: bank.id,
  } } };
  assert.throws(() => planAccountSave([bank, cash], [occurrence], draft), /recorrências/);
});

test('UX10M3: exclusão protege lançamentos efetivados, pendentes e modelos futuros', () => {
  const paid = entry();
  assert.equal(accountHasTransactionLinks([paid], bank.id), true);
  assert.throws(() => planAccountDelete([bank, cash], [paid], bank.id), /vinculados/);
  assert.throws(() => planAccountDelete([bank, cash], [entry({ status: 'pending' })], bank.id), /vinculados/);
  const series = createOpenEndedRecurringTransactions({ ...paid, date: '2026-06-30', status: 'pending' }, 'monthly', true);
  const moved = { ...series[0], accountId: cash.id };
  assert.equal(accountHasTransactionLinks([moved], bank.id), true);
  assert.throws(() => planAccountDelete([bank, cash], [moved], bank.id), /vinculados/);
  const accounts = [bank, cash];
  assert.deepEqual(planAccountDelete(accounts, [paid], cash.id), [bank]);
  assert.equal(accounts.length, 2);
  assert.throws(() => planAccountDelete(accounts, [], 'missing'), /encontrada/);
});

test('contas: saldo inicial negativo e limite sobrevivem à normalização e backup; versões antigas continuam válidas', () => {
  const updated = { ...snapshot, accounts: [{ ...bank, initialBalanceInCents: -5000 }, benefit, cash] };
  const restored = validateRecoveryBackup(clone(createRecoveryBackup(updated))).snapshot;
  assert.equal(restored.accounts[0].initialBalanceInCents, -5000);
  assert.equal(restored.accounts[0].overdraftLimitInCents, 50000);
  assert.equal(restored.accounts[1].overdraftLimitInCents, undefined);
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(snapshot))).snapshot, snapshot);
  assert.deepEqual(normalizeAppSnapshot(snapshot), snapshot);
  for (const invalid of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => planAccountSave([bank], [], { ...bank, overdraftLimitInCents: invalid }));
    assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({ ...snapshot, accounts: [{ ...bank, overdraftLimitInCents: invalid }] }))));
  }
  assert.throws(() => planAccountSave([benefit], [], { ...benefit, overdraftLimitInCents: 1000 }));
});

test('contas: persistência rejeita revisão obsoleta e mantém Redux em falha de gravação', async () => {
  let active;
  let fail = false;
  let failDelete = false;
  const load = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: { async save(value) {
      if (fail && value.accounts.some(item => item.name === 'Alterada')) throw Error('storage failure');
      if (failDelete && !value.accounts.some(item => item.id === cash.id)) throw Error('storage failure');
      active = clone(value);
    } } };
    if (request.endsWith('/notifications/notificationService')) return { notificationService: { sync: async () => {} } };
    if (request.endsWith('/security/securityService')) return { securityService: {} };
    return load.call(this, request, ...args);
  };
  let api;
  try { api = require('../src/application/store'); } finally { Module._load = load; }
  const { accountsReplaced, accountDeleted } = require('../src/features/accounts/accountsSlice');
  const { categoriesReplaced } = require('../src/features/categories/categoriesSlice');
  const { transactionsReplaced, transactionsDeletedByAccountId } = require('../src/features/transactions/transactionsSlice');
  const { settingsReplaced } = require('../src/features/settings/settingsSlice');
  const { financialPeriodChanged } = require('../src/features/financialPeriod/financialPeriodSlice');
  const { appHydrated } = require('../src/features/app/appSlice');
  const { store, commitAccount, deleteAccount } = api;
  store.dispatch(accountsReplaced([bank, cash])); store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings)); store.dispatch(transactionsReplaced([entry()]));
  store.dispatch(appHydrated()); store.dispatch(financialPeriodChanged(2));
  const state = store.getState(); const draft = { ...bank, name: 'Alterada' };
  await assert.rejects(commitAccount(draft, [...state.accounts.items], state.transactions.items));
  fail = true;
  await assert.rejects(commitAccount(draft, state.accounts.items, state.transactions.items));
  assert.equal(store.getState().accounts.items, state.accounts.items);
  assert.deepEqual(active.accounts, clone(state.accounts.items));
  fail = false;
  await commitAccount(draft, state.accounts.items, state.transactions.items);
  assert.equal(store.getState().financialPeriod.monthOffset, 2);
  assert.equal(store.getState().transactions.items, state.transactions.items);
  assert.deepEqual(active.accounts, clone(store.getState().accounts.items));
  const beforeDelete = store.getState();
  store.dispatch(transactionsDeletedByAccountId(bank.id));
  store.dispatch(accountDeleted(bank.id));
  assert.equal(store.getState().transactions.items, beforeDelete.transactions.items);
  assert.equal(store.getState().accounts.items, beforeDelete.accounts.items);
  await assert.rejects(deleteAccount(bank.id, beforeDelete.accounts.items, beforeDelete.transactions.items), /vinculados/);
  await assert.rejects(deleteAccount(cash.id, [...beforeDelete.accounts.items], beforeDelete.transactions.items), /mudaram/);
  failDelete = true;
  await assert.rejects(deleteAccount(cash.id, beforeDelete.accounts.items, beforeDelete.transactions.items), /storage failure/);
  assert.equal(store.getState().accounts.items, beforeDelete.accounts.items);
  assert.equal(store.getState().transactions.items, beforeDelete.transactions.items);
  assert.deepEqual(active.accounts, clone(beforeDelete.accounts.items));
  failDelete = false;
  await deleteAccount(cash.id, beforeDelete.accounts.items, beforeDelete.transactions.items);
  assert.equal(store.getState().financialPeriod.monthOffset, 2);
  assert.equal(store.getState().transactions.items, beforeDelete.transactions.items);
  assert.deepEqual(active.accounts, clone(store.getState().accounts.items));
  assert.deepEqual(store.getState().accounts.items.map(a=>a.id), [bank.id]);
});
