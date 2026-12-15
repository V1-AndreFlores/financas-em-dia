import { Text, type TextProps, type TextStyle } from 'react-native';

import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';

type AppTextVariant = 'body' | 'caption' | 'subtitle' | 'title' | 'hero';
type AppTextColor = 'default' | 'muted' | 'primary' | 'income' | 'expense';

interface AppTextProps extends TextProps {
  variant?: AppTextVariant;
  color?: AppTextColor;
}

const variantStyles: Record<AppTextVariant, TextStyle> = {
  ...designTokens.typography,
  hero: { ...designTokens.typography.hero, fontVariant: ['tabular-nums'] },
};

export function AppText({
  variant = 'body',
  color = 'default',
  style,
  ...props
}: AppTextProps) {
  const { theme } = useAppTheme();

  const colorMap = {
    default: theme.colors.text,
    muted: theme.colors.muted,
    primary: theme.colors.primary,
    income: theme.colors.income,
    expense: theme.colors.expense,
  };

  return (
    <Text
      {...props}
      style={[variantStyles[variant], { color: colorMap[color] }, style]}
    />
  );
}
