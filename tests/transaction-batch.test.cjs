const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planTransactionBatch, pendingInstallmentIds } = require('../src/domain/services/transactionBatch');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { createSingleTransaction, createInstallmentTransactions, createOpenEndedRecurringTransactions, extendOpenEndedRecurringTransactions } = require('../src/shared/utils/transactionSeries');
const { createRecoveryBackup } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { todayIsoDate, addMonthsToIso } = require('../src/shared/utils/date');
const snapshot = createInitialSnapshot();
const input = { type: 'expense', description: 'Teste', amountInCents: 12345, date: '2026-01-31', categoryId: 'category-home', accountId: 'account-main', status: 'pending' };
const clone = value => JSON.parse(JSON.stringify(value));
const plan = (items, ids, operation) => planTransactionBatch(items, ids, operation, snapshot.accounts, snapshot.categories);

test('lote: edição explícita preserva efetivados, outros campos e lançamentos não selecionados', () => {
  const items = [createSingleTransaction(input), createSingleTransaction({ ...input, status: 'paid' }), ...createInstallmentTransactions(input, 3, 1)];
  const before = clone(items);
  const result = plan(items, [items[0].id, items[1].id, items[3].id], { kind: 'edit', changes: { description: 'Nova', amountInCents: 12000 } });
  assert.equal(result.affectedCount, 2);
  assert.equal(result.preservedPaidCount, 1);
  assert.equal(result.items[1], items[1]);
  assert.equal(result.items[2], items[2]);
  assert.equal(result.items[4], items[4]);
  assert.equal(result.items[3].description, 'Nova');
  assert.equal(result.items[3].date, items[3].date);
  assert.deepEqual(result.items[3].installment, items[3].installment);
  assert.deepEqual(clone(items), before);
});

test('lote: edição e exclusão da última ocorrência não alteram modelo futuro e preservam exclusões no backup', () => {
  const series = createOpenEndedRecurringTransactions(input, 'monthly');
  const expected = extendOpenEndedRecurringTransactions(series, '2027-02-01')[0];
  const last = series.at(-1);
  const edited = plan(series, [last.id], { kind: 'edit', changes: { date: '2029-01-01', amountInCents: 999, description: 'Exceção' } }).items;
  const deleted = plan(edited, [last.id, series[4].id], { kind: 'delete' });
  assert.equal(deleted.affectedCount, 2);
  const restored = validateRecoveryBackup(clone(createRecoveryBackup({ ...snapshot, transactions: deleted.items }))).snapshot.transactions;
  assert.ok(restored.every(item => item.recurring.excludedOccurrences.includes(12) && item.recurring.excludedOccurrences.includes(5)));
  const next = extendOpenEndedRecurringTransactions(restored, '2027-02-01')[0];
  assert.equal(next.recurring.current, expected.recurring.current);
  assert.equal(next.date, expected.date);
  assert.equal(next.amountInCents, expected.amountInCents);
  assert.equal(next.description, expected.description);
});

test('lote: exclusão preserva efetivados e rejeita remoção completa de recorrência aberta', () => {
  const series = createOpenEndedRecurringTransactions(input, 'monthly');
  const paid = createSingleTransaction({ ...input, status: 'paid' });
  assert.throws(() => plan(series, series.map(item => item.id), { kind: 'delete' }), /Encerre/);
  const result = plan([...series, paid], [series[0].id, paid.id], { kind: 'delete' });
  assert.equal(result.affectedCount, 1);
  assert.equal(result.preservedPaidCount, 1);
  assert.equal(result.items.at(-1), paid);
  assert.equal(result.items.length, series.length);
});

test('lote: situação altera somente seleção e mantém valores e datas', () => {
  const items = createInstallmentTransactions(input, 4, 1);
  const result = plan(items, [items[1].id, items[3].id], { kind: 'status', status: 'paid' });
  assert.equal(result.affectedCount, 2);
  assert.equal(result.items[1].status, 'paid');
  assert.equal(result.items[0], items[0]);
  assert.equal(result.items[3].date, items[3].date);
  assert.equal(result.items[3].amountInCents, items[3].amountInCents);
  assert.equal(plan(result.items, [items[1].id], { kind: 'status', status: 'pending' }).items[1].status, 'pending');
  assert.equal(plan(result.items, [items[1].id], { kind: 'status', status: 'paid' }).items, result.items);
});

test('lote: valida seleção, campos, contas, categoria e datas antes da gravação', () => {
  const expense = createSingleTransaction(input);
  const income = createSingleTransaction({ ...input, type: 'income', categoryId: 'category-salary' });
  const items = [expense, income];
  for (const changes of [{ date: '2026-02-30' }, { categoryId: 'category-home' }, { accountId: 'invalid' }, { amountInCents: 0 }, { status: 'paid' }]) {
    assert.throws(() => plan(items, items.map(item => item.id), { kind: 'edit', changes }));
  }
  assert.throws(() => plan(items, [expense.id, 'absent'], { kind: 'delete' }));
  assert.throws(() => plan(items, [], { kind: 'delete' }));
  assert.equal(plan(items, [expense.id, expense.id], { kind: 'delete' }).affectedCount, 1);
});

test('lote: antecipação nominal registra pagamento sem alterar as demais parcelas', () => {
  const today = todayIsoDate();
  const items = createInstallmentTransactions({ ...input, date: addMonthsToIso(today, 1) }, 4, 1);
  const result = plan(items, [items[1].id, items[3].id], { kind: 'settle', mode: 'selected', date: today });
  assert.equal(result.settlementTotal, 24690);
  assert.equal(result.affectedCount, 2);
  assert.equal(result.items[1].date, today);
  assert.equal(result.items[3].status, 'paid');
  assert.equal(result.items[0], items[0]);
  assert.deepEqual(result.items[1].installment, items[1].installment);
  assert.throws(() => plan(items, [items[0].id], { kind: 'settle', mode: 'selected', date: addMonthsToIso(today, 2) }));
  const overdue = { ...items[0], date: addMonthsToIso(today, -1) };
  assert.throws(() => plan([overdue], [overdue.id], { kind: 'settle', mode: 'selected', date: today }));
});

test('lote: quitação exige todas as pendências da mesma série e preserva histórico', () => {
  const today = todayIsoDate();
  const series = createInstallmentTransactions({ ...input, date: addMonthsToIso(today, -2), status: 'paid' }, 5, 1);
  const unrelated = createInstallmentTransactions(input, 2, 1);
  const items = [...series, ...unrelated];
  const ids = pendingInstallmentIds(items, series[0].id);
  assert.equal(ids.length, 4);
  const op = { kind: 'settle', mode: 'all', date: today };
  assert.throws(() => plan(items, ids.slice(1), op));
  assert.throws(() => plan(items, [...ids, unrelated[0].id], op));
  const result = plan(items, ids, op);
  assert.equal(result.settlementTotal, 49380);
  assert.equal(result.items[0], series[0]);
  assert.ok(result.items.slice(1, 5).every(item => item.status === 'paid' && item.date === today));
  assert.equal(result.items[5], unrelated[0]);
  assert.deepEqual(pendingInstallmentIds(result.items, series[0].id), []);
  assert.deepEqual(pendingInstallmentIds([series[0], { ...series[1], type: 'income' }], series[0].id), []);
});

test('lote: persistência rejeita revisão obsoleta e não altera Redux quando gravação falha', async () => {
  let active;
  let fail = false;
  let notifications = 0;
  const load = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: { async save(value) {
      if (fail && value.transactions.some(item => item.description === 'Mudou')) throw Error('storage failure');
      active = clone(value);
    } } };
    if (request.endsWith('/notifications/notificationService')) return { notificationService: { sync: async () => { notifications++; } } };
    if (request.endsWith('/security/securityService')) return { securityService: {} };
    return load.call(this, request, ...args);
  };
  let api;
  try { api = require('../src/application/store'); } finally { Module._load = load; }
  const { accountsReplaced } = require('../src/features/accounts/accountsSlice');
  const { categoriesReplaced } = require('../src/features/categories/categoriesSlice');
  const { transactionsReplaced } = require('../src/features/transactions/transactionsSlice');
  const { settingsReplaced } = require('../src/features/settings/settingsSlice');
  const { financialPeriodChanged } = require('../src/features/financialPeriod/financialPeriodSlice');
  const { appHydrated } = require('../src/features/app/appSlice');
  const { store, commitTransactionBatch } = api;
  store.dispatch(accountsReplaced(snapshot.accounts)); store.dispatch(categoriesReplaced(snapshot.categories));
  store.dispatch(settingsReplaced(snapshot.settings)); store.dispatch(transactionsReplaced(createInstallmentTransactions(input, 4, 1)));
  store.dispatch(appHydrated()); store.dispatch(financialPeriodChanged(2));
  const state = store.getState(); const before = state.transactions.items;
  const ids = before.slice(0, 2).map(item => item.id);
  const op = { kind: 'edit', changes: { description: 'Mudou' } };
  await assert.rejects(commitTransactionBatch(ids, op, [...before], state.accounts.items, state.categories.items));
  fail = true;
  await assert.rejects(commitTransactionBatch(ids, op, before, state.accounts.items, state.categories.items));
  assert.equal(store.getState().transactions.items, before);
  assert.deepEqual(active.transactions, clone(before)); assert.equal(notifications, 0);
  fail = false;
  const result = await commitTransactionBatch(ids, op, before, state.accounts.items, state.categories.items);
  assert.equal(result.affectedCount, 2); assert.equal(notifications, 1);
  assert.equal(store.getState().financialPeriod.monthOffset, 2);
  assert.deepEqual(active.transactions, clone(store.getState().transactions.items));
});

test('lote: quitação nominal transfere pendências para efetivados sem duplicar despesas no saldo final', () => {
  const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
  const today = todayIsoDate();
  const items = createInstallmentTransactions({ ...input, date: addMonthsToIso(today, 1) }, 3, 1);
  const result = plan(items, items.map(item => item.id), { kind: 'settle', mode: 'all', date: today });
  const end = addMonthsToIso(today, 6);
  const before = calculateFinancialBalanceSummary(snapshot.accounts, items, end);
  const after = calculateFinancialBalanceSummary(snapshot.accounts, result.items, end);
  assert.equal(after.projectedBalanceInCents, before.projectedBalanceInCents);
  assert.equal(after.pendingExpensesThroughPeriodEndInCents, 0);
  assert.equal(after.consolidatedBalanceInCents, before.consolidatedBalanceInCents - result.settlementTotal);
  assert.equal(calculateFinancialBalanceSummary(snapshot.accounts, result.items, today).pendingExpensesThroughPeriodEndInCents, 0);
});
