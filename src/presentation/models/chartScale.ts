/** Shared visual scale; amounts remain in integer cents in the domain. */
export function barMagnitude(value: number, maximum: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(maximum) || maximum <= 0) return 0;
  return Math.min(1, Math.abs(value) / maximum);
}

export function signedChartScale(values: readonly number[], height: number) {
  const positive = values.reduce((max, value) => Math.max(max, Number.isFinite(value) ? value : 0), 0);
  const negative = values.reduce((max, value) => Math.max(max, Number.isFinite(value) ? -value : 0), 0);
  const availableHeight = Number.isFinite(height) ? Math.max(0, height) : 0;
  const range = positive + negative;
  const above = range === 0 ? availableHeight : availableHeight * (positive / range);
  const below = availableHeight - above;
  return {
    above,
    below,
    bars: values.map(value => ({
      above: value > 0 ? above * barMagnitude(value, positive) : 0,
      below: value < 0 ? below * barMagnitude(value, negative) : 0,
    })),
  };
}
