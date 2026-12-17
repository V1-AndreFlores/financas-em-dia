import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useAppDispatch, useAppSelector } from '../../application/store/hooks';
import { financialPeriodMoved, financialPeriodReset } from '../../features/financialPeriod/financialPeriodSlice';
import { getFinancialPeriod, getFinancialPeriodReferenceDate, type FinancialPeriod } from '../../shared/utils/financialPeriod';
import { compactCycleLabel, cycleControlWidth, cycleHeadingInline } from '../models/homeOverview';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';
import { screenHorizontalPadding } from '../theme/designTokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function CycleControl({ period, monthOffset, inlineWidth }: { period: FinancialPeriod; monthOffset: number; inlineWidth?: number }) {
  const dispatch = useAppDispatch();
  const { theme } = useAppTheme();
  return <View style={[styles.container, inlineWidth !== undefined && { width: inlineWidth, flexShrink: 0 }, { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.border }]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Período anterior" accessibilityState={{ disabled: monthOffset <= -120 }} disabled={monthOffset <= -120} onPress={() => dispatch(financialPeriodMoved(-1))} style={styles.arrow}>
      <Ionicons name="chevron-back" size={18} color={theme.colors.primary} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`${period.label}. Voltar ao período atual`} onPress={() => dispatch(financialPeriodReset())} style={styles.labelArea}>
      <AppText style={styles.label}>{compactCycleLabel(period)}</AppText>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Próximo período" accessibilityState={{ disabled: monthOffset >= 120 }} disabled={monthOffset >= 120} onPress={() => dispatch(financialPeriodMoved(1))} style={styles.arrow}>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.primary} />
    </Pressable>
  </View>;
}

export function FinancialPeriodNavigator({ title }: { title?: string } = {}) {
  const { width, fontScale } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const available = width - left - right;
  const [measured, setMeasured] = useState<number | null>(null);
  const monthOffset = useAppSelector(state => state.financialPeriod.monthOffset);
  const startDay = useAppSelector(state => state.settings.financialMonthStartDay);
  const period = getFinancialPeriod(getFinancialPeriodReferenceDate(monthOffset), startDay);
  const initialWidth = available - 2 * screenHorizontalPadding(available);
  const inline = !!title && cycleHeadingInline(Math.min(measured ?? initialWidth, initialWidth), fontScale, period, title);
  return <View onLayout={event => setMeasured(event.nativeEvent.layout.width)} style={[styles.heading, inline && styles.headingInline]}>
    {title && <AppText accessibilityRole="header" variant="title" style={inline ? styles.titleInline : styles.title}>{title}</AppText>}
    <CycleControl period={period} monthOffset={monthOffset} inlineWidth={inline ? cycleControlWidth(fontScale, period) : undefined} />
  </View>;
}

const styles = StyleSheet.create({
  heading: { gap: 6, marginBottom: 10 },
  headingInline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexShrink: 1 },
  titleInline: { flex: 1, minWidth: 0, fontSize: 21, lineHeight: 27 },
  container: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', minWidth: 0 },
  arrow: { alignItems: 'center', minHeight: 44, justifyContent: 'center', width: 44 },
  label: { fontWeight: '600', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  labelArea: { alignItems: 'center', flexShrink: 1, flexGrow: 1, minWidth: 0, paddingVertical: 4, minHeight: 44, justifyContent: 'center' },
});
