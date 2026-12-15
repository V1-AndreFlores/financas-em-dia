import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useAppSelector } from '../../application/store/hooks';
import { buildHousingCapacityBasis, calculateHousingCapacity, createHousingCapacityAdjustments, housingSalaryMonths, type HousingCapacityAdjustments, type HousingCapacityBasis, type HousingCapacityEstimate } from '../../domain/services/housingCapacity';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { MoneyInput } from './MoneyInput';
import { ReportMetric } from './ReportCharts';

type Apply = (estimate: HousingCapacityEstimate, basis: HousingCapacityBasis, adjustments: HousingCapacityAdjustments) => void;
const money = formatCurrency;
const monthLabel = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;

function CapacityReview({ basis, onApply }: { basis: HousingCapacityBasis; onApply: Apply }) {
  const [values, setValues] = useState(() => createHousingCapacityAdjustments(basis));
  const [replaceRent, setReplaceRent] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  function update(changes: Partial<HousingCapacityAdjustments>) {
    setValues(previous => ({ ...previous, ...changes })); setConfirmed(false);
  }
  const result = useMemo(() => {
    try { return { estimate: calculateHousingCapacity(basis, values), error: '' }; }
    catch (cause) { return { estimate: null, error: cause instanceof Error ? cause.message : 'Não foi possível calcular a capacidade.' }; }
  }, [basis, values]);
  return <View style={{ gap: 8 }}>
    <AppText variant="caption">Despesas do ciclo {isoDateToBr(basis.start)} a {isoDateToBr(basis.end)}, incluindo pendências anteriores.</AppText>
    <AppText variant="caption" color="muted">Confirme a renda elegível de toda a família. O salário líquido sugerido pelos lançamentos do ciclo inclui previsões e recebimentos; não é renda bruta. Receitas extras e benefícios não entram nessa sugestão.</AppText>
    <MoneyInput label="Renda bruta familiar elegível (revisar)" valueInCents={values.grossIncomeInCents} onChangeValue={grossIncomeInCents => update({ grossIncomeInCents })} />
    <MoneyInput label="Renda líquida familiar mensal (revisar)" valueInCents={values.netIncomeInCents} onChangeValue={netIncomeInCents => update({ netIncomeInCents })} />
    {basis.salarySources > 0 && <AppText variant="caption">Composição anterior: {money(basis.net)} líquidos · descontos de consignados: {money(basis.payrollDeductions)} · benefícios separados: {money(basis.benefits)}.</AppText>}
    <AppText variant="caption">Salários nos lançamentos deste ciclo: {money(basis.ordinarySalaryIncome)}. Não somados à composição anterior automaticamente.</AppText>
    <AppText variant="caption" color="muted">Total de receitas monetárias nos lançamentos: {money(basis.manualIncome)}. Revise a renda líquida considerando apenas valores regulares, sem duplicar créditos.</AppText>
    <AppText variant="subtitle">Despesas e compromissos</AppText>
    <AppText>Despesas manuais do ciclo: {money(basis.currentManualExpenses)}</AppText>
    <AppText>Pendências manuais anteriores: {money(basis.priorPendingExpenses)}</AppText>
    <AppText>Pagamentos de faturas registrados no ciclo: {money(basis.cardPaid)}</AppText>
    <AppText>Pagamentos bancários de dívidas no ciclo: {money(basis.debtPaid)}</AppText>
    <AppText>Faturas em aberto até o fim do ciclo: {money(basis.cardOutstanding)}</AppText>
    <AppText>Parcelas fora da folha em aberto até o fim do ciclo: {money(basis.debtOutstandingInCycle)}</AppText>
    <AppText variant="caption" color="muted">Os pagamentos registrados e os saldos em aberto são distintos. Se um pagamento ou compromisso em aberto do módulo de cartões ou dívidas também estiver nas despesas manuais acima, informe somente o valor duplicado. Não use o mesmo lançamento em duas conciliações.</AppText>
    {basis.cardPaid + basis.cardOutstanding > 0 && <MoneyInput label="Valores de cartões já incluídos nas despesas manuais" valueInCents={values.cardOverlapInCents} onChangeValue={cardOverlapInCents => update({ cardOverlapInCents })} />}
    {basis.debtPaid + basis.debtOutstandingInCycle > 0 && <MoneyInput label="Valores de dívidas já incluídos nas despesas manuais" valueInCents={values.debtOverlapInCents} onChangeValue={debtOverlapInCents => update({ debtOverlapInCents })} />}
    <AppText variant="caption">Parcelas em folha em aberto: {money(basis.payrollOutstanding)} (informativo; não descontadas novamente da renda líquida).</AppText>
    {basis.payrollOutstanding > basis.payrollDeductions && <AppText variant="caption" color="expense">Revise os consignados e inclua despesas adicionais se algum desconto ainda não estiver na renda líquida. Parcelas vencidas podem fazer parte deste total.</AppText>}
    {basis.recordOnlyDirect > 0 && <AppText variant="caption" color="expense">Pagamentos de dívidas sem baixa bancária: {money(basis.recordOnlyDirect)}. Confira se já estão nas despesas manuais; acrescente somente o que faltar.</AppText>}
    {basis.unscheduledDebts > 0 && <AppText variant="caption" color="expense">{basis.unscheduledDebts} dívida(s) sem cronograma; inclua o compromisso mensal não registrado.</AppText>}
    {basis.negativatedDebts > 0 && <AppText variant="caption" color="expense">{basis.negativatedDebts} dívida(s) marcada(s) como negativada(s). Isso não determina o resultado da análise de crédito.</AppText>}
    {basis.recurrenceLimitReached && <AppText variant="caption" color="expense">Limite de geração de recorrências atingido. Confira as despesas que podem estar ausentes.</AppText>}
    {basis.estimatedRecurrences > 0 && <AppText variant="caption" color="muted">{basis.estimatedRecurrences} ocorrência(s) de despesa estimada(s) em memória, sem gravar lançamentos.</AppText>}
    <AppButton title={replaceRent ? 'Cancelar substituição do aluguel' : 'Considerar aluguel que deixará de existir'} variant={replaceRent ? 'primary' : 'secondary'} accessibilityState={{ selected: replaceRent }} onPress={() => { setReplaceRent(!replaceRent); update({ replacedRentInCents: 0 }); }} fullWidth />
    {replaceRent && <>
      <AppText variant="caption" color="muted">Informe apenas o aluguel já incluído nas despesas manuais do ciclo que será efetivamente substituído. Não retire condomínio, IPTU ou outros custos que continuarão existindo.</AppText>
      <MoneyInput label="Aluguel mensal a retirar da estimativa" valueInCents={values.replacedRentInCents} onChangeValue={replacedRentInCents => update({ replacedRentInCents })} />
    </>}
    <MoneyInput label="Despesas mensais adicionais não contabilizadas" valueInCents={values.additionalExpensesInCents} onChangeValue={additionalExpensesInCents => update({ additionalExpensesInCents })} />
    <MoneyInput label="Margem de segurança mensal" valueInCents={values.safetyMarginInCents} onChangeValue={safetyMarginInCents => update({ safetyMarginInCents })} />
    {result.error ? <AppText color="expense" accessibilityRole="alert">{result.error}</AppText> : result.estimate && <AppCard emphasis style={{ gap: 8 }}>
      <AppText variant="caption">Cartões após conciliação: {money(result.estimate.cardAdditional)} · Dívidas fora da folha e pagamentos extraordinários após conciliação: {money(result.estimate.debtAdditional)}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ReportMetric preserveValue label="Despesas consideradas" value={money(result.estimate.expenses)} color="expense" />
        <ReportMetric preserveValue label="Resultado após margem" value={money(result.estimate.remaining)} color={result.estimate.remaining < 0 ? 'expense' : 'default'} />
      </View>
      <AppText variant="caption" color="muted">Capacidade mensal estimada</AppText>
      <AppText variant="hero" color="primary">{money(result.estimate.sustainablePaymentInCents)}</AppText>
      <AppText variant="caption" color="muted">O simulador também limita a prestação ao percentual de referência sobre a renda bruta. Esta estimativa de um ciclo pode não representar os meses futuros. Não utiliza saldos, limites de crédito ou benefícios como renda.</AppText>
    </AppCard>}
    <AppButton title={confirmed ? 'Dados revisados' : 'Confirmo que revisei a renda, despesas e compromissos'} variant={confirmed ? 'primary' : 'secondary'} accessibilityState={{ selected: confirmed }} disabled={!result.estimate} onPress={() => setConfirmed(value => !value)} fullWidth />
    <AppButton title="Usar renda e capacidade no simulador" disabled={!confirmed || !result.estimate} onPress={() => { if (confirmed && result.estimate) onApply(result.estimate, basis, { ...values }); }} fullWidth />
  </View>;
}

function CapacityData({ referenceDate, onApply }: { referenceDate: string; onApply: Apply }) {
  const accounts = useAppSelector(s => s.accounts.items);
  const categories = useAppSelector(s => s.categories.items);
  const transactions = useAppSelector(s => s.transactions.items);
  const creditCards = useAppSelector(s => s.creditCards.items);
  const creditCardPurchases = useAppSelector(s => s.creditCardPurchases.items);
  const creditCardPayments = useAppSelector(s => s.creditCardPayments.items);
  const debts = useAppSelector(s => s.debts.items);
  const incomeRecords = useAppSelector(s => s.income.items);
  const startDay = useAppSelector(s => s.settings.financialMonthStartDay);
  const months = useMemo(() => housingSalaryMonths(incomeRecords, referenceDate), [incomeRecords, referenceDate]);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const month = selectedMonth && months.includes(selectedMonth) ? selectedMonth : months[0] ?? null;
  const result = useMemo(() => {
    try { return { basis: buildHousingCapacityBasis({ accounts, categories, transactions, creditCards, creditCardPurchases, creditCardPayments, debts, incomeRecords }, referenceDate, startDay, month), error: '' }; }
    catch (cause) { return { basis: null, error: cause instanceof Error ? cause.message : 'Não foi possível consultar os registros financeiros.' }; }
  }, [accounts, categories, transactions, creditCards, creditCardPurchases, creditCardPayments, debts, incomeRecords, referenceDate, startDay, month]);
  const index = month ? months.indexOf(month) : -1;
  return <View style={{ gap: 8 }}>
    {index >= 0 && <>
      <AppText variant="caption">Mês de referência do salário: {monthLabel(month!)}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <AppButton title="Mês anterior" variant="secondary" disabled={index + 1 >= months.length} onPress={() => setSelectedMonth(months[index + 1]!)} />
        <AppButton title="Mês seguinte" variant="secondary" disabled={index <= 0} onPress={() => setSelectedMonth(months[index - 1]!)} />
      </View>
    </>}
    {!months.length && <AppText variant="caption" color="expense">Informe a renda bruta diretamente aqui. Confira a renda líquida sugerida pelos lançamentos de salário e ajuste se necessário.</AppText>}
    {result.error ? <AppText color="expense" accessibilityRole="alert">{result.error}</AppText> : result.basis && <CapacityReview key={JSON.stringify(result.basis)} basis={result.basis} onApply={onApply} />}
  </View>;
}

export function HousingCapacitySection({ referenceDate, onApply }: { referenceDate: string; onApply: Apply }) {
  const [expanded, setExpanded] = useState(false);
  return <AppCard style={{ gap: 8 }}>
    <AppText variant="subtitle">Capacidade pelo orçamento familiar</AppText>
    <AppText variant="caption" color="muted">Consulte os registros locais, revise os valores e utilize a estimativa. Não altera contas, lançamentos, dívidas ou salários.</AppText>
    <AppButton title={expanded ? 'Ocultar cálculo pelo orçamento' : 'Calcular com dados cadastrados'} variant="secondary" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} fullWidth />
    {expanded && <CapacityData referenceDate={referenceDate} onApply={(estimate, basis, adjustments) => { onApply(estimate, basis, adjustments); setExpanded(false); }} />}
  </AppCard>;
}
