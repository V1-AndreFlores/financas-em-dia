import { dueDestination } from '../models/dailyExperience';
import { WelcomeGuide } from '../components/WelcomeGuide';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import type { RootTabParamList } from '../../application/navigation/AppNavigator';
import { useAppSelector } from '../../application/store/hooks';
import { buildFinancialRiskAlert } from '../../domain/services/financialRiskAlert';
import { FinancialRiskCard } from '../components/FinancialRiskCard';
import { buildFinancialDashboard } from '../../domain/services/financialDashboard';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { getFinancialPeriod, getFinancialPeriodReferenceDate } from '../../shared/utils/financialPeriod';
import { AppCard } from '../components/AppCard';
import { HomeBalanceCard, HomeHeading } from '../components/HomeOverview';
import { DashboardExpenses } from '../components/DashboardExpenses';
import { AppScreen } from '../components/AppScreen';
import { AppText } from '../components/AppText';
import { MonthlyFlowChart } from '../components/MonthlyFlowChart';
import { useAppTheme } from '../theme/AppThemeProvider';

const dueLabels = { bank: 'Lançamento bancário', benefit: 'Benefício', card: 'Cartão', debt: 'Dívida', payroll: 'Desconto em folha' };

export function HomeScreen({ navigation }: BottomTabScreenProps<RootTabParamList, 'Inicio'>) {
  const { theme } = useAppTheme();
  const [hidden, setHidden] = useState(false);
  const [dueExpanded, setDueExpanded] = useState(false);
  const [dueLimit, setDueLimit] = useState(10);
  const accounts = useAppSelector(state => state.accounts.items);
  const categories = useAppSelector(state => state.categories.items);
  const transactions = useAppSelector(state => state.transactions.items);
  const goals = useAppSelector(s => s.goals.items);
  const budgets = useAppSelector(s => s.budgets.items);
  const debts = useAppSelector(state => state.debts.items);
  const incomeRecords = useAppSelector(state => state.income.items);
  const creditCardPayments = useAppSelector(state => state.creditCardPayments.items);
  const creditCards = useAppSelector(state => state.creditCards.items);
  const creditCardPurchases = useAppSelector(state => state.creditCardPurchases.items);
  const startDay = useAppSelector(state => state.settings.financialMonthStartDay);
  const monthOffset = useAppSelector(state => state.financialPeriod.monthOffset);
  const today = todayIsoDate();
  const period = getFinancialPeriod(getFinancialPeriodReferenceDate(monthOffset), startDay);
  const data = useMemo(() => ({ accounts, categories, transactions, debts, incomeRecords, creditCardPayments, creditCards, creditCardPurchases }), [accounts, categories, transactions, debts, incomeRecords, creditCardPayments, creditCards, creditCardPurchases]);
  const visibleLimit = dueExpanded && !hidden ? dueLimit : 3;
  const dashboard = useMemo(() => buildFinancialDashboard(data, { start: period.start, end: period.end }, today, Math.max(5, visibleLimit)), [data, period.start, period.end, today, visibleLimit]);
  const { position, bank } = dashboard;
  const risk = useMemo(() => buildFinancialRiskAlert(data, today), [data, today]);

  const dueIcons = { bank: 'calendar-outline', benefit: 'wallet-outline', card: 'card-outline', debt: 'cash-outline', payroll: 'briefcase-outline' } as const;
  const dueCount = dashboard.overdue.count + dashboard.upcoming.count;
  const dueItems = [...dashboard.overdueItems, ...dashboard.upcomingItems].slice(0, visibleLimit);
  const openDue = (key: string) => {
    const target = dueDestination(key);
    if (!target) return;
    if (target.module === 'movement') navigation.navigate('Lancamentos', {transactionId: target.id});
    else if (target.module === 'cards') navigation.navigate('Adicionar', {shortcut:'cards',cardId:target.cardId,dueDate:target.dueDate});
    else navigation.navigate('Relatorios', target);
  };
  const canOpenDue = (key: string) => { const target = dueDestination(key); return !!target && (target.module !== 'movement' || transactions.some(t => t.id === target.id && !t.transferId)); };
  const pristine = !transactions.length && !debts.length && !creditCards.length && !incomeRecords.length && !goals.length && !budgets.length && accounts.every(a => ['account-main','account-cash'].includes(a.id) && !a.initialBalanceInCents && !a.balanceAdjustments?.length);

  return <AppScreen contentContainerStyle={styles.screen}>
    <HomeHeading />
    {pristine && <WelcomeGuide onAccounts={() => navigation.navigate('Relatorios', {module:'accounts'})} onAdd={() => navigation.navigate('Adicionar')} />}
    <HomeBalanceCard balance={position.bankBalanceInCents} projected={dashboard.projectedBank} projectedDate={period.end} projectedPartial={dashboard.unknownEndAccounts > 0} projectedEstimated={dashboard.projectedEstimated} pendingIncome={bank.pendingIncome} pendingExpenses={bank.pendingExpenses} today={today} partial={position.unknownAccountCount} hidden={hidden} onToggle={() => setHidden(value => !value)} />
    {risk && <FinancialRiskCard key={JSON.stringify([risk.date,risk.kind,risk.accountId])} alert={risk} hidden={hidden} canOpen={canOpenDue} onOpen={openDue} />}
    <MonthlyFlowChart income={bank.income} expenses={bank.expenses} hidden={hidden} />
    <DashboardExpenses data={data} cycleStart={period.start} today={today} hidden={hidden} />
    <AppCard style={styles.dueCard}>
      <View style={styles.dueHeading}>
        <Ionicons name="calendar-outline" color={theme.colors.primary} size={21} />
        <AppText variant="subtitle" accessibilityRole="header" style={styles.dueTitle}>Próximos vencimentos</AppText>
        {dueCount > 3 && !hidden && <Pressable accessibilityRole="button" accessibilityState={{expanded: dueExpanded}} onPress={() => { setDueExpanded(value => !value); setDueLimit(10); }} style={styles.dueAction}>
          <AppText color="primary" variant="caption">{dueExpanded ? 'Recolher' : 'Ver todos'}</AppText>
          <Ionicons name={dueExpanded ? 'chevron-up' : 'chevron-forward'} color={theme.colors.primary} size={15} />
        </Pressable>}
      </View>
      {dueCount === 0 ? <AppText color="muted" variant="caption">Nenhum vencimento em aberto nos próximos 30 dias ou em atraso.</AppText> : <>
        {dashboard.overdue.count > 0 && <AppText color="expense" variant="caption">{dashboard.overdue.count} {dashboard.overdue.count === 1 ? 'registro em atraso' : 'registros em atraso'}</AppText>}
        {dueItems.map(item => <Pressable key={item.key} accessibilityRole={canOpenDue(item.key) && !hidden ? 'button' : undefined} accessibilityHint={canOpenDue(item.key)&&!hidden?'Abre os detalhes deste vencimento':undefined} disabled={!canOpenDue(item.key) || hidden} onPress={() => openDue(item.key)} style={[styles.duePreviewRow, {borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceSecondary}]}>
          <View style={[styles.dueIcon, {backgroundColor: theme.colors.accentSurface}]}><Ionicons name={dueIcons[item.kind]} size={20} color={theme.colors.primary} /></View>
          <View style={styles.dueDescription}>
            <AppText style={styles.dueName}>{item.description}</AppText>
            <AppText variant="caption" color={item.date < today ? 'expense' : 'muted'}>{item.date < today ? 'Venceu' : 'Vence em'} {isoDateToBr(item.date)}{item.kind === 'bank' ? '' : ` · ${dueLabels[item.kind]}`}{item.plannedPaymentDate ? ` · Previsto: ${isoDateToBr(item.plannedPaymentDate)}` : ''}{item.estimatedAmount ? ' · Valor estimado' : ''}</AppText>
            {!hidden && item.kind !== 'payroll' && (item.accountName
              ? <AppText variant="caption" color="muted">Pagamento previsto: {item.accountName}{item.accountSource === 'primary' ? ' (principal)' : ''}</AppText>
              : (item.kind === 'card' || item.kind === 'debt') && <AppText variant="caption" color="muted">Conta a definir</AppText>)}
          </View>
          <AppText style={styles.amount}>{hidden ? '••••' : formatCurrency(item.amount)}</AppText>
          {canOpenDue(item.key) && !hidden && <Ionicons accessible={false} name="chevron-forward" size={16} color={theme.colors.primary}/>}
        </Pressable>)}
        {dueExpanded && !hidden && dueCount > dueItems.length && <Pressable accessibilityRole="button" onPress={()=>setDueLimit(n=>n+10)} style={styles.dueAction}><AppText color="primary" variant="caption">Ver mais ({dueItems.length} de {dueCount})</AppText></Pressable>}
        <AppText variant="caption" color="muted" style={styles.note}>Em atraso e próximos 30 dias, independentemente do ciclo selecionado.</AppText>
      </>}
    </AppCard>
  </AppScreen>;
}

const styles = StyleSheet.create({
  screen: { paddingTop: 8, paddingHorizontal: 16 },
  dueCard: { padding: 12, gap: 6, marginBottom: 10 },
  dueHeading: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  dueTitle: { flex: 1, minWidth: 110, fontSize: 18, lineHeight: 24 },
  dueAction: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 },
  duePreviewRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: 8, minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  dueIcon: { width: 33, height: 33, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  dueDescription: { flex: 1, minWidth: 105 },
  dueName: { fontWeight: '600', fontSize: 15, lineHeight: 21 },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1 },
  note: { fontSize: 11, lineHeight: 15 },
});
