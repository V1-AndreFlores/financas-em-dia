import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FinancialRiskAlert } from '../../domain/services/financialRiskAlert';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { MoneyValue } from './MoneyValue';
import { AppButton } from './AppButton';
import { FinancialFormSheet } from './FinancialFormSheet';

export function FinancialRiskCard({ alert, hidden, canOpen, onOpen }: {
  alert: FinancialRiskAlert; hidden: boolean; canOpen: (key: string) => boolean; onOpen: (key: string) => void;
}) {
  const { theme } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(15);
  const transition = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (transition.current) clearTimeout(transition.current); }, []);
  useEffect(() => {
    if (hidden) {
      setExpanded(false); setLimit(15);
      if (transition.current) { clearTimeout(transition.current); transition.current = null; }
    }
  }, [hidden]);
  const critical = alert.kind === 'shortfall';
  const tint = critical ? theme.colors.expense : theme.colors.warning;
  const date = isoDateToBr(alert.date).slice(0, 5);
  const title = critical ? 'Risco de falta de dinheiro' : 'Atenção ao seu saldo';
  const message = critical
    ? alert.accountName
      ? `Em ${date}, poderá faltar dinheiro na conta ${alert.accountName} para pagar seus compromissos, considerando o limite disponível.`
      : `Em ${date}, poderá faltar dinheiro para pagar seus compromissos, mesmo utilizando os limites disponíveis.`
    : alert.accountName
      ? `Em ${date}, você poderá precisar utilizar o limite da sua conta ${alert.accountName}.`
      : `Em ${date}, você poderá precisar utilizar limites bancários. Confira as contas previstas para pagar seus compromissos.`;
  const close = () => { setExpanded(false); setLimit(15); };
  return <AppCard style={styles.card}>
    <View style={styles.heading}>
      <Ionicons accessible={false} name={hidden || !critical ? 'warning-outline' : 'alert-circle-outline'} size={24} color={hidden ? theme.colors.muted : tint} />
      <AppText variant="subtitle" accessibilityRole="header" style={styles.title}>{hidden ? 'Alerta financeiro' : title}</AppText>
    </View>
    <AppText>{hidden ? 'Mostre os valores para consultar a previsão financeira.' : message}</AppText>
    <MoneyValue variant="title" style={{ color: hidden ? theme.colors.muted : tint }} value={hidden ? 'R$ ••••' : formatCurrency(alert.amount)} />
    {!hidden && <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={() => setExpanded(true)} style={styles.action}>
      <AppText color="primary" style={styles.title}>Ver compromissos</AppText>
      <Ionicons accessible={false} name="chevron-forward" color={theme.colors.primary} size={20}/>
    </Pressable>}
    <FinancialFormSheet visible={expanded && !hidden} busy={false} title="Compromissos previstos" onClose={close}
      footer={<AppButton title="Fechar" variant="secondary" onPress={close} fullWidth />}>
      {!hidden && <>
        <AppText color="muted" variant="caption">Até {isoDateToBr(alert.date)}{alert.accountName ? ` · ${alert.accountName}` : ''}. Inclui compromissos em atraso.</AppText>
        {alert.hasEstimates && <AppText variant="caption" color="muted">Há valores estimados nesta previsão.</AppText>}
        {alert.partial && <AppText variant="caption" color="muted">Previsão parcial: existem dados insuficientes no horizonte.</AppText>}
        {alert.unassigned && <AppText variant="caption" color="muted">Há compromissos sem conta de pagamento definida.</AppText>}
        {alert.orderUncertain && <AppText variant="caption" color="muted">A ordem dos créditos e débitos do mesmo dia não é conhecida.</AppText>}
        <AppText variant="caption" color="muted">O saldo de abertura e os recebimentos também influenciam a previsão. O cálculo não garante autorização bancária.</AppText>
        {!alert.commitments.length && <AppText>Nenhum compromisso em aberto nesta seleção. Confira o saldo atual da conta.</AppText>}
        {alert.commitments.slice(0,limit).map(item => {
          const actionable = !item.projected && !item.transfer && canOpen(item.key);
          return <AppCard key={item.key} style={{gap:4}}>
            <AppText variant="subtitle">{item.description}</AppText>
            <AppText variant="caption" color="muted">{isoDateToBr(item.date)}{item.originalDueDate ? ` · Vencimento: ${isoDateToBr(item.originalDueDate)}` : ''}{item.accountName ? ` · ${item.accountName}` : ''}{item.estimated ? ' · Estimada' : ''}</AppText>
            <MoneyValue color="expense" value={formatCurrency(item.amount)} />
            {actionable && <Pressable accessibilityRole="button" style={styles.action} onPress={() => {if (transition.current) return; close(); transition.current = setTimeout(() => {transition.current = null; onOpen(item.key);}, 190);}}>
              <AppText color="primary">Ver registro</AppText><Ionicons accessible={false} name="chevron-forward" color={theme.colors.primary} size={18}/>
            </Pressable>}
          </AppCard>;
        })}
        {limit < alert.commitments.length && <AppButton variant="secondary" title="Ver mais" onPress={() => setLimit(n => n+15)} fullWidth/>}
      </>}
    </FinancialFormSheet>
  </AppCard>;
}
const styles = StyleSheet.create({
  card: {padding:12, gap:8, marginBottom:10},
  heading: {flexDirection:'row', alignItems:'center', gap:8},
  title: {flex:1, minWidth:0, fontWeight:'600'},
  action: {flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:8, minHeight:44},
});
