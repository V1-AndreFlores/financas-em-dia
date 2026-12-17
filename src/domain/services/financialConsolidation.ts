import { resolvePaymentAccount } from './accountManagement';
import type { PlanningData } from './financialPlanning';
import { calculateInvoiceBalances, withCardPaymentTransactions, type CashMovement } from './creditCardPayments';
import { calculateCardInvoices } from './creditCardPurchases';
import { debtInstallments, withDebtPaymentTransactions } from './debtPayments';
import { withIncomeTransactions } from './incomeManagement';
import { projectOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';

export interface OpenCommitment {
  key: string;
  kind: 'card' | 'debt' | 'payroll';
  description: string;
  date: string;
  amount: number;
  originalDueDate?: string;
  plannedPaymentDate?: string;
  estimatedAmount?: true;
  /** Conta prevista válida; nunca usada para calcular o saldo efetivo. */
  accountId?: string;
  accountSource?: 'explicit' | 'primary';
}

/** Um compromisso pode ter conta prevista, sem representar pagamento efetivo. Nunca persistir estas linhas. */
export type ConsolidatedMovement = CashMovement & { commitment?: OpenCommitment };

export function sumFinancialAmounts(values: readonly number[]): number {
  return values.reduce((total, value) => {
    const next = total + value;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(next)) throw new Error('Total fora do intervalo financeiro suportado.');
    return next;
  }, 0);
}

export function buildOpenCommitments(data: PlanningData, asOf: string): OpenCommitment[] {
  const cards = data.creditCards ?? [];
  const names = new Map(cards.map(c => [c.id, c.name]));
  const invoices = calculateInvoiceBalances(calculateCardInvoices(cards, data.creditCardPurchases ?? [], asOf), data.creditCardPayments ?? [], asOf);
  const plans = new Map(cards.map(c => [c.id, new Map(c.plannedPayments?.map(p => [p.dueDate, p]))]));
  const result: OpenCommitment[] = invoices.filter(i => i.outstandingInCents > 0).map(i => {
    const plan = plans.get(i.cardId)?.get(i.dueDate);
    const projectedDate = plan?.plannedPaymentDate ?? i.dueDate;
    const effectiveDate = projectedDate < asOf ? asOf : projectedDate;
    const assigned = resolvePaymentAccount(data.accounts, effectiveDate, plan?.accountId);
    return {
      key: `invoice:${JSON.stringify([i.cardId, i.dueDate])}`, kind: 'card',
      description: `Fatura · ${names.get(i.cardId) ?? 'Cartão'}`, date: projectedDate, amount: i.outstandingInCents,
      ...(plan?.plannedPaymentDate ? { originalDueDate: i.dueDate, plannedPaymentDate: plan.plannedPaymentDate } : {}),
      ...(i.estimatedAmount ? { estimatedAmount: true as const } : {}),
      ...assigned,
    };
  });
  for (const debt of data.debts ?? []) {
    if (debt.balanceDate > asOf) continue;
    for (const item of debtInstallments(debt, asOf)) {
      if (item.outstandingInCents > 0) result.push({
        key: `debt:${JSON.stringify([debt.id, item.number])}`, kind: debt.isPayrollDeducted ? 'payroll' : 'debt',
        description: `${debt.creditor} · ${debt.description} · Parcela ${item.number}`, date: item.dueDate, amount: item.outstandingInCents,
        ...(!debt.isPayrollDeducted ? resolvePaymentAccount(data.accounts, item.dueDate < asOf ? asOf : item.dueDate) : undefined),
      });
    }
  }
  return result.sort((a,b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/** Single read model for cycle flow, registers, categories and statements. Actual bank movements stay separate. */
export function buildConsolidatedMovements(data: PlanningData, asOf: string, horizonEnd?: string) {
  const projection = horizonEnd
    ? projectOpenEndedRecurringTransactions(data.transactions, horizonEnd)
    : { generated: [], limitReached: false };
  const cash = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(
    [...data.transactions, ...projection.generated], data.creditCardPayments ?? [], data.creditCards ?? []), data.debts ?? []), data.incomeRecords ?? [], data.categories);
  const commitments = buildOpenCommitments(data, asOf);
  const pending: ConsolidatedMovement[] = commitments.filter(c => c.kind !== 'payroll').map(c => ({
    id: `commitment:${c.key}`, commitment: c, type: 'expense', status: 'pending', description: c.description,
    ...(c.estimatedAmount ? { estimatedAmount: true as const } : {}),
    ...(c.originalDueDate ? { originalDueDate: c.originalDueDate, plannedPaymentDate: c.plannedPaymentDate } : {}),
    date: c.date, amountInCents: c.amount, categoryId: 'category-other', accountId: c.accountId ?? '',
    createdAt: `${c.date}T00:00:00.000Z`, updatedAt: `${c.date}T00:00:00.000Z`,
  }));
  const movements: ConsolidatedMovement[] = [...cash, ...pending];
  return { cash, commitments, pending, movements, estimatedRecurrenceIds: new Set(projection.generated.map(t => t.id)), recurrenceLimitReached: projection.limitReached };
}

/** Overdue obligations remain in projected cash even when their original date is outside the selected cycle. */
export function openCashThrough(commitments: readonly OpenCommitment[], end: string): number {
  return sumFinancialAmounts(commitments.filter(c => c.kind !== 'payroll' && c.date <= end).map(c => c.amount));
}
