import type { PlanningData } from './financialPlanning';
import type { OpenCommitment } from './financialConsolidation';
import { buildConsolidatedMovements, sumFinancialAmounts } from './financialConsolidation';
import { calculateAccountBalances } from './financialBalance';
import { addDaysToIso, addMonthsToIso, parseIsoDate } from '../../shared/utils/date';

type DayFlow = {
  income: number;
  expenses: number;
  transfersIn: number;
  transfersOut: number;
  balanceAdjustments: number;
  openingResources: number;
};
const emptyFlow = (): DayFlow => ({
  income: 0, expenses: 0, transfersIn: 0, transfersOut: 0, balanceAdjustments: 0, openingResources: 0,
});
const sum = sumFinancialAmounts;

function mergeFlows(flows: DayFlow[]): DayFlow {
  return {
    income: sum(flows.map(f => f.income)),
    expenses: sum(flows.map(f => f.expenses)),
    transfersIn: sum(flows.map(f => f.transfersIn)),
    transfersOut: sum(flows.map(f => f.transfersOut)),
    balanceAdjustments: sum(flows.map(f => f.balanceAdjustments)),
    openingResources: sum(flows.map(f => f.openingResources)),
  };
}

function risk(balance: number, limit: number) {
  const requiredCredit = Math.max(0, -balance);
  const usedCredit = Math.min(requiredCredit, limit);
  return { requiredCredit, usedCredit, remainingCredit: limit - usedCredit, shortfall: requiredCredit - usedCredit };
}

/**
 * Previsão diária a partir da posição contabilizada na referência (inclusive).
 * Obrigações em atraso entram uma vez no primeiro dia, sem alterar seu vencimento.
 * Valores previstos são nominais, não representam autorização bancária.
 * Campos monetários em centavos; benefícios e descontos em folha não são caixa.
 */
export function buildDailyFinancialProjection(data: PlanningData, asOf: string, horizonEnd: string) {
  if (!parseIsoDate(asOf) || !parseIsoDate(horizonEnd) ||
      horizonEnd < asOf || horizonEnd > addMonthsToIso(asOf, 12)) {
    throw new Error('Informe um horizonte diário de até 12 meses a partir da referência.');
  }

  const accounts = data.accounts.filter(a => a.type !== 'benefit');
  const byId = new Map(accounts.map(a => [a.id, a]));
  const consolidated = buildConsolidatedMovements(data, asOf, horizonEnd);
  const current = calculateAccountBalances(accounts, consolidated.cash, asOf);
  const balances = new Map(current.map(b => [b.accountId, b.balanceInCents]));
  const initialBankBalance = sum([...balances.values()]);
  const events = new Map<string, Map<string, DayFlow>>();
  const onDay = (date: string, accountId: string) => {
    let byAccount = events.get(date);
    if (!byAccount) { byAccount = new Map(); events.set(date, byAccount); }
    let flow = byAccount.get(accountId);
    if (!flow) { flow = emptyFlow(); byAccount.set(accountId, flow); }
    return flow;
  };

  for (const account of accounts) {
    if (account.initialBalanceDate > asOf && account.initialBalanceDate <= horizonEnd) {
      onDay(account.initialBalanceDate, account.id).openingResources = account.initialBalanceInCents;
    }
    for (const adjustment of account.balanceAdjustments ?? []) {
      if (adjustment.date > asOf && adjustment.date <= horizonEnd && adjustment.date >= account.initialBalanceDate) {
        const flow = onDay(adjustment.date, account.id);
        flow.balanceAdjustments = sum([flow.balanceAdjustments, adjustment.differenceInCents]);
      }
    }
  }

  for (const t of consolidated.cash) {
    const account = byId.get(t.accountId);
    if (!account || t.date > horizonEnd || (t.status === 'paid' && (t.date <= asOf || t.date < account.initialBalanceDate))) continue;
    // As pendências anteriores à referência continuam sendo obrigações/recebimentos.
    const flow = onDay(t.date < asOf ? asOf : t.date, t.accountId);
    const key = t.transferId ? t.type === 'income' ? 'transfersIn' : 'transfersOut'
      : t.type === 'income' ? 'income' : 'expenses';
    flow[key] = sum([flow[key], t.amountInCents]);
  }

  const unassigned = new Map<string, OpenCommitment[]>();
  for (const commitment of consolidated.commitments) {
    if (commitment.kind === 'payroll' || commitment.date > horizonEnd) continue;
    const day = commitment.date < asOf ? asOf : commitment.date;
    if (commitment.accountId && byId.has(commitment.accountId)) {
      const flow = onDay(day, commitment.accountId);
      flow.expenses = sum([flow.expenses, commitment.amount]);
      continue;
    }
    const items = unassigned.get(day) ?? [];
    items.push(commitment);
    unassigned.set(day, items);
  }

  let cumulativeUnassigned = 0;
  let previousClosing = initialBankBalance;
  function projectDay(date: string) {
    const flows = events.get(date);
    const accountRows = accounts.map(account => {
      const flow = flows?.get(account.id) ?? emptyFlow();
      const opening = balances.get(account.id)!;
      const closing = sum([opening, flow.openingResources, flow.balanceAdjustments, flow.income, -flow.expenses,
        flow.transfersIn, -flow.transfersOut]);
      balances.set(account.id, closing);
      const hasOpeningBalance = account.initialBalanceDate <= date;
      const eligibleLimit = hasOpeningBalance && account.isActive ? account.overdraftLimitInCents ?? 0 : 0;
      return {
        accountId: account.id, active: account.isActive, hasOpeningBalance, ...flow, opening, closing, eligibleLimit,
        ...risk(closing, eligibleLimit),
        // A ordem de créditos/débitos intradiários não está disponível.
        orderUncertain: (flow.income > 0 || flow.transfersIn > 0) && (flow.expenses > 0 || flow.transfersOut > 0),
      };
    });

    const commitments = unassigned.get(date) ?? [];
    const unassignedExpenses = sum(commitments.map(c => c.amount));
    cumulativeUnassigned = sum([cumulativeUnassigned, unassignedExpenses]);
    const flow = mergeFlows(accountRows);
    const closing = sum([...accountRows.map(a => a.closing), -cumulativeUnassigned]);
    // Saldo positivo de conta inativa não é presumido disponível; obrigações permanecem.
    const eligibleBalance = sum([...accountRows.map(a => a.active && a.hasOpeningBalance ? a.closing : Math.min(0, a.closing)), -cumulativeUnassigned]);
    const eligibleLimit = sum(accountRows.map(a => a.eligibleLimit));
    const row = {
      date, opening: previousClosing, ...flow, expenses: sum([flow.expenses, unassignedExpenses]), closing,
      unassignedExpenses, cumulativeUnassigned, unassignedCommitments: commitments,
      accountRows, eligibleBalance, eligibleLimit,
      // Limite somado é apenas um limite inferior otimista da insuficiência, nunca um crédito compartilhado.
      pooledShortfallLowerBound: risk(eligibleBalance, eligibleLimit).shortfall,
      knownAccountShortfall: sum(accountRows.map(a => a.shortfall)),
      knownUsedCredit: sum(accountRows.map(a => a.usedCredit)),
      orderUncertain: accountRows.some(a => a.orderUncertain) ||
        (unassignedExpenses > 0 && (flow.income > 0 || flow.transfersIn > 0)),
      partial: accountRows.some(a => !a.hasOpeningBalance),
    };
    previousClosing = closing;
    return row;
  }

  const days: ReturnType<typeof projectDay>[] = [];
  for (let date = asOf; date <= horizonEnd; date = addDaysToIso(date, 1)) {
    days.push(projectDay(date));
    if (date === horizonEnd) break;
  }
  const minimum = days.reduce((low, day) => day.closing < low.closing ? day : low);
  return {
    asOf, horizonEnd, initialBankBalance, days,
    minimumClosing: { date: minimum.date, balance: minimum.closing },
    finalBalance: days[days.length - 1]!.closing,
    firstKnownAccountShortfall: days.find(d => d.knownAccountShortfall > 0)?.date ?? null,
    firstPooledShortfall: days.find(d => d.pooledShortfallLowerBound > 0)?.date ?? null,
    unassignedOutstanding: cumulativeUnassigned,
    estimatedRecurrences: consolidated.estimatedRecurrenceIds.size,
    recurrenceLimitReached: consolidated.recurrenceLimitReached,
    partial: days.some(day => day.partial) || consolidated.recurrenceLimitReached,
  };
}
