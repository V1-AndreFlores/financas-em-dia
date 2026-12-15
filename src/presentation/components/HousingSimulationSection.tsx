import { useEffect, useState } from 'react';
import { shallowEqual } from 'react-redux';
import { useAppSelector } from '../../application/store/hooks';
import { store } from '../../application/store';
import { housingFinancialSource, sameHousingSource, type HousingFinancialSource } from '../models/housingFinancialSource';
import { HousingPlanningSection } from './HousingPlanningSection';
import { Keyboard, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/AppThemeProvider';
import { designTokens } from '../theme/designTokens';
import { ReportMetric } from './ReportCharts';
import type { MortgageLimitStatus, MortgageSystem } from '../../domain/services/mcmvMortgage';
import { mcmvRulesStatus, type McmvFgtsStatus, type McmvRegion } from '../../domain/services/mcmvRules';
import type { McmvRefreshOutcome } from '../../infrastructure/configuration/mcmvRulesService';
import { loadBundledMcmvRules } from '../../infrastructure/configuration/bundledMcmvRules';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { useHousingRules } from '../hooks/useHousingRules';
import { applyHousingCapacity, updateHousingDraft, calculateHousingComparison, createHousingDraft, getHousingIncomeMatch, housingSchedulePage, visibleHousingComparison, type HousingCalculation, type HousingDraft } from '../models/housingSimulationForm';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppModal } from './AppModal';
import { AppText } from './AppText';
import { HousingCapacitySection } from './HousingCapacitySection';
import { buildHousingCapacityBasis, type HousingCapacityAdjustments, type HousingCapacityBasis, type HousingCapacityEstimate } from '../../domain/services/housingCapacity';
import { FormTextInput } from './FormTextInput';
import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { MoneyInput } from './MoneyInput';
import { ChoiceField } from './ChoiceField';
import { DetailDisclosure } from './ModuleMenu';
import { MoneyValue } from './MoneyValue';
import { HousingPaymentChart } from './HousingPaymentChart';
import { housingCapacityMessage, housingProfileError, housingQuotaReference, housingStepPresentation, type HousingStep } from '../models/housingWizard';

const regions: { value: McmvRegion | null; label: string }[] = [
  { value: null, label: 'Não informada' }, { value: 'north', label: 'Norte' }, { value: 'northeast', label: 'Nordeste' },
  { value: 'centralWest', label: 'Centro-Oeste' }, { value: 'southeast', label: 'Sudeste' }, { value: 'south', label: 'Sul' },
];
const fgtsOptions: { value: McmvFgtsStatus; label: string }[] = [
  { value: 'unknown', label: 'Não sei' }, { value: 'holder', label: 'Cotista' }, { value: 'nonHolder', label: 'Não cotista' },
];
const propertyKinds: { value: HousingDraft['propertyKind']; label: string }[] = [
  { value: 'unknown', label: 'Não definido' }, { value: 'new', label: 'Novo' }, { value: 'used', label: 'Usado' },
];
const limitMessages: Record<MortgageLimitStatus, string> = {
  withinKnownLimit: 'Dentro do limite conhecido', outsideKnownLimit: 'Acima do limite conhecido',
  confirmationRequired: 'Confirmação necessária', unavailable: 'Não disponível nos parâmetros',
};
const refreshMessages: Record<McmvRefreshOutcome, string> = {
  local: 'Parâmetros locais.', updated: 'Nova revisão recebida.', unchanged: 'Revisão conferida na fonte de distribuição.',
  throttled: 'Parâmetros locais; intervalo automático ainda não atingido.', unavailable: 'Consulta indisponível ou resposta inválida. Mantidos os parâmetros locais.',
  rejected: 'Revisão recebida rejeitada. Mantidos os parâmetros locais.', storageUnavailable: 'Armazenamento indisponível. Mantidos os parâmetros disponíveis.',
};
const percent = (bps: number) => `${(bps / 100).toFixed(2).replace('.', ',')}%`;
const bandLabel = (id: number) => id === 4 ? 'Faixa 4 — Classe Média' : `Faixa ${id}`;

type Comparison = ReturnType<typeof calculateHousingComparison>;
type Estimated = Extract<Comparison['sac'], { status: 'estimated' }>;
function Choices<T>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  return <View style={{ gap: 6 }}>
    <AppText variant="caption" color="muted">{label}</AppText>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map(option => <AppButton key={String(option.value)} title={option.label} variant={option.value === value ? 'primary' : 'secondary'} accessibilityState={{ selected: option.value === value }} accessibilityLabel={`${label}: ${option.label}`} onPress={() => onChange(option.value)} />)}
    </View>
  </View>;
}
function Dropdown<T>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  return <ChoiceField label={label} value={String(value)} options={options.map(option => ({ id: String(option.value), name: option.label }))}
    onChange={id => { const selected = options.find(option => String(option.value) === id); if (selected) onChange(selected.value); }} />;
}
function Amount({ label, value }: { label: string; value: number }) {
  return <AppText variant="caption">{label}: {formatCurrency(value)}</AppText>;
}
function Scenario({ result, system }: { result: Estimated; system: MortgageSystem }) {
  const schedule = result.schedule;
  const quotaReference = housingQuotaReference(result.ltvRangeBps);
  const [expanded, setExpanded] = useState(false);
  return <AppCard emphasis style={{ gap: 8 }}>
    <AppText variant="subtitle" color="primary">{system === 'sac' ? 'SAC — parcelas decrescentes' : 'Price — parcelas mais estáveis'}</AppText>
    <AppText color="muted" variant="caption">Primeira prestação estimada (com encargos informados)</AppText>
    <MoneyValue variant="hero" color={result.fitsPaymentCap ? 'default' : 'expense'} value={formatCurrency(schedule.firstPaymentInCents)} />
    <View style={styles.metrics}>
      <ReportMetric preserveValue label="Maior prestação" value={formatCurrency(schedule.peakPaymentInCents)} color={result.fitsPaymentCap ? 'default' : 'expense'} />
      <ReportMetric preserveValue label="Entrada própria + custos iniciais" value={formatCurrency(result.cashRequiredUpfrontInCents)} />
    </View>
    <AppText variant="caption" color={result.fitsPaymentCap ? 'default' : 'expense'}>{result.fitsPaymentCap ? 'Prestação dentro do limite mensal de referência informado.' : 'A maior prestação excede o limite mensal considerado.'}</AppText>
    <AppText variant="caption" color={result.ltvStatus === 'outsideKnownLimit' ? 'expense' : 'muted'}>Cota de financiamento: {limitMessages[result.ltvStatus]}.</AppText>
    {quotaReference && <AppText variant="caption" color="muted">{quotaReference}</AppText>}
    {result.extraFundingNeededInCents !== null && result.extraFundingNeededInCents > 0 && <AppText color="expense" variant="caption">Recursos adicionais estimados: {formatCurrency(result.extraFundingNeededInCents)}</AppText>}
    <AppButton title={expanded ? 'Ocultar custos e limites' : 'Ver custos e limites'} variant="secondary" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} fullWidth />
    {expanded && <>
      <Amount label="Última prestação" value={schedule.lastPaymentInCents} />
      <Amount label="Total das prestações" value={schedule.totalPaymentsInCents} />
      <Amount label="Juros totais" value={schedule.totalInterestInCents} />
      <Amount label="Encargos mensais somados" value={schedule.totalChargesInCents} />
      <Amount label="Desembolso pessoal estimado (inclui FGTS e entrada)" value={result.totalPersonalOutlayInCents} />
      <Amount label="Principal máximo pelo limite mensal" value={result.maxPrincipalByPaymentInCents} />
      {result.maxPrincipalForPropertyInCents !== null && <Amount label="Principal estimado para este imóvel pelos limites conhecidos" value={result.maxPrincipalForPropertyInCents} />}
    </>}
    <AppText variant="caption" color="muted">{schedule.installments.length} prestações calculadas. Não representa proposta bancária.</AppText>
  </AppCard>;
}
function ScheduleAmount({ label, value }: { label: string; value: number }) {
  return <View style={styles.scheduleAmount}>
    <AppText variant="caption" color="muted" style={{ flexShrink: 1 }}>{label}</AppText>
    <AppText variant="caption" style={{ fontVariant: ['tabular-nums'], fontWeight: '600' }}>{formatCurrency(value)}</AppText>
  </View>;
}

function Schedule({ sac, price }: { sac: Estimated; price: Estimated }) {
  const [system, setSystem] = useState<MortgageSystem>('sac');
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const { theme } = useAppTheme();
  const schedule = (system === 'sac' ? sac : price).schedule;
  const current = housingSchedulePage(schedule, page);
  const first = current.page === 0;
  const last = current.page + 1 === current.pageCount;
  return <View style={{ gap: 8 }}>
    <AppButton title={expanded ? 'Ocultar cronograma' : 'Exibir cronograma de amortização'} variant="secondary" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} fullWidth />
    {expanded && <>
      <Choices<MortgageSystem> label="Sistema do cronograma" value={system} options={[{ value: 'sac', label: 'SAC' }, { value: 'price', label: 'Price' }]} onChange={value => { setSystem(value); setPage(0); }} />
      {!current.rows.length ? <AppText color="muted">Não há prestações: valor financiado igual a zero.</AppText> : <AppCard style={{ gap: 8, padding: 12 }}>
        <AppText variant="subtitle" accessibilityRole="header">Parcelas {current.rows[0]!.month}–{current.rows.at(-1)!.month} de {schedule.installments.length}</AppText>
        <AppText variant="caption" color="muted" accessibilityLiveRegion="polite">Página {current.page + 1} de {current.pageCount}</AppText>
        <View style={styles.scheduleActions}>
          <AppButton title="Primeira" accessibilityLabel="Primeira página de prestações" variant="secondary" disabled={first} onPress={() => setPage(0)} style={styles.scheduleAction} />
          <AppButton title="Última" accessibilityLabel="Última página de prestações" variant="secondary" disabled={last} onPress={() => setPage(current.pageCount - 1)} style={styles.scheduleAction} />
        </View>
        <View style={styles.scheduleActions}>
          <AppButton title="Anterior" accessibilityLabel="Página anterior de prestações" variant="secondary" disabled={first} onPress={() => setPage(current.page - 1)} style={styles.scheduleAction} />
          <AppButton title="Próxima" accessibilityLabel="Próxima página de prestações" variant="secondary" disabled={last} onPress={() => setPage(current.page + 1)} style={styles.scheduleAction} />
        </View>
        {current.rows.map(row => <View key={row.month} style={{ gap: 2, paddingTop: 8, paddingBottom: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }}>
          <View style={styles.scheduleAmount}>
            <AppText variant="subtitle">Parcela {row.month}</AppText>
            <AppText variant="subtitle" color="primary" style={{ fontVariant: ['tabular-nums'] }}>{formatCurrency(row.paymentInCents)}</AppText>
          </View>
          <ScheduleAmount label="Amortização" value={row.principalInCents} />
          <ScheduleAmount label="Juros" value={row.interestInCents} />
          <ScheduleAmount label="Encargos" value={row.chargesInCents} />
          <ScheduleAmount label="Saldo devedor" value={row.closingBalanceInCents} />
        </View>)}
        <View style={styles.scheduleActions}>
          <AppButton title="Anterior" accessibilityLabel="Página anterior de prestações (rodapé)" variant="secondary" disabled={first} onPress={() => setPage(current.page - 1)} style={styles.scheduleAction} />
          <AppButton title="Próxima" accessibilityLabel="Próxima página de prestações (rodapé)" variant="secondary" disabled={last} onPress={() => setPage(current.page + 1)} style={styles.scheduleAction} />
        </View>
      </AppCard>}
    </>}
  </View>;
}

function HousingSimulationForm({ step, onStepChange, onClose }: { step: HousingStep; onStepChange: (step: HousingStep) => void; onClose: () => void }) {
  const { theme } = useAppTheme();
  const stepView = housingStepPresentation(step);
  const { view, busy, failed, referenceDate, refresh } = useHousingRules();
  const [draft, setDraft] = useState(() => createHousingDraft(loadBundledMcmvRules().maxTermMonths));
  const [calculated, setCalculated] = useState<HousingCalculation | null>(null);
  const [error, setError] = useState('');
  const [linkError, setLinkError] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  useEffect(() => { setError(''); setLinkError(''); }, [step]);
  const source = useAppSelector(housingFinancialSource, shallowEqual);
  const [capacitySource, setCapacitySource] = useState<(HousingCapacityBasis & { adjustments: HousingCapacityAdjustments; source: HousingFinancialSource }) | null>(null);
  const capacityOutdated = capacitySource !== null && (capacitySource.asOf !== referenceDate || !sameHousingSource(capacitySource.source, source));
  const rules = view?.rules;
  const current = rules ? mcmvRulesStatus(rules, referenceDate) === 'current' : false;
  const match = rules ? getHousingIncomeMatch(rules, draft.grossIncomeInCents, referenceDate) : null;
  const band = match?.status === 'matched' ? match.band : null;
  // Result is never displayed for a different revision, date or edited form.
  const comparison = capacityOutdated ? null : visibleHousingComparison(calculated, rules, referenceDate);
  const sac = comparison?.sac.status === 'estimated' ? comparison.sac : null;
  const price = comparison?.price.status === 'estimated' ? comparison.price : null;
  function update(values: Partial<HousingDraft>) {
    const changedIncome = values.grossIncomeInCents !== undefined;
    if (changedIncome || values.sustainableCapacityKnown !== undefined || values.sustainablePaymentInCents !== undefined) setCapacitySource(null);
    setDraft(previous => updateHousingDraft(previous, values, capacitySource !== null)); setCalculated(null); setError('');
  }
  function applyCapacity(estimate: HousingCapacityEstimate, basis: HousingCapacityBasis, adjustments: HousingCapacityAdjustments) {
    try {
      const latest = housingFinancialSource(store.getState());
      const check = buildHousingCapacityBasis(latest, basis.asOf, latest.startDay, basis.salaryMonth);
      if (!latest.hydrated || !sameHousingSource(source, latest) || JSON.stringify(check) !== JSON.stringify(basis)) throw new Error('Registros alterados. Revise novamente a capacidade.');
      setDraft(previous => applyHousingCapacity(previous, estimate)); setCalculated(null); setError('');
      setCapacitySource({ ...basis, adjustments: { ...adjustments }, source: latest });
    } catch (cause) { setCalculated(null); setError(cause instanceof Error ? cause.message : 'Não foi possível utilizar a capacidade.'); }
  }
  function navigate(next: HousingStep) {
    Keyboard.dismiss(); setError(''); onStepChange(next);
  }
  function nextProfile() {
    const issue = housingProfileError(rules, draft, todayIsoDate(), capacityOutdated);
    if (issue) { setError(issue); return; }
    navigate(2);
  }
  function calculate() {
    setCalculated(null); setError('');
    const date = todayIsoDate();
    const issue = housingProfileError(rules, draft, date, capacityOutdated);
    if (issue || !rules) { setError(issue ?? 'Parâmetros indisponíveis.'); return; }
    if (capacitySource && (capacitySource.asOf !== date || !sameHousingSource(capacitySource.source, housingFinancialSource(store.getState())))) { setError('Atualize a capacidade calculada pelo orçamento ou informe um valor manual.'); return; }
    try {
      const result = calculateHousingComparison(rules, draft, date);
      if (result.sac.status !== 'estimated' || result.price.status !== 'estimated') {
        setError(result.sac.status === 'aboveLimit' ? 'Renda acima do limite de enquadramento.' : result.sac.status === 'rulesUnavailable' ? 'Parâmetros fora da janela de revisão. Atualize para calcular.' : 'Informe a renda familiar bruta.');
        return;
      }
      setCalculated({ comparison: result, revision: rules.revision, date });
      navigate(3);
    } catch (cause) { setAdvanced(true); setError(cause instanceof Error ? cause.message : 'Não foi possível calcular a simulação.'); }
  }
  async function openOfficial(url: string) {
    setLinkError('');
    try { await Linking.openURL(url); }
    catch { setLinkError('Não foi possível abrir o endereço oficial.'); }
  }
  return <>
    <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="title" accessibilityRole="header">Minha casa própria</AppText>
          <AppText variant="caption" color="primary" accessibilityLiveRegion="polite">{stepView.label}</AppText>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar simulador habitacional" onPress={() => { Keyboard.dismiss(); onClose(); }} style={styles.close}>
          <Ionicons name="close-outline" size={26} color={theme.colors.primary} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }} accessible={false}>
        {stepView.segments.map((filled, index) => <View key={index} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: filled ? theme.colors.primary : theme.colors.inputBorder }} />)}
      </View>
    </View>
    <KeyboardAwareScrollView key={step} style={styles.scroll} showsVerticalScrollIndicator contentContainerStyle={{ gap: 12, paddingTop: 12, paddingBottom: 16 }}>
      <AppText variant="caption" color="muted">Simulador independente do Minha Casa, Minha Vida. Sem vínculo com a Caixa Econômica Federal ou o Governo Federal. Estimativas, não aprovação ou oferta de crédito.</AppText>
      <AppCard style={{ gap: 6 }}>
        <AppText variant="caption" color={current ? 'muted' : 'expense'} accessibilityLiveRegion="polite">{current ? `Parâmetros locais · revisão ${rules?.revision}` : 'Parâmetros indisponíveis ou fora da janela de revisão.'}</AppText>
        <AppButton title={rulesExpanded ? 'Ocultar parâmetros' : 'Consultar parâmetros públicos'} variant="secondary" accessibilityState={{ expanded: rulesExpanded }} onPress={() => setRulesExpanded(value => !value)} fullWidth />
        {rulesExpanded && <>
          {rules && <>
            <AppText variant="caption">Revisão {rules.revision} · Revisada em {isoDateToBr(rules.reviewedAt)}</AppText>
            <AppText variant="caption">Vigência cadastrada: {isoDateToBr(rules.validFrom)} · Revisar até {isoDateToBr(rules.reviewBy)}</AppText>
            <AppText variant="caption">Origem: {view?.origin === 'cache' ? 'cache local' : 'configuração embarcada'}</AppText>
            {view?.lastVerifiedAt != null && <AppText variant="caption">Última consulta válida: {new Date(view.lastVerifiedAt).toLocaleString('pt-BR')}</AppText>}
            <AppText variant="caption" color={current ? 'muted' : 'expense'} accessibilityLiveRegion="polite">{current ? 'Dentro da janela de revisão local; confirme as condições oficiais.' : 'Parâmetros fora da janela de revisão local. Simulação vigente indisponível.'}</AppText>
            <AppText variant="caption" color="muted">{refreshMessages[view?.outcome ?? 'local']}</AppText>
          </>}
        </>}
        {busy && <AppText variant="caption" accessibilityLiveRegion="polite">Consultando parâmetros públicos...</AppText>}
        {failed && <AppText variant="caption" color="expense">Falha ao consultar parâmetros. Tente novamente.</AppText>}
        {!rulesExpanded && view && ['unavailable', 'rejected', 'storageUnavailable'].includes(view.outcome) && <AppText variant="caption" color="muted">{refreshMessages[view.outcome]}</AppText>}
        {(rulesExpanded || !current || failed) && <AppButton title="Atualizar parâmetros" variant="secondary" disabled={busy} onPress={() => void refresh(true)} fullWidth />}
        {rulesExpanded && <AppText variant="caption" color="muted">A consulta não envia valores preenchidos ou registros financeiros. O serviço limita atualizações automáticas a uma por 24 horas.</AppText>}
      </AppCard>
      {step === 1 && <>
        <AppText variant="subtitle" accessibilityRole="header">Qual é a renda familiar?</AppText>
        <MoneyInput emphasis tone="income" label="Renda bruta mensal da família (antes dos descontos)" valueInCents={draft.grossIncomeInCents} onChangeValue={value => update({ grossIncomeInCents: value, municipalLimitInCents: 0 })} />
        <AppText variant="caption" color="muted">Informe a renda familiar bruta elegível para o programa.</AppText>
        {band && <AppCard emphasis style={{ gap: 4 }}>
          <AppText variant="caption" color="muted">Enquadramento estimado por renda</AppText>
          <AppText variant="title" color="primary" accessibilityLiveRegion="polite">{bandLabel(band.id)}</AppText>
        </AppCard>}
        {rules && (match === null || match.status === 'incomeUnavailable') && <AppText variant="caption" color="muted">Informe a renda familiar bruta para continuar.</AppText>}
        {match?.status === 'aboveLimit' && <AppText color="expense">Renda acima do limite do programa.</AppText>}
        <Choices label="Quanto pode pagar por mês?" value={draft.sustainableCapacityKnown} options={[{ value: false, label: 'Não informada' }, { value: true, label: 'Informar valor' }]} onChange={sustainableCapacityKnown => update({ sustainableCapacityKnown })} />
        {draft.sustainableCapacityKnown && <MoneyInput emphasis tone="primary" label="Valor mensal disponível para a prestação" valueInCents={draft.sustainablePaymentInCents} onChangeValue={sustainablePaymentInCents => update({ sustainablePaymentInCents })} />}
        <AppText variant="caption" color="muted" accessibilityLiveRegion="polite">{housingCapacityMessage(draft.sustainableCapacityKnown, draft.sustainablePaymentInCents)}</AppText>
        {current && <HousingCapacitySection referenceDate={referenceDate} onApply={applyCapacity} />}
        {capacitySource && <AppText variant="caption" color={capacityOutdated ? 'expense' : 'muted'} accessibilityLiveRegion="polite">{capacityOutdated ? 'Referência alterada. Recalcule a capacidade ou selecione um valor manual.' : `Estimativa copiada do ciclo ${isoDateToBr(capacitySource.start)} a ${isoDateToBr(capacitySource.end)}. Atualize se os registros mudarem. Alterar a renda bruta manualmente remove a capacidade importada.`}</AppText>}
      </>}
      {step === 2 && <>
        <AppText variant="subtitle" accessibilityRole="header">Dados do imóvel e do financiamento</AppText>
        <AppCard style={{ gap: 4 }}>
          <AppText variant="caption" color="muted">Perfil financeiro{band ? ` · ${bandLabel(band.id)}` : ''}</AppText>
          <AppText variant="subtitle">Renda bruta: {formatCurrency(draft.grossIncomeInCents)}</AppText>
        </AppCard>
        {capacityOutdated && <AppText color="expense">A capacidade importada mudou. Volte ao perfil para revisar.</AppText>}
        <MoneyInput emphasis label="Valor do imóvel" valueInCents={draft.propertyValueInCents} onChangeValue={propertyValueInCents => update({ propertyValueInCents })} />
        {band && <AppText variant="caption" color="muted">Teto de referência: {formatCurrency(band.propertyLimit.minInCents)}{band.propertyLimit.kind === 'municipal' ? ` a ${formatCurrency(band.propertyLimit.maxInCents)}, conforme município.` : '.'}</AppText>}
        <MoneyInput compact label="Entrada com recursos próprios (sem FGTS)" valueInCents={draft.cashDownPaymentInCents} onChangeValue={cashDownPaymentInCents => update({ cashDownPaymentInCents })} />
        <MoneyInput compact label="FGTS disponível para a entrada (informado)" valueInCents={draft.fgtsInCents} onChangeValue={fgtsInCents => update({ fgtsInCents })} />
        <FormTextInput label={`Prazo em meses${rules ? ` (até ${rules.maxTermMonths})` : ''}`} accessibilityLabel="Prazo em meses" keyboardType="number-pad" value={draft.termText} maxLength={3} onChangeText={termText => update({ termText })} />
        {!!draft.termText && Number.isInteger(Number(draft.termText)) && Number(draft.termText)>0 && <AppText variant="caption" color="muted">{Math.floor(Number(draft.termText)/12)} ano(s) e {Number(draft.termText)%12} mês(es).</AppText>}
        <Dropdown label="Região do imóvel" options={regions} value={draft.region} onChange={region => update({ region, municipalLimitInCents: 0 })} />
        <Dropdown label="Possui condição de cotista do FGTS?" options={fgtsOptions} value={draft.fgtsStatus} onChange={fgtsStatus => update({ fgtsStatus })} />
        <Dropdown label="Tipo de imóvel" options={propertyKinds} value={draft.propertyKind} onChange={propertyKind => update({ propertyKind })} />
        {(band?.propertyLimit.kind === 'municipal' || draft.municipalLimitInCents > 0) && <>
          {band?.propertyLimit.kind !== 'municipal' && <AppText variant="caption" color="expense">O teto municipal informado anteriormente não se aplica à faixa atual. Zere o valor antes de calcular.</AppText>}
          <MoneyInput label="Teto municipal confirmado (opcional)" valueInCents={draft.municipalLimitInCents} onChangeValue={municipalLimitInCents => update({ municipalLimitInCents })} />
          <AppButton title="Consultar tabela municipal oficial" variant="secondary" onPress={() => { if (rules) void openOfficial(rules.sources.municipalLimits); }} fullWidth />
        </>}
        <AppButton title={advanced ? 'Ocultar opções avançadas' : 'Mais opções: subsídio e custos'} variant="secondary" accessibilityState={{ expanded: advanced }} onPress={() => setAdvanced(value => !value)} fullWidth />
        {advanced ? <>
        <MoneyInput label="Subsídio confirmado ou hipotético" valueInCents={draft.subsidyInCents} onChangeValue={subsidyInCents => update({ subsidyInCents })} />
        <AppText variant="caption" color="muted">Informe zero se não souber o subsídio. O aplicativo não calcula nem concede subsídios automaticamente.</AppText>
        <MoneyInput label="Encargos mensais estimados (seguros e tarifas)" valueInCents={draft.monthlyChargesInCents} onChangeValue={monthlyChargesInCents => update({ monthlyChargesInCents })} />
        <MoneyInput label="Custos iniciais (ITBI, registro e outros)" valueInCents={draft.acquisitionCostsInCents} onChangeValue={acquisitionCostsInCents => update({ acquisitionCostsInCents })} />
        </> : <AppText variant="caption" color="muted">Subsídio: {formatCurrency(draft.subsidyInCents)} · Encargos mensais: {formatCurrency(draft.monthlyChargesInCents)} · Custos iniciais: {formatCurrency(draft.acquisitionCostsInCents)}. Zero quando não informados; a estimativa pode não incluir todos os custos.</AppText>}
      </>}
      {!!error && <AppText color="expense" accessibilityRole="alert">{error}</AppText>}
      {step === 3 && (!sac || !price) && <AppCard style={{ gap: 8 }}>
        <AppText color="expense" accessibilityRole="alert">A simulação não está mais disponível. Revise os dados, a data e os parâmetros antes de calcular novamente.</AppText>
        <AppButton title="Revisar perfil financeiro" onPress={() => navigate(1)} fullWidth />
      </AppCard>}
      {step === 3 && sac && price && <View style={{ gap: 8 }}>
        <AppText variant="subtitle" accessibilityRole="header">Resultado estimado</AppText>
        <AppCard emphasis style={{ gap: 8 }}>
          <AppText variant="caption" color="muted">{bandLabel(sac.bandId)} · Revisão {sac.rulesRevision}</AppText>
          <AppText variant="caption" color="muted">Valor financiado</AppText>
          <MoneyValue variant="hero" value={formatCurrency(sac.schedule.principalInCents)} />
          <View style={styles.metrics}>
            <ReportMetric preserveValue label="Limite de referência sobre renda bruta" value={formatCurrency(sac.incomeReferenceInCents)} />
            <ReportMetric preserveValue label="Limite mensal considerado" value={formatCurrency(sac.paymentCapInCents)} color="primary" />
            <ReportMetric preserveValue label="Taxa nominal anual" value={percent(sac.schedule.annualNominalRateBps)} />
          </View>
          {sac.rateRange.minBps !== sac.rateRange.maxBps && <AppText variant="caption" color="muted">Maior taxa do intervalo {percent(sac.rateRange.minBps)} a {percent(sac.rateRange.maxBps)}.</AppText>}
        </AppCard>
        {!sac.sustainableCapacityKnown && <AppText variant="caption" color="expense">Capacidade familiar não informada: limite baseado apenas na renda bruta, não no orçamento real.</AppText>}
        <AppText variant="caption" color={sac.propertyLimitStatus === 'outsideKnownLimit' ? 'expense' : 'muted'}>Teto do imóvel: {limitMessages[sac.propertyLimitStatus]}.</AppText>
        <AppText variant="caption" color="muted">Cotas ausentes ou não confirmadas não significam financiamento aprovado. Não inclui automaticamente TR, CET, seguros, análise de crédito, restrições de idade ou avaliação do imóvel.</AppText>
        <Scenario result={sac} system="sac" />
        <Scenario result={price} system="price" />
        <DetailDisclosure title="Comparar evolução das prestações"><HousingPaymentChart sac={sac.schedule} price={price.schedule} cap={sac.paymentCapInCents} /></DetailDisclosure>
        {rules && comparison && <HousingPlanningSection rules={rules} input={comparison.input} capacity={capacitySource} />}
        <Schedule key={`${calculated?.revision}-${calculated?.date}-${draft.termText}-${draft.propertyValueInCents}`} sac={sac} price={price} />
      </View>}
      {rules && (step === 3 || rulesExpanded) && <>
        <AppButton title="Regras oficiais do programa" variant="secondary" onPress={() => void openOfficial(rules.sources.financedLine)} fullWidth />
        <AppButton title="Simulador oficial da Caixa" variant="secondary" onPress={() => void openOfficial(rules.sources.officialSimulator)} fullWidth />
      </>}
      {!!linkError && <AppText accessibilityRole="alert" color="expense">{linkError}</AppText>}
      <AppText variant="caption" color="muted">Cálculos locais, sem alterar lançamentos, contas ou metas. Os dados desta simulação manual não são salvos.</AppText>
    </KeyboardAwareScrollView>
    <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
      {step === 1 && <AppButton title="Continuar para o imóvel" disabled={!current || !band || capacityOutdated} onPress={nextProfile} fullWidth />}
      {step === 2 && <AppButton title="Simular financiamento" disabled={!current || !band || capacityOutdated} onPress={calculate} fullWidth />}
      {step > 1 && <AppButton title={step === 3 ? 'Voltar ao imóvel' : 'Voltar ao perfil'} variant="secondary" onPress={() => navigate(step === 3 ? 2 : 1)} style={{ flexGrow: 1 }} />}
      <AppButton title="Fechar" variant="ghost" onPress={() => { Keyboard.dismiss(); onClose(); }} style={{ flexGrow: 1 }} />
    </View>
  </>;
}

export function HousingSimulationSection() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<HousingStep>(1);
  return <AppCard style={{ gap: 8 }}>
    <AppText variant="caption" color="muted">Compare financiamentos imobiliários SAC e Price com parâmetros públicos do Minha Casa, Minha Vida.</AppText>
    <AppButton title="Abrir simulador habitacional" onPress={() => { setStep(1); setVisible(true); }} fullWidth />
    <AppModal visible={visible} presentation="bottom" dismissOnBackdropPress={false} onRequestClose={() => { Keyboard.dismiss(); if (step > 1) setStep(step === 3 ? 2 : 1); else setVisible(false); }} contentStyle={styles.sheet} maxWidth={680}>
      {visible && <HousingSimulationForm step={step} onStepChange={setStep} onClose={() => setVisible(false)} />}
    </AppModal>
  </AppCard>;
}

const styles = StyleSheet.create({
  sheet: { maxHeight: '92%', flexShrink: 1, minHeight: 0, overflow: 'hidden', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  header: { gap: 6, flexShrink: 0, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  close: { width: designTokens.control.minHeight, minHeight: designTokens.control.minHeight, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexShrink: 1, flexGrow: 0, minHeight: 0 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scheduleAmount: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  scheduleActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scheduleAction: { flexGrow: 1, flexBasis: 100 },
});
