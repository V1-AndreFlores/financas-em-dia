/** Visual foundations shared by Android and Web; no financial state. */
export const designTokens = {
  spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  radius: { sm: 8, md: 12, lg: 16 },
  typography: {
    body: { fontSize: 15, lineHeight: 21 },
    caption: { fontSize: 13, lineHeight: 18 },
    subtitle: { fontSize: 18, fontWeight: '600', lineHeight: 24 },
    title: { fontSize: 23, fontWeight: '700', lineHeight: 29, letterSpacing: -0.4 },
    hero: { fontSize: 32, fontWeight: '700', lineHeight: 40, letterSpacing: -0.7 },
  },
  control: { minHeight: 48, horizontalPadding: 14 },
  icon: { small: 18, medium: 22, large: 26 },
} as const;

export const visualPalettes = {
  dark: {
    heroGradient: ['#142F50', '#12383F', '#123D3C'],
    actionGradient: ['#65BEF0', '#51D7B8'],
    addSelectedGradient: ['#87D1FA', '#78E2C9'],
    addGlyph: '#0A2734',
    headerIcon: ['#1B3A52', '#193143'],
    blueFeature: ['#142F50', '#142638'],
    greenFeature: ['#123D3C', '#142638'],
    redFeature: ['#442836', '#142638'],
    heroWave: ['#0D2A45E6', '#102C42E6', '#103234E6'],
    heroWaveAccent: ['#214257E6', '#21454FE6', '#214642E6'],
    incomeSurface: '#19433F',
    expenseSurface: '#3D2937',
    secondarySurface: '#19433F',
    incomeChart: ['#78DEAE', '#159C69'],
    expenseChart: ['#FF8996', '#D63F4C'],
    resultChart: ['#77C9F1', '#2869CA'],
    categoryChart: ['#77C9F1', '#69DDC3', '#F1CD80', '#BDACFF', '#FF8996', '#AEC0D0'],
  },
  light: {
    heroGradient: ['#EBF5FE', '#E3F3F3', '#D7F2EC'],
    actionGradient: ['#105A91', '#087B72'],
    addSelectedGradient: ['#104D7E', '#065F55'],
    addGlyph: '#FFFFFF',
    headerIcon: ['#E3F1FA', '#E9F2F6'],
    blueFeature: ['#EBF5FE', '#FFFFFF'],
    greenFeature: ['#D7F2EC', '#FFFFFF'],
    redFeature: ['#F8DDE2', '#FFFFFF'],
    heroWave: ['#D7E8FCE6', '#D3E7F4E6', '#D0E5F1E6'],
    heroWaveAccent: ['#C8E3E4EB', '#C5E4DFEB', '#C3E3DFEB'],
    incomeSurface: '#E1F4EE',
    expenseSurface: '#F9E8EA',
    secondarySurface: '#E1F4EE',
    incomeChart: ['#3CB88B', '#146C4D'],
    expenseChart: ['#F0777D', '#AF263C'],
    resultChart: ['#4AA8D8', '#125A8B'],
    categoryChart: ['#125A8B', '#086E63', '#A36A13', '#7354B5', '#AF263C', '#4B6372'],
  },
} as const;

/** Preserve content space on phones without reducing the user's text scale. */
export function screenHorizontalPadding(width: number): number {
  return Number.isFinite(width) && width < 380 ? 12 : designTokens.spacing.md;
}

/** Opt-in outline action: focus/press changes the contour without moving its contents. */
export function outlinedActionStyle(
  colors: { surface: string; accentSurface: string; primary: string },
  focused: boolean,
  pressed: boolean,
  blocked: boolean,
) {
  const highlighted = !blocked && (focused || pressed);
  const extra = highlighted ? 1 : 0;
  return {
    backgroundColor: pressed && !blocked ? colors.surface : colors.accentSurface,
    borderColor: colors.primary,
    borderWidth: 1 + extra,
    paddingHorizontal: designTokens.control.horizontalPadding - extra,
    paddingVertical: 10 - extra,
  };
}
