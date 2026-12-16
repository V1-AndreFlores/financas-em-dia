import type { PlanningData } from './financialPlanning';
import { calculateInvoiceBalances, withCardPaymentTransactions, type CashMovement } from './creditCardPayments';
import { calculateCardInvoices } from './creditCardPurchases';
import { debtInstallments, withDebtPaymentTransactions } from './debtPayments';
import { withIncomeTransactions } from './incomeManagement';

export interface OpenCommitment {
  key: string;
  kind: 'card' | 'debt' | 'payroll';
  description: string;
  date: string;
  amount: number;
}

/** A commitment has no bank account until its actual payment is recorded. Never persist these rows. */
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
  const result: OpenCommitment[] = invoices.filter(i => i.outstandingInCents > 0).map(i => ({
    key: `invoice:${JSON.stringify([i.cardId, i.dueDate])}`, kind: 'card',
    description: `Fatura · ${names.get(i.cardId) ?? 'Cartão'}`, date: i.dueDate, amount: i.outstandingInCents,
  }));
  for (const debt of data.debts ?? []) {
    if (debt.balanceDate > asOf) continue;
    for (const item of debtInstallments(debt, asOf)) {
      if (item.outstandingInCents > 0) result.push({
        key: `debt:${JSON.stringify([debt.id, item.number])}`, kind: debt.isPayrollDeducted ? 'payroll' : 'debt',
        description: `${debt.creditor} · ${debt.description} · Parcela ${item.number}`, date: item.dueDate, amount: item.outstandingInCents,
      });
    }
  }
  return result.sort((a,b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/** Single read model for cycle flow, registers, categories and statements. Actual bank movements stay separate. */
export function buildConsolidatedMovements(data: PlanningData, asOf: string) {
  const cash = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(
    data.transactions, data.creditCardPayments ?? [], data.creditCards ?? []), data.debts ?? []), data.incomeRecords ?? [], data.categories);
  const commitments = buildOpenCommitments(data, asOf);
  const pending: ConsolidatedMovement[] = commitments.filter(c => c.kind !== 'payroll').map(c => ({
    id: `commitment:${c.key}`, commitment: c, type: 'expense', status: 'pending', description: c.description,
    date: c.date, amountInCents: c.amount, categoryId: 'category-other', accountId: '',
    createdAt: `${c.date}T00:00:00.000Z`, updatedAt: `${c.date}T00:00:00.000Z`,
  }));
  const movements: ConsolidatedMovement[] = [...cash, ...pending];
  return { cash, commitments, pending, movements };
}

/** Overdue obligations remain in projected cash even when their original date is outside the selected cycle. */
export function openCashThrough(commitments: readonly OpenCommitment[], end: string): number {
  return sumFinancialAmounts(commitments.filter(c => c.kind !== 'payroll' && c.date <= end).map(c => c.amount));
}
