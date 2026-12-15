import { View } from 'react-native';
import type { MortgageSchedule } from '../../domain/services/mcmvMortgage';
import { formatCurrency } from '../../shared/utils/currency';
import { housingPaymentBars } from '../models/housingWizard';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppCard } from './AppCard';
import { AppText } from './AppText';

export function HousingPaymentChart({ sac, price, cap }: { sac: MortgageSchedule; price: MortgageSchedule; cap: number }) {
  const { theme } = useAppTheme();
  const colors = { sac: theme.colors.primary, price: theme.colors.secondary, cap: theme.colors.muted };
  return <AppCard style={{ gap: 8 }}>
    <AppText variant="subtitle" accessibilityRole="header">Comparação das prestações</AppText>
    {housingPaymentBars(sac, price, cap).map(row => <View key={row.label} style={{ gap: 3 }} accessible accessibilityLabel={`${row.label}: ${formatCurrency(row.amount)}`}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <AppText variant="caption" style={{ flexGrow: 1, flexShrink: 1 }}>{row.label}</AppText>
        <AppText variant="caption" style={{ fontWeight: '700' }}>{formatCurrency(row.amount)}</AppText>
      </View>
      <View style={{ height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.inputBorder, borderWidth: 1 }}>
        <View style={{ height: '100%', width: `${row.ratio * 100}%`, backgroundColor: colors[row.kind] }} />
      </View>
    </View>)}
    <AppText variant="caption" color="muted">Mesma escala para os dois sistemas. A maior prestação de cada sistema é informada abaixo; a comparação não representa aprovação de crédito.</AppText>
  </AppCard>;
}
