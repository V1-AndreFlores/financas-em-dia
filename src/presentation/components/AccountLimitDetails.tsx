import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AccountBalance } from '../../domain/services/financialBalance';
import { formatCurrency } from '../../shared/utils/currency';
import { accountLimitDisplay, limitMetricsLayout, limitMetricTypography } from '../models/accountCardPresentation';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppText } from './AppText';

export function AccountLimitDetails({ balance, active }: { balance: AccountBalance; active: boolean }) {
  return <LimitDetails title="Limite da conta" display={accountLimitDisplay(balance)} inactiveMessage={!active ? "Conta desativada, sem limite disponível para uso." : undefined} />;
}

type LimitDisplay = ReturnType<typeof accountLimitDisplay>;

export function LimitDetails({ title, display, inactiveMessage, caption }: { title: string; display: LimitDisplay; inactiveMessage?: string; caption?: string }) {
  const { theme } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const percentText = display.percent === null ? '' : display.percent.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const values = [
    { label: 'Limite total', value: display.total, highlight: false },
    { label: 'Utilizado', value: display.used, highlight: false },
    { label: 'Disponível', value: display.available, highlight: true },
  ].map(item => ({ ...item, text: item.value === null ? '—' : formatCurrency(item.value) }));

  return <View style={[styles.panel, { backgroundColor: theme.colors.accentSurface, borderColor: theme.colors.border }]}>
    <View style={styles.heading}>
      <Ionicons accessible={false} name="card-outline" size={24} color={theme.colors.primary} />
      <AppText variant="subtitle" accessibilityRole="header" style={styles.headingText}>{title}</AppText>
    </View>
    <LimitMetrics key={JSON.stringify([fontScale, ...values.map(item => item.text)])} values={values} fontScale={fontScale} />
    {display.percent !== null ? <>
      <View accessible accessibilityRole="progressbar" accessibilityLabel="Percentual do limite utilizado"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(display.percent), text: `${percentText}% utilizado do limite.` }}
        style={[styles.track, { backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.inputBorder }]}>
        <View style={[styles.fill, { width: `${display.percent}%`, backgroundColor: display.exceeded > 0 ? theme.colors.expense : theme.colors.primary }]} />
      </View>
      <View style={styles.info}>
        <Ionicons accessible={false} name="information-circle-outline" size={19} color={theme.colors.primary} />
        <AppText variant="caption" style={styles.infoText}>{percentText}% utilizado do limite.</AppText>
      </View>
    </> : <AppText variant="caption" color="muted">{display.total === 0 ? 'Sem limite contratado.' : 'Utilização indisponível nesta data.'}</AppText>}
    {display.exceeded > 0 && <AppText variant="caption" color="expense">Limite excedido em {formatCurrency(display.exceeded)}.</AppText>}
    {inactiveMessage && <AppText variant="caption" color="muted">{inactiveMessage}</AppText>}
    {caption && <AppText variant="caption" color="muted">{caption}</AppText>}
  </View>;
}

type LimitMetric = { label: string; text: string; highlight: boolean };

function LimitMetrics({ values, fontScale }: { values: LimitMetric[]; fontScale: number }) {
  const { theme } = useAppTheme();
  const [width, setWidth] = useState(0);
  const [naturalWidths, setNaturalWidths] = useState<(number | null)[]>([null, null, null]);
  const { horizontal, fontSize } = limitMetricsLayout(width, fontScale, naturalWidths);

  return <View style={styles.metricsContainer}>
    {/* Measure natural text width on both native and Web; clipped, not focusable or scrollable. */}
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden={true}
      pointerEvents="none" style={styles.measurementClip}>
      <View style={styles.measurementContent}>
        {values.map((item, index) => <AppText key={item.label} style={[styles.amount, styles.measurementText]}
          onLayout={event => {
            const measured = event.nativeEvent.layout.width;
            if (!Number.isFinite(measured) || measured <= 0) return;
            setNaturalWidths(previous => previous[index] === measured ? previous : previous.map((value, i) => i === index ? measured : value));
          }}>{item.text}</AppText>)}
      </View>
    </View>
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={horizontal ? styles.columns : styles.stacked}>
      {values.map((item, index) => <View key={item.label} style={[
        styles.metric,
        horizontal ? styles.column : styles.stackedMetric,
        index > 0 && horizontal && { borderLeftWidth: 1, borderLeftColor: theme.colors.border, paddingLeft: limitMetricTypography.dividerInset - 1 },
        index > 0 && !horizontal && { borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 8 },
      ]}>
        <AppText variant="caption" color="muted">{item.label}</AppText>
        <AppText color={item.highlight ? 'primary' : 'default'} style={[styles.amount, { fontSize }]}>{item.text}</AppText>
      </View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingText: { flex: 1 },
  metricsContainer: { alignSelf: 'stretch', minWidth: 0 },
  measurementClip: { position: 'absolute', top: 0, left: 0, width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  measurementContent: { position: 'absolute', top: 0, left: 0, width: 4096, alignItems: 'flex-start' },
  measurementText: { alignSelf: 'flex-start' },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: limitMetricTypography.gap },
  stacked: { gap: 8 },
  metric: { gap: 3, minWidth: 0 },
  column: { flex: 1 },
  stackedMetric: { alignSelf: 'stretch' },
  amount: { fontSize: limitMetricTypography.fontSize, lineHeight: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 12, borderRadius: 6, borderWidth: 1, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoText: { flex: 1 },
});
