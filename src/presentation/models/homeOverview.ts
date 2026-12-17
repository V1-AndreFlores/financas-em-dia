import { parseIsoDate } from '../../shared/utils/date';
import type { FinancialPeriod } from '../../shared/utils/financialPeriod';

/** Compact label only for complete calendar months; custom cycles keep both dates. */
export function homePeriodLabel(period: FinancialPeriod): string {
  const start = parseIsoDate(period.start);
  const end = parseIsoDate(period.end);
  if (!start || !end || start.getDate() !== 1 || start.getFullYear() !== end.getFullYear() ||
      start.getMonth() !== end.getMonth() || end.getDate() !== new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()) {
    return period.label;
  }
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(start);
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${start.getFullYear()}`;
}

/** Keep the brand and month selector inline only when the full month and font fit.
 * Custom cycle dates and larger text always have a dedicated row.
 */
export function homeHeadingInline(width: number, fontScale: number, period: FinancialPeriod): boolean {
  return Number.isFinite(width) && Number.isFinite(fontScale) && fontScale > 0 &&
    width / Math.max(1, fontScale) >= 390 && homePeriodLabel(period) !== period.label;
}

/** Compact shared header: only full months may be abbreviated. */
export function compactCycleLabel(period: FinancialPeriod): string {
  if (homePeriodLabel(period) === period.label) return period.label;
  const start = parseIsoDate(period.start)!;
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(start).replace(/\.$/, '');
  return `${month.charAt(0).toUpperCase()}${month.slice(1)}. ${start.getFullYear()}`;
}

/** Reserve room for both 44dp arrows and the complete month label at the user's font scale. */
export function cycleControlWidth(fontScale: number, period: FinancialPeriod): number {
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  return Math.ceil(90 + 12 + Math.max(74, compactCycleLabel(period).length * 8) * scale);
}

/** Width is the measured content width. Stack rather than squeezing a long title. */
export function cycleHeadingInline(width: number, fontScale: number, period: FinancialPeriod, title: string): boolean {
  const titleWidth = Math.ceil(title.length * 12 * Math.max(1, fontScale));
  return Number.isFinite(width) && Number.isFinite(fontScale) && fontScale > 0 &&
    width >= titleWidth + 8 + cycleControlWidth(fontScale, period) && homePeriodLabel(period) !== period.label;
}

/** Presentation-only axis in cents. All bars share the same signed, linear scale. */
export function homeFlowAxis(values: readonly number[]) {
  const positive = Math.max(0, ...values);
  const negative = Math.max(0, ...values.map(value => -value));
  if (!Number.isFinite(positive + negative) || positive + negative === 0) return null;
  const rawStep = Math.max(1, (positive + negative) / 3);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 5, 10].find(factor => factor * magnitude >= rawStep) ?? 10) * magnitude;
  const upper = Math.ceil(positive / step) * step;
  const lower = -Math.ceil(negative / step) * step;
  const range = upper - lower;
  const ticks = Array.from({ length: Math.round(range / step) + 1 }, (_, index) => {
    const value = upper - index * step;
    return { value, fraction: (upper - value) / range };
  });
  return { zero: upper / range, ticks, bars: values.map(value => ({
    top: (upper - Math.max(0, value)) / range,
    height: Math.abs(value) / range,
  })) };
}

/** Only position exact labels on bars if all can fit in their own column.
 * Measured width is shared by Web and native; large text uses the legend instead.
 */
export function homeFlowInlineLabels(plotWidth: number, fontScale: number, labels: readonly string[]): boolean {
  if (!Number.isFinite(plotWidth) || !Number.isFinite(fontScale) || plotWidth <= 0 || fontScale <= 0 || labels.length === 0) return false;
  const widthPerColumn = plotWidth / labels.length;
  return labels.every(label => label.length * 7.5 * Math.max(1, fontScale) + 8 <= widthPerColumn);
}
