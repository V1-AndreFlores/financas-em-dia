import { useState, type ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type ViewStyle,
} from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';
import { AppText } from './AppText';
import { designTokens, outlinedActionStyle } from '../theme/designTokens';
import { useAppTheme } from '../theme/AppThemeProvider';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';

interface AppButtonProps extends PressableProps {
  title: string;
  variant?: ButtonVariant;
  isLoading?: boolean;
  fullWidth?: boolean;
  leadingIcon?: ComponentProps<typeof Ionicons>['name'];
  description?: string;
  summary?: { label: string; value: string; tone?: 'expense' | 'income' };
}

export function AppButton({
  title,
  variant = 'primary',
  isLoading = false,
  disabled,
  fullWidth = false,
  style,
  leadingIcon,
  description,
  summary,
  onFocus,
  onBlur,
  ...props
}: AppButtonProps) {
  const { theme } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const outlined = variant === 'outline';
  const expanded = props.accessibilityState?.expanded;
  const rich = Boolean(leadingIcon || description || summary || (outlined && expanded !== undefined));

  const backgroundMap: Record<ButtonVariant, string> = {
    primary: theme.colors.primary,
    secondary: theme.colors.surfaceSecondary,
    danger: theme.colors.expense,
    ghost: 'transparent',
    outline: theme.colors.accentSurface,
  };

  const borderMap: Record<ButtonVariant, string> = {
    primary: theme.colors.primary,
    secondary: theme.colors.border,
    danger: theme.colors.expense,
    ghost: theme.colors.border,
    outline: theme.colors.primary,
  };

  const textColor = variant === 'primary' ? theme.colors.onPrimary
    : variant === 'danger' ? theme.colors.onExpense : outlined ? theme.colors.primary : theme.colors.text;
  const blocked = Boolean(disabled || isLoading);

  return (
    <Pressable
      {...props}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? [title, description, summary ? `${summary.label}: ${summary.value}` : undefined].filter(Boolean).join('. ')}
      accessibilityState={{ ...props.accessibilityState, disabled: blocked, busy: isLoading }}
      disabled={blocked}
      onFocus={outlined ? event => { setFocused(true); onFocus?.(event); } : onFocus}
      onBlur={outlined ? event => { setFocused(false); onBlur?.(event); } : onBlur}
      style={(pressableState) => [
        styles.button,
        {
          backgroundColor: backgroundMap[variant],
          borderColor: borderMap[variant],
          borderRadius: theme.radius.md,
          opacity: disabled ? 0.5 : pressableState.pressed && !outlined ? 0.85 : 1,
          ...(outlined ? outlinedActionStyle(theme.colors, focused, pressableState.pressed, blocked) : {}),
        },
        fullWidth && styles.fullWidth,
        typeof style === 'function' ? style(pressableState) : (style as ViewStyle),
      ]}
    >
      {variant === 'primary' && <LinearGradient
        pointerEvents="none"
        accessible={false}
        colors={theme.visual.actionGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.md - 1 }]}
      />}
      {isLoading ? (
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,flexWrap:'wrap'}}><ActivityIndicator accessible={false} color={textColor} /><AppText style={[styles.label,{color:textColor}]}>Processando…</AppText></View>
      ) : rich ? (
        <View style={styles.richContent}>
          <View style={styles.actionRow}>
            {leadingIcon && <Ionicons accessible={false} name={leadingIcon} size={designTokens.icon.medium} color={textColor} />}
            <View style={styles.actionText}>
              <AppText style={[styles.label, styles.leftLabel, { color: textColor }]}>{title}</AppText>
              {description && <AppText variant="caption" color="muted">{description}</AppText>}
            </View>
            {outlined && expanded !== undefined && <Ionicons accessible={false} name={expanded ? 'chevron-up' : 'chevron-down'} size={designTokens.icon.medium} color={textColor} />}
          </View>
          {summary && <View style={[styles.summaryRow, { borderTopColor: theme.colors.border }]}>
            <AppText variant="caption" color="muted" style={styles.summaryLabel}>{summary.label}</AppText>
            <AppText color={summary.tone ?? 'default'} style={styles.summaryValue}>{summary.value}</AppText>
          </View>}
        </View>
      ) : (
        <AppText style={[styles.label, { color: textColor }]}>{title}</AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: designTokens.control.minHeight,
    paddingHorizontal: designTokens.control.horizontalPadding,
    paddingVertical: 10,
  },
  fullWidth: {
    width: '100%',
  },
  richContent: { alignSelf: 'stretch', gap: 8 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionText: { flex: 1, minWidth: 0, gap: 2 },
  leftLabel: { textAlign: 'left' },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, borderTopWidth: 1, paddingTop: 8 },
  summaryLabel: { flexGrow: 1, flexShrink: 1 },
  summaryValue: { fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  label: {
    fontWeight: '600',
    textAlign: 'center',
  },
});
