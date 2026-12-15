import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { EntryOptions } from './EntryOptions';
import { FormTextInput } from './FormTextInput';
import { useAppTheme } from '../theme/AppThemeProvider';
import { salaryMonthChoices, salaryMonthLabel } from '../models/salaryPresentation';
import { designTokens } from '../theme/designTokens';

/** Calendar competence, independent of the financial cycle and payment dates. */
export function SalaryMonthField({ value, onChange, disabled }: { value: string; onChange: (month: string) => void; disabled: boolean }) {
  const { theme } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const [year, setYear] = useState(value.slice(0, 4));
  const options = salaryMonthChoices(year);
  return <View style={styles.field}>
    <AppText style={styles.label}>Mês de referência</AppText>
    <Pressable accessibilityRole="button" accessibilityLabel={`Mês de referência: ${salaryMonthLabel(value)}`}
      accessibilityState={{ expanded, disabled }} disabled={disabled}
      onPress={() => { if (!expanded) setYear(value.slice(0, 4)); setExpanded(!expanded); }}
      style={[styles.selector, { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.inputBorder }]}>
      <Ionicons name="calendar-outline" size={22} color={theme.colors.primary}/>
      <AppText style={styles.grow}>{salaryMonthLabel(value)}</AppText>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={theme.colors.primary}/>
    </Pressable>
    {expanded && !disabled && <View style={[styles.picker, { borderColor: theme.colors.border }]}>
      <FormTextInput label="Ano" compact value={year} keyboardType="number-pad" maxLength={4} onChangeText={text => setYear(text.replace(/\D/g, ''))}/>
      {options.length ? <EntryOptions label="Escolha o mês" value={value} options={options} columns={3} minimumWidth={92}
        onChange={month => { onChange(month); setExpanded(false); }}/>
        : <AppText variant="caption" color="muted">Informe um ano válido com quatro dígitos.</AppText>}
      <AppText variant="caption" color="muted">A referência muda somente ao escolher um mês.</AppText>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 6, marginBottom: 10 }, label: { fontWeight: '600' }, grow: { flex: 1, minWidth: 0 },
  selector: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: designTokens.control.minHeight, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  picker: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
});
