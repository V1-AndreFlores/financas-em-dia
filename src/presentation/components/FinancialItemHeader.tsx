import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppText } from './AppText';

export function FinancialItemHeader({ name, active, kind, subtitle, isDefault, statusLabel }: { name:string; active:boolean; kind:'account'|'card'|'debt'; subtitle?:string; isDefault?:boolean; statusLabel?:string }) {
  const { theme } = useAppTheme();
  const status = statusLabel ?? (active ? (kind !== 'card' ? 'Ativa' : 'Ativo') : (kind !== 'card' ? 'Inativa' : 'Inativo'));
  const color = active ? theme.colors.income : theme.colors.muted;
  return <View style={styles.header}>
    <Ionicons accessible={false} name={kind === 'account' ? 'wallet-outline' : kind === 'debt' ? 'receipt-outline' : 'card-outline'} size={24} color={theme.colors.primary}/>
    <View style={styles.name}>
      <AppText accessibilityRole="header" variant="subtitle">{name}</AppText>
      {!!subtitle && <AppText color="muted" variant="caption">{subtitle}</AppText>}
      {isDefault && <AppText color="muted" variant="caption">Padrão</AppText>}
    </View>
    <View style={[styles.status,{borderColor:color,backgroundColor:theme.colors.surfaceSecondary}]}>
      <AppText variant="caption" color={active?'income':'muted'} style={styles.statusText}>{status}</AppText>
    </View>
  </View>;
}
const styles=StyleSheet.create({header:{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-start',gap:8},name:{flex:1,minWidth:0},status:{borderWidth:1,borderRadius:16,paddingHorizontal:8,paddingVertical:3},statusText:{fontWeight:'600'}});
