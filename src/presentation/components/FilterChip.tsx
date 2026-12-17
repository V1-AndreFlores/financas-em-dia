import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';

import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';

interface FilterChipProps {
  label: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  selected: boolean;
  onPress: () => void;
}

export function FilterChip({ label, icon, selected, onPress }: FilterChipProps) {
  const { theme } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        icon && styles.withIcon,
        {
          backgroundColor: selected
            ? theme.colors.primary
            : theme.colors.surfaceSecondary,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {icon && <Ionicons accessible={false} name={icon} size={17} color={selected ? theme.colors.onPrimary : theme.colors.primary} />}
      <AppText
        variant="caption"
        style={{
          color: selected ? theme.colors.onPrimary : theme.colors.text,
          fontWeight: '600',
          flexShrink: 1,
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: designTokens.control.horizontalPadding,
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 8,
  },
});
