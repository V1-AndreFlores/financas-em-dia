import type { Category } from '../../domain/entities/Category';
import { categoryChart, combinedCategories, type CategoryAmount, type ReportMode } from './reportPresentation';

export const dashboardAll = 'all';
export const dashboardChartGap = 10;
export const dashboardChoice = (id: string) => `category:${id}`;

/** Cash-flow categories use the same classified movements as the financial indicators. */
export function dashboardExpenseView(categories: readonly Category[], paid: readonly CategoryAmount[], pending: readonly CategoryAmount[], mode: ReportMode, detail: boolean, groupChoice: string, leafChoice: string) {
  const byId = new Map(categories.map(c => [c.id, c]));
  const rows = combinedCategories(paid, mode === 'forecast' ? pending : []).filter(r => r.amount > 0);
  const parent = (id: string) => byId.get(id)?.parentId ?? id;
  const roots = combinedCategories(rows.map(r => ({ ...r, id: parent(r.id), name: byId.get(parent(r.id))?.name ?? 'Sem categoria' })), [])
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const root = detail ? roots.find(r => dashboardChoice(r.id) === groupChoice) ?? roots[0] : undefined;
  const visible = root ? combinedCategories(rows.filter(r => parent(r.id) === root.id).map(r => ({ ...r, name: r.id === root.id ? 'Sem subcategoria' : byId.get(r.id)?.name ?? r.name })), []) : roots;
  const ordered = [...visible].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const selected = root ? ordered.find(r => dashboardChoice(r.id) === leafChoice) : undefined;
  return { roots, root, rows: ordered, selected, chart: categoryChart(ordered) };
}

/** Angle-based hit test for the visible ring; the legend is an equivalent accessible control. */
export function dashboardRingHit(x: number, y: number, size: number, innerDiameter: number, amounts: readonly number[]): number | null {
  if (![x, y, size, innerDiameter].every(Number.isFinite) || size <= 0 || innerDiameter < 0 || innerDiameter >= size || amounts.some(a => !Number.isFinite(a) || a <= 0)) return null;
  const dx = x - size / 2, dy = y - size / 2;
  const radius = Math.hypot(dx, dy);
  if (radius < innerDiameter / 2 || radius > size / 2) return null;
  const total = amounts.reduce((n, a) => n + a, 0);
  if (!Number.isFinite(total) || total <= 0) return null;
  const fraction = ((Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
  let cumulative = 0;
  for (let i = 0; i < amounts.length; i++) {
    cumulative += amounts[i]!;
    if (fraction * total < cumulative) return i;
  }
  return amounts.length - 1;
}

/** Keep the approved side-by-side layout when readable, stack instead of clipping on narrow screens. */
export function dashboardRingLayout(width: number, fontScale: number, formattedAmount: string) {
  const scale = Math.max(1, Number.isFinite(fontScale) ? fontScale : 1);
  const sideBySide = Number.isFinite(width) && width >= 304 && scale <= 1.15;
  const diameter = sideBySide ? 144 : Math.min(180, Number.isFinite(width) && width > 0 ? Math.max(1, width) : 132);
  const legendWidth = sideBySide ? width - diameter - dashboardChartGap : '100%' as const;
  const innerDiameter = diameter * .68;
  const centerAmount = formattedAmount.length * 7.5 * scale <= innerDiameter - 8 && scale <= 1.3;
  return { sideBySide, diameter, innerDiameter, centerAmount, legendWidth };
}
