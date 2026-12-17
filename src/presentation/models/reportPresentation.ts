import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import type { StatementSection } from '../../domain/services/financialStatement';
import { STATEMENT_SECTIONS, type StatementDetail } from '../../domain/services/statementExport';
import { signedChartScale } from './chartScale';

export type ReportMode = 'realized' | 'forecast';
type FlowRow = { start: string; end: string; paidIncome: number; paidExpenses: number; paidResult: number; income: number; expenses: number; result: number };
export type ChartGroup = { id: string; label: string; end: string; values: readonly (number | null)[] };
export type CategoryAmount = { id: string; name: string; amount: number; ratio: number };

export function flowGroups(rows: readonly FlowRow[], mode: ReportMode): ChartGroup[] {
  return rows.map(row => ({ id: row.start, label: `${row.start.slice(5, 7)}/${row.start.slice(2, 4)}`, end: row.end,
    values: mode === 'realized' ? [row.paidIncome, row.paidExpenses, row.paidResult] : [row.income, row.expenses, row.result] }));
}

/** Projection comparison retains the exact signed balances and full cycle boundaries. */
export function planningBalanceGroups(rows: readonly { start: string; end: string; baseline: number; scenarioBalance: number }[]): ChartGroup[] {
  return rows.map(row => ({ id: row.start, label: `${row.start.slice(5, 7)}/${row.start.slice(2, 4)}`, end: row.end,
    values: [row.baseline, row.scenarioBalance] }));
}

export function groupChartScale(groups: readonly ChartGroup[], height: number) {
  const scale = signedChartScale(groups.flatMap(group => group.values.map(value => value ?? 0)), height);
  let index = 0;
  return { above: scale.above, below: scale.below, groups: groups.map(group => group.values.map(value => {
    const bar = scale.bars[index++]!;
    return value === null ? null : bar;
  })) };
}

/** Top five plus a distinct aggregate, without mutating the source or rounding the amounts. */
export function categoryChart(rows: readonly CategoryAmount[]) {
  const sorted = rows.filter(row => row.amount > 0).slice().sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  const total = sorted.reduce((sum, row) => sum + row.amount, 0);
  const visible = sorted.length > 6 ? [...sorted.slice(0, 5), { id: '__aggregate__', name: 'Demais categorias', amount: sorted.slice(5).reduce((sum, row) => sum + row.amount, 0), ratio: 0 }] : sorted;
  return { total, rows: visible.map((row, index) => ({ ...row, key: index, ratio: total > 0 ? row.amount / total : 0 })) };
}

/** Samples are a visual approximation only; the legend retains exact monetary values. */
export function ringSamples(amounts: readonly number[], count = 96): number[] {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  if (!Number.isSafeInteger(count) || count < 1 || count > 360 || !Number.isFinite(total) || total <= 0 || amounts.some(amount => !Number.isFinite(amount) || amount < 0)) return [];
  let index = 0, cumulative = amounts[0] ?? 0;
  return Array.from({ length: count }, (_, sample) => {
    const position = (sample + 0.5) / count * total;
    while (index < amounts.length - 1 && position >= cumulative) cumulative += amounts[++index]!;
    return index;
  });
}

export function progressPercent(ratio: number): number {
  return Number.isFinite(ratio) ? Math.max(0, Math.min(100, ratio * 100)) : 0;
}

export function combinedCategories(paid: readonly CategoryAmount[], pending: readonly CategoryAmount[]): CategoryAmount[] {
  const totals = new Map<string, CategoryAmount>();
  for (const row of [...paid, ...pending]) {
    const old = totals.get(row.id);
    totals.set(row.id, { ...row, amount: (old?.amount ?? 0) + row.amount, ratio: 0 });
  }
  const total = [...totals.values()].reduce((sum, row) => sum + row.amount, 0);
  return [...totals.values()].map(row => ({ ...row, ratio: total > 0 ? row.amount / total : 0 }));
}

/** Labels distinguish available budget from an exceeded amount without hiding cents. */
export function budgetRemainingLabel(remaining: number): string {
  return remaining < 0 ? `Limite excedido em ${formatCurrency(-remaining)}` : `Ainda disponível: ${formatCurrency(remaining)}`;
}

/** Comparison of recorded cash flow only, not a prediction or a claim about spending habits. */
export function financialComparisonText(current: { paidIncome: number; paidExpenses: number }, previous: { paidIncome: number; paidExpenses: number }): string[] {
  function compare(label: string, now: number, before: number) {
    const difference = now - before;
    if (difference === 0) return `${label}: mesmo valor registrado no período anterior.`;
    return `${label}: ${formatCurrency(Math.abs(difference))} ${difference > 0 ? 'a mais' : 'a menos'} que no período anterior.`;
  }
  return [compare('Recebimentos', current.paidIncome, previous.paidIncome), compare('Pagamentos', current.paidExpenses, previous.paidExpenses)];
}

/** Partial balances are not treated as a confirmed surplus or deficit. */
export function planningOverview(rows: readonly { start: string; end: string; baseline: number; scenarioBalance: number; unknownAccounts: number }[], simulated: boolean) {
  const balance = (row: typeof rows[number]) => simulated ? row.scenarioBalance : row.baseline;
  const last = rows.at(-1);
  const firstNegative = rows.find(row => row.unknownAccounts === 0 && balance(row) < 0);
  const partial = rows.some(row => row.unknownAccounts > 0);
  return { final: last ? balance(last) : null, finalPartial: !!last && last.unknownAccounts > 0, partial,
    firstNegative: firstNegative ? `${isoDateToBr(firstNegative.start)} a ${isoDateToBr(firstNegative.end)}` : null };
}

/** Detailed preset deliberately limits sharing to the cash statement; other modules are opt-in. */
export function statementPreset(detail: StatementDetail): { detail: StatementDetail; sections: StatementSection[] } {
  return { detail, sections: detail === 'summary' ? ['summary'] : detail === 'followup' ? STATEMENT_SECTIONS.map(s=>s.id) : ['summary', 'movements'] };
}
