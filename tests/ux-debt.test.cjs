const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { debtDisplay, debtMonthSummary, remainingDebtIncomePercent } = require('../src/presentation/models/debtPresentation');
const { planDebtOperation } = require('../src/domain/services/debtManagement');
const { withDebtPaymentTransactions } = require('../src/domain/services/debtPayments');
const today = '2028-02-20', now = `${today}T12:00:00Z`;
const debt = Object.freeze({ id: 'd', creditor: 'Credor', description: 'Empréstimo pessoal', kind: 'personal',
  reportedBalanceInCents: 25000, originalAmountInCents: 100000, balanceDate: '2028-01-01', nextDueDate: '2028-01-31',
  remainingInstallments: 3, installmentAmountInCents: 10000, isPayrollDeducted: false, isNegativated: false,
  priority: 'normal', createdAt: now, updatedAt: now });
const payment = Object.freeze({ id: 'p', installment: 1, paymentDate: '2028-02-01', amountInCents: 4000,
  principalReductionInCents: 3000, mode: 'recordOnly', createdAt: now });
const pay = (item, p = payment) => planDebtOperation([item], { type: 'pay', id: item.id, payment: p }, today)[0];

test('UX dívidas: progresso mede redução do saldo de referência, não juros nem valor original; próxima parcela considera pagamentos', () => {
  const initial = debtDisplay(debt, today);
  assert.equal(initial.percent, 0);
  const updated = pay(debt);
  const display = debtDisplay(updated, today);
  assert.equal(display.balance, 22000);
  assert.ok(Math.abs(display.percent - 12) < 1e-9);
  assert.equal(display.next.outstandingInCents, 6000);
  assert.equal(display.next.status, 'overdue');
  assert.equal(debtDisplay(updated, '2028-01-31').balance, 25000);
  assert.equal(debtDisplay(pay(debt, {...payment, principalReductionInCents: 0}), today).percent, 0);
  assert.equal(debtDisplay(debt, '2027-12-31').percent, null);
  assert.equal(debt.payments, undefined);
});
test('UX dívidas: contrato renegociado não é quitação, sucessor mantém saldo; quitação não cria cronograma', () => {
  const event = { id: 'e', date: today, kind: 'renegotiation', amountInCents: 0, discountInCents: 0,
    chargesInCents: 5000, balanceAfterInCents: 30000, mode: 'recordOnly', successorId: 'n', createdAt: now };
  const successor = { ...debt, id: 'n', kind: 'agreement', balanceDate: today, reportedBalanceInCents: 30000,
    nextDueDate: '2028-03-01', remainingInstallments: 3 };
  const [closed, next] = planDebtOperation([debt], { type: 'settle', id: debt.id, settlement: event, successor }, today);
  assert.equal(debtDisplay(closed, today).status, 'closed');
  assert.equal(debtDisplay(closed, today).percent, null);
  assert.equal(debtDisplay(closed, today).next, undefined);
  assert.equal(debtDisplay(next, today).balance, 30000);
  const { successorId, ...rest } = event;
  const [paid] = planDebtOperation([debt], { type: 'settle', id: debt.id, settlement: { ...rest, kind: 'payoff',
    amountInCents: 20000, discountInCents: 5000, chargesInCents: 0, balanceAfterInCents: 0 } }, today);
  assert.equal(debtDisplay(paid, today).status, 'paid');
  assert.equal(debtDisplay(paid, today).percent, 100);
  assert.equal(debtDisplay(paid, today).next, undefined);
  assert.equal(debtDisplay(closed, '2028-02-19').status, 'open');
});
test('UX dívidas: fevereiro bissexto, parcelas diretas em aberto e folha separadas dos atrasos anteriores', () => {
  const payroll = { ...debt, id: 'f', kind: 'payroll', isPayrollDeducted: true };
  const unknown = { ...debt, id: 's', nextDueDate: undefined, remainingInstallments: undefined, installmentAmountInCents: undefined };
  const direct = pay(debt);
  assert.equal(debtDisplay(direct, today).pendingCount, 3);
  const month = debtMonthSummary([direct, payroll, unknown], today);
  assert.deepEqual(month, { directDueInCents: 10000, directOverdueInCents: 6000, payrollDueInCents: 10000, payrollOverdueInCents: 10000, withoutSchedule: 1 });
  assert.equal(remainingDebtIncomePercent(month.directDueInCents, 100000), 10);
  assert.throws(() => debtMonthSummary([], '2028-02-30'));
  assert.equal(remainingDebtIncomePercent(0, 100000), 0);
  assert.equal(remainingDebtIncomePercent(150000, 100000), 150);
  for (const income of [0, -1, 1.2, NaN, Infinity]) assert.equal(remainingDebtIncomePercent(10000, income), null);
  assert.equal(remainingDebtIncomePercent(-1, 100000), null);
});
test('UX dívidas: cadastro negativado sem parcelas não cria caixa; redução integral sem cronograma não é uma renegociação', () => {
  const draft = { ...debt, kind: 'overdue', description: 'Dívida em atraso', isNegativated: true,
    nextDueDate: undefined, remainingInstallments: undefined, installmentAmountInCents: undefined };
  const [saved] = planDebtOperation([], { type: 'save', draft }, today);
  const display = debtDisplay(saved, today);
  assert.equal(display.status, 'open');
  assert.equal(display.hasSchedule, false);
  assert.equal(display.next, undefined);
  assert.deepEqual(withDebtPaymentTransactions([], [saved]), []);
  const { installment, ...rest } = payment;
  const paid = pay(saved, { ...rest, amountInCents: 25000, principalReductionInCents: 25000 });
  assert.equal(debtDisplay(paid, today).status, 'paid');
  assert.equal(debtDisplay(paid, today).percent, 100);
  assert.deepEqual(withDebtPaymentTransactions([], [paid]), []);
});
