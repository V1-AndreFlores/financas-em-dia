import {
  createContext,
  useContext,
  useMemo,
  type PropsWithChildren,
} from 'react';

import { useAppSelector } from '../../application/store/hooks';
import { darkColors, lightColors } from './colors';
import { designTokens, visualPalettes } from './designTokens';

export type ResolvedThemeMode = 'light' | 'dark';

export interface AppTheme {
  colors: typeof lightColors | typeof darkColors;
  spacing: typeof designTokens.spacing;
  radius: typeof designTokens.radius;
  visual: (typeof visualPalettes)[ResolvedThemeMode];
}

interface AppThemeContextValue {
  theme: AppTheme;
  resolvedMode: ResolvedThemeMode;
}

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: PropsWithChildren) {
  const preference = useAppSelector((state) => state.settings.theme);
  const resolvedMode: ResolvedThemeMode = preference;

  const value = useMemo<AppThemeContextValue>(
    () => ({
      resolvedMode,
      theme: {
        colors: resolvedMode === 'dark' ? darkColors : lightColors,
        spacing: designTokens.spacing,
        radius: designTokens.radius,
        visual: visualPalettes[resolvedMode],
      },
    }),
    [resolvedMode],
  );

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme(): AppThemeContextValue {
  const context = useContext(AppThemeContext);

  if (!context) {
    throw new Error('useAppTheme deve ser usado dentro de AppThemeProvider.');
  }

  return context;
}
