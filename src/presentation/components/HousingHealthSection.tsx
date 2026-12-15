import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { store } from '../../application/store';
import { useAppDispatch, useAppSelector } from '../../application/store/hooks';
import { housingGrossIncomeChanged } from '../../features/settings/settingsSlice';
import { buildHousingHealth } from '../../domain/services/housingHealth';
import { isHousingGrossIncome } from '../../domain/entities/Settings';
import { classifyMcmvIncome } from '../../domain/services/mcmvRules';
import { formatCurrency, formatCurrencyInput, currencyInputToCents } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import { useHousingRules } from '../hooks/useHousingRules';
import { useAppTheme } from '../theme/AppThemeProvider';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { FormTextInput } from './FormTextInput';
import { FinancialHealthArc } from './FinancialHealthArc';

function Amount({ label, value, tone = 'default' }: { label: string; value: number; tone?: 'income'|'expense'|'primary'|'default' }) {
  return <View style={styles.amountRow}><AppText variant="caption" color="muted" style={styles.label}>{label}</AppText><AppText color={tone} style={styles.value}>{formatCurrency(value)}</AppText></View>;
}

export function HousingHealthSection() {
  const { theme } = useAppTheme();
  const dispatch = useAppDispatch();
  const saved = useAppSelector(s => s.settings.housingGrossIncomeInCents);
  const startDay = useAppSelector(s => s.settings.financialMonthStartDay);
  const accounts = useAppSelector(s => s.accounts.items);
  const categories = useAppSelector(s => s.categories.items);
  const transactions = useAppSelector(s => s.transactions.items);
  const debts = useAppSelector(s => s.debts.items);
  const creditCards = useAppSelector(s => s.creditCards.items);
  const creditCardPurchases = useAppSelector(s => s.creditCardPurchases.items);
  const creditCardPayments = useAppSelector(s => s.creditCardPayments.items);
  const incomeRecords = useAppSelector(s => s.income.items);
  const { view, referenceDate, busy } = useHousingRules();
  const [draft, setDraft] = useState(saved ? formatCurrencyInput(saved) : '');
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!focused) setDraft(saved ? formatCurrencyInput(saved) : ''); }, [saved, focused]);
  function change(text: string) {
    if (!/^[\d.,\s]*$/.test(text)) { setError('Informe um valor positivo.'); return; }
    const value = currencyInputToCents(text);
    if (!value) { setDraft(''); setError('Informe a renda bruta mensal. O último valor válido é preservado.'); return; }
    if (!isHousingGrossIncome(value)) { setError('Informe um valor válido.'); return; }
    setDraft(formatCurrencyInput(value));
    dispatch(housingGrossIncomeChanged(value));
    setError(store.getState().settings.housingGrossIncomeInCents === value ? '' : 'Não foi possível atualizar agora. Tente novamente.');
  }
  const classification = view ? classifyMcmvIncome(view.rules, saved ?? 0, referenceDate) : null;
  const health = useMemo(() => {
    try { return buildHousingHealth({accounts,categories,transactions,debts,creditCards,creditCardPurchases,creditCardPayments,incomeRecords}, referenceDate, startDay); }
    catch { return null; }
  }, [accounts,categories,transactions,debts,creditCards,creditCardPurchases,creditCardPayments,incomeRecords,referenceDate,startDay]);
  const ratio = health?.ratio ?? null;
  const ratioColor = ratio !== null && ratio >= 1 ? theme.colors.expense : theme.colors.primary;
  const insufficient = !health || health.observedMonths < 3 || health.current.income <= 0 || health.incompleteAccounts > 0;
  return <View style={styles.stack}>
    <AppCard style={styles.stack}>
      <AppText variant="subtitle">Minha Casa, Minha Vida</AppText>
      <FormTextInput label="Renda bruta familiar mensal (R$)" placeholder="0,00" keyboardType="numeric" value={draft} onChangeText={change}
        onFocus={()=>setFocused(true)} onBlur={()=>{setFocused(false);setError('');}} errorMessage={error || undefined}/>
      <AppText variant="caption" color="muted">Salvamento automático no dispositivo. Não altera suas receitas.</AppText>
      <AppCard emphasis style={styles.stack}>
        <AppText variant="caption" color="muted">Enquadramento por renda urbana</AppText>
        <AppText variant="hero" color="primary">{classification?.status==='matched' ? `Faixa ${classification.band.id}${classification.band.id===4?' · Classe Média':''}` : classification?.status==='aboveLimit'?'Acima do limite do programa':classification?.status==='incomeUnavailable'?'Informe sua renda':busy?'Consultando regras…':'Regras precisam de atualização'}</AppText>
        {classification?.status==='matched'&&<AppText>Até {formatCurrency(classification.band.maxIncomeInCents)} de renda familiar</AppText>}
      </AppCard>
      {view && <View style={styles.bands}>{view.rules.bands.map(b=><View key={b.id} style={styles.band}><View style={{height:8,borderRadius:4,backgroundColor:classification?.status==='matched'&&classification.band.id===b.id?theme.colors.primary:theme.colors.border}}/><AppText variant="caption">Faixa {b.id}</AppText></View>)}</View>}
      {view && <AppText variant="caption" color="muted">Regras rev. {view.rules.revision} · Revisadas em {isoDateToBr(view.rules.reviewedAt)}.</AppText>}
      <AppText variant="caption" color="muted">A classificação por renda não garante elegibilidade, subsídio ou aprovação de crédito.</AppText>
    </AppCard>
    {!health ? <AppCard><AppText color="expense">Não foi possível calcular a situação financeira com os registros atuais.</AppText></AppCard> : <>
      <AppCard style={styles.stack}>
        <AppText variant="subtitle">Minha saúde financeira</AppText>
        <AppText variant="caption" color="muted">Ciclo atual · {health.period.label}</AppText>
        <View style={styles.gauge} accessible accessibilityLabel={ratio===null?'Comprometimento indisponível':`${(ratio*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}% de receitas comprometidas`}>
          <FinancialHealthArc ratio={ratio} trackColor={theme.colors.border} progressColor={ratioColor} />
          <AppText variant="hero" style={{color:ratioColor}}>{ratio===null?'—':`${(ratio*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%`}</AppText>
          <AppText variant="caption" color="muted">Receitas comprometidas</AppText>
        </View>
        <Amount label="Receitas bancárias registradas e previstas" value={health.current.income} tone="income"/>
        <Amount label="Despesas bancárias do ciclo" value={health.current.ordinary} tone="expense"/>
        <Amount label="Faturas pagas no ciclo" value={health.current.card} tone="expense"/>
        <Amount label="Faturas em aberto até o fim do ciclo" value={health.cardDue} tone="expense"/>
        <Amount label="Pagamentos de dívidas no ciclo" value={health.current.debt} tone="expense"/>
        <Amount label="Parcelas diretas em aberto até o fim do ciclo" value={health.directDebtDue} tone="expense"/>
        {health.priorPending>0&&<Amount label="Despesas pendentes de ciclos anteriores" value={health.priorPending} tone="expense"/>}
        <AppCard emphasis style={styles.stack}>
          <AppText variant="caption" color="muted">Margem estimada neste ciclo</AppText>
          <AppText variant="hero" color={health.remaining<0?'expense':'primary'}>{formatCurrency(health.remaining)}</AppText>
          <AppText variant="caption" color="muted">Estimativa conservadora, antes de novos compromissos. Não representa limite de financiamento.</AppText>
        </AppCard>
        {health.average ? <><AppText variant="subtitle">Últimos 3 ciclos completos</AppText><Amount label="Média mensal recebida" value={health.average.income} tone="income"/><Amount label="Média mensal paga" value={health.average.expenses} tone="expense"/><AppText variant="caption" color="muted">Médias dos pagamentos e recebimentos registrados, incluindo receitas eventuais.</AppText></> : <AppText color="muted" variant="caption">Histórico insuficiente: {health.observedMonths} de 3 ciclos completos com recebimentos e despesas pagas registrados.</AppText>}
      </AppCard>
      <AppCard style={styles.stack}>
        <AppText variant="subtitle">Endividamento atual</AppText>
        <Amount label="Saldo bancário das contas ativas" value={health.bankBalance} tone={health.bankBalance<0?'expense':'default'}/>
        <Amount label="Saldos bancários negativos" value={health.negativeBalances} tone="expense"/>
        <Amount label="Faturas em aberto (todos os vencimentos)" value={health.cardOutstanding} tone="expense"/>
        <AppText variant="caption" color="muted">Total das dívidas cadastradas (sem cartões)</AppText>
        <AppText variant="title" color="expense">{formatCurrency(health.totalInCents)}</AppText>
        <AppText variant="caption" color="muted">Valor estimado para quitação das dívidas</AppText>
        <AppText variant="title" color="primary">{formatCurrency(health.estimatedInCents)}</AppText>
        <AppText color="income">Economia possível: {formatCurrency(health.savingsInCents)}</AppText>
      </AppCard>
      <AppCard style={styles.stack}>
        <AppText variant="subtitle">Diagnóstico financeiro</AppText>
        {insufficient&&<AppText color="muted">Análise incompleta. Confira os saldos, recebimentos e despesas cadastrados.</AppText>}
        {health.remaining<0?<AppText color="expense">As despesas e os compromissos registrados superam as receitas do ciclo.</AppText>:!insufficient&&<AppText>Margem não negativa nos registros atuais; não garante capacidade para novas parcelas.</AppText>}
        {health.negativeBalances>0&&<AppText color="expense">Existem contas com saldo negativo.</AppText>}
        {health.totalInCents>0&&<AppText>Existem dívidas em aberto. As propostas de quitação não são pagamentos realizados.</AppText>}
        {health.unscheduledDebts>0&&<AppText color="muted">{health.unscheduledDebts} dívida(s) sem cronograma: parcelas futuras não estimadas.</AppText>}
        {health.possibleOverlap&&<AppText color="muted">Se você também registrou manualmente faturas ou parcelas em aberto, a margem pode estar subestimada. Os valores são exibidos separadamente para conferência.</AppText>}
        <AppText variant="caption" color="muted">Benefícios e limites não são renda bancária. Consignado descontado em folha não é somado novamente ao salário líquido. Compras no cartão não são somadas aos pagamentos das faturas. Diagnóstico baseado exclusivamente nos registros, sem score de crédito.</AppText>
      </AppCard>
    </>}
  </View>;
}
const styles=StyleSheet.create({stack:{gap:12},amountRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},label:{flexGrow:1,flexBasis:150},value:{fontWeight:'600',fontVariant:['tabular-nums']},bands:{flexDirection:'row',gap:4,flexWrap:'wrap'},band:{flex:1,minWidth:55,gap:4},gauge:{width:224,height:139,alignSelf:'center',alignItems:'center',justifyContent:'flex-end',paddingBottom:2}});
