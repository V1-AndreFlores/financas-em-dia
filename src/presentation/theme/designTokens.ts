/** Visual foundations shared by Android and Web; no financial state. */
export const designTokens = {
  spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  radius: { sm: 8, md: 12, lg: 16 },
  typography: {
    body: { fontSize: 15, lineHeight: 21 },
    caption: { fontSize: 13, lineHeight: 18 },
    subtitle: { fontSize: 18, fontWeight: '600', lineHeight: 24 },
    title: { fontSize: 25, fontWeight: '700', lineHeight: 32, letterSpacing: -0.45 },
    hero: { fontSize: 32, fontWeight: '700', lineHeight: 40, letterSpacing: -0.7 },
  },
  control: { minHeight: 48, horizontalPadding: 14 },
  icon: { small: 18, medium: 22, large: 26 },
} as const;

export const visualPalettes = {
  dark: {
    heroGradient: ['#182838', '#101B29', '#17354E'],
    actionGradient: ['#80D8FA', '#45B5ED'],
    headerIcon: ['#17394D', '#173044'],
  },
  light: {
    heroGradient: ['#F2F8FD', '#E6F0F8', '#D6E8F6'],
    actionGradient: ['#17628F', '#164A6B'],
    headerIcon: ['#E6F0F8', '#D6E8F6'],
  },
} as const;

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
