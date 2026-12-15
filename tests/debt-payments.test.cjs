const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { planDebtOperation, summarizeReportedDebts } = require('../src/domain/services/debtManagement');
const { debtOutstanding, debtInstallments, withDebtPaymentTransactions, summarizeDebtCommitments } = require('../src/domain/services/debtPayments');
const { calculateFinancialBalanceSummary } = require('../src/domain/services/financialBalance');
const { createInitialSnapshot } = require('../src/infrastructure/seed/createInitialSnapshot');
const { normalizeAppSnapshot } = require('../src/infrastructure/seed/normalizeAppSnapshot');
const { validateRecoveryBackup } = require('../src/infrastructure/seed/validateRecoveryBackup');
const { createRecoveryBackup, clearFinancialTransactions } = require('../src/domain/services/dataMaintenance');
const clone = value => JSON.parse(JSON.stringify(value));
const today = '2026-03-20', now = `${today}T12:00:00Z`;
const base = createInitialSnapshot();
const account = {...base.accounts[0], id: 'bank', type: 'checking', isActive: true, initialBalanceDate: '2026-01-01', initialBalanceInCents: 100000};
const accounts = [account];
const debt = { id: 'd1', creditor: 'Credor', description: 'Contrato', kind: 'personal', reportedBalanceInCents: 25000,
  balanceDate: '2026-01-01', nextDueDate: '2026-01-31', remainingInstallments: 3, installmentAmountInCents: 10000,
  isPayrollDeducted: false, isNegativated: false, priority: 'normal', createdAt: now, updatedAt: now };
const payment = {id: 'p1', installment: 1, amountInCents: 4000, principalReductionInCents: 3000,
  mode: 'bank', accountId: account.id, paymentDate: '2026-02-01', createdAt: now};
const pay = (items, p = payment, id = debt.id, accts = accounts) => planDebtOperation(items, {type: 'pay', id, payment: p}, today, accts);
const reverse = (items, paymentId = payment.id) => planDebtOperation(items, {type: 'reverse', id: debt.id, paymentId}, today, accounts);

test('parcelas de dívida: calendário mensal, meses curtos, pagamento parcial e saldo por data', () => {
  const [updated] = pay([debt]);
  assert.deepEqual(debtInstallments(updated, today).map(p => [p.dueDate, p.outstandingInCents, p.status]),
    [['2026-01-31', 6000, 'overdue'], ['2026-02-28', 10000, 'overdue'], ['2026-03-31', 10000, 'pending']]);
  assert.equal(debtOutstanding(updated), 22000);
  assert.equal(debtOutstanding(updated, '2026-01-31'), 25000);
  assert.equal(debtInstallments(updated, '2026-01-31')[0].outstandingInCents, 10000);
  const [full] = pay([updated], {...payment, id: 'p2', amountInCents: 6000, principalReductionInCents: 5000});
  assert.equal(debtInstallments(full, today)[0].status, 'paid');
  assert.equal(debtOutstanding(full), 17000);
  assert.equal(summarizeReportedDebts([full]).totalInCents, 17000);
  assert.equal(debt.nextDueDate, '2026-01-31');
});

test('parcelas de dívida: rejeita duplicidade, excesso, conta inválida, data e redução incoerentes', () => {
  const updated = pay([debt]);
  assert.throws(() => pay(updated));
  for (const changes of [{amountInCents: 7000}, {amountInCents: 0}, {principalReductionInCents: -1}, {principalReductionInCents: 4001},
    {paymentDate: '2025-12-31'}, {paymentDate: '2026-03-21'}, {paymentDate: '2026-02-30'}, {installment: 4}, {installment: undefined},
    {accountId: 'missing'}, {mode: 'recordOnly'}, {mode: 'invalid'}]) {
    assert.throws(() => pay(updated, {...payment, id: 'p2', ...changes}));
  }
  assert.throws(() => pay([debt], payment, debt.id, [{...account, isActive: false}]));
  assert.throws(() => pay([debt], payment, debt.id, [{...account, type: 'benefit'}]));
  assert.throws(() => pay([debt], payment, debt.id, [{...account, initialBalanceDate: '2026-02-02'}]));
  assert.throws(() => pay([{...debt, reportedBalanceInCents: 1000}]));
});

test('parcelas de dívida: consignado e pagamento já contabilizado não duplicam caixa; reversão restaura saldo', () => {
  const payroll = {...debt, id: 'd2', kind: 'payroll', isPayrollDeducted: true};
  assert.throws(() => pay([payroll], payment, payroll.id));
  const recorded = {...payment, mode: 'recordOnly', accountId: undefined};
  const items = pay(pay([debt, payroll]), recorded, payroll.id);
  const movements = withDebtPaymentTransactions([], items);
  assert.equal(movements.length, 1);
  assert.equal(movements[0].amountInCents, 4000);
  assert.equal(calculateFinancialBalanceSummary(accounts, movements, today).consolidatedBalanceInCents, 96000);
  assert.equal(debtOutstanding(items[1]), 22000);
  const reversed = reverse(items);
  assert.deepEqual(reversed[0], debt);
  assert.deepEqual(withDebtPaymentTransactions([], reversed), []);
  assert.equal(debtOutstanding(reversed[1]), 22000);
  const [already] = pay([debt], recorded);
  assert.equal(withDebtPaymentTransactions([], [already]).length, 0);
});

test('parcelas de dívida: projeção separa folha, compromissos anteriores e dívidas sem cronograma', () => {
  const payroll = {...debt, id: 'd2', kind: 'payroll', isPayrollDeducted: true};
  const noSchedule = {...debt, id: 'd3', nextDueDate: undefined, remainingInstallments: undefined, installmentAmountInCents: undefined};
  const items = pay([debt, payroll, noSchedule]);
  assert.deepEqual(summarizeDebtCommitments(items, '2026-03-01', '2026-03-31'), {
    directDueInCents: 10000, directOverdueInCents: 16000, payrollDueInCents: 10000, payrollOverdueInCents: 20000, withoutSchedule: 1});
  const [paid] = pay([noSchedule], {...payment, installment: undefined}, noSchedule.id);
  assert.equal(debtOutstanding(paid), 22000);
  assert.deepEqual(debtInstallments(paid, today), []);
});

test('parcelas de dívida: proteção do histórico e backup com referências válidas', () => {
  const items = pay([debt]);
  assert.throws(() => planDebtOperation(items, {type: 'delete', id: debt.id}, today));
  assert.throws(() => planDebtOperation(items, {type: 'save', draft: {...debt, reportedBalanceInCents: 1}}, today));
  assert.throws(() => planDebtOperation(items, {type: 'save', draft: {...debt, payments: []}}, today));
  const renamed = planDebtOperation(items, {type: 'save', draft: {...debt, creditor: 'Outro nome'}}, today);
  assert.deepEqual(renamed[0].payments, items[0].payments);
  const snapshot = {...base, accounts, debts: items};
  assert.deepEqual(validateRecoveryBackup(clone(createRecoveryBackup(snapshot))).snapshot, snapshot);
  assert.throws(() => normalizeAppSnapshot({...snapshot, accounts: []}));
  assert.throws(() => validateRecoveryBackup(clone(createRecoveryBackup({...snapshot, debts: [{...items[0], payments: [{...payment, secret: 'x'}]}]}))));
  assert.equal(clearFinancialTransactions(snapshot).debts, undefined);
});

test('parcelas de dívida: persistência atômica, revisão obsoleta, proteção da conta e restauração', async () => {
  let persisted, fail = false;
  const load = Module._load;
  Module._load = function(request, ...args) {
    if (request.endsWith('/persistence/appDataRepository')) return {appDataRepository: {async save(value) {
      if (fail && value.debts?.[0]?.payments?.length) throw Error('storage failure');
      persisted = clone(value);
    }, async resetToFactory(value) {persisted = clone(value);} }};
    if (request.endsWith('/notifications/notificationService')) return {notificationService: {sync: async () => {}}};
    if (request.endsWith('/security/securityService')) return {securityService: {clearPin: async () => {}}};
    return load.call(this, request, ...args);
  };
  let api;
  try {api = require('../src/application/store');} finally {Module._load = load;}
  const {accountsReplaced, accountDeleted, accountUpdated} = require('../src/features/accounts/accountsSlice');
  const {categoriesReplaced} = require('../src/features/categories/categoriesSlice');
  const {settingsReplaced} = require('../src/features/settings/settingsSlice');
  const {debtsReplaced} = require('../src/features/debts/debtsSlice');
  const {appHydrated} = require('../src/features/app/appSlice');
  const {store, commitDebt, commitAccount, captureRecoveryBackup, restoreExternalRecoveryBackup, replaceLocalData} = api;
  store.dispatch(accountsReplaced(accounts)); store.dispatch(categoriesReplaced(base.categories)); store.dispatch(settingsReplaced(base.settings));
  store.dispatch(debtsReplaced([debt])); store.dispatch(appHydrated());
  const state = store.getState();
  const op = {type: 'pay', id: debt.id, payment};
  await assert.rejects(commitDebt(op, state.debts.items, [...state.accounts.items]));
  fail = true;
  await assert.rejects(commitDebt(op, state.debts.items, state.accounts.items));
  assert.equal(store.getState().debts.items, state.debts.items);
  assert.equal(persisted.debts[0].payments, undefined);
  fail = false;
  await commitDebt(op, state.debts.items, state.accounts.items);
  assert.equal(persisted.debts[0].payments.length, 1);
  assert.deepEqual(persisted.transactions, []);
  await assert.rejects(commitDebt(op, state.debts.items, state.accounts.items));
  const paidState = store.getState();
  store.dispatch(accountDeleted(account.id));
  store.dispatch(accountUpdated({...account, type: 'benefit'}));
  assert.equal(store.getState().accounts.items, paidState.accounts.items);
  await assert.rejects(commitAccount({...account, initialBalanceDate: '2026-03-01'}, paidState.accounts.items, paidState.transactions.items));
  const backup = captureRecoveryBackup();
  await replaceLocalData('transactions');
  assert.equal(persisted.debts, undefined);
  await restoreExternalRecoveryBackup(backup);
  assert.equal(persisted.debts[0].payments.length, 1);
  const restored = store.getState();
  await commitDebt({type: 'reverse', id: debt.id, paymentId: payment.id}, restored.debts.items, restored.accounts.items);
  assert.equal(persisted.debts[0].payments, undefined);
});

test('UX10M4: pagamento sem abatimento informado baixa parcela, não presume principal nem duplica consignado',()=>{
 const p={...payment,amountInCents:10000,principalReductionInCents:0};
 const [updated]=pay([debt],p);assert.equal(debtOutstanding(updated),debt.reportedBalanceInCents);assert.equal(debtInstallments(updated,today)[0].status,'paid');
 assert.equal(withDebtPaymentTransactions([], [updated])[0].amountInCents,10000);
 const payroll={...debt,kind:'payroll',isPayrollDeducted:true};const [recorded]=pay([payroll],{...p,mode:'recordOnly',accountId:undefined});
 assert.equal(debtOutstanding(recorded),payroll.reportedBalanceInCents);assert.equal(debtInstallments(recorded,today)[0].status,'paid');assert.deepEqual(withDebtPaymentTransactions([], [recorded]),[]);
});
