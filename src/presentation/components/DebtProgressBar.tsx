import { View } from 'react-native';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';

export function DebtProgressBar({ percent }: { percent: number }) {
  const { theme } = useAppTheme();
  const label = percent > 0 && percent < 1 ? 'Menos de 1%' : percent < 100 && percent >= 99 ? 'Mais de 99%' : `${Math.round(percent)}%`;
  return <View style={{ gap: 6 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
      <AppText variant="caption" color="muted" style={{ flexShrink: 1 }}>Redução desde o saldo informado</AppText>
      <AppText variant="subtitle" color={percent > 0 ? 'income' : 'muted'}>{label}</AppText>
    </View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Redução desde o saldo informado"
      accessibilityValue={{ min: 0, max: 100, now: Math.floor(percent), text: label }}
      style={{ height: 12, borderRadius: 6, backgroundColor: theme.colors.surfaceSecondary, borderColor: theme.colors.inputBorder, borderWidth: 1, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${percent}%`, backgroundColor: theme.colors.income }} />
    </View>
  </View>;
}
