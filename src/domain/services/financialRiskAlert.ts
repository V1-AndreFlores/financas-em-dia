import type { PlanningData } from './financialPlanning';
import { buildDailyFinancialProjection } from './dailyFinancialProjection';
import { buildConsolidatedMovements } from './financialConsolidation';
import { addDaysToIso } from '../../shared/utils/date';

export interface RiskCommitment {
  key: string; description: string; date: string; amount: number;
  accountName?: string; accountSource?: 'primary' | 'explicit'; originalDueDate?: string; estimated: boolean; projected?: boolean; transfer: boolean;
}
export interface RiskAccountPosition {
  accountId: string;
  accountName: string;
  projectedBalance: number;
  ownFunds: number;
  availableCredit: number;
}
export interface RiskAlternative extends RiskAccountPosition {
  amount: number;
  creditUseOnDate: number;
  /** Maior uso adicional de crédito provocado pela diferença, no horizonte. */
  peakAdditionalCredit: number;
  horizonEnd: string;
}
export interface FinancialRiskAlert {
  kind: 'credit' | 'shortfall';
  date: string;
  amount: number;
  accountId?: string;
  accountName?: string;
  accountPosition?: RiskAccountPosition;
  accountPositions: RiskAccountPosition[];
  alternative?: RiskAlternative;
  partial: boolean;
  unassigned: boolean;
  orderUncertain: boolean;
  hasEstimates?: boolean;
  commitments: RiskCommitment[];
}

type DailyProjection = ReturnType<typeof buildDailyFinancialProjection>;
type DayAccount = DailyProjection['days'][number]['accountRows'][number];

function accountPosition(row: DayAccount, name: string): RiskAccountPosition {
  return {accountId: row.accountId, accountName: name, projectedBalance: row.closing,
    ownFunds: row.active && row.hasOpeningBalance ? Math.max(0, row.closing) : 0,
    availableCredit: row.active && row.hasOpeningBalance ? row.remainingCredit : 0};
}

/**
 * Simula apenas a retirada da diferença na outra conta, a partir da data do risco.
 * A alternativa precisa suportar a retirada até o fim do horizonte sem criar nova falta.
 * Não determina que uma fatura pode ser dividida nem presume transferência/autorização.
 */
function findAlternative(projection: DailyProjection, day: DailyProjection['days'][number],
  source: DayAccount, amount: number, kind: FinancialRiskAlert['kind'], names: ReadonlyMap<string,string>): RiskAlternative | undefined {
  // Com uma falta consolidada, múltiplas faltas locais ou obrigações sem destino, não declare cobertura local.
  if (projection.partial || projection.unassignedOutstanding > 0 || day.pooledShortfallLowerBound > 0 ||
      day.knownAccountShortfall > source.shortfall || !source.hasOpeningBalance || !source.active) return;
  const futureDays = projection.days.filter(d => d.date >= day.date);
  const candidates: RiskAlternative[] = [];
  for (const candidate of day.accountRows) {
    if (candidate.accountId === source.accountId || !candidate.active || !candidate.hasOpeningBalance || candidate.shortfall > 0) continue;
    const future = futureDays.map(d=>d.accountRows.find(a=>a.accountId===candidate.accountId));
    // Testar o saldo de cada data, preservando todos os compromissos já atribuídos.
    if (future.some(row=>!row || !row.active || !row.hasOpeningBalance || row.shortfall > 0 ||
      row.closing < amount - row.eligibleLimit)) continue;
    const addedCredit = (row: DayAccount) => Math.max(0, Math.min(amount, amount - Math.max(0, row.closing)));
    const peakAdditionalCredit = Math.max(...future.map(row=>addedCredit(row!)));
    // Se a conta de origem já cobre com limite, outra só é preferível quando evita crédito no horizonte.
    if (kind === 'credit' && peakAdditionalCredit > 0) continue;
    candidates.push({...accountPosition(candidate,names.get(candidate.accountId) ?? 'Outra conta'),
      amount, creditUseOnDate: addedCredit(candidate), peakAdditionalCredit, horizonEnd:projection.horizonEnd});
  }
  return candidates.sort((a,b)=>a.peakAdditionalCredit-b.peakAdditionalCredit || b.ownFunds-a.ownFunds ||
    a.accountId.localeCompare(b.accountId))[0];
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
    ? day.pooledShortfallLowerBound > day.knownAccountShortfall ||
      (day.pooledShortfallLowerBound > 0 && day.pooledShortfallLowerBound === day.knownAccountShortfall &&
        (day.cumulativeUnassigned > 0 || day.accountRows.filter(a=>a.shortfall > 0).length !== 1))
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
      accountName: accounts.get(t.accountId), accountSource: t.commitment ? t.commitment.accountSource : 'explicit', estimated: !!t.estimatedAmount || consolidated.estimatedRecurrenceIds.has(t.id), ...(consolidated.estimatedRecurrenceIds.has(t.id) ? { projected: true } : {}), ...(t.originalDueDate ? { originalDueDate: t.originalDueDate } : {}), transfer: !!t.transferId,
    })).sort((a,b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  const accountPositions = day.accountRows.filter(a=>a.active && a.hasOpeningBalance)
    .map(a=>accountPosition(a,accounts.get(a.accountId) ?? 'Conta'));
  const position = accountRow && accountRow.hasOpeningBalance ? accountPosition(accountRow, accounts.get(accountRow.accountId) ?? 'Conta') : undefined;
  const alternative = accountRow ? findAlternative(projection, day, accountRow, amount, kind, accounts) : undefined;
  return {kind, date: day.date, amount, accountId, accountName: accountId ? accounts.get(accountId) : undefined,
    accountPositions, ...(position ? {accountPosition: position} : {}), ...(alternative ? {alternative} : {}),
    partial: projection.partial, unassigned: day.cumulativeUnassigned > 0,
    ...(consolidated.movements.some(t => t.date <= day.date && t.status === 'pending' && (t.estimatedAmount || consolidated.estimatedRecurrenceIds.has(t.id))) ? { hasEstimates: true } : {}),
    orderUncertain: projection.days.some(d => d.date <= day.date && d.orderUncertain), commitments};
}
