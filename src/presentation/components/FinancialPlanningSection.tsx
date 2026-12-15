import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useAppSelector } from '../../application/store/hooks';
import { BASE_PLANNING_SCENARIO, buildFinancialPlan } from '../../domain/services/financialPlanning';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { FilterChip } from './FilterChip';
import { MoneyInput } from './MoneyInput';
import { DetailDisclosure } from './ModuleMenu';
import { ReportMetric, ReportTrend } from './ReportCharts';
import { planningBalanceGroups, planningOverview } from '../models/reportPresentation';
import { MoneyValue } from './MoneyValue';
import { useAppTheme } from '../theme/AppThemeProvider';

const money = formatCurrency;
const dateLabel = (value: string | null) => value ? isoDateToBr(value) : 'Sem parcelas em aberto';

export function FinancialPlanningSection() {
  const { theme } = useAppTheme();
  const accounts = useAppSelector(s => s.accounts.items);
  const categories = useAppSelector(s => s.categories.items);
  const transactions = useAppSelector(s => s.transactions.items);
  const creditCards = useAppSelector(s => s.creditCards.items);
  const creditCardPurchases = useAppSelector(s => s.creditCardPurchases.items);
  const creditCardPayments = useAppSelector(s => s.creditCardPayments.items);
  const debts = useAppSelector(s => s.debts.items);
  const incomeRecords = useAppSelector(s => s.income.items);
  const startDay = useAppSelector(s => s.settings.financialMonthStartDay);
  const asOf = todayIsoDate();
  const [months, setMonths] = useState(6);
  const [scenario, setScenario] = useState(BASE_PLANNING_SCENARIO);
  const result = useMemo(() => {
    try {
      return { plan: buildFinancialPlan({ accounts, categories, transactions, creditCards, creditCardPurchases, creditCardPayments, debts, incomeRecords }, asOf, startDay, months, scenario), error: null };
    } catch (error) {
      return { plan: null, error: error instanceof Error ? error.message : 'Não foi possível calcular a projeção.' };
    }
  }, [accounts, categories, transactions, creditCards, creditCardPurchases, creditCardPayments, debts, incomeRecords, asOf, startDay, months, scenario]);
  const plan = result?.plan;
  const last = plan?.rows.at(-1);
  const simulated = Object.keys(BASE_PLANNING_SCENARIO).some(key => scenario[key as keyof typeof scenario] !== BASE_PLANNING_SCENARIO[key as keyof typeof scenario]);
  const overview = planningOverview(plan?.rows ?? [], simulated);
  return <View style={{ marginBottom: 16, gap: 10 }}>
    <AppText color="muted" variant="caption">Previsão a partir de {isoDateToBr(asOf)}, com receitas e despesas cadastradas. Não altera seus registros.</AppText>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {[3, 6, 12].map(n => <FilterChip key={n} label={`${n} períodos`} selected={months === n} onPress={() => setMonths(n)} />)}
    </View>
    {plan && last && <AppCard emphasis style={{ gap: 8 }}>
      <AppText variant="caption" color="muted">{simulated ? 'Saldo simulado' : 'Saldo previsto dos lançamentos'}{overview.finalPartial ? ' (parcial)' : ''} até {isoDateToBr(plan.horizonEnd)}</AppText>
      <MoneyValue variant="hero" color={(overview.final ?? 0) < 0 ? 'expense' : 'primary'} value={overview.final === null ? 'Não disponível' : money(overview.final)} />
      <AppText variant="caption" color="muted">Saldo hoje: {money(plan.currentBankBalance)}</AppText>
      {overview.partial && <AppText variant="caption" color="expense">Há períodos com saldo parcial por falta de saldo inicial de contas. Confira a abertura antes de interpretar os resultados.</AppText>}
      {overview.firstNegative && <AppText color="expense">Primeiro período com saldo negativo e abertura conhecida: {overview.firstNegative}.</AppText>}
      {plan.recurrenceLimitReached && <AppText color="expense" variant="caption">Limite de geração de recorrências atingido. A projeção pode estar incompleta.</AppText>}
      <AppText variant="caption" color="muted">{simulated ? `Simulação ativa. Faturas em aberto: ${scenario.includeCardCommitments ? 'incluídas' : 'não incluídas'}. Parcelas fora da folha: ${scenario.includeDirectDebtCommitments ? 'incluídas' : 'não incluídas'}.` : 'Não inclui faturas e parcelas em aberto que ainda não estão nos lançamentos.'}</AppText>
      <AppText>Total de faturas em aberto: {money(plan.cardCommitmentsRemaining)}</AppText>
      <AppText>Total de parcelas em aberto (inclui folha): {money(plan.debtCommitmentsRemaining)}</AppText>
      {plan.unscheduledDebts>0 && <AppText variant="caption" color="expense">Existem dívidas sem parcelas definidas; não estão distribuídas na previsão.</AppText>}
    </AppCard>}
    {simulated && <AppButton title="Voltar à previsão sem simulação" variant="secondary" onPress={()=>setScenario(BASE_PLANNING_SCENARIO)} />}
        <DetailDisclosure title="Simular mudanças">
        <View style={{ gap: 8 }}>
        <AppText variant="caption" color="muted">Inclua somente compromissos que ainda não estejam nas despesas manuais. As opções somam todos os valores em aberto do módulo escolhido; deixe desmarcado se houver lançamentos correspondentes. Consignados nunca são somados automaticamente.</AppText>
        <FilterChip label="Incluir faturas em aberto" selected={scenario.includeCardCommitments} onPress={() => setScenario(s => ({ ...s, includeCardCommitments: !s.includeCardCommitments }))} />
        <FilterChip label="Incluir parcelas de dívidas fora da folha" selected={scenario.includeDirectDebtCommitments} onPress={() => setScenario(s => ({ ...s, includeDirectDebtCommitments: !s.includeDirectDebtCommitments }))} />
        <AppText variant="caption" color="muted">Ajustes por período, inclusive o restante do período atual. Reduções limitadas aos valores pendentes registrados; não alteram pagamentos ou recebimentos realizados nem compromissos adicionais.</AppText>
        <MoneyInput label="Receita adicional por período" valueInCents={scenario.extraIncomeInCents} onChangeValue={v => setScenario(s => ({ ...s, extraIncomeInCents: v }))} />
        <MoneyInput label="Despesa adicional por período" valueInCents={scenario.extraExpenseInCents} onChangeValue={v => setScenario(s => ({ ...s, extraExpenseInCents: v }))} />
        <MoneyInput label="Redução de receitas previstas por período" valueInCents={scenario.incomeReductionInCents} onChangeValue={v => setScenario(s => ({ ...s, incomeReductionInCents: v }))} />
        <MoneyInput label="Redução de despesas previstas por período" valueInCents={scenario.expenseReductionInCents} onChangeValue={v => setScenario(s => ({ ...s, expenseReductionInCents: v }))} />
        <AppButton title="Restaurar cenário base" variant="ghost" onPress={() => setScenario(BASE_PLANNING_SCENARIO)} />
        </View>
        </DetailDisclosure>
        {result?.error && <AppText accessibilityRole="alert" color="expense">{result.error}</AppText>}
        {plan && last && <>
          <DetailDisclosure title="Detalhes da previsão e dos cálculos">
          <AppCard style={{ gap: 8 }}>
            <AppText variant="subtitle">Resumo de {months} períodos</AppText>
            <AppText variant="caption">Até {isoDateToBr(plan.horizonEnd)}</AppText>
            <AppText>Saldo registrado hoje: {money(plan.currentBankBalance)}</AppText>
            <AppText>Receitas base: {money(plan.income)}</AppText>
            <AppText>Despesas base: {money(plan.expenses)}</AppText>
            <AppText>Receitas simuladas: {money(plan.scenarioIncome)}</AppText>
            <AppText>Despesas simuladas: {money(plan.scenarioExpenses)}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ReportMetric preserveValue label="Saldo final base" value={money(last.baseline)} color={last.baseline < 0 ? 'expense' : 'default'} />
              <ReportMetric preserveValue label="Saldo final simulado" value={money(last.scenarioBalance)} color={last.scenarioBalance < 0 ? 'expense' : 'primary'} />
            </View>
            <AppText>Diferença: {money(last.scenarioBalance - last.baseline)}</AppText>
            <AppText>{plan.deficitCycles} ciclo(s) com saldo negativo · {plan.negativeResultCycles} com resultado negativo</AppText>
            <AppText variant="caption" color="muted">Pendências de ciclos anteriores já incluídas no saldo base: receber {money(plan.priorPendingIncome)}, pagar {money(plan.priorPendingExpenses)}. Não entram nos totais de receitas e despesas dos ciclos exibidos.</AppText>
            <AppText variant="caption" color="muted">Saldos incluem contas inativas e saldos iniciais nas respectivas datas; não incluem benefícios nem limites de crédito. Resultado do ciclo é fluxo, não variação obrigatória de saldo.</AppText>
            {plan.estimatedRecurrences > 0 && <AppText variant="caption">{plan.estimatedRecurrences} ocorrência(s) estimadas em memória.</AppText>}
            {plan.recurrenceLimitReached && <AppText color="expense" variant="caption">Limite de geração de recorrências atingido. A projeção pode estar incompleta; revise as séries antigas.</AppText>}
          </AppCard>
          </DetailDisclosure>
          <AppCard style={{ gap: 10 }}>
            <AppText accessibilityRole="header" variant="subtitle">Evolução do saldo previsto</AppText>
            <ReportTrend groups={planningBalanceGroups(plan.rows).map(group=>simulated?group:{...group,values:[group.values[0]??null]})} series={simulated?[{ label: 'Saldo dos lançamentos', color: theme.colors.secondary }, { label: 'Saldo simulado', color: theme.colors.primary }]:[{ label: 'Saldo dos lançamentos', color: theme.colors.primary }]} />
            <AppText variant="caption" color="muted">Estimativas, não saldos reais. Posições podem estar incompletas quando existem contas sem abertura.</AppText>
          </AppCard>
          <DetailDisclosure title="Detalhes dos compromissos e dívidas">
          <AppCard style={{ gap: 8 }}>
            <AppText variant="subtitle">Endividamento registrado</AppText>
            <AppText>Saldo devedor informado atualizado: {money(plan.debtBalance)}</AppText>
            <AppText>Faturas em aberto: {money(plan.cardCommitmentsRemaining)}</AppText>
            <AppText>Parcelas nominais em aberto (inclui folha): {money(plan.debtCommitmentsRemaining)}</AppText>
            <AppText>Vencimentos após o horizonte: {money(plan.commitmentsAfterHorizon)}</AppText>
            <AppText>Última fatura prevista: {dateLabel(plan.lastCardDue)}</AppText>
            <AppText>Última parcela de dívida prevista: {dateLabel(plan.lastDebtDue)}</AppText>
            <AppText>Último parcelamento manual: {dateLabel(plan.lastManualInstallmentDue)}</AppText>
            {plan.unscheduledDebts > 0 && <AppText color="expense" variant="caption">{plan.unscheduledDebts} dívida(s) sem cronograma completo; saldo devedor não foi distribuído como despesa.</AppText>}
            <AppText variant="caption" color="muted">Datas representam vencimentos cadastrados, não garantia de quitação. Parcelas nominais não equivalem ao principal. Não há previsão automática de juros ou saldo devedor futuro.</AppText>
          </AppCard>
          </DetailDisclosure>
          <DetailDisclosure title="Ver todos os valores por período">
          {plan.rows.map(row => <AppCard key={row.start} style={{ gap: 4 }}>
            <AppText variant="subtitle">{isoDateToBr(row.start)} a {isoDateToBr(row.end)}</AppText>
            <AppText>Receitas recebidas: {money(row.paidIncome)} · previstas: {money(row.pendingIncome)}</AppText>
            <AppText>Despesas pagas: {money(row.paidExpenses)} · previstas: {money(row.pendingExpenses)}</AppText>
            <AppText>Faturas em aberto: {money(row.card)} · parcelas fora da folha: {money(row.directDebt)}</AppText>
            {row.beforeCycle > 0 && <AppText variant="caption">Inclui {money(row.beforeCycle)} de compromissos de ciclos anteriores, somente neste ciclo.</AppText>}
            <AppText variant="caption">Parcelas em folha (informativo): {money(row.payroll)}</AppText>
            <AppText variant="caption">Vencimentos posteriores: cartões {money(row.cardAfterCycle)} · dívidas {money(row.debtAfterCycle)}</AppText>
            <AppText>Resultado base: {money(row.result)}</AppText>
            <AppText color={row.scenarioResult < 0 ? 'expense' : 'income'}>Resultado simulado: {money(row.scenarioResult)}</AppText>
            <AppText>Despesas / receitas simuladas: {row.commitmentRatio === null ? 'Sem receita' : `${(row.commitmentRatio * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ReportMetric preserveValue label="Saldo base" value={money(row.baseline)} color={row.baseline < 0 ? 'expense' : 'default'} />
              <ReportMetric preserveValue label="Saldo simulado" value={money(row.scenarioBalance)} color={row.scenarioBalance < 0 ? 'expense' : 'primary'} />
            </View>
            <AppText variant="caption">Saldo projetado de benefícios (separado): {money(row.benefitBalance)}</AppText>
            {row.unknownAccounts > 0 && <AppText variant="caption" color="expense">Saldo parcial: {row.unknownAccounts} conta(s) sem abertura neste ciclo.</AppText>}
          </AppCard>)}
          </DetailDisclosure>
        </>}
  </View>;
}
