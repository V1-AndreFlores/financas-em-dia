import type { Debt } from '../../domain/entities/Debt';
import { debtHasSchedule, debtInstallments, debtOutstanding, summarizeDebtCommitments } from '../../domain/services/debtPayments';
import { parseIsoDate } from '../../shared/utils/date';

export type DebtDisplayStatus = 'open' | 'closed' | 'paid';

/** Reduction since the reported balance, not the original contract or nominal payments. */
export function debtDisplay(debt: Debt, today: string) {
  const closed = debt.settlement && debt.settlement.date <= today ? debt.settlement : undefined;
  const balance = debtOutstanding(debt, today);
  const status: DebtDisplayStatus = closed ? (closed.kind === 'payoff' ? 'paid' : 'closed') : balance === 0 && debt.balanceDate <= today ? 'paid' : 'open';
  const pending = closed || debt.balanceDate > today ? [] : debtInstallments(debt, today).filter(p => p.outstandingInCents > 0);
  const percent = debt.balanceDate > today || (closed && closed.kind !== 'payoff') ? null :
    Math.min(100, Math.max(0, (1 - balance / debt.reportedBalanceInCents) * 100));
  return { status, balance, percent, next: pending[0], pendingCount: pending.length, hasSchedule: debtHasSchedule(debt) };
}

export function debtMonthSummary(debts: Debt[], today: string) {
  if (!parseIsoDate(today)) throw new Error('Data inválida.');
  const start = `${today.slice(0, 7)}-01`;
  const date = parseIsoDate(start)!;
  const end = `${today.slice(0, 7)}-${new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()}`;
  return summarizeDebtCommitments(debts, start, end);
}

/** Optional, transient estimate based on net income after payroll deductions. */
export function remainingDebtIncomePercent(directDueInCents: number, netIncomeInCents: number): number | null {
  if (!Number.isSafeInteger(directDueInCents) || directDueInCents < 0 || !Number.isSafeInteger(netIncomeInCents) || netIncomeInCents <= 0) return null;
  return directDueInCents / netIncomeInCents * 100;
}
