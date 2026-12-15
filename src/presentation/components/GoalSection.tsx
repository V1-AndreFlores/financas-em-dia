import { useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { commitGoal } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { FinancialGoal, GoalContribution, GoalKind } from '../../domain/entities/FinancialGoal';
import { buildGoalProgress, GOAL_LABELS, GOAL_STATUS, type GoalOperation } from '../../domain/services/goalManagement';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { formatCurrency } from '../../shared/utils/currency';
import { createId } from '../../shared/utils/createId';
import { useAppTheme } from '../theme/AppThemeProvider';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { ReportProgress, ReportMetric } from './ReportCharts';
import { DetailDisclosure } from './ModuleMenu';
import { ChoiceField } from './ChoiceField';

type Draft = Omit<FinancialGoal,'contributions'|'deadline'> & { deadlineText: string };
type EventDraft = Omit<GoalContribution,'date'> & { dateText: string; goalId: string };
export function GoalSection() {
  const { theme } = useAppTheme();
  const goals = useAppSelector(s=>s.goals.items), hydrated = useAppSelector(s=>s.app.isHydrated);
  const today = todayIsoDate();
  const rows = useMemo(()=>buildGoalProgress(goals,today),[goals,today]);
  const [draft,setDraft]=useState<Draft|null>(null), [event,setEvent]=useState<EventDraft|null>(null);
  const [history,setHistory]=useState<string|null>(null), [expected,setExpected]=useState<FinancialGoal[]|null>(null);
  const [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
  const [initialAmount,setInitialAmount]=useState(0);
  const [visibleCount,setVisibleCount]=useState(20);
  const busyRef=useRef(false);
  const clearForm=()=>{setDraft(null);setEvent(null);setExpected(null);setInitialAmount(0);};
  const close=()=>{
    const original = draft && expected?.find(g=>g.id===draft.id);
    const dirty = !!draft && (original ? draft.name!==original.name || draft.kind!==original.kind || draft.targetInCents!==original.targetInCents || draft.monthlyInCents!==original.monthlyInCents || draft.deadlineText!==(original.deadline?isoDateToBr(original.deadline):'') : !!draft.name || draft.targetInCents>0 || draft.kind!=='other' || draft.monthlyInCents>0 || !!draft.deadlineText || initialAmount>0) || !!event && (event.amountInCents>0 || event.dateText!==isoDateToBr(today));
    requestDiscard(dirty,()=>{clearForm();setHistory(null);setMessage('');},busyRef.current);
  };
  const run=async(op:GoalOperation,source:FinancialGoal[])=>{
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setMessage('');
    try{await commitGoal(op,source);clearForm();setMessage('Metas atualizadas.');}
    catch(error){setMessage(error instanceof Error?error.message:'Não foi possível gravar a meta.');}
    finally{busyRef.current=false;setBusy(false);}
  };
  const edit=(g?:FinancialGoal)=>{
    if(busyRef.current)return;
    setExpected(goals);setMessage('');setHistory(null);setInitialAmount(0);
    setDraft(g?{id:g.id,name:g.name,kind:g.kind,startDate:g.startDate,deadlineText:g.deadline?isoDateToBr(g.deadline):'',targetInCents:g.targetInCents,monthlyInCents:g.monthlyInCents}:{id:createId('goal'),name:'',kind:'other',startDate:today,deadlineText:'',targetInCents:0,monthlyInCents:0});
  };
  const submit=()=>{
    if(!draft||!expected)return;
    const deadline=draft.deadlineText.trim()?brDateToIso(draft.deadlineText):null;
    if(draft.deadlineText.trim()&&!deadline){setMessage('Informe um prazo válido.');return;}
    const {deadlineText:_text,...fields}=draft;
    const initialContribution: GoalContribution | undefined = !expected.some(g=>g.id===draft.id) && initialAmount>0 ? {id:createId('goal-event'),date:draft.startDate,kind:'deposit',amountInCents:initialAmount} : undefined;
    void run({type:'save',draft:{...fields,name:fields.name.trim(),deadline},initialContribution},expected);
  };
  const submitEvent=()=>{
    if (!event || !expected) return;
    const date=brDateToIso(event.dateText);
    if(!date){setMessage('Informe uma data válida.');return;}
    void run({type:'contribute',id:event.goalId,event:{id:event.id,kind:event.kind,amountInCents:event.amountInCents,date}},expected);
  };
  const selected=rows.find(g=>g.id===history);
  return <View style={{marginBottom:16}}>
    <View style={{gap:10,marginBottom:12}}>
      <AppText variant="caption" color="muted">Acompanhe o dinheiro destinado aos seus objetivos, sem movimentar suas contas.</AppText>
      <AppButton title="Adicionar meta" leadingIcon="add-circle-outline" fullWidth disabled={!hydrated || busy} onPress={()=>edit()} />
          {!rows.length && <AppText color="muted">Nenhuma meta cadastrada.</AppText>}
          {rows.slice(0,visibleCount).map(g=><AppCard key={g.id} style={{ gap: 8 }}>
            <AppText variant="subtitle">{g.name}</AppText>
            <AppText variant="caption" color="muted">{GOAL_LABELS[g.kind]} · {GOAL_STATUS[g.status]}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ReportMetric preserveValue label="Valor guardado" value={formatCurrency(g.accumulated)} color="income" />
              <ReportMetric preserveValue label="Objetivo" value={formatCurrency(g.targetInCents)} />
            </View>
            <ReportProgress label="Progresso" ratio={g.ratio} color={g.status==='completed'?theme.colors.income:theme.colors.primary} />
            <AppText>Restante: {formatCurrency(g.remaining)}</AppText>
            <DetailDisclosure title="Prazo, aportes e estimativas">
            <AppText>Prazo: {g.deadline?isoDateToBr(g.deadline):'Não definido'}</AppText>
            <AppText>Aporte mensal planejado: {formatCurrency(g.monthlyInCents)}</AppText>
            <AppText>Aporte mensal necessário: {g.requiredMonthly===null?'Não calculável':formatCurrency(g.requiredMonthly)}</AppText>
            <AppText>Conclusão estimada: {g.status==='completed'?'Meta atingida':g.projectedDate?isoDateToBr(g.projectedDate):'Não calculável'}</AppText>
            <AppText variant="caption" color="muted">Estimativas sem rendimentos; primeiro aporte futuro em um mês.</AppText>
            </DetailDisclosure>
            <AppButton title="Registrar contribuição" variant="secondary" disabled={busy} onPress={()=>{setExpected(goals);setEvent({id:createId('goal-event'),goalId:g.id,kind:'deposit',dateText:isoDateToBr(today),amountInCents:0});setMessage('');}} />
            <DetailDisclosure title="Histórico e outras ações">
            <AppButton title="Registrar retirada" variant="secondary" disabled={busy||!g.accumulated} onPress={()=>{setExpected(goals);setEvent({id:createId('goal-event'),goalId:g.id,kind:'withdrawal',dateText:isoDateToBr(today),amountInCents:0});setMessage('');}} />
            <AppButton title="Histórico" variant="secondary" disabled={busy} onPress={()=>{setHistory(g.id);setMessage('');}} />
            <AppButton title="Editar meta" variant="ghost" disabled={busy} onPress={()=>edit(g)} />
            <AppButton title="Excluir meta" variant="danger" disabled={busy} onPress={()=>Alert.alert('Excluir meta?', 'A meta e seu histórico serão removidos. Os lançamentos financeiros serão preservados.',[{text:'Cancelar',style:'cancel'},{text:'Excluir',style:'destructive',onPress:()=>void run({type:'delete',id:g.id},goals)}])} />
            </DetailDisclosure>
          </AppCard>)}
      {rows.length>visibleCount && <AppButton title={`Mostrar mais metas (${rows.length-visibleCount} restantes)`} variant="secondary" onPress={()=>setVisibleCount(n=>n+20)} />}
      {!draft && !event && !selected && !!message && <AppText accessibilityLiveRegion="polite">{message}</AppText>}
    </View>
    <FinancialFormSheet visible={!!draft || !!event || !!selected} title={draft ? (goals.some(g => g.id === draft.id) ? 'Editar meta' : 'Nova meta') : event ? (event.kind === 'deposit' ? 'Registrar contribuição' : 'Registrar retirada') : 'Histórico da meta'} onClose={close} busy={busy} bodyKey={draft?.id ?? event?.id ?? selected?.id} footer={draft ? <><AppButton title="Salvar meta" isLoading={busy} disabled={!draft.name.trim()||!draft.targetInCents} onPress={submit} /><AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} /></> : event ? <><AppButton title={event.kind==='deposit'?'Registrar contribuição':'Registrar retirada'} isLoading={busy} disabled={!event.amountInCents} onPress={submitEvent} /><AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} /></> : undefined}>
        {draft ? <>
          <FormTextInput label="Nome da meta" value={draft.name} maxLength={120} editable={!busy} onChangeText={name=>setDraft({...draft,name})} />
          <MoneyInput emphasis label="Quanto deseja guardar?" valueInCents={draft.targetInCents} onChangeValue={targetInCents=>{if(!busyRef.current)setDraft({...draft,targetInCents});}} />
          {!goals.some(g=>g.id===draft.id) && <>
            <MoneyInput label="Já guardou algum valor? (opcional)" valueInCents={initialAmount} onChangeValue={v=>{if(!busyRef.current)setInitialAmount(v);}} />
            <AppText variant="caption" color="muted">Valor já destinado à meta. Não será descontado das contas.</AppText>
          </>}
          <DetailDisclosure title="Mais opções (tipo, prazo e aporte mensal)" initiallyExpanded={draft.kind!=='other'||!!draft.deadlineText||draft.monthlyInCents>0}>
          <ChoiceField label="Tipo de meta (opcional)" value={draft.kind} options={(Object.keys(GOAL_LABELS) as GoalKind[]).map(kind=>({id:kind,name:GOAL_LABELS[kind]}))} onChange={kind=>{if(!busyRef.current)setDraft({...draft,kind:kind as GoalKind});}} />
          <AppText variant="caption">Início: {isoDateToBr(draft.startDate)}</AppText>
          <DateInput label="Prazo (opcional)" value={draft.deadlineText} editable={!busy} onChangeText={deadlineText=>setDraft({...draft,deadlineText})} />
          <MoneyInput label="Aporte mensal planejado (opcional)" valueInCents={draft.monthlyInCents} onChangeValue={monthlyInCents=>{if(!busyRef.current)setDraft({...draft,monthlyInCents});}} />
          </DetailDisclosure>
        </> : event ? <>
          <AppText>{goals.find(g=>g.id===event.goalId)?.name}</AppText>
          <AppText variant="caption" color="muted">Este registro acompanha a meta; não movimenta dinheiro entre contas.</AppText>
          <DateInput label="Data realizada" value={event.dateText} editable={!busy} onChangeText={dateText=>setEvent({...event,dateText})} />
          <MoneyInput emphasis tone={event.kind === 'deposit' ? 'income' : 'expense'} label="Valor" valueInCents={event.amountInCents} onChangeValue={amountInCents=>{if(!busyRef.current)setEvent({...event,amountInCents});}} />
        </> : selected ? <>
          <AppText variant="subtitle">Histórico · {selected.name}</AppText>
          <AppText>Acumulado: {formatCurrency(selected.accumulated)}</AppText>
          {!selected.contributions.length && <AppText color="muted">Nenhuma contribuição registrada.</AppText>}
          {[...selected.contributions].sort((a,b)=>b.date.localeCompare(a.date)).map(e=><AppCard key={e.id}>
            <AppText>{isoDateToBr(e.date)} · {e.kind==='deposit'?'Contribuição':'Retirada'} · {formatCurrency(e.amountInCents)}</AppText>
            <AppButton title="Corrigir (remover registro)" variant="danger" disabled={busy} onPress={()=>Alert.alert('Remover registro?', 'O acumulado será recalculado. Nenhuma movimentação bancária será alterada.',[{text:'Cancelar',style:'cancel'},{text:'Remover',style:'destructive',onPress:()=>void run({type:'removeContribution',id:selected.id,eventId:e.id},goals)}])} />
          </AppCard>)}
          <AppButton title="Voltar às metas" variant="secondary" disabled={busy} onPress={close} />
        </> : null}
        {!!message && <AppText accessibilityLiveRegion="polite">{message}</AppText>}
    </FinancialFormSheet>
  </View>;
}
