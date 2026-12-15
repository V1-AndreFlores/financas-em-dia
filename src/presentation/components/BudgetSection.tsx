import { hierarchicalChoices, categoryPath } from '../../domain/services/categoryHierarchy';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { commitBudget, store, type RootState } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { Budget } from '../../domain/entities/Budget';
import { BUDGET_STATUS, budgetCycleEnd, buildBudgetProgress, type BudgetOperation } from '../../domain/services/budgetManagement';
import { addMonthsToIso, brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { MoneyInput } from './MoneyInput';
import { useAppTheme } from '../theme/AppThemeProvider';
import { DetailDisclosure } from './ModuleMenu';
import { ReportProgress } from './ReportCharts';
import { EmptyState } from './EmptyState';
import { ChoiceField } from './ChoiceField';
import { budgetRemainingLabel } from '../models/reportPresentation';

type Source = Pick<RootState, 'budgets' | 'categories'>;
export function BudgetSection({ cycleStart }: { cycleStart: string }) {
  const { theme } = useAppTheme();
  const budgets = useAppSelector(s => s.budgets.items);
  const categories = useAppSelector(s => s.categories.items);
  const accounts = useAppSelector(s => s.accounts.items);
  const transactions = useAppSelector(s => s.transactions.items);
  const cards = useAppSelector(s => s.creditCards.items);
  const payments = useAppSelector(s => s.creditCardPayments.items);
  const debts = useAppSelector(s => s.debts.items);
  const incomeRecords = useAppSelector(s => s.income.items);
  const hydrated = useAppSelector(s => s.app.isHydrated);
  const [otherStart, setOtherStart] = useState<{ main: string; date: string } | null>(null);
  const [start, setStart] = useState('');
  const [draft, setDraft] = useState<Budget | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [message, setMessage] = useState('');
  const [visibleCount,setVisibleCount] = useState(20);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const today = todayIsoDate();
  const selected = otherStart?.main === cycleStart ? otherStart.date : cycleStart;
  useEffect(() => { setOtherStart(null); setStart(''); }, [cycleStart]);
  const selectedEnd = budgetCycleEnd(selected);
  useEffect(() => { setVisibleCount(20); }, [selected]);
  const progress = useMemo(() => {
    try { return { rows: buildBudgetProgress({ accounts, categories, transactions, creditCards: cards, creditCardPayments: payments, debts, incomeRecords }, budgets.filter(b => b.cycleStart === selected), today), error: '' }; }
    catch (error) { return { rows: [], error: error instanceof Error ? error.message : 'Não foi possível calcular o orçamento.' }; }
  }, [accounts, categories, transactions, cards, payments, debts, incomeRecords, budgets, selected, today]);
  const occupied = useMemo(() => new Set(budgets.filter(b => b.cycleStart <= selectedEnd && budgetCycleEnd(b.cycleStart) >= selected).map(b=>b.categoryId)), [budgets,selected,selectedEnd]);
  const eligible = categories.filter(c => c.type !== 'income' && c.isActive && !occupied.has(c.id));
  const next = selected ? addMonthsToIso(selected, 1) : '';
  const copyable = budgets.filter(b => b.cycleStart === selected && categories.some(c => c.id === b.categoryId && c.isActive) && !budgets.some(n => n.cycleStart === next && n.categoryId === b.categoryId));
  const starts = [...new Set(budgets.map(b => b.cycleStart))].sort().reverse();
  const close = () => {
    const original = draft && source?.budgets.items.find(b=>b.id===draft.id);
    const dirty = !!draft && (original ? draft.categoryId!==original.categoryId || draft.cycleStart!==original.cycleStart || draft.limitInCents!==original.limitInCents : draft.limitInCents>0 || !!draft.categoryId && eligible.length!==1);
    requestDiscard(dirty,()=>{setDraft(null);setSource(null);setMessage('');},busyRef.current);
  };
  const run = async (op: BudgetOperation, expected: Source) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMessage('');
    try { await commitBudget(op, expected.budgets.items, expected.categories.items); setDraft(null); setSource(null); setMessage('Orçamentos atualizados.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível gravar o orçamento.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const create = () => {
    if (!hydrated || !selected || !eligible.length || busyRef.current) return;
    try { budgetCycleEnd(selected); setSource(store.getState()); setDraft({ id: createId('budget'), categoryId: eligible.length === 1 ? eligible[0]!.id : '', cycleStart: selected, limitInCents: 0 }); setMessage(''); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Ciclo inválido.'); }
  };
  const existing = !!draft && budgets.some(b => b.id === draft.id);
  const changePeriod = () => {
    try {
      const date = brDateToIso(start);
      if (!date) throw new Error('Informe uma data válida.');
      budgetCycleEnd(date);
      setOtherStart({ main: cycleStart, date }); setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Período inválido.'); }
  };
  return <View style={{ marginBottom: 16, gap: 10 }}>
    <AppText variant="caption" color="muted">Limites de gastos · {isoDateToBr(selected)} a {isoDateToBr(selectedEnd)}</AppText>
    <AppText variant="caption" color="muted">Gastos bancários registrados. Faturas e parcelas ainda não lançadas no caixa ficam fora dos limites.</AppText>
    <AppButton title="Adicionar orçamento" leadingIcon="add-circle-outline" fullWidth disabled={!hydrated || busy || !eligible.length} onPress={create} />
    {!!progress.error && <AppText color="expense">{progress.error}</AppText>}
    {!progress.error && !progress.rows.length && <AppCard><EmptyState title="Nenhum orçamento neste período" description="Defina quanto deseja gastar em uma categoria." /></AppCard>}
    {progress.rows.slice(0,visibleCount).map(b => <AppCard key={b.id} style={{ gap: 8 }}>
      <AppText variant="subtitle">{b.categoryName}</AppText>
      <AppText variant="caption" color="muted">Gasto: {formatCurrency(b.paid)} · Limite: {formatCurrency(b.limitInCents)}</AppText>
      <ReportProgress label="Gasto do limite" ratio={b.ratio} color={b.ratio > 1 ? theme.colors.expense : theme.colors.primary} />
      <AppText color={b.remaining < 0 ? 'expense' : 'muted'}>{budgetRemainingLabel(b.remaining)}</AppText>
      <AppText variant="caption" color={b.status !== 'within' ? 'expense' : 'muted'}>{BUDGET_STATUS[b.status]}</AppText>
      <DetailDisclosure title="Previsões e outras ações">
        <ReportProgress label="Incluindo despesas previstas" ratio={b.projectedRatio} color={b.projectedRatio > 1 ? theme.colors.expense : theme.colors.secondary} />
        <AppText variant="caption">A pagar: {formatCurrency(b.pending)}</AppText>
        <AppText variant="caption" color={b.projectedRemaining < 0 ? 'expense' : 'muted'}>Após previsões: {budgetRemainingLabel(b.projectedRemaining)}</AppText>
        <AppButton title="Excluir orçamento" variant="danger" disabled={!hydrated || busy} onPress={() => { const expected = store.getState(); Alert.alert('Excluir orçamento?', 'Somente o limite será removido; seus lançamentos serão preservados.', [{text:'Cancelar',style:'cancel'}, {text:'Excluir',style:'destructive',onPress:()=>void run({type:'delete',id:b.id},expected)}]); }} />
      </DetailDisclosure>
      <AppButton title="Editar limite" variant="secondary" disabled={!hydrated || busy} onPress={() => { setSource(store.getState()); setDraft({ id: b.id, categoryId: b.categoryId, cycleStart: b.cycleStart, limitInCents: b.limitInCents }); setMessage(''); }} />
    </AppCard>)}
    {progress.rows.length>visibleCount && <AppButton title={`Mostrar mais orçamentos (${progress.rows.length-visibleCount} restantes)`} variant="secondary" onPress={()=>setVisibleCount(n=>n+20)} />}
    <AppButton title="Copiar limites para próximo período" variant="secondary" disabled={!hydrated || busy || !copyable.length} onPress={() => { const expected = store.getState(); Alert.alert('Copiar orçamentos?', `Copiar ${copyable.length} limite(s) para ${isoDateToBr(next)} sem substituir os existentes?`, [{text:'Cancelar',style:'cancel'}, {text:'Copiar',onPress:()=>void run({type:'copy',from:selected,ids:copyable.map(()=>createId('budget'))},expected)}]); }} />
    <AppText variant="caption" color="muted">A cópia é opcional e não substitui limites já cadastrados.</AppText>
    <DetailDisclosure title="Consultar outros períodos de orçamento">
      <DateInput label="Data inicial (dia 1 a 28)" value={start} onChangeText={setStart} />
      <AppButton title="Consultar período" variant="secondary" disabled={busy} onPress={changePeriod} />
      {starts.slice(0, 12).map(d => <FilterChip key={d} label={isoDateToBr(d)} selected={selected === d} onPress={() => { if (!busyRef.current) { setOtherStart({main:cycleStart,date:d}); setStart(isoDateToBr(d)); setMessage(''); } }} />)}
    </DetailDisclosure>
    {selected !== cycleStart && <AppButton title="Voltar ao período do aplicativo" variant="secondary" onPress={() => { setOtherStart(null); setStart(''); setMessage(''); }} />}
    <DetailDisclosure title="Como os gastos são calculados"><AppText variant="caption" color="muted">Despesas bancárias cadastradas; benefícios, transferências e compras de cartão não entram separadamente. Pagamentos de faturas e dívidas entram em Outros. Compromissos ainda não lançados no caixa ficam fora. O limite da categoria principal inclui as subcategorias; não some os limites detalhados ao limite do grupo.</AppText></DetailDisclosure>
    {!draft && !!message && <AppText accessibilityLiveRegion="polite">{message}</AppText>}
    <FinancialFormSheet visible={!!draft} title={existing ? 'Editar orçamento' : 'Novo orçamento'} onClose={close} busy={busy} bodyKey={draft?.id} footer={draft && <><AppButton title="Salvar orçamento" isLoading={busy} disabled={!source || !draft.categoryId || draft.limitInCents <= 0} onPress={() => { if (source) void run({type:'save',draft},source); }} /><AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} /></>}>
      {draft && <>
        <AppText>{isoDateToBr(draft.cycleStart)} a {isoDateToBr(budgetCycleEnd(draft.cycleStart))}</AppText>
        {existing ? <AppText>{categoryPath(categories,draft.categoryId)}</AppText> : <ChoiceField label="Categoria" value={draft.categoryId} hierarchical options={hierarchicalChoices(categories,eligible)} onChange={categoryId => { if (!busyRef.current) setDraft({...draft,categoryId}); }} />}
        <MoneyInput emphasis tone="expense" label="Quanto deseja gastar no período?" valueInCents={draft.limitInCents} onChangeValue={limitInCents => { if (!busyRef.current) setDraft({...draft,limitInCents}); }} />
        {!!message && <AppText accessibilityLiveRegion="polite" color="expense">{message}</AppText>}
      </>}
    </FinancialFormSheet>
  </View>;
}
