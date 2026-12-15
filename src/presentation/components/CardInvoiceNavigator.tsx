import { Pressable, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useAppTheme } from '../theme/AppThemeProvider';
import { parseIsoDate } from '../../shared/utils/date';

export function invoiceMonthLabel(month: string) {
  const date = parseIsoDate(`${month}-01`);
  if (!date) return month;
  const label = new Intl.DateTimeFormat('pt-BR', {month:'long',year:'numeric'}).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}
export function CardInvoiceNavigator({month, onPrevious, onNext, previousDisabled, nextDisabled}: {month:string;onPrevious:()=>void;onNext:()=>void;previousDisabled?:boolean;nextDisabled?:boolean}) {
  const {theme} = useAppTheme();
  return <View style={[styles.container,{borderColor:theme.colors.border,backgroundColor:theme.colors.surfaceSecondary}]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Fatura anterior" accessibilityState={{disabled:!!previousDisabled}} disabled={previousDisabled} onPress={onPrevious} style={styles.arrow}>
      <Ionicons name="chevron-back" size={20} color={previousDisabled?theme.colors.muted:theme.colors.primary}/>
    </Pressable>
    <AppText style={styles.label}>{invoiceMonthLabel(month)}</AppText>
    <Pressable accessibilityRole="button" accessibilityLabel="Próxima fatura" accessibilityState={{disabled:!!nextDisabled}} disabled={nextDisabled} onPress={onNext} style={styles.arrow}>
      <Ionicons name="chevron-forward" size={20} color={nextDisabled?theme.colors.muted:theme.colors.primary}/>
    </Pressable>
  </View>;
}
const styles=StyleSheet.create({container:{flexDirection:'row',alignItems:'center',borderWidth:1,borderRadius:12},arrow:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},label:{flex:1,minWidth:0,textAlign:'center',fontWeight:'600'}});
