/** Visual layout only: all options remain reachable without horizontal scrolling. */
export function entryOptionColumns(width: number, fontScale: number, preferred: number, minimumWidth = 104): number {
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  const available = Number.isFinite(width) ? Math.max(0, width) : 0;
  const minimum = minimumWidth * scale;
  return Math.max(1, Math.min(preferred, Math.floor((available + 8) / (minimum + 8))));
}

export function entryOptionRows<T>(options: readonly T[], width: number, fontScale: number, preferred: number, minimumWidth = 104): T[][] {
  const count = entryOptionColumns(width, fontScale, preferred, minimumWidth);
  return Array.from({ length: Math.ceil(options.length / count) }, (_, i) => options.slice(i * count, (i + 1) * count));
}

export function entryPaidLabel(type: 'expense' | 'income'): string {
  return type === 'expense' ? 'Pago' : 'Recebido';
}

export const addTabVisual = { diameter: 56, iconSize: 32, touchSize: 60, strokeWidth: 4 } as const;
