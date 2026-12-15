import type { PlanningData } from './financialPlanning';
import { addMonthsToIso, parseIsoDate } from '../../shared/utils/date';
import { getFinancialPeriod } from '../../shared/utils/financialPeriod';
import { extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';
import { calculateAccountBalances } from './financialBalance';
import { calculateCardInvoices } from './creditCardPurchases';
import { calculateInvoiceBalances, withCardPaymentTransactions } from './creditCardPayments';
import { debtHasSchedule, debtInstallments, debtOutstanding, withDebtPaymentTransactions } from './debtPayments';
import { summarizeDebtPayoffs } from './debtManagement';
import { withIncomeTransactions } from './incomeManagement';

function sum(values: number[]): number {
  return values.reduce((total, value) => {
    const next = total + value;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(next)) throw new Error('Total financeiro fora do intervalo suportado.');
    return next;
  }, 0);
}

/** Read-only cash diagnosis. Historical averages and current obligations are deliberately separate. */
export function buildHousingHealth(data: PlanningData, today: string, startDay: number) {
  const date = parseIsoDate(today);
  if (!date || !Number.isInteger(startDay) || startDay < 1 || startDay > 28) throw new Error('Período inválido.');
  const period = getFinancialPeriod(date, startDay);
  const accounts = data.accounts.filter(a => a.type !== 'benefit');
  const bankIds = new Set(accounts.map(a => a.id));
  const cards = data.creditCards ?? [], debts = data.debts ?? [];
  const generated = extendOpenEndedRecurringTransactions(data.transactions, period.end);
  const movements = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(
    [...data.transactions, ...generated], data.creditCardPayments ?? [], cards), debts), data.incomeRecords ?? [], data.categories)
    .filter(t => bankIds.has(t.accountId));
  const operating = movements.filter(t => !t.transferId);
  const totals = (items: typeof operating) => ({
    income: sum(items.filter(t => t.type === 'income').map(t => t.amountInCents)),
    ordinary: sum(items.filter(t => t.type === 'expense' && !t.cardPaymentId && !t.debtPaymentId).map(t => t.amountInCents)),
    card: sum(items.filter(t => t.type === 'expense' && !!t.cardPaymentId).map(t => t.amountInCents)),
    debt: sum(items.filter(t => t.type === 'expense' && !!t.debtPaymentId).map(t => t.amountInCents)),
  });
  const history = [3, 2, 1].map(offset => {
    const start = addMonthsToIso(period.start, -offset), endExclusive = addMonthsToIso(start, 1);
    const rows = operating.filter(t => t.status === 'paid' && t.date >= start && t.date < endExclusive && t.date <= today);
    const result = totals(rows);
    return { start, endExclusive, ...result, expenses: sum([result.ordinary, result.card, result.debt]),
      observed: result.income > 0 && rows.some(t => t.type === 'expense') };
  });
  const observedMonths = history.filter(row => row.observed).length;
  const average = observedMonths === 3 ? {
    income: Math.round(sum(history.map(r => r.income)) / 3),
    expenses: Math.round(sum(history.map(r => r.expenses)) / 3),
  } : null;
  const current = totals(operating.filter(t => t.date >= period.start && t.date <= period.end));
  const priorPending = sum(operating.filter(t => t.type === 'expense' && t.status === 'pending' && t.date < period.start).map(t => t.amountInCents));
  const invoices = calculateInvoiceBalances(calculateCardInvoices(cards, data.creditCardPurchases ?? [], today), data.creditCardPayments ?? [], today);
  const cardDue = sum(invoices.filter(i => i.dueDate <= period.end).map(i => i.outstandingInCents));
  const directDebtDue = sum(debts.filter(d => !d.isPayrollDeducted && d.balanceDate <= today)
    .flatMap(d => debtInstallments(d, today).filter(i => i.dueDate <= period.end).map(i => i.outstandingInCents)));
  // Record-only payments are already included in cash or were paid elsewhere. Payroll installments are not a new cash debit.
  const expense = sum([current.ordinary, current.card, current.debt, priorPending, cardDue, directDebtDue]);
  const balances = calculateAccountBalances(accounts, movements, today);
  const activeIds = new Set(accounts.filter(a => a.isActive).map(a => a.id));
  const activeBalances = balances.filter(b => activeIds.has(b.accountId));
  const bankBalance = sum(activeBalances.map(b => b.balanceInCents));
  const negativeBalances = sum(balances.filter(b => b.hasOpeningBalance && b.balanceInCents < 0).map(b => -b.balanceInCents));
  const incompleteAccounts = activeBalances.filter(b => !b.hasOpeningBalance).length;
  const unscheduledDebts = debts.filter(d => !d.isPayrollDeducted && debtOutstanding(d, today) > 0 && !debtHasSchedule(d)).length;
  const possibleOverlap = (cardDue > 0 || directDebtDue > 0) && (current.ordinary > 0 || priorPending > 0);
  const remaining = sum([current.income, -expense]);
  return { period, history, observedMonths, average, current, priorPending, cardDue, directDebtDue,
    expense, remaining, ratio: current.income > 0 ? expense / current.income : null,
    bankBalance, negativeBalances, incompleteAccounts, unscheduledDebts, possibleOverlap,
    cardOutstanding: sum(invoices.map(i => i.outstandingInCents)), ...summarizeDebtPayoffs(debts, today) };
}
