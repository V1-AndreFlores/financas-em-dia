import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { commitDebt } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import { DEBT_OFFER_SOURCES, type Debt, type DebtKind, type DebtOfferSource, type DebtPayoffOffer } from '../../domain/entities/Debt';
import { debtPayoffOfferStatus, summarizeDebtPayoffs } from '../../domain/services/debtManagement';
import { debtOutstanding } from '../../domain/services/debtPayments';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { requestDiscard } from './discardChanges';
import { draftChanged } from '../models/dailyExperience';
import { debtDisplay } from '../models/debtPresentation';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { FinancialFormSheet } from './FinancialFormSheet';
import { FinancialItemHeader } from './FinancialItemHeader';
import { SectionTitle } from './SectionTitle';
import { DebtSettlementSection } from './DebtSettlementSection';
import { DebtPaymentsSection } from './DebtPaymentsSection';
import { ChoiceField } from './ChoiceField';
import { AppDialog } from './AppDialog';
import { useAppTheme } from '../theme/AppThemeProvider';

const KIND_LABELS: Record<DebtKind,string> = { personal:'Empréstimo', payroll:'Consignado', financing:'Financiamento', overdue:'Dívida em aberto', agreement:'Acordo / renegociação', other:'Dívida em aberto' };
const SOURCE_LABELS: Record<DebtOfferSource,string> = { serasa:'Serasa', bank:'Banco', direct:'Negociação direta', other:'Outra' };
const COMMON_KINDS: DebtKind[] = ['payroll','personal','other'];
const scheduleKinds: DebtKind[] = ['personal','financing','agreement'];
const percentLabel = (v:number) => v.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';

interface Draft {
  creditor:string; kind:DebtKind; balance:number; due:string; remaining:string; installment:number;
  hasOffer:boolean; offerAmount:number; source:DebtOfferSource|''; validity:string; refreshOffer:boolean;
}
function initialDraft(debt:Debt|null,today:string):Draft {
  return { creditor:debt?.creditor??'',kind:debt?.kind??'other',balance:debt?debtOutstanding(debt,today):0,
    due:debt?.nextDueDate?isoDateToBr(debt.nextDueDate):'',remaining:debt?.remainingInstallments===undefined?'':String(debt.remainingInstallments),installment:debt?.installmentAmountInCents??0,
    hasOffer:!!debt?.payoffOffer,offerAmount:debt?.payoffOffer?.amountInCents??0,source:debt?.payoffOffer?.source??'',validity:debt?.payoffOffer?.validUntil?isoDateToBr(debt.payoffOffer.validUntil):'',refreshOffer:false };
}

export function DebtsSection({ quickEntry = false, onManage, initialDebtId, initialInstallment }: { quickEntry?:boolean;onManage?:()=>void;initialDebtId?:string;initialInstallment?:number } = {}) {
  const debts = useAppSelector(state=>state.debts.items);
  const today = todayIsoDate();
  const { theme }=useAppTheme();
  const { fontScale }=useWindowDimensions();
  const summary=summarizeDebtPayoffs(debts,today);
  const [showHidden,setShowHidden]=useState(false);
  const [paymentDebtId,setPaymentDebtId]=useState('');
  const paymentDebt=debts.find(d=>d.id===paymentDebtId);
  const [focusedDebtId,setFocusedDebtId]=useState(initialDebtId);
  const [expanded,setExpanded]=useState<Record<string,boolean>>(()=>initialDebtId?{[initialDebtId]:true}:{});
  const [visible,setVisible]=useState(false);
  const [formKey,setFormKey]=useState(0);
  const [editing,setEditing]=useState<Debt|null>(null);
  const [draft,setDraft]=useState<Draft>(()=>initialDraft(null,today));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [pendingAction,setPendingAction]=useState<{debt:Debt;type:'archive'|'delete'}|null>(null);
  const [feedback,setFeedback]=useState('');
  const baseline=useRef(draft);
  const expected=useRef(debts);
  const busyRef=useRef(false);
  const linked=(d:Debt)=>!!d.settlement||debts.some(other=>other.settlement?.successorId===d.id);
  const locked=!!editing&&(linked(editing)||!!editing.payments?.length);
  const metadataOnly=!!editing&&linked(editing);
  const update=<K extends keyof Draft>(key:K,value:Draft[K])=>{if(!busyRef.current)setDraft(old=>({...old,[key]:value}));};
  const rows=[...debts].sort((a,b)=>a.creditor.localeCompare(b.creditor,'pt-BR')).map(debt=>({debt,display:debtDisplay(debt,today)}));
  const hidden=rows.filter(({debt,display})=>debt.archived||display.status!=='open');
  const filtered=rows.filter(({debt,display})=>focusedDebtId?debt.id===focusedDebtId:showHidden||(!debt.archived&&display.status==='open'));

  function open(debt:Debt|null) {
    if(busyRef.current)return;
    const next=initialDraft(debt,todayIsoDate());
    expected.current=debts;baseline.current=next;setDraft(next);setEditing(debt);setError('');setFormKey(k=>k+1);setVisible(true);
  }
  useEffect(()=>{if(quickEntry)open(null);},[quickEntry]);
  const close=()=>requestDiscard(draftChanged(Object.values(baseline.current),Object.values(draft)),()=>setVisible(false),busyRef.current);

  function makeOffer(balance:number,date:string):DebtPayoffOffer|undefined {
    if(!draft.hasOffer)return undefined;
    const old=editing?.payoffOffer;
    if(old&&!draft.refreshOffer&&draft.offerAmount===old.amountInCents&&draft.source===(old.source??'')&&draft.validity===(old.validUntil?isoDateToBr(old.validUntil):''))return old;
    const validity=draft.validity.trim()?brDateToIso(draft.validity):undefined;
    if(validity===null)throw new Error('Informe uma validade válida para a proposta.');
    if(!Number.isSafeInteger(draft.offerAmount)||draft.offerAmount<=0||draft.offerAmount>balance)throw new Error('Informe o valor da proposta, até o saldo devedor.');
    return {amountInCents:draft.offerAmount,balanceInCents:balance,recordedOn:date,...(draft.source?{source:draft.source}:{}),...(validity?{validUntil:validity}:{})};
  }
  async function save() {
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setError('');
    try {
      const date=todayIsoDate();
      if(editing&&locked&&draft.balance!==debtOutstanding(editing,date))throw new Error('O saldo mudou. Feche e revise a dívida.');
      const offer=makeOffer(draft.balance,date);
      if(editing&&metadataOnly) {
        await commitDebt({type:'organize',id:editing.id,...(offer!==editing.payoffOffer?{offer:offer??null}:{})},expected.current);
      } else {
        const now=new Date().toISOString();
        const {payments:_payments,settlement:_settlement,payoffOffer:_offer,...previous}=editing??{};
        const kind=locked&&editing?editing.kind:draft.kind;
        const next:Debt={...previous,id:editing?.id??createId('debt'),creditor:draft.creditor.trim(),description:editing?.description??KIND_LABELS[kind],kind,
          reportedBalanceInCents:locked&&editing?editing.reportedBalanceInCents:draft.balance,
          balanceDate:editing?.balanceDate??date,
          isPayrollDeducted:locked&&editing?editing.isPayrollDeducted:kind==='payroll'||(!!editing?.isPayrollDeducted&&kind===editing.kind),isNegativated:editing?.isNegativated??false,priority:editing?.priority??'normal',createdAt:editing?.createdAt??now,updatedAt:now,
          ...(offer?{payoffOffer:offer}:{})};
        // Preserve hidden legacy schedules. Only explicit, visible loan fields may change.
        if(!locked&&scheduleKinds.includes(kind)) {
          const due=draft.due.trim()?brDateToIso(draft.due):undefined;
          if(due===null|| (draft.remaining.trim()&&!/^\d{1,4}$/.test(draft.remaining.trim())))throw new Error('Confira o vencimento e a quantidade de parcelas.');
          const count=draft.remaining.trim()?Number(draft.remaining):undefined;
          delete next.nextDueDate;delete next.remainingInstallments;delete next.installmentAmountInCents;
          if(due)next.nextDueDate=due;if(count!==undefined)next.remainingInstallments=count;if(draft.installment>0)next.installmentAmountInCents=draft.installment;
        }
        await commitDebt({type:'save',draft:next},expected.current);
      }
      setVisible(false);
    } catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível salvar a dívida.');}
    finally{busyRef.current=false;setBusy(false);}
  }
  function ask(debt:Debt,type:'archive'|'delete') {if(busyRef.current)return;expected.current=debts;setPendingAction({debt,type});}
  async function confirmAction() {
    if(!pendingAction||busyRef.current)return;
    busyRef.current=true;setBusy(true);
    try {const {debt,type}=pendingAction;await commitDebt(type==='delete'?{type:'delete',id:debt.id}:{type:'organize',id:debt.id,archived:!debt.archived},expected.current);setPendingAction(null);}
    catch(cause){setPendingAction(null);setFeedback(cause instanceof Error?cause.message:'Não foi possível concluir.');}
    finally{busyRef.current=false;setBusy(false);}
  }
  const selectedKinds=COMMON_KINDS.includes(draft.kind)?COMMON_KINDS:[...COMMON_KINDS,draft.kind];
  const offerSavings=draft.balance-draft.offerAmount;
  return <>
    {quickEntry?<><AppButton title="Adicionar dívida" leadingIcon="add-circle-outline" onPress={()=>open(null)} fullWidth/><AppButton title="Gerenciar dívidas em Finanças" variant="outline" onPress={onManage} fullWidth/>{debts.length>0&&<AppCard style={styles.card}><AppText variant="subtitle">Registrar ou corrigir pagamento</AppText><ChoiceField label="Dívida" value={paymentDebtId} options={[{id:'',name:'Selecione uma dívida'},...debts.map(d=>({id:d.id,name:d.creditor}))]} onChange={setPaymentDebtId}/>{paymentDebt&&<DebtPaymentsSection key={paymentDebt.id} debt={paymentDebt}/>}</AppCard>}</>:<>
      <AppCard emphasis style={styles.card}>
        <AppText color="muted">Total das dívidas (sem cartões)</AppText>
        <AppText variant="hero" color={summary.totalInCents?'expense':'default'}>{formatCurrency(summary.totalInCents)}</AppText>
        <View style={[styles.divider,{backgroundColor:theme.colors.border}]}/>
        <AppText color="muted">Valor estimado para quitar tudo</AppText>
        <AppText variant="title" color="primary">{formatCurrency(summary.estimatedInCents)}</AppText>
        <AppText color="income" variant="subtitle">Economia possível: {formatCurrency(summary.savingsInCents)}</AppText>
        <AppText variant="caption" color="muted">Estimativa pelas propostas cadastradas e saldo das demais dívidas. Confirme com o credor.</AppText>
        {summary.archivedOpenCount>0&&<AppText variant="caption" color="muted">Inclui dívidas arquivadas ainda em aberto.</AppText>}
      </AppCard>
      <SectionTitle title="Minhas dívidas"/>
      <AppButton title="Adicionar dívida" leadingIcon="add-circle-outline" variant="outline" onPress={()=>open(null)} fullWidth/>
      {focusedDebtId&&<AppButton title="Ver todas as dívidas" variant="secondary" onPress={()=>setFocusedDebtId(undefined)} fullWidth/>}
      {!filtered.length&&<AppText color="muted">{debts.length?'Nenhuma dívida em aberto nesta lista.':'Nenhuma dívida cadastrada.'}</AppText>}
      {filtered.map(({debt,display})=>{
        const status=debtPayoffOfferStatus(debt,today);
        const offer=debt.payoffOffer;
        const savings=status==='valid'&&offer?display.balance-offer.amountInCents:0;
        const percent=display.balance>0?savings/display.balance*100:0;
        const payable=display.status==='open'&&display.balance>0;
        const canDelete=!linked(debt)&&!debt.payments?.length;
        return <AppCard key={debt.id} style={styles.card}>
          <FinancialItemHeader name={debt.creditor} kind="debt" active={payable&&!debt.archived} subtitle={KIND_LABELS[debt.kind]} statusLabel={display.status==='paid'?(debt.settlement?.kind==='payoff'?'Quitada':'Saldo zerado'):display.status==='closed'?'Encerrada':debt.archived?'Arquivada':'Ativa'}/>
          <AppText variant="caption" color="muted">Saldo devedor atual</AppText>
          <AppText variant="hero" color={payable?'expense':'default'}>{debt.balanceDate>today?'Não disponível':formatCurrency(display.balance)}</AppText>
          {payable&&(status==='valid'&&offer?<AppCard style={[styles.offer,{borderColor:theme.colors.income}]}>
            <AppText variant="subtitle" color="income">Proposta de quitação</AppText>
            <AppText variant="title" color="income">{formatCurrency(offer.amountInCents)}</AppText>
            <AppText color="income">{percentLabel(percent)} de desconto</AppText>
            <AppText variant="caption">Economia: {formatCurrency(savings)}</AppText>
            <View accessible accessibilityRole="progressbar" accessibilityLabel="Desconto possível" accessibilityValue={{min:0,max:100,now:Math.floor(percent),text:percentLabel(percent)}} style={[styles.track,{backgroundColor:theme.colors.surfaceSecondary,borderColor:theme.colors.border}]}>
              <View style={{height:'100%',width:`${percent}%`,backgroundColor:theme.colors.income}}/>
            </View>
          </AppCard>:<AppText variant="caption" color="muted">{status==='expired'?'Proposta vencida. Atualize para considerar na quitação.':status==='outdated'?'Proposta precisa ser confirmada novamente.':'Nenhuma proposta de quitação informada.'}</AppText>)}
          <View style={styles.actions}>
            {payable&&<AppButton title="Editar" variant="outline" style={[styles.action,{flexBasis:120*Math.max(1,fontScale)}]} onPress={()=>open(debt)} disabled={busy}/>}
            <AppButton title={expanded[debt.id]?'Ocultar detalhes':'Ver detalhes'} variant="secondary" accessibilityState={{expanded:!!expanded[debt.id]}} style={[styles.action,{flexBasis:120*Math.max(1,fontScale)}]} onPress={()=>setExpanded(previous=>({...previous,[debt.id]:!previous[debt.id]}))}/>
          </View>
          {expanded[debt.id]&&<View style={{gap:10}}>
              {debt.description!==KIND_LABELS[debt.kind]&&debt.description!==debt.creditor&&<AppText variant="caption" color="muted">{debt.description}</AppText>}
              {debt.isPayrollDeducted?<AppText variant="caption" color="muted">Descontado em folha.</AppText>:display.next?<><AppText>Próxima parcela: {formatCurrency(display.next.outstandingInCents)}</AppText><AppText variant="caption">Vencimento: {isoDateToBr(display.next.dueDate)}</AppText></>:payable&&!display.hasSchedule&&<>
                {debt.installmentAmountInCents!==undefined&&<AppText>Parcela informada: {formatCurrency(debt.installmentAmountInCents)}</AppText>}
                {debt.nextDueDate&&<AppText variant="caption">Vencimento informado: {isoDateToBr(debt.nextDueDate)}</AppText>}
                {debt.remainingInstallments!==undefined&&<AppText variant="caption">Parcelas restantes: {debt.remainingInstallments}</AppText>}
                {(debt.installmentAmountInCents!==undefined||debt.nextDueDate||debt.remainingInstallments!==undefined)&&<AppText variant="caption" color="muted">Previsão mensal ainda não configurada.</AppText>}
              </>}
              {offer&&<><AppText variant="caption">Origem da proposta: {offer.source?SOURCE_LABELS[offer.source]:'Não informada'}</AppText><AppText variant="caption">Validade: {offer.validUntil?isoDateToBr(offer.validUntil):'Não informada'}</AppText>{status!=='valid'&&<AppText variant="caption">Última proposta informada: {formatCurrency(offer.amountInCents)}</AppText>}</>}
              {debt.payments?.some(p=>p.principalReductionInCents===0)&&payable&&<AppText variant="caption" color="muted">Confira o saldo devedor com o credor: há pagamentos sem abatimento informado.</AppText>}
              <DebtSettlementSection debt={debt} simplified/>
              {focusedDebtId===debt.id&&initialInstallment!==undefined&&<DebtPaymentsSection debt={debt} initialInstallment={initialInstallment}/>}
              <AppButton title={debt.archived?'Reexibir dívida':'Arquivar dívida'} variant="secondary" onPress={()=>ask(debt,'archive')} disabled={busy} fullWidth/>
              <AppButton title="Excluir dívida" variant="danger" onPress={()=>ask(debt,'delete')} disabled={busy||!canDelete} fullWidth/>
              {!canDelete&&<AppText variant="caption" color="muted">O histórico desta dívida impede a exclusão.</AppText>}
          </View>}
        </AppCard>;
      })}
      {!!hidden.length&&!focusedDebtId&&<AppButton title={showHidden?'Ocultar dívidas quitadas e arquivadas':'Mostrar dívidas quitadas e arquivadas'} variant="ghost" onPress={()=>setShowHidden(v=>!v)} accessibilityState={{expanded:showHidden}} fullWidth/>}
    </>}
    <FinancialFormSheet visible={visible} title={editing?'Editar dívida':'Nova dívida'} fillHeight inlineActions onClose={close} busy={busy} bodyKey={String(formKey)} footer={<>
      {!!error&&<AppText accessibilityRole="alert" color="expense">{error}</AppText>}
      <AppButton title="Salvar dívida" onPress={()=>void save()} isLoading={busy} fullWidth/><AppButton title="Cancelar" variant="ghost" onPress={close} disabled={busy} fullWidth/>
    </>}>
      <FormTextInput label="Nome ou credor" placeholder="Ex.: Banco" value={draft.creditor} onChangeText={v=>update('creditor',v)} maxLength={100} editable={!busy&&!metadataOnly}/>
      <AppText variant="caption" color="muted">Tipo de dívida</AppText>
      {locked?<AppText variant="subtitle">{KIND_LABELS[draft.kind]}</AppText>:<View style={styles.chips}>{selectedKinds.map(kind=><FilterChip key={kind} label={KIND_LABELS[kind]} selected={draft.kind===kind} onPress={()=>update('kind',kind)}/>)}</View>}
      {locked?<><AppText variant="caption" color="muted">Saldo devedor atual</AppText><AppText variant="title" color="expense">{formatCurrency(draft.balance)}</AppText><AppText variant="caption" color="muted">Saldo e parcelas protegidos pelo histórico. Corrija pagamentos ou operações quando necessário.</AppText></>:<MoneyInput label="Saldo devedor atual" emphasis tone="expense" valueInCents={draft.balance} onChangeValue={v=>update('balance',v)}/>}
      {draft.kind==='payroll'&&<AppText variant="caption" color="muted">Descontado diretamente na folha de pagamento.</AppText>}
      {!locked&&scheduleKinds.includes(draft.kind)&&<><MoneyInput label="Valor da parcela mensal (opcional)" valueInCents={draft.installment} onChangeValue={v=>update('installment',v)}/><DateInput label="Próximo vencimento (opcional)" value={draft.due} onChangeText={v=>update('due',v)} editable={!busy}/><FormTextInput label="Parcelas restantes (opcional)" value={draft.remaining} onChangeText={v=>update('remaining',v)} keyboardType="number-pad" maxLength={4} editable={!busy}/><AppText variant="caption" color="muted">Informe os três campos para prever as parcelas.</AppText></>}
      <View style={[styles.divider,{backgroundColor:theme.colors.border}]}/>
      <FilterChip label="Possuo uma proposta de quitação" selected={draft.hasOffer} onPress={()=>update('hasOffer',!draft.hasOffer)}/>
      {draft.hasOffer&&<>
        <MoneyInput label="Valor da proposta" valueInCents={draft.offerAmount} onChangeValue={v=>update('offerAmount',v)}/>
        <ChoiceField label="Origem da proposta (opcional)" value={draft.source} options={[{id:'',name:'Não informada'},...DEBT_OFFER_SOURCES.map(id=>({id,name:SOURCE_LABELS[id]}))]} onChange={id=>update('source',id as DebtOfferSource|'')}/>
        <DateInput label="Válida até (opcional)" value={draft.validity} onChangeText={v=>update('validity',v)} editable={!busy}/>
        {editing?.payoffOffer&&<FilterChip label="Confirmar proposta novamente" selected={draft.refreshOffer} onPress={()=>update('refreshOffer',!draft.refreshOffer)}/>}
        {draft.balance>0&&draft.offerAmount>0&&offerSavings>=0&&<AppCard style={styles.offer}><AppText color="income" variant="caption">Economia possível</AppText><AppText variant="title" color="income">{formatCurrency(offerSavings)}</AppText><AppText color="income">{percentLabel(offerSavings/draft.balance*100)} de desconto</AppText></AppCard>}
      </>}
    </FinancialFormSheet>
    <AppDialog visible={!!pendingAction} title={pendingAction?.type==='delete'?'Excluir dívida?':pendingAction?.debt.archived?'Reexibir dívida?':'Arquivar dívida?'} message={pendingAction?.type==='delete'?'Exclui somente o cadastro sem histórico. Não representa quitação.':'O arquivamento altera apenas a lista, sem retirar valores ou parcelas dos compromissos financeiros.'} onRequestClose={()=>{if(!busyRef.current)setPendingAction(null);}} actions={[{title:'Confirmar',variant:pendingAction?.type==='delete'?'danger':'primary',disabled:busy,onPress:()=>void confirmAction()},{title:'Cancelar',variant:'ghost',disabled:busy,onPress:()=>setPendingAction(null)}]}/>
    <AppDialog visible={!!feedback} title="Não foi possível concluir" message={feedback} onRequestClose={()=>setFeedback('')} actions={[{title:'Continuar',onPress:()=>setFeedback('')}]}/>
  </>;
}
const styles=StyleSheet.create({actions:{flexDirection:'row',flexWrap:'wrap',gap:8},action:{flexGrow:1,flexShrink:1,minWidth:0},card:{gap:10,marginVertical:8},chips:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:12},divider:{height:1,marginVertical:4},offer:{gap:6},track:{height:12,borderRadius:6,borderWidth:1,overflow:'hidden'}});
