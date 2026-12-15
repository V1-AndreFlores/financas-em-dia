import { useRef, useState } from 'react';
import { findNodeHandle, StyleSheet, TextInput, View } from 'react-native';

import { currencyInputToCents, formatCurrencyInput } from '../../shared/utils/currency';
import { AppText } from './AppText';
import { useKeyboardScrollIntoView } from './KeyboardAwareScrollView';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';

interface MoneyInputProps {
  label: string;
  valueInCents: number;
  onChangeValue: (valueInCents: number) => void;
  emphasis?: boolean;
  tone?: 'income' | 'expense' | 'primary';
  compact?: boolean;
  errorMessage?: string;
}

export function MoneyInput({ label, valueInCents, onChangeValue, emphasis = false, tone = 'primary', compact = false, errorMessage }: MoneyInputProps) {
  const { theme } = useAppTheme();
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const scrollToInput = useKeyboardScrollIntoView();

  return (
    <View style={[styles.container, compact && { marginBottom: 10 }]}>
      <AppText variant="caption" style={styles.label}>
        {label}
      </AppText>
      <View
        style={[
          styles.inputContainer,
          emphasis && { minHeight: 66, borderRadius: designTokens.radius.lg },
          {
            backgroundColor: emphasis ? theme.colors.accentSurface : theme.colors.surfaceSecondary,
            borderColor: errorMessage ? theme.colors.expense : focused ? theme.colors.primary : theme.colors.inputBorder,
          },
        ]}
      >
        <AppText color={tone} style={[styles.prefix, emphasis && { fontSize: 20 }]}>R$</AppText>
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          accessibilityHint={errorMessage}
          keyboardType="numeric"
          onChangeText={(value) => onChangeValue(currencyInputToCents(value))}
          onFocus={() => { setFocused(true); scrollToInput?.(findNodeHandle(inputRef.current)); }}
          onBlur={() => setFocused(false)}
          placeholder="0,00"
          placeholderTextColor={theme.colors.muted}
          selectionColor={theme.colors.primary}
          style={[styles.input, emphasis && { fontSize: 30 }, { color: emphasis && valueInCents > 0 ? theme.colors[tone] : theme.colors.text }]}
          value={valueInCents > 0 ? formatCurrencyInput(valueInCents) : ''}
        />
      </View>
      {!!errorMessage && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{errorMessage}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 24,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minHeight: 54,
  },
  inputContainer: {
    alignItems: 'center',
    borderRadius: designTokens.radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: designTokens.control.horizontalPadding,
  },
  label: {
    marginBottom: 6,
    fontWeight: '600',
  },
  prefix: {
    fontWeight: '700',
    marginRight: 8,
  },
});
