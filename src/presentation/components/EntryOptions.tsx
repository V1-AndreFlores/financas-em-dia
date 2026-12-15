import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';
import { entryOptionRows } from '../models/entryPresentation';

type Tone = 'income' | 'expense' | 'primary';
type IconName = ComponentProps<typeof Ionicons>['name'];
export interface EntryOption<T extends string> { id: T; label: string; icon?: IconName; tone?: Tone }

export function EntryOptions<T extends string>({ label, value, options, onChange, columns = 2, minimumWidth = 104 }: {
  label?: string; value: T; options: readonly EntryOption<T>[]; onChange: (value: T) => void; columns?: number; minimumWidth?: number;
}) {
  const { theme } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState<number | null>(null);
  const rows = entryOptionRows(options, measured ?? width - 64, fontScale, columns, minimumWidth);
  return <View style={styles.group} onLayout={event => setMeasured(event.nativeEvent.layout.width)}>
    {label && <AppText style={styles.label}>{label}</AppText>}
    {rows.map(row => <View key={row[0]?.id} style={styles.row}>
      {row.map(option => {
        const selected = option.id === value;
        const color = theme.colors[option.tone ?? 'primary'];
        return <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => onChange(option.id)}
          style={({ pressed }) => [styles.option, { opacity: pressed ? 0.75 : 1, backgroundColor: selected ? `${color}18` : theme.colors.surfaceSecondary, borderColor: selected ? color : theme.colors.border }]}>
          {option.icon && <Ionicons name={option.icon} size={20} color={color} />}
          <AppText variant="caption" style={[styles.optionText, { color: selected ? color : theme.colors.text }]}>{option.label}</AppText>
          {selected && <Ionicons name="checkmark" size={15} color={color} />}
        </Pressable>;
      })}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: 6, marginBottom: 12 },
  label: { fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  option: { flex: 1, minWidth: 0, minHeight: designTokens.control.minHeight, paddingHorizontal: 8, paddingVertical: 8, borderWidth: 1, borderRadius: designTokens.radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  optionText: { flexShrink: 1, textAlign: 'center', fontWeight: '600' },
});
