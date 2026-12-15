const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planDebtOperation, validateDebts, summarizeReportedDebts } = require('../src/domain/services/debtManagement');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const base = createInitialSnapshot();
const clone = value => JSON.parse(JSON.stringify(value));
const now = '2026-01-15T12:00:00.000Z';
const today = '2026-01-15';
const debt = { id: 'debt-1', creditor: 'Credor fictício', description: 'Contrato de teste', kind: 'payroll',
  originalAmountInCents: 500000, reportedBalanceInCents: 350000, balanceDate: today, monthlyInterestBasisPoints: 199,
  nextDueDate: '2026-02-15', remainingInstallments: 10, installmentAmountInCents: 40000,
  isPayrollDeducted: true, isNegativated: false, priority: 'normal', createdAt: now, updatedAt: now };
const save = (items, draft) => planDebtOperation(items, {type: 'save', draft}, today);

test('dívidas: cadastro, edição e exclusão explícita preservam os demais registros e a identidade', () => {
  const other = {...debt, id: 'debt-2', kind: 'agreement', isPayrollDeducted: false};
  const items = save([other], debt);
  assert.deepEqual(items, [other, debt]);
  const draft = {...debt, creditor: 'Novo credor', priority: 'high', createdAt: '2026-01-16T00:00:00Z'};
  const edited = save(items, draft);
  assert.equal(edited[0], other);
  assert.equal(edited[1].createdAt, now);
  assert.equal(edited[1].priority, 'high');
  assert.deepEqual(planDebtOperation(edited, {type: 'delete', id: debt.id}, today), [other]);
  assert.throws(() => planDebtOperation(edited, {type: 'delete', id: 'missing'}, today));
  assert.deepEqual(items, [other, debt]);
});

test('dívidas: saldo informado não é estimado pelo valor contratado ou pelo total nominal das parcelas', () => {
  const larger = {...debt, reportedBalanceInCents: 600000, isNegativated: true};
  const other = {...debt, id: 'debt-2', kind: 'overdue', isPayrollDeducted: false, isNegativated: true,
    reportedBalanceInCents: 50000, originalAmountInCents: undefined, nextDueDate: undefined,
    remainingInstallments: undefined, installmentAmountInCents: undefined, monthlyInterestBasisPoints: undefined};
  const items = save([larger], other);
  assert.deepEqual(summarizeReportedDebts(items), {totalInCents: 650000, negativatedInCents: 650000, payrollInCents: 600000});
  assert.equal(items[1].originalAmountInCents, undefined);
  assert.equal(items[1].nextDueDate, undefined);
  assert.equal(items[0].reportedBalanceInCents, 600000);
});

test('dívidas: rejeita valores, referências, taxa, datas, duplicidade e consignado incoerente', () => {
  for (const changes of [{id: ''}, {creditor: ' '}, {description: ' a'}, {kind: 'invalid'}, {priority: 'urgent'},
    {reportedBalanceInCents: 0}, {reportedBalanceInCents: -1}, {reportedBalanceInCents: 1.2}, {reportedBalanceInCents: Infinity},
    {originalAmountInCents: 0}, {monthlyInterestBasisPoints: -1}, {monthlyInterestBasisPoints: 1.1},
    {balanceDate: '2026-01-16'}, {balanceDate: '2026-02-30'}, {nextDueDate: '2026-02-30'},
    {remainingInstallments: 0}, {remainingInstallments: 1201}, {installmentAmountInCents: 0},
    {isPayrollDeducted: false}, {isNegativated: 'true'}, {updatedAt: 'invalid'}]) {
    assert.throws(() => save([], {...debt, ...changes}));
  }
  assert.throws(() => validateDebts([debt, debt]));
  assert.throws(() => validateDebts(null));
  assert.throws(() => save([{...debt, id: 'big', reportedBalanceInCents: Number.MAX_SAFE_INTEGER}], debt));
  assert.equal(save([], {...debt, monthlyInterestBasisPoints: 0})[0].monthlyInterestBasisPoints, 0);
});

test('dívidas: backup preserva registros, rejeita campos extras e mantém versões anteriores', () => {
  assert.deepEqual(normalizeAppSnapshot(base), base);
  const updated = {...base, debts: [debt]};
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(updated))).snapshot, updated);
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...updated, debts: [{...debt, password: 'x'}]}))));
  assert.throws(() => normalizeAppSnapshot({...base, debts: [debt, debt]}));
  assert.equal(clearFinancialTransactions(updated).debts, undefined);
  assert.deepEqual(clearFinancialTransactions(updated).accounts, base.accounts);
  assert.deepEqual(clearFinancialTransactions(updated).categories, base.categories);
  assert.equal(createInitialSnapshot().debts, undefined);
});

test('dívidas: cadastro e consignado não movimentam caixa nem criam despesas duplicadas', () => {
  const updated = {...base, debts: save([], debt)};
  assert.deepEqual(updated.transactions, []);
  assert.deepEqual(calculateFinancialBalanceSummary(updated.accounts, updated.transactions, today),
    calculateFinancialBalanceSummary(base.accounts, base.transactions, today));
});

test('dívidas: persistência antes do Redux, revisão obsoleta, restauração, limpeza e falha de gravação', async () => {
  let persisted;
  let fail = false;
  const load = Module._load;
  Module._load = function (request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return { appDataRepository: { async save(value) {
      if (fail && value.debts?.some(item => item.creditor === 'Alterado')) throw Error('storage failure');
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
  const { debtsReplaced } = require('../src/features/debts/debtsSlice');
  const { appHydrated } = require('../src/features/app/appSlice');
  const { store, commitDebt, captureRecoveryBackup, replaceLocalData, restoreExternalRecoveryBackup } = api;
  store.dispatch(accountsReplaced(base.accounts)); store.dispatch(categoriesReplaced(base.categories));
  store.dispatch(settingsReplaced(base.settings)); store.dispatch(debtsReplaced([debt])); store.dispatch(appHydrated());
  const state = store.getState();
  const operation = {type: 'save', draft: {...debt, creditor: 'Alterado'}};
  await assert.rejects(commitDebt(operation, [...state.debts.items]));
  fail = true;
  await assert.rejects(commitDebt(operation, state.debts.items));
  assert.equal(store.getState().debts.items, state.debts.items);
  assert.deepEqual(persisted.debts, [debt]);
  fail = false;
  await commitDebt(operation, state.debts.items);
  assert.deepEqual(persisted.debts, [operation.draft]);
  assert.deepEqual(store.getState().debts.items, [operation.draft]);
  assert.deepEqual(persisted.transactions, []);
  store.dispatch(debtsReplaced([]));
  assert.deepEqual(store.getState().debts.items, [operation.draft]);
  const backup = captureRecoveryBackup();
  await replaceLocalData('transactions');
  assert.deepEqual(store.getState().debts.items, []);
  assert.equal(persisted.debts, undefined);
  await restoreExternalRecoveryBackup(backup);
  assert.deepEqual(store.getState().debts.items, [operation.draft]);
  await commitDebt({type: 'delete', id: debt.id}, store.getState().debts.items);
  assert.equal(persisted.debts, undefined);
  await restoreExternalRecoveryBackup(backup);
  await replaceLocalData('factory');
  assert.equal(persisted.debts, undefined);
  assert.deepEqual(store.getState().debts.items, []);
});
