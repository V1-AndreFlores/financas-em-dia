import { useRef, useState, type ComponentProps } from 'react';
import {
  findNodeHandle,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useKeyboardScrollIntoView } from './KeyboardAwareScrollView';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';

export interface FormTextInputProps extends TextInputProps {
  label: string;
  errorMessage?: string;
  leadingIcon?: ComponentProps<typeof Ionicons>['name'];
  compact?: boolean;
  /** Fixed controls must not scroll an enclosing form when focused. */
  scrollIntoView?: boolean;
}

export function FormTextInput({
  label,
  errorMessage,
  leadingIcon,
  compact = false,
  scrollIntoView = true,
  onFocus,
  onBlur,
  style,
  ...props
}: FormTextInputProps) {
  const { theme } = useAppTheme();
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const scrollToInput = useKeyboardScrollIntoView();

  const handleFocus: NonNullable<TextInputProps['onFocus']> = (event) => {
    setFocused(true);
    if (scrollIntoView) scrollToInput?.(findNodeHandle(inputRef.current));
    onFocus?.(event);
  };

  const input = (
    <TextInput
      ref={inputRef}
      {...props}
      accessibilityLabel={props.accessibilityLabel ?? label}
      accessibilityHint={errorMessage ?? props.accessibilityHint}
      onFocus={handleFocus}
      onBlur={event => { setFocused(false); onBlur?.(event); }}
      placeholderTextColor={theme.colors.muted}
      selectionColor={theme.colors.primary}
      style={[
        styles.input,
        {
          backgroundColor: theme.colors.surfaceSecondary,
          borderColor: errorMessage ? theme.colors.expense : focused ? theme.colors.primary : theme.colors.inputBorder,
          color: theme.colors.text,
        },
        leadingIcon && styles.iconInput,
        style,
      ]}
    />
  );

  return (
    <View style={[styles.container, compact && { marginBottom: 10 }]}>
      <AppText variant="caption" style={styles.label}>
        {label}
      </AppText>
      {leadingIcon ? (
        <View style={[styles.iconField, { backgroundColor: theme.colors.surfaceSecondary, borderColor: errorMessage ? theme.colors.expense : focused ? theme.colors.primary : theme.colors.inputBorder }]}>
          <Ionicons accessible={false} name={leadingIcon} color={theme.colors.primary} size={22} />
          {input}
        </View>
      ) : input}
      {errorMessage ? (
        <AppText
          variant="caption"
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: theme.colors.expense }]}
        >
          {errorMessage}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  error: {
    marginTop: 6,
  },
  input: {
    borderRadius: designTokens.radius.md,
    borderWidth: 1,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: designTokens.control.horizontalPadding,
    paddingVertical: 12,
  },
  iconField: { flexDirection: 'row', alignItems: 'center', borderRadius: designTokens.radius.md, borderWidth: 1, paddingLeft: 12 },
  iconInput: { flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: 10 },
  label: {
    marginBottom: 6,
    fontWeight: '600',
  },
});
