import type { PlanningData } from './financialPlanning';
import { buildDailyFinancialProjection } from './dailyFinancialProjection';
import { buildConsolidatedMovements } from './financialConsolidation';
import { addDaysToIso } from '../../shared/utils/date';

export interface RiskCommitment {
  key: string; description: string; date: string; amount: number;
  accountName?: string; originalDueDate?: string; estimated: boolean; projected?: boolean; transfer: boolean;
}
export interface FinancialRiskAlert {
  kind: 'credit' | 'shortfall';
  date: string;
  amount: number;
  accountId?: string;
  accountName?: string;
  partial: boolean;
  unassigned: boolean;
  orderUncertain: boolean;
  hasEstimates?: boolean;
  commitments: RiskCommitment[];
}

/** Um único risco, priorizando insuficiência sobre uso de limite, independente do ciclo exibido. */
export function buildFinancialRiskAlert(data: PlanningData, today: string): FinancialRiskAlert | null {
  const horizon = addDaysToIso(today, 30);
  return summarizeFinancialRisk(data, buildDailyFinancialProjection(data, today, horizon));
}

/** Mesmo critério de alerta para uma projeção diária já calculada. */
export function summarizeFinancialRisk(data: PlanningData, projection: ReturnType<typeof buildDailyFinancialProjection>): FinancialRiskAlert | null {
  const today = projection.asOf;
  const critical = projection.days.find(d => d.knownAccountShortfall > 0 || d.pooledShortfallLowerBound > 0);
  const pooledCredit = (d: typeof projection.days[number]) => Math.min(d.eligibleLimit, Math.max(0, -d.eligibleBalance));
  const warning = critical ? undefined : projection.days.find(d => d.knownUsedCredit > 0 || pooledCredit(d) > 0);
  const day = critical ?? warning;
  if (!day) return null;
  const kind = critical ? 'shortfall' : 'credit';
  // Se o total ainda não cobre os compromissos, não some a insuficiência individual à consolidada.
  const pooled = critical
    ? day.pooledShortfallLowerBound > 0 && day.pooledShortfallLowerBound >= day.knownAccountShortfall
    : pooledCredit(day) > 0 && (day.knownUsedCredit === 0 || (day.cumulativeUnassigned > 0 && pooledCredit(day) > day.knownUsedCredit));
  const accountRow = pooled ? undefined : day.accountRows.filter(a => (critical ? a.shortfall : a.usedCredit) > 0)
    .sort((a,b) => (critical ? b.shortfall-a.shortfall : b.usedCredit-a.usedCredit) || a.accountId.localeCompare(b.accountId))[0];
  const amount = pooled ? (critical ? day.pooledShortfallLowerBound : pooledCredit(day)) : accountRow ? (critical ? accountRow.shortfall : accountRow.usedCredit) : 0;
  if (amount <= 0) return null;
  const accountId = accountRow?.accountId;
  const accounts = new Map(data.accounts.filter(a => a.type !== 'benefit').map(a => [a.id, a.name]));
  const consolidated = buildConsolidatedMovements(data, today, day.date);
  const commitments: RiskCommitment[] = consolidated.movements.filter(t => t.type === 'expense' &&
    (t.status === 'pending' || t.date > today) && t.date <= day.date &&
    (accountId ? t.accountId === accountId : (t.commitment || accounts.has(t.accountId)) && !t.transferId))
    .map(t => ({
      key: t.commitment?.key ?? `movement:${t.id}`, description: t.description, date: t.date, amount: t.amountInCents,
      accountName: accounts.get(t.accountId), estimated: !!t.estimatedAmount || consolidated.estimatedRecurrenceIds.has(t.id), ...(consolidated.estimatedRecurrenceIds.has(t.id) ? { projected: true } : {}), ...(t.originalDueDate ? { originalDueDate: t.originalDueDate } : {}), transfer: !!t.transferId,
    })).sort((a,b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  return {kind, date: day.date, amount, accountId, accountName: accountId ? accounts.get(accountId) : undefined,
    partial: projection.partial, unassigned: day.cumulativeUnassigned > 0,
    ...(consolidated.movements.some(t => t.date <= day.date && t.status === 'pending' && (t.estimatedAmount || consolidated.estimatedRecurrenceIds.has(t.id))) ? { hasEstimates: true } : {}),
    orderUncertain: projection.days.some(d => d.date <= day.date && d.orderUncertain), commitments};
}
