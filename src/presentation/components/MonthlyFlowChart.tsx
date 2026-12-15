import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { formatCurrency } from '../../shared/utils/currency';
import { homeFlowAxis, homeFlowInlineLabels } from '../models/homeOverview';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { MoneyValue } from './MoneyValue';

interface MonthlyFlowChartProps {
  income: number;
  expenses: number;
  hidden?: boolean;
}

export function MonthlyFlowChart({ income, expenses, hidden = false }: MonthlyFlowChartProps) {
  const { theme, resolvedMode } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const [plotWidth, setPlotWidth] = useState(0);
  const result = income - expenses;
  const dark = resolvedMode === 'dark';
  const colors = {
    income: dark ? ['#50E6AE', '#159C69'] as const : ['#3CB88B', '#196443'] as const,
    expense: dark ? ['#FF8585', '#D63F4C'] as const : ['#F0777D', '#B13440'] as const,
    result: dark ? ['#55C4F5', '#2869CA'] as const : ['#4AA8D8', '#17628F'] as const,
  };
  const columns = [
    { label: 'Receitas', value: income, colors: colors.income, text: theme.colors.income },
    { label: 'Despesas', value: expenses, colors: colors.expense, text: theme.colors.expense },
    { label: 'Resultado', value: result, colors: result < 0 ? colors.expense : colors.result, text: result < 0 ? theme.colors.expense : theme.colors.primary },
  ];
  const axis = homeFlowAxis(columns.map(column => column.value));
  const labels = columns.map(column => formatCurrency(column.value));
  const inlineLabels = homeFlowInlineLabels(plotWidth, fontScale, labels);
  const labelHeight = Math.ceil(20 * Math.max(1, fontScale));
  const axisLabel = (cents: number) => new Intl.NumberFormat('pt-BR', {
    notation: Math.abs(cents) >= 10000000 ? 'compact' : 'standard', maximumFractionDigits: 2,
  }).format(cents / 100);
  return <AppCard style={styles.card}>
    <View style={styles.heading}>
      <Ionicons name="stats-chart" size={19} color={theme.colors.primary} />
      <AppText accessibilityRole="header" variant="subtitle" style={styles.title}>Fluxo do ciclo</AppText>
      <AppText style={styles.unit} variant="caption" color="muted">R$</AppText>
    </View>
    {hidden ? <AppText color="muted" variant="caption">Valores e gráfico ocultos.</AppText> : !axis ?
      <View style={styles.empty}><Ionicons name="bar-chart-outline" size={25} color={theme.colors.muted}/><AppText color="muted">Sem movimentações neste ciclo.</AppText></View> : <>
      <View style={[styles.chart, {height: Math.max(86, axis.ticks.length * 19 * Math.max(1, fontScale)), marginTop: inlineLabels ? labelHeight : 8, marginBottom: inlineLabels && result < 0 ? labelHeight : 5}]} accessible accessibilityLabel={columns.map(column => `${column.label}: ${formatCurrency(column.value)}`).join('; ')}>
        <View style={styles.axis} importantForAccessibility="no-hide-descendants">
          {axis.ticks.map(tick => <AppText key={tick.value} variant="caption" color="muted" style={[styles.tick, { top: `${tick.fraction * 100}%` }]}>{axisLabel(tick.value)}</AppText>)}
        </View>
        <View style={styles.plot} onLayout={event => setPlotWidth(event.nativeEvent.layout.width)}>
          {axis.ticks.map(tick => <View key={tick.value} style={[styles.gridLine, {top: `${tick.fraction * 100}%`, borderTopColor: tick.value === 0 ? theme.colors.muted : theme.colors.border, borderStyle: tick.value === 0 ? 'solid' : 'dashed' }]} />)}
          <View style={styles.columns}>
            {columns.map((column, index) => <View key={column.label} style={styles.column}>
              {axis.bars[index]!.height > 0 && <LinearGradient colors={column.colors} style={[styles.bar, {top: `${axis.bars[index]!.top * 100}%`, height: `${axis.bars[index]!.height * 100}%`, borderTopLeftRadius: column.value > 0 ? 8 : 0, borderTopRightRadius: column.value > 0 ? 8 : 0, borderBottomLeftRadius: column.value < 0 ? 8 : 0, borderBottomRightRadius: column.value < 0 ? 8 : 0}]} />}
              {inlineLabels && <AppText variant="caption" style={[styles.barLabel, column.value < 0 ? {top: `${(axis.bars[index]!.top + axis.bars[index]!.height) * 100}%`, marginTop: 3} : {bottom: `${(1 - axis.bars[index]!.top) * 100}%`, marginBottom: 3}]}>{labels[index]}</AppText>}
            </View>)}
          </View>
        </View>
      </View>
      <View style={styles.legend}>
        {columns.map(column => <View key={column.label} style={styles.legendItem}>
          <AppText variant="caption" color="muted" style={styles.center}>{column.label}</AppText>
          {!inlineLabels && <MoneyValue centered variant="caption" style={[styles.amount, { color: column.text }]} value={formatCurrency(column.value)} />}
        </View>)}
      </View>
    </>}
    {!hidden && <AppText variant="caption" color="muted" style={styles.note}>Realizado + previsto · Resultado não é saldo bancário.</AppText>}
  </AppCard>;
}

const styles = StyleSheet.create({
  card: { gap: 4, padding: 12, marginBottom: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 18, lineHeight: 24 },
  unit: { marginLeft: 'auto' },
  chart: { flexDirection: 'row', marginTop: 8, marginBottom: 2 },
  axis: { width: 46, marginRight: 7 },
  tick: { position: 'absolute', right: 0, fontSize: 11, lineHeight: 14, transform: [{ translateY: -7 }] },
  plot: { flex: 1 },
  gridLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1 },
  columns: { flex: 1, flexDirection: 'row' },
  column: { flex: 1, alignItems: 'center' },
  bar: { width: '79%', position: 'absolute' },
  legend: { flexDirection: 'row', marginLeft: 53, gap: 0, flexWrap: 'wrap' },
  legendItem: { flex: 1, minWidth: 65, alignItems: 'center' },
  center: { textAlign: 'center' },
  barLabel: { position: 'absolute', width: '100%', fontSize: 12, lineHeight: 17, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center' },
  amount: { fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center' },
  note: { fontSize: 11, lineHeight: 15 },
  empty: { minHeight: 60, justifyContent: 'center', flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
});
