import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { shallowEqual } from 'react-redux';
import { store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { HousingCapacityAdjustments, HousingCapacityBasis } from '../../domain/services/housingCapacity';
import { buildHousingProjection, type HousingProjection, type HousingProjectionOptions } from '../../domain/services/housingProjection';
import { buildHousingReport, type HousingReport } from '../../domain/services/housingReport';
import type { McmvMortgageInput } from '../../domain/services/mcmvMortgage';
import type { McmvRules } from '../../domain/services/mcmvRules';
import { renderHousingPdf } from '../../infrastructure/reports/housingPdf';
import { shareStatementFile } from '../../infrastructure/reports/statementFiles';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { housingFinancialSource, housingPremisesConfirmed, sameHousingSource, type HousingFinancialSource } from '../models/housingFinancialSource';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { MoneyInput } from './MoneyInput';
import { ReportMetric } from './ReportCharts';

type Props = { rules: McmvRules; input: McmvMortgageInput; capacity: (HousingCapacityBasis & { adjustments: HousingCapacityAdjustments }) | null };
type ProjectionResult = { projection: HousingProjection; source: HousingFinancialSource };
type Preview = { report: HousingReport; source: HousingFinancialSource; scenarioKey: string; revision: number };
const money = formatCurrency;
const date = isoDateToBr;

/** Local, read-only planning for a simulated acquisition. No automatic goal or transaction writes. */
export function HousingPlanningSection({ rules, input, capacity }: Props) {
  const source = useAppSelector(housingFinancialSource, shallowEqual);
  const [expanded, setExpanded] = useState(false);
  const [options, setOptions] = useState<HousingProjectionOptions>(() => ({ cycles: 12, financialMonthStartDay: source.startDay,
    netIncomeInCents: capacity?.adjustments.netIncomeInCents ?? 0, manualExpenseFloorInCents: capacity?.currentManualExpenses ?? 0,
    additionalExpensesInCents: capacity?.adjustments.additionalExpensesInCents ?? 0, safetyMarginInCents: capacity?.adjustments.safetyMarginInCents ?? 0, goalId: null }));
  const [confirmation, setConfirmation] = useState<{ source: HousingFinancialSource; scenarioKey: string; revision: number } | null>(null);
  const [result, setResult] = useState<ProjectionResult | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [includeProjection, setIncludeProjection] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false), pending = useRef(false), generation = useRef(0);
  const scenarioKey = JSON.stringify(input);
  const confirmed = housingPremisesConfirmed(confirmation, source, scenarioKey, rules.revision);
  const latest = useRef({ scenarioKey, revision: rules.revision });
  latest.current = { scenarioKey, revision: rules.revision };
  const projection = result && sameHousingSource(result.source, source) && result.projection.scenarioKey === scenarioKey && result.projection.rulesRevision === rules.revision && result.projection.asOf === todayIsoDate() ? result.projection : null;
  const currentPreview = preview && sameHousingSource(preview.source, source) && preview.scenarioKey === scenarioKey && preview.revision === rules.revision && preview.report.asOf === todayIsoDate() ? preview : null;
  const goals = source.goals.filter(g => g.kind === 'home' && g.startDate <= input.referenceDate);
  const goalIndex = goals.findIndex(g => g.id === options.goalId);
  const upfront = input.cashDownPaymentInCents + input.acquisitionCostsInCents;
  function invalidatePreview() { generation.current++; setPreview(null); setMessage(''); }
  function update(changes: Partial<HousingProjectionOptions>) {
    invalidatePreview(); setResult(null); setIncludeProjection(false); setConfirmation(null); setOptions(old => ({ ...old, ...changes }));
  }
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') { generation.current++; setPreview(null); } });
    return () => { mounted.current = false; generation.current++; subscription.remove(); };
  }, []);
  function calculate() {
    invalidatePreview(); setResult(null); setIncludeProjection(false);
    try {
      if (!confirmed || !source.hydrated || input.referenceDate !== todayIsoDate() || !sameHousingSource(source, housingFinancialSource(store.getState()))) throw new Error('Revise a data e os registros antes de calcular.');
      const value = buildHousingProjection(source, rules, input, { ...options, financialMonthStartDay: source.startDay });
      setResult({ projection: value, source });
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Não foi possível projetar a capacidade.'); }
  }
  function review() {
    invalidatePreview();
    try {
      if (!source.hydrated || input.referenceDate !== todayIsoDate() || AppState.currentState !== 'active' || !sameHousingSource(source, housingFinancialSource(store.getState()))) throw new Error('Revise a simulação antes de exportar.');
      if (includeProjection && !projection) throw new Error('Recalcule a projeção antes de exportar.');
      setPreview({ report: buildHousingReport(rules, input, includeProjection ? projection : null), source, scenarioKey, revision: rules.revision });
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Não foi possível preparar o PDF.'); }
  }
  async function share() {
    if (!currentPreview || pending.current) return;
    const selected = currentPreview, token = generation.current;
    const authorized = () => mounted.current && generation.current === token && AppState.currentState === 'active' &&
      selected.scenarioKey === latest.current.scenarioKey && selected.revision === latest.current.revision && selected.report.asOf === todayIsoDate() && sameHousingSource(selected.source, housingFinancialSource(store.getState()));
    pending.current = true; setBusy(true); setMessage('');
    try {
      if (!authorized()) throw new Error('A simulação mudou. Revise novamente o PDF.');
      await shareStatementFile(() => renderHousingPdf(selected.report), authorized);
      if (authorized()) { setPreview(null); setMessage('Seletor de compartilhamento encerrado. O aplicativo não confirma a entrega.'); }
    } catch (cause) { if (mounted.current && generation.current === token) { setPreview(null); setMessage(cause instanceof Error ? cause.message : 'Não foi possível exportar.'); } }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  return <AppCard style={{ gap: 8 }}>
    <AppText variant="subtitle">Planejamento da entrada e capacidade futura</AppText>
    <View style={{ flexDirection: 'row' }}><ReportMetric preserveValue label="Entrada própria e custos iniciais informados" value={money(upfront)} color="primary" /></View>
    <AppText variant="caption" color="muted">Recursos adicionais indicados acima para cada sistema não fazem parte deste alvo. Revise o cenário se precisar aumentar a entrada.</AppText>
    <AppButton title={expanded ? 'Ocultar planejamento' : 'Planejar entrada e capacidade futura'} variant="secondary" disabled={busy} accessibilityState={{ expanded }} onPress={() => { invalidatePreview(); setExpanded(!expanded); }} fullWidth />
    {expanded && <>
      <AppText variant="caption" color="muted">Projeção dos próximos ciclos completos, antes da compra. Mantenha a renda líquida mensal, confirme um piso realista para despesas manuais (inclusive novos gastos recorrentes não cadastrados) e a margem. O aluguel e as conciliações da simulação atual não são removidos automaticamente de meses futuros.</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {([3, 6, 12] as const).map(cycles => <AppButton key={cycles} title={`${cycles} ciclos`} disabled={busy} variant={options.cycles === cycles ? 'primary' : 'secondary'} accessibilityState={{ selected: options.cycles === cycles }} onPress={() => update({ cycles })} />)}
      </View>
      <MoneyInput label="Renda líquida mensal constante" valueInCents={options.netIncomeInCents} onChangeValue={netIncomeInCents => update({ netIncomeInCents })} />
      <MoneyInput label="Piso mensal de despesas manuais" valueInCents={options.manualExpenseFloorInCents} onChangeValue={manualExpenseFloorInCents => update({ manualExpenseFloorInCents })} />
      <MoneyInput label="Despesas adicionais mensais" valueInCents={options.additionalExpensesInCents} onChangeValue={additionalExpensesInCents => update({ additionalExpensesInCents })} />
      <MoneyInput label="Margem de segurança mensal" valueInCents={options.safetyMarginInCents} onChangeValue={safetyMarginInCents => update({ safetyMarginInCents })} />
      <AppText variant="caption" color="muted">Faturas e parcelas futuras conhecidas são somadas ao maior valor entre o piso e as despesas manuais previstas. Revise o piso sem duplicar compromissos. Se os mesmos valores estiverem cadastrados também como despesas futuras, a estimativa poderá ser conservadora. Não presume novos gastos em cartão nem aumento de renda após terminar um consignado.</AppText>
      <AppText variant="subtitle">Meta de imóvel (opcional)</AppText>
      <AppText>{goalIndex >= 0 ? goals[goalIndex]!.name : 'Nenhuma meta selecionada'}{goalIndex >= 0 ? ` (${goalIndex + 1}/${goals.length})` : ''}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <AppButton title="Anterior" variant="secondary" disabled={busy || goalIndex < 0} onPress={() => update({ goalId: goals[goalIndex - 1]?.id ?? null })} />
        <AppButton title="Próxima meta" variant="secondary" disabled={busy || goalIndex + 1 >= goals.length} onPress={() => update({ goalId: goals[goalIndex + 1]!.id })} />
        <AppButton title="Sem meta" variant="secondary" disabled={busy || goalIndex < 0} onPress={() => update({ goalId: null })} />
      </View>
      {!goals.length && <AppText variant="caption">Cadastre uma meta do tipo Imóvel no módulo de metas para acompanhar a entrada aqui.</AppText>}
      <AppButton title={confirmed ? 'Premissas revisadas' : 'Confirmo as premissas e despesas da projeção'} variant={confirmed ? 'primary' : 'secondary'} disabled={busy} accessibilityState={{ selected: confirmed }} onPress={() => { invalidatePreview(); setResult(null); setIncludeProjection(false); setConfirmation(confirmed ? null : { source, scenarioKey, revision: rules.revision }); }} fullWidth />
      <AppButton title="Calcular projeção" disabled={!confirmed || busy} onPress={calculate} fullWidth />
      {result && !projection && <AppText color="expense">Dados alterados. Calcule novamente a projeção.</AppText>}
      {projection && <>
        <AppText variant="caption">Pendências manuais até o fim do ciclo atual: {money(projection.priorManual)}. Faturas e dívidas fora da folha até o fim do ciclo atual: {money(projection.priorDirect)}. Devem ser liquidadas separadamente; a projeção pressupõe essa regularização antes do próximo ciclo.</AppText>
        {projection.unscheduledDebts > 0 && <AppText color="expense" variant="caption">{projection.unscheduledDebts} dívida(s) sem cronograma. Revise despesas adicionais.</AppText>}
        {projection.recurrenceLimitReached && <AppText color="expense" variant="caption">Limite de recorrências atingido. Confira os compromissos não projetados.</AppText>}
        {projection.entry && <AppCard emphasis style={{ gap: 8 }}>
          <AppText variant="subtitle">Formação da entrada</AppText>
          <AppText variant="caption" color="muted">Falta para entrada própria e custos</AppText>
          <AppText variant="title" color="primary">{money(projection.entry.remaining)}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <ReportMetric preserveValue label="Saldo declarado na meta" value={money(projection.entry.accumulated)} />
            <ReportMetric preserveValue label="Aporte mensal planejado" value={money(projection.entry.monthly)} />
          </View>
          <AppText>{projection.goalTargetDate ? `Alvo estimado até ${date(projection.goalTargetDate)}.` : `Falta ao final do horizonte: ${money(projection.goalRemaining!)}.`}</AppText>
          <AppText variant="caption">Aportes hipotéticos são limitados à sobra mensal e ao alvo; não movimentam contas nem são adicionados aos recursos informados no simulador.</AppText>
        </AppCard>}
        <AppText variant="caption" color="muted">Poder de compra teórico com taxa, renda bruta, FGTS, subsídio e recursos próprios atuais mantidos constantes. {projection.ltvUnknown ? 'Cota de financiamento não disponível para algum sistema; o teto teórico não considera essa restrição. ' : ''}As regras não são garantidas para datas futuras.</AppText>
        {projection.rows.map(row => <AppCard key={row.start} style={{ gap: 4 }}>
          <AppText variant="subtitle">{date(row.start)} a {date(row.end)}</AppText>
          <AppText variant="caption">Despesas manuais: {money(row.manualExpenses)} · Faturas: {money(row.card)} · Dívidas fora da folha: {money(row.directDebt)}</AppText>
          <AppText variant="caption">Parcelas em folha (informativo): {money(row.payroll)}</AppText>
          <View style={{ flexDirection: 'row' }}><ReportMetric preserveValue label="Capacidade limitada pela renda" value={money(row.cap)} color="primary" /></View>
          <AppText variant="caption">Principal pela parcela — SAC: {money(row.sac.principal)} · Price: {money(row.price.principal)}</AppText>
          <AppText variant="caption">Teto teórico do imóvel — SAC: {money(row.sac.property)} · Price: {money(row.price.property)}</AppText>
          {row.goalBalance !== null && <AppText variant="caption">Aporte: {money(row.contribution!)} · Meta projetada: {money(row.goalBalance)}</AppText>}
        </AppCard>)}
      </>}
    </>}
    {Platform.OS === 'android' && <>
      <AppText variant="subtitle">Exportar simulação habitacional</AppText>
      {projection && <AppButton title={includeProjection ? 'Incluir projeção e meta: sim' : 'Incluir projeção e meta: não'} variant={includeProjection ? 'primary' : 'secondary'} disabled={busy} accessibilityState={{ selected: includeProjection }} onPress={() => { invalidatePreview(); setIncludeProjection(!includeProjection); }} fullWidth />}
      <AppButton title="Revisar PDF da simulação" variant="secondary" disabled={busy} onPress={review} fullWidth />
      {preview && !currentPreview && <AppText color="expense">Dados alterados. Revise novamente o PDF.</AppText>}
      {currentPreview && <AppCard style={{ gap: 5 }}>
        <AppText variant="subtitle">Conteúdo do PDF</AppText>
        {currentPreview.report.tables.map(t => <AppText key={t.id} variant="caption">{t.title} · {t.rows.length} registro(s)</AppText>)}
        <AppText color="expense">O PDF contém valores financeiros, não tem senha e poderá ser mantido pelo destinatário. Não inclui nomes de metas, contas ou lançamentos. Compartilhe somente se desejar.</AppText>
        <AppButton title="Gerar e compartilhar PDF" isLoading={busy} onPress={() => void share()} fullWidth />
        <AppButton title="Cancelar revisão" variant="ghost" disabled={busy} onPress={invalidatePreview} fullWidth />
      </AppCard>}
    </>}
    {!!message && <AppText variant="caption" accessibilityLiveRegion="polite">{message}</AppText>}
  </AppCard>;
}
