import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { FinancialPeriodNavigator } from './FinancialPeriodNavigator';
import { MoneyValue } from './MoneyValue';
import { BrandMark } from './BrandMark';

export function HomeHeading({ title = 'Sua visão financeira' }: { title?: string }) {
  return <View style={styles.heading}>
    <View style={styles.brand}>
      <BrandMark />
      <AppText style={styles.brandTitle}>Finanças em Dia</AppText>
    </View>
    <FinancialPeriodNavigator title={title} />
  </View>;
}

export function HomeBalanceCard({ balance, today, partial, hidden, onToggle, projected, projectedDate, projectedPartial, projectedEstimated, pendingIncome, pendingExpenses }: {
  balance: number; today: string; partial: number; hidden: boolean; onToggle: () => void;
  projected: number; projectedDate: string; projectedPartial: boolean; projectedEstimated?: boolean; pendingIncome: number; pendingExpenses: number;
}) {
  const { theme } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / Math.max(1, fontScale) < 320;
  return <AppCard emphasis style={styles.balanceCard}>
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.decoration}>
      <LinearGradient colors={theme.visual.heroWave} style={[styles.arc, styles.outerArc]}/>
      <LinearGradient colors={theme.visual.heroWaveAccent} style={[styles.arc, styles.innerArc]}/>
    </View>
    <View style={styles.balanceHeader}>
      <Ionicons name="wallet-outline" size={22} color={theme.colors.primary} accessible={false}/>
      <AppText color="muted" style={styles.balanceLabel}>Saldo bancário atual</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel={hidden ? 'Mostrar valores na tela inicial' : 'Ocultar valores na tela inicial'} onPress={onToggle} style={styles.eye}>
        <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} color={theme.colors.muted} size={22}/>
      </Pressable>
    </View>
    <MoneyValue variant="hero" style={styles.balanceValue} color={!hidden && balance < 0 ? 'expense' : 'default'} value={hidden ? 'R$ ••••••' : formatCurrency(balance)} />
    <AppText variant="caption" color="muted" style={styles.date}>Posição em {isoDateToBr(today)}</AppText>
    {partial > 0 && <AppText variant="caption" color="expense">Saldo parcial: há contas sem abertura nesta data.</AppText>}
    <View style={{gap: 4, marginVertical: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border}}>
      <View style={styles.balanceHeader}><Ionicons name="calendar-outline" size={20} color={theme.colors.primary} accessible={false}/><AppText color="muted" variant="caption" style={{flex:1}}>Saldo previsto em {isoDateToBr(projectedDate)}</AppText></View>
      <MoneyValue variant="title" color={!hidden && projected < 0 ? 'expense' : 'primary'} value={hidden ? 'R$ ••••' : formatCurrency(projected)} />
      <AppText variant="caption" color="muted">{projectedPartial ? 'Previsão parcial: há contas sem saldo inicial nesta data. ' : ''}Inclui faturas e parcelas em aberto até esta data. Não as repita como despesas avulsas.{projectedEstimated ? ' Inclui valores estimados.' : ''}</AppText>
    </View>
    <View style={[styles.metrics, narrow && {flexDirection: 'column'}]}>
      {([
        {label: 'A receber no período', value: pendingIncome, icon: 'arrow-up', color: theme.colors.income, bg: theme.visual.incomeSurface},
        {label: 'A pagar no período', value: pendingExpenses, icon: 'arrow-down', color: theme.colors.expense, bg: theme.visual.expenseSurface},
      ] as const).map(item => <View key={item.label} style={[styles.metric, {backgroundColor: theme.colors.surface, borderColor: theme.colors.border}]}>
        <View style={styles.metricText}>
          <View style={styles.metricHeading}>
            <View style={[styles.metricIcon, {backgroundColor: item.bg}]}><Ionicons name={item.icon} color={item.color} size={18}/></View>
            <AppText variant="caption" color="muted" style={styles.metricLabel}>{item.label}</AppText>
          </View>
          <MoneyValue style={[styles.metricValue, {color: hidden ? theme.colors.muted : item.color}]} value={hidden ? 'R$ ••••' : formatCurrency(item.value)} />
        </View>
      </View>)}
    </View>
  </AppCard>;
}

const styles = StyleSheet.create({
  heading: { gap: 5, marginBottom: 10 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  brandTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', flexShrink: 1 },
  balanceCard: { padding: 12, gap: 0, marginBottom: 10, overflow: 'hidden' },
  decoration: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  arc: { position: 'absolute', overflow: 'hidden' },
  outerArc: { width: 198, height: 198, borderRadius: 99, top: -71, right: -55, transform: [{scaleY: 174 / 198}] },
  innerArc: { width: 176, height: 176, borderRadius: 88, top: -55, right: -58, transform: [{scaleY: 142 / 176}] },
  balanceHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  balanceLabel: { fontSize: 15, lineHeight: 20, flex: 1, minWidth: 0 },
  balanceValue: { fontSize: 34, lineHeight: 42 },
  eye: { minWidth: 44, minHeight: 44, marginVertical: -10, justifyContent: 'center', alignItems: 'center' },
  date: { fontSize: 12, lineHeight: 16, marginBottom: 6 },
  metrics: { flexDirection: 'row', gap: 8, marginTop: 2 },
  metric: { flex: 1, minWidth: 0, padding: 8, borderWidth: 1, borderRadius: 11, gap: 5 },
  metricHeading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metricIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  metricText: { flex: 1, minWidth: 0 },
  metricLabel: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
  metricValue: { fontWeight: '700', fontVariant: ['tabular-nums'], fontSize: 17, lineHeight: 23 },
});
