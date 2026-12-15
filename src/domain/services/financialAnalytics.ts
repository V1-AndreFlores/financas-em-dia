import { categoryPaths } from './categoryHierarchy';
import type { PlanningData } from './financialPlanning';
import type { FinancialTransaction } from '../entities/Transaction';
import { addDaysToIso, addMonthsToIso, parseIsoDate } from '../../shared/utils/date';
import { calculateAccountBalances } from './financialBalance';
import { calculateCardInvoices } from './creditCardPurchases';
import { calculateInvoiceBalances, withCardPaymentTransactions } from './creditCardPayments';
import { debtInstallments, debtOutstanding, withDebtPaymentTransactions } from './debtPayments';
import { withIncomeTransactions } from './incomeManagement';

export interface AnalyticsFilter {
  endCycleStart: string;
  cycles: 1 | 3 | 6 | 12;
  asOf: string;
  scope: 'bank' | 'benefit' | 'account';
  accountId?: string;
  categoryId?: string;
}

function sum(values: number[]) {
  return values.reduce((total, value) => {
    const next = total + value;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(next)) throw new Error('Total fora do intervalo financeiro suportado.');
    return next;
  }, 0);
}

function flow(items: FinancialTransaction[], asOf: string) {
  const total = (type: FinancialTransaction['type'], realized: boolean) => sum(items.filter(t => t.type === type && (t.status === 'paid' && t.date <= asOf) === realized).map(t => t.amountInCents));
  const paidIncome = total('income', true), paidExpenses = total('expense', true);
  const pendingIncome = total('income', false), pendingExpenses = total('expense', false);
  const income = sum([paidIncome, pendingIncome]), expenses = sum([paidExpenses, pendingExpenses]);
  return { paidIncome, paidExpenses, pendingIncome, pendingExpenses, income, expenses,
    paidResult: sum([paidIncome, -paidExpenses]), result: sum([income, -expenses]),
    ratio: income > 0 ? expenses / income : null, savingsRate: income > 0 ? (income - expenses) / income : null };
}

function categoryRows(items: { categoryId: string; amountInCents: number }[], names: Map<string, string>, groupId: (id: string) => string) {
  const totals = new Map<string, number>();
  for (const item of items) { const id = groupId(item.categoryId); totals.set(id, sum([totals.get(id) ?? 0, item.amountInCents])); }
  const total = sum([...totals.values()]);
  return [...totals].map(([id, amount]) => ({ id, name: names.get(id) ?? 'Sem categoria', amount, ratio: total > 0 ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Consulta somente leitura. Filtros de conta/categoria nunca alocam faturas ou dívidas ao caixa. */
export function buildFinancialAnalytics(data: PlanningData, filter: AnalyticsFilter) {
  const start = parseIsoDate(filter.endCycleStart);
  if (!start || start.getDate() > 28 || !parseIsoDate(filter.asOf) || ![1, 3, 6, 12].includes(filter.cycles) ||
      !['bank', 'benefit', 'account'].includes(filter.scope) ||
      (filter.scope === 'account' && !data.accounts.some(a => a.id === filter.accountId)) ||
      (filter.categoryId !== undefined && !data.categories.some(c => c.id === filter.categoryId))) throw new Error('Informe filtros de relatório válidos.');
  const first = addMonthsToIso(filter.endCycleStart, 1 - filter.cycles);
  const end = addDaysToIso(addMonthsToIso(filter.endCycleStart, 1), -1);
  const previousStart = addMonthsToIso(first, -filter.cycles);
  const previousEnd = addDaysToIso(first, -1);
  if (![first, end, previousStart, previousEnd].every(d => parseIsoDate(d))) throw new Error('Período fora do intervalo suportado.');
  const periods = Array.from({ length: filter.cycles }, (_, i) => ({ start: addMonthsToIso(first, i), end: addDaysToIso(addMonthsToIso(first, i + 1), -1) }));
  const accounts = data.accounts.filter(a => filter.scope === 'account' ? a.id === filter.accountId : (a.type === 'benefit') === (filter.scope === 'benefit'));
  const accountIds = new Set(accounts.map(a => a.id));
  const names = categoryPaths(data.categories);
  const parentById = new Map(data.categories.map(c => [c.id, c.parentId ?? c.id]));
  const rootId = (id: string) => parentById.get(id) ?? id;
  const flowGroupId = (id: string) => filter.categoryId ? id : rootId(id);
  const cards = data.creditCards ?? [], purchases = data.creditCardPurchases ?? [], payments = data.creditCardPayments ?? [], debts = data.debts ?? [];
  const movements = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(data.transactions, payments, cards), debts), data.incomeRecords ?? [], data.categories);
  const accountMovements = movements.filter(t => accountIds.has(t.accountId));
  const operational = accountMovements.filter(t => !t.transferId && (!filter.categoryId || (t.categoryId === filter.categoryId || rootId(t.categoryId) === filter.categoryId)));
  const inPeriod = <T extends { date: string }>(items: T[], from: string, to: string) => items.filter(t => t.date >= from && t.date <= to);
  const current = inPeriod(operational, first, end);
  const previous = inPeriod(operational, previousStart, previousEnd);
  const periodPurchases = purchases.filter(p => !p.consolidatedInvoice && p.purchaseDate >= first && p.purchaseDate <= end && p.purchaseDate <= filter.asOf);
  const cardSpending = cards.map(c => ({ id: c.id, name: c.name, amount: sum(periodPurchases.filter(p => p.cardId === c.id).map(p => p.amountInCents)) })).filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const invoicesNow = calculateInvoiceBalances(calculateCardInvoices(cards, purchases.filter(p => p.purchaseDate <= filter.asOf), filter.asOf), payments, filter.asOf);
  const commitments = invoicesNow.filter(i => i.outstandingInCents > 0).map(i => ({ date: i.dueDate, amount: i.outstandingInCents, kind: 'card' }));
  for (const debt of debts) {
    if (debt.balanceDate > filter.asOf) continue;
    for (const installment of debtInstallments(debt, filter.asOf)) if (installment.outstandingInCents > 0) commitments.push({ date: installment.dueDate, amount: installment.outstandingInCents, kind: debt.isPayrollDeducted ? 'payroll' : 'debt' });
  }
  const rows = periods.map(period => {
    const cycle = flow(inPeriod(operational, period.start, period.end), filter.asOf);
    const cutoff = period.end < filter.asOf ? period.end : filter.asOf;
    const observed = period.start <= filter.asOf;
    const balances = calculateAccountBalances(accounts, accountMovements, period.end);
    const realized = observed ? calculateAccountBalances(accounts, accountMovements, cutoff) : null;
    const invoices = observed ? cutoff === filter.asOf ? invoicesNow : calculateInvoiceBalances(calculateCardInvoices(cards, purchases.filter(p => p.purchaseDate <= cutoff), cutoff), payments, cutoff) : null;
    const due = inPeriod(commitments, period.start, period.end);
    const dueTotal = (kind: string) => sum(due.filter(d => d.kind === kind).map(d => d.amount));
    return { ...period, ...cycle, cutoff: observed ? cutoff : null,
      balance: realized ? sum(realized.map(b => b.balanceInCents)) : null,
      unknownAccounts: realized ? realized.filter(b => !b.hasOpeningBalance).length : null,
      projectedBalance: sum(balances.map(b => b.projectedBalanceInCents)), projectedUnknownAccounts: balances.filter(b => !b.hasOpeningBalance).length,
      cardPurchases: sum(periodPurchases.filter(p => p.purchaseDate >= period.start && p.purchaseDate <= period.end).map(p => p.amountInCents)),
      cardOutstanding: invoices ? sum(invoices.map(i => i.outstandingInCents)) : null,
      debtOutstanding: observed ? sum(debts.map(d => debtOutstanding(d, cutoff))) : null,
      cardDue: dueTotal('card'), debtDue: dueTotal('debt'), payrollDue: dueTotal('payroll') };
  });
  const paidExpenses = current.filter(t => t.type === 'expense' && t.status === 'paid' && t.date <= filter.asOf);
  const pendingExpenses = current.filter(t => t.type === 'expense' && (t.status !== 'paid' || t.date > filter.asOf));
  const total = flow(current, filter.asOf), comparison = flow(previous, filter.asOf);
  return { first, end, previousStart, previousEnd, asOf: filter.asOf, rows, total, comparison, paidResultDifference: sum([total.paidResult, -comparison.paidResult]),
    paidCategories: categoryRows(paidExpenses, names, flowGroupId), pendingCategories: categoryRows(pendingExpenses, names, flowGroupId),
    paidCategoryDetails: categoryRows(paidExpenses,names,id=>id), pendingCategoryDetails: categoryRows(pendingExpenses,names,id=>id),
    cardPurchaseDetails: categoryRows(periodPurchases,names,id=>id),
    cardSpending, cardPurchaseCategories: categoryRows(periodPurchases, names, rootId),
    cardPurchasesTotal: sum(periodPurchases.map(p => p.amountInCents)),
    consolidatedInvoicesTotal: sum(purchases.filter(p => p.consolidatedInvoice && p.purchaseDate <= filter.asOf && p.consolidatedInvoice.dueDate >= first && p.consolidatedInvoice.dueDate <= end).map(p => p.amountInCents)),
    cardOutstanding: sum(invoicesNow.map(i => i.outstandingInCents)), debtOutstanding: sum(debts.map(d => debtOutstanding(d, filter.asOf))),
    cardLimits: cards.map(c => { const used = sum(invoicesNow.filter(i => i.cardId === c.id).map(i => i.outstandingInCents)); return { id: c.id, name: c.name, used, limit: c.limitInCents, available: c.isActive ? Math.max(0, c.limitInCents - used) : 0 }; }),
    overdue: { card: sum(commitments.filter(c => c.kind === 'card' && c.date < filter.asOf).map(c => c.amount)), debt: sum(commitments.filter(c => c.kind === 'debt' && c.date < filter.asOf).map(c => c.amount)), payroll: sum(commitments.filter(c => c.kind === 'payroll' && c.date < filter.asOf).map(c => c.amount)) } };
}
