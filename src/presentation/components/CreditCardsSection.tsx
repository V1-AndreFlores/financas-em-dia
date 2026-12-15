import { useMemo, useRef, useState } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { commitCreditCard, deleteCreditCard } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { CreditCard, CardControlMode } from '../../domain/entities/CreditCard';
import { cardControlMode } from '../../domain/services/creditCardManagement';
import { createId } from '../../shared/utils/createId';
import { todayIsoDate } from '../../shared/utils/date';
import { CardLimitBar } from './CardLimitBar';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { FinancialItemHeader } from './FinancialItemHeader';
import { AppDialog } from './AppDialog';
import { MoneyValue } from './MoneyValue';
import { SectionTitle } from './SectionTitle';
import { formatCurrency } from '../../shared/utils/currency';
import { summarizeCardAvailability } from '../models/accountCardPresentation';
import { EntryOptions } from './EntryOptions';

export function CreditCardsSection({initialCardId}: {initialCardId?:string} = {}) {
  const cards = useAppSelector(state => state.creditCards.items);
  const purchases = useAppSelector(state => state.creditCardPurchases.items);
  const payments = useAppSelector(state => state.creditCardPayments.items);
  const [showInactive, setShowInactive] = useState(() => !!initialCardId && cards.some(c => c.id === initialCardId && !c.isActive));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<{ card:CreditCard; operation:'toggle'|'delete'; expected:CreditCard[] } | null>(null);
  const [actionError, setActionError] = useState('');
  const {fontScale} = useWindowDimensions();
  const today = todayIsoDate();
  const availability = useMemo(() => summarizeCardAvailability(cards, purchases, payments, today), [cards,purchases,payments,today]);
  const listed = cards.filter(c => c.isActive || showInactive);
  const hasLinks = (id:string) => purchases.some(p => p.cardId === id) || payments.some(p => p.cardId === id);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<CreditCard | null>(null);
  const [name, setName] = useState('');
  const [limit, setLimit] = useState(0);
  const [closing, setClosing] = useState('');
  const [due, setDue] = useState('');
  const [mode, setMode] = useState<CardControlMode>('invoice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expected = useRef(cards);
  const busyRef = useRef(false);
  const cycleLocked = Boolean(editing && purchases.some(p => p.cardId === editing.id && !p.consolidatedInvoice));

  const dirty = name !== (editing?.name ?? '') || limit !== (editing?.limitInCents ?? 0) || closing !== (editing ? String(editing.closingDay) : '') || due !== (editing ? String(editing.dueDay) : '') || mode !== (editing ? cardControlMode(editing) : 'invoice');
  const close = () => requestDiscard(dirty,()=>setVisible(false),busyRef.current);
  function open(item: CreditCard | null) {
    if (busyRef.current) return;
    expected.current = cards;
    setEditing(item); setName(item?.name ?? ''); setLimit(item?.limitInCents ?? 0);
    setClosing(item ? String(item.closingDay) : ''); setDue(item ? String(item.dueDay) : '');
    setMode(item ? cardControlMode(item) : 'invoice');
    setError(''); setVisible(true);
  }
  async function save() {
    if (busyRef.current) return;
    if (!/^\d{1,2}$/.test(closing) || !/^\d{1,2}$/.test(due)) { setError('Informe os dias de fechamento e vencimento (1 a 31).'); return; }
    busyRef.current = true; setBusy(true); setError('');
    const now = new Date().toISOString();
    try {
      const id = editing?.id ?? createId('card');
      await commitCreditCard({ id, name: name.trim(), limitInCents: limit, closingDay: Number(closing), dueDay: Number(due), isActive: editing?.isActive ?? true,
        controlMode: mode, createdAt: editing?.createdAt ?? now, updatedAt: now,
        ...(editing?.reportedUsage ? {reportedUsage: editing.reportedUsage} : {}) }, expected.current);
      setVisible(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o cartão.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  function requestAction(card: CreditCard, operation:'toggle'|'delete') {
    if (busyRef.current) return;
    setActionError(''); setPending({card,operation,expected:cards});
  }
  async function confirmAction() {
    if (!pending || busyRef.current) return;
    busyRef.current = true; setBusy(true); setActionError('');
    try {
      if (pending.operation === 'delete') await deleteCreditCard(pending.card.id, pending.expected);
      else await commitCreditCard({...pending.card, isActive:!pending.card.isActive, updatedAt:new Date().toISOString()}, pending.expected);
      setPending(null);
    } catch (cause) { setPending(null); setActionError(cause instanceof Error ? cause.message : 'Não foi possível alterar o cartão.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <>
    <AppCard emphasis style={styles.summary}>
      <AppText color="muted">Limite disponível dos cartões</AppText>
      <MoneyValue variant="hero" value={formatCurrency(availability)} />
      <AppText variant="caption" color="muted">Somente cartões ativos.</AppText>
    </AppCard>
    <SectionTitle title="Meus cartões" />
    <View style={styles.list}>
      <AppButton title="Adicionar cartão" leadingIcon="add-circle-outline" variant="outline" onPress={() => open(null)} disabled={busy} fullWidth />
      {initialCardId && !cards.some(c=>c.id===initialCardId) && <AppText color="muted">O cartão solicitado não está mais disponível.</AppText>}
      {!listed.length && <AppText color="muted">Nenhum cartão {showInactive?'cadastrado':'ativo'}.</AppText>}
      {listed.map(card => <AppCard key={card.id} style={styles.card}>
        <FinancialItemHeader name={card.name} active={card.isActive} kind="card" subtitle={cardControlMode(card) === 'invoice' ? 'Controle por fatura' : 'Controle por compra'} />
        <CardLimitBar card={card} purchases={purchases} payments={payments} today={today} />
        <View style={styles.days}>
          <AppCard style={styles.day}><AppText variant="caption" color="muted">Fechamento</AppText><AppText variant="subtitle">Dia {card.closingDay}</AppText></AppCard>
          <AppCard style={styles.day}><AppText variant="caption" color="muted">Vencimento</AppText><AppText variant="subtitle">Dia {card.dueDay}</AppText></AppCard>
        </View>
        <View style={styles.days}>
          <AppButton title="Editar" variant="outline" style={[styles.action,{flexBasis:120*Math.max(1,fontScale)}]} disabled={busy} onPress={() => open(card)} />
          <AppButton title={expanded[card.id]?'Ocultar detalhes':'Ver detalhes'} variant="secondary" accessibilityState={{expanded:!!expanded[card.id]}} style={[styles.action,{flexBasis:120*Math.max(1,fontScale)}]} onPress={()=>setExpanded(previous=>({...previous,[card.id]:!previous[card.id]}))} />
        </View>
        {expanded[card.id] && <View style={styles.details}>
          <AppText variant="caption" color="muted">Gerenciar cartão</AppText>
          <AppButton title={card.isActive?'Desativar cartão':'Reativar cartão'} variant="secondary" disabled={busy} onPress={()=>requestAction(card,'toggle')} fullWidth />
          <AppButton title="Excluir cartão" variant="danger" disabled={busy || hasLinks(card.id)} onPress={()=>requestAction(card,'delete')} fullWidth />
          {hasLinks(card.id) && <AppText variant="caption" color="muted">Este cartão possui histórico e não pode ser excluído.</AppText>}
        </View>}
      </AppCard>)}
      {cards.some(c=>!c.isActive) && <AppButton title={showInactive?'Ocultar cartões inativos':'Mostrar cartões inativos'} variant="ghost" onPress={()=>setShowInactive(v=>!v)} accessibilityState={{expanded:showInactive}} fullWidth />}
    </View>
    <FinancialFormSheet visible={visible} title={editing ? 'Editar cartão' : 'Novo cartão'} onClose={close} busy={busy} bodyKey={`${visible}-${editing?.id ?? 'new'}`}
      footer={<><AppButton title="Salvar cartão" onPress={() => void save()} isLoading={busy} fullWidth />
        <AppButton title="Cancelar" variant="ghost" onPress={close} disabled={busy} fullWidth /></>}>
        <FormTextInput label="Nome" value={name} onChangeText={setName} maxLength={60} editable={!busy} placeholder="Ex.: Cartão principal" />
        <MoneyInput label="Limite total" valueInCents={limit} onChangeValue={setLimit} />
        <View style={styles.days}>
          <View style={styles.day}><FormTextInput label="Dia do fechamento" value={closing} onChangeText={setClosing} keyboardType="number-pad" maxLength={2} editable={!busy && !cycleLocked} /></View>
          <View style={styles.day}><FormTextInput label="Dia do vencimento" value={due} onChangeText={setDue} keyboardType="number-pad" maxLength={2} editable={!busy && !cycleLocked} /></View>
        </View>
        {cycleLocked && <AppText variant="caption" color="muted">Dias preservados porque há compras detalhadas vinculadas. Faturas consolidadas guardam suas próprias datas.</AppText>}
        <EntryOptions label="Como controlar este cartão?" value={mode} onChange={setMode} options={[{id:'invoice',label:'Por fatura'},{id:'purchase',label:'Por compra'}]}/>
        <AppText color="muted" variant="caption">{mode === 'invoice' ? 'Informe apenas o total mensal, sem cadastrar cada compra.' : 'As compras e parcelas formam a fatura automaticamente.'}</AppText>
        {editing && cardControlMode(editing) !== mode && <AppText color="muted" variant="caption">A mudança vale para novos registros. O histórico permanece. Não é possível somar compras e um total consolidado no mesmo mês.</AppText>}
      {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
    </FinancialFormSheet>
    <AppDialog visible={pending !== null} title={pending?.operation === 'delete' ? 'Excluir cartão?' : pending?.card.isActive ? 'Desativar cartão?' : 'Reativar cartão?'}
      message={pending?.operation === 'delete' ? `Excluir somente o cadastro de “${pending.card.name}”? Esta ação não pode ser desfeita.` : pending?.card.isActive ? 'O cartão ficará indisponível para novas compras e faturas. Os compromissos e o histórico serão preservados.' : 'O cartão voltará a ficar disponível para novos registros.'}
      onRequestClose={()=>{if(!busyRef.current)setPending(null);}} actions={[
        {title:pending?.operation==='delete'?'Excluir cartão':'Confirmar',variant:pending?.operation==='delete'?'danger':'primary',disabled:busy,onPress:()=>void confirmAction()},
        {title:'Cancelar',variant:'ghost',disabled:busy,onPress:()=>setPending(null)}]} />
    <AppDialog visible={!!actionError} title="Não foi possível alterar o cartão" message={actionError} onRequestClose={()=>setActionError('')} actions={[{title:'Entendi',onPress:()=>setActionError('')}]} />
  </>;
}
const styles = StyleSheet.create({summary:{marginBottom:12},list:{gap:12,marginBottom:12},card:{gap:12},days:{flexDirection:'row',flexWrap:'wrap',gap:8},day:{flexGrow:1,flexBasis:132,minWidth:0},action:{flexGrow:1,flexShrink:1,minWidth:0},details:{gap:8}});
