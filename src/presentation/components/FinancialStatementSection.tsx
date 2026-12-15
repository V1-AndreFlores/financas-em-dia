import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { store, type RootState } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import { buildFinancialStatement, type FinancialStatement, type StatementSection } from '../../domain/services/financialStatement';
import { formatStatementCell, selectStatementTables, STATEMENT_SECTIONS, type StatementDetail } from '../../domain/services/statementExport';
import { renderStatementPdf } from '../../infrastructure/reports/statementPdf';
import { shareStatementFile } from '../../infrastructure/reports/statementFiles';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { DetailDisclosure } from './ModuleMenu';
import { statementPreset } from '../models/reportPresentation';

// Comparação por referência: evita exportar uma prévia após alteração ou restauração da base.
function dataFrom(s: RootState) {
  return { accounts: s.accounts.items, categories: s.categories.items, transactions: s.transactions.items, creditCards: s.creditCards.items,
    creditCardPurchases: s.creditCardPurchases.items, creditCardPayments: s.creditCardPayments.items, debts: s.debts.items, incomeRecords: s.income.items, budgets: s.budgets.items, goals: s.goals.items };
}
function sameData(a: RootState, b: RootState): boolean {
  const left = dataFrom(a), right = dataFrom(b);
  return a.settings.financialMonthStartDay === b.settings.financialMonthStartDay && a.settings.appLockMode === b.settings.appLockMode &&
    (Object.keys(left) as (keyof typeof left)[]).every(k => left[k] === right[k]);
}
type Preview = { statement: FinancialStatement; sections: StatementSection[]; detail: StatementDetail; source: RootState };
export function FinancialStatementSection({ period }: { period: { start: string; end: string } }) {
  if (Platform.OS !== 'android') return <AppCard style={{ gap: 8 }}>
    <AppText accessibilityRole="header" variant="subtitle">Exportação disponível no Android</AppText>
    <AppText color="muted">A geração e o compartilhamento do PDF são exclusivos da versão Android. A versão Web não gera nem compartilha arquivos de extrato.</AppText>
  </AppCard>;
  return <AndroidStatementSection period={period} />;
}
function AndroidStatementSection({ period }: { period: { start: string; end: string } }) {
  const hydrated = useAppSelector(s => s.app.isHydrated);
  const [visible, setVisible] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [detail, setDetail] = useState<StatementDetail>('summary');
  const [cycles, setCycles] = useState(12);
  const [sections, setSections] = useState<StatementSection[]>(['summary']);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false), pending = useRef(false), revision = useRef(0);
  const close = () => { revision.current++; setPreview(null); setMessage(''); setVisible(false); };
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') close(); });
    return () => { mounted.current = false; revision.current++; subscription.remove(); };
  }, []);
  const review = () => {
    setMessage(''); setPreview(null);
    try {
      const from = brDateToIso(start), to = brDateToIso(end);
      if (!from || !to || from > to) throw new Error('Informe o período corretamente.');
      const source = store.getState();
      if (!source.app.isHydrated || AppState.currentState !== 'active') throw new Error('Exportação indisponível.');
      const statement = buildFinancialStatement(dataFrom(source), { start: from, end: to, asOf: todayIsoDate(), financialMonthStartDay: source.settings.financialMonthStartDay, projectionCycles: cycles });
      selectStatementTables(statement, sections, detail);
      setPreview({ statement, sections: [...sections], detail, source });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível preparar o extrato.'); }
  };
  const share = async () => {
    if (!preview || pending.current || AppState.currentState !== 'active') return;
    const current = revision.current, selected = preview;
    const authorized = () => mounted.current && revision.current === current && AppState.currentState === 'active' && sameData(selected.source, store.getState()) && selected.statement.options.asOf === todayIsoDate();
    pending.current = true; setBusy(true); setMessage('');
    try {
      if (!authorized()) throw new Error('Os dados foram alterados. Revise o extrato novamente.');
      await shareStatementFile(() => renderStatementPdf(selected.statement, selected.sections, selected.detail), authorized);
      if (authorized()) { setPreview(null); setMessage('Seletor de compartilhamento encerrado. O aplicativo não confirma a entrega.'); }
    } catch (error) {
      if (mounted.current && revision.current === current) { setPreview(null); setMessage(error instanceof Error ? error.message : 'Não foi possível exportar o extrato.'); }
    } finally { pending.current = false; if (mounted.current) setBusy(false); }
  };
  const choosePreset = (kind: StatementDetail) => { const preset = statementPreset(kind); setDetail(preset.detail); setSections(preset.sections); setMessage(''); };
  const tables = preview ? selectStatementTables(preview.statement, preview.sections, preview.detail) : [];
  return <View style={{ marginBottom: 16 }}>
    <AppButton title="Extrato financeiro em PDF" leadingIcon="document-text-outline" fullWidth disabled={!hydrated || busy} onPress={() => {
      setStart(isoDateToBr(period.start)); setEnd(isoDateToBr(period.end)); choosePreset('summary'); setCycles(12); setPreview(null); setMessage(''); setVisible(true);
    }} />
    <FinancialFormSheet visible={visible} title={preview ? 'Revisar extrato' : 'Extrato financeiro em PDF'} onClose={close} busy={busy} onRequestClose={close} bodyKey={preview ? 'preview' : 'selection'} footer={!preview && <AppButton title="Revisar extrato" fullWidth disabled={!sections.length || busy} onPress={review} />}>
        {!preview ? <>
          <AppText variant="caption" color="muted">O período filtra o fluxo. A posição financeira é a data de hoje; compromissos em aberto e históricos vinculados podem incluir registros fora do período. Nada é enviado automaticamente.</AppText>
          <DateInput label="Início do período" value={start} onChangeText={setStart} />
          <DateInput label="Fim do período" value={end} onChangeText={setEnd} />
          <AppText variant="subtitle">O que deseja exportar?</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <FilterChip label="Resumo financeiro" selected={detail === 'summary'} onPress={() => choosePreset('summary')} />
            <FilterChip label="Extrato detalhado" selected={detail === 'full'} onPress={() => choosePreset('full')} />
          </View>
          <AppText variant="caption" color="muted">Resumo: totais consolidados. Extrato detalhado: inclui os lançamentos do período e as pendências fora dele. Outras seções só entram se você as selecionar.</AppText>
          <AppText variant="subtitle">Informações selecionadas</AppText>
          <AppText variant="caption">{STATEMENT_SECTIONS.filter(s => sections.includes(s.id)).map(s => s.label).join(' · ') || 'Nenhuma seção selecionada'}</AppText>
          <AppText variant="caption" color="muted">O resumo contém totais consolidados de todos os módulos, mesmo quando o detalhamento correspondente está desmarcado.</AppText>
          <DetailDisclosure title="Personalizar seções do PDF">
          {STATEMENT_SECTIONS.map(s => <FilterChip key={s.id} label={s.label} selected={sections.includes(s.id)} onPress={() => setSections(old => old.includes(s.id) ? old.filter(k => k !== s.id) : [...old, s.id])} />)}
          {sections.includes('planning') && <>
            <AppText variant="subtitle">Horizonte da projeção</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[3, 6, 12].map(n => <FilterChip key={n} label={`${n} ciclos`} selected={cycles === n} onPress={() => setCycles(n)} />)}</View>
          </>}
          </DetailDisclosure>
        </> : <>
          <AppText variant="caption" color="muted">Revisão antes de compartilhar</AppText>
          <AppText>{isoDateToBr(preview.statement.options.start)} a {isoDateToBr(preview.statement.options.end)} · {preview.detail === 'full' ? 'Detalhado' : 'Resumo'}</AppText>
          <AppText variant="caption" color="muted">Posição: {isoDateToBr(preview.statement.options.asOf)}. A prévia exibe as tabelas selecionadas, contagens e indicadores do resumo, não cada lançamento individual.</AppText>
          {tables.map(t => <AppCard key={t.id} style={{ gap: 6 }}>
            <AppText variant="subtitle">{t.title}</AppText>
            <AppText variant="caption" color="muted">{t.scope} · {t.rows.length} registro(s)</AppText>
            {t.section === 'summary' && t.rows.map((row, i) => <AppText key={i} variant="caption">{row.map((cell, j) => formatStatementCell(cell, t.columns[j]!)).join(': ')}</AppText>)}
          </AppCard>)}
          <AppCard style={{ gap: 6 }}><AppText variant="subtitle" color="expense">Atenção à privacidade</AppText><AppText color="expense">O PDF não é criptografado nem anonimizado. Nomes e descrições podem conter dados pessoais. Confira as informações cadastradas antes de exportar. O destinatário poderá manter uma cópia fora do aplicativo.</AppText></AppCard>
          <AppButton title="Gerar e compartilhar PDF" fullWidth isLoading={busy} onPress={() => { void share(); }} />
          <AppButton title="Voltar à seleção" variant="secondary" disabled={busy} fullWidth onPress={() => { setPreview(null); setMessage(''); }} />
        </>}
        {message ? <AppText variant="caption">{message}</AppText> : null}
        <AppButton title="Fechar" variant="ghost" disabled={busy} fullWidth onPress={close} />
    </FinancialFormSheet>
  </View>;
}
