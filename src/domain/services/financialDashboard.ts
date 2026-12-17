import type { PlanningData } from './financialPlanning';
import { addDaysToIso, parseIsoDate } from '../../shared/utils/date';
import { calculateAccountBalances, calculateFinancialBalanceSummary } from './financialBalance';
import { calculateInvoiceBalances } from './creditCardPayments';
import { buildConsolidatedMovements, openCashThrough } from './financialConsolidation';
import { calculateCardInvoices } from './creditCardPurchases';
import { debtHasSchedule, debtOutstanding } from './debtPayments';

interface DashboardPeriod { start: string; end: string }
interface DueItem {
  key: string;
  kind: 'bank' | 'benefit' | 'card' | 'debt' | 'payroll';
  description: string;
  date: string;
  amount: number;
  plannedPaymentDate?: string;
  estimatedAmount?: true;
  accountId?: string;
  accountName?: string;
  accountSource?: 'explicit' | 'primary';
}
const sum = (values: number[]) => values.reduce((total, value) => {
  const next = total + value;
  if (!Number.isSafeInteger(next)) throw new Error('Total fora do intervalo financeiro suportado.');
  return next;
}, 0);

/** Posição atual independente do ciclo; compromissos em aberto integram apenas a previsão. */
export function buildFinancialDashboard(data: PlanningData, period: DashboardPeriod, today: string, dueItemLimit = 5) {
  if (![period.start, period.end, today].every(d => parseIsoDate(d)) || period.start > period.end || !Number.isSafeInteger(dueItemLimit) || dueItemLimit < 1) {
    throw new Error('Período financeiro inválido.');
  }
  const cards = data.creditCards ?? [], purchases = data.creditCardPurchases ?? [], payments = data.creditCardPayments ?? [];
  const debts = data.debts ?? [];
  const accounts = new Map(data.accounts.map(a => [a.id, a]));
  const {cash, movements, commitments: open, estimatedRecurrenceIds} = buildConsolidatedMovements(data, today, period.end);
  const operational = cash.filter(t => !t.transferId && accounts.has(t.accountId));
  const inPeriod = movements.filter(t => t.date >= period.start && t.date <= period.end);
  const flow = (benefit: boolean) => {
    const items = inPeriod.filter(t => !t.transferId && (t.commitment ? !benefit : accounts.has(t.accountId) && (accounts.get(t.accountId)!.type === 'benefit') === benefit));
    const total = (type: 'income' | 'expense', realized: boolean) => sum(items.filter(t => t.type === type && (t.status === 'paid' && t.date <= today) === realized).map(t => t.amountInCents));
    const paidIncome = total('income', true), paidExpenses = total('expense', true);
    const pendingIncome = total('income', false), pendingExpenses = total('expense', false);
    const income = sum([paidIncome, pendingIncome]), expenses = sum([paidExpenses, pendingExpenses]);
    return { paidIncome, paidExpenses, pendingIncome, pendingExpenses, income, expenses, result: sum([income, -expenses]), ratio: income > 0 ? expenses / income : null };
  };
  const bank = flow(false), benefit = flow(true);
  const position = calculateFinancialBalanceSummary(data.accounts, cash, today);
  const endBalances = calculateAccountBalances(data.accounts, cash, period.end);
  const projectedBank = sum([...endBalances.filter(b => accounts.get(b.accountId)!.type !== 'benefit').map(b => b.projectedBalanceInCents), -openCashThrough(open, period.end)]);
  const projectedBenefits = sum(endBalances.filter(b => accounts.get(b.accountId)!.type === 'benefit').map(b => b.projectedBalanceInCents));
  const due: DueItem[] = operational.filter(t => t.status === 'pending' && t.type === 'expense').map(t => ({
    key: `movement:${t.id}`, kind: accounts.get(t.accountId)!.type === 'benefit' ? 'benefit' : 'bank', description: t.description, date: t.originalDueDate ?? t.date, amount: t.amountInCents,
    accountId: t.accountId, accountName: accounts.get(t.accountId)!.name, accountSource: 'explicit',
    ...(t.plannedPaymentDate ? { plannedPaymentDate: t.plannedPaymentDate } : {}), ...(t.estimatedAmount ? { estimatedAmount: t.estimatedAmount } : {}),
  }));
  const invoices = calculateInvoiceBalances(calculateCardInvoices(cards, purchases.filter(p => p.purchaseDate <= today), today), payments, today);
  due.push(...open.map(item => ({ ...item, date: item.originalDueDate ?? item.date,
    ...(item.accountId ? { accountName: accounts.get(item.accountId)?.name } : {}) })));
  const usedByCard = new Map<string, number>();
  for (const invoice of invoices) {
    usedByCard.set(invoice.cardId, sum([usedByCard.get(invoice.cardId) ?? 0, invoice.outstandingInCents]));
  }
  const cardLimits = cards.map(c => {
    const used = usedByCard.get(c.id) ?? 0;
    return { id: c.id, name: c.name, active: c.isActive, limit: c.limitInCents, used, available: c.isActive ? Math.max(0, c.limitInCents - used) : 0, exceeded: Math.max(0, used - c.limitInCents) };
  });
  let debtBalance = 0, unscheduledDebts = 0, negativeDebts = 0, negativeDebtBalance = 0;
  for (const debt of debts) {
    if (debt.balanceDate > today) continue;
    const outstanding = debtOutstanding(debt, today);
    debtBalance = sum([debtBalance, outstanding]);
    if (outstanding > 0 && debt.isNegativated) { negativeDebts++; negativeDebtBalance = sum([negativeDebtBalance, outstanding]); }
    if (outstanding > 0 && !debtHasSchedule(debt)) unscheduledDebts++;
  }
  const sorted = due.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  const overdue = sorted.filter(d => d.date < today);
  const upcoming = sorted.filter(d => d.date >= today && d.date <= addDaysToIso(today, 30));
  const summarize = (items: DueItem[]) => {
    const total = (kind: DueItem['kind']) => sum(items.filter(d => d.kind === kind).map(d => d.amount));
    return { count: items.length, bank: total('bank'), benefit: total('benefit'), card: total('card'), debt: total('debt'), payroll: total('payroll') };
  };
  const commitments = summarize(sorted.filter(d => (d.plannedPaymentDate ?? d.date) <= period.end));
  const priorCommitments = summarize(sorted.filter(d => (d.plannedPaymentDate ?? d.date) < period.start));
  const recent = [...inPeriod].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const projectedEstimated = movements.some(t => t.status === 'pending' && t.date <= period.end &&
    (t.estimatedAmount || estimatedRecurrenceIds.has(t.id)) && (t.commitment || accounts.get(t.accountId)?.type !== 'benefit'));
  return { position, bank, benefit, projectedBank, projectedBenefits, projectedEstimated, unknownEndAccounts: endBalances.filter(b => !b.hasOpeningBalance).length,
    cardLimits, cardUsed: sum(cardLimits.map(c => c.used)), cardAvailable: sum(cardLimits.map(c => c.available)),
    debtBalance, unscheduledDebts, negativeDebts, negativeDebtBalance, commitments, priorCommitments,
    overdue: summarize(overdue), upcoming: summarize(upcoming), overdueItems: overdue.slice(0, dueItemLimit), upcomingItems: upcoming.slice(0, dueItemLimit), recent };
}
