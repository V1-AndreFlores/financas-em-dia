import { useRef, useState } from 'react';
import { View } from 'react-native';
import { commitInvoicePaymentAccount, commitInvoicePaymentDate, store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import { DateInput } from './DateInput';
import { AppButton } from './AppButton';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { ChoiceField } from './ChoiceField';
import { AppText } from './AppText';
import { resolvePaymentAccount } from '../../domain/services/accountManagement';
import { DetailDisclosure } from './ModuleMenu';

export function InvoicePaymentAccountField({cardId, dueDate, outstanding}: {cardId:string; dueDate:string; outstanding:number}) {
  const accounts = useAppSelector(s => s.accounts.items);
  const cards = useAppSelector(s => s.creditCards.items);
  const purchases = useAppSelector(s => s.creditCardPurchases.items);
  const payments = useAppSelector(s => s.creditCardPayments.items);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const guard = useRef(false);
  const snapshot = store.getState();
  const plan = cards.find(c => c.id === cardId)?.plannedPayments?.find(p => p.dueDate === dueDate);
  const value = plan?.accountId ?? '';
  const projectedDate = plan?.plannedPaymentDate ?? dueDate;
  const [editingDate, setEditingDate] = useState(false);
  const [date, setDate] = useState('');
  const today = todayIsoDate();
  const available = accounts.filter(a => a.isActive && a.type !== 'benefit' && a.initialBalanceDate <= (projectedDate < today ? today : projectedDate));
  const selected = accounts.find(a => a.id === value);
  const unavailable = !!value && !available.some(a => a.id === value);
  const fallback = resolvePaymentAccount(accounts, projectedDate < today ? today : projectedDate);
  const planned = resolvePaymentAccount(accounts, projectedDate < today ? today : projectedDate, plan?.accountId);
  const plannedName = accounts.find(a => a.id === planned?.accountId)?.name;
  const fallbackName = accounts.find(a => a.id === fallback?.accountId)?.name;
  const options = [{id:'',name:fallbackName ? `Conta principal · ${fallbackName}` : 'Sem conta definida'}, ...available.map(a => ({id:a.id,name:a.name}))];
  if (unavailable) options.push({id:value,name:`${selected?.name ?? 'Conta indisponível'} (revisar)`});
  if (outstanding <= 0 && !value) return null;
  async function change(id:string) {
    if (guard.current || value === id) return;
    if (snapshot.accounts.items !== accounts || snapshot.creditCards.items !== cards ||
      snapshot.creditCardPurchases.items !== purchases || snapshot.creditCardPayments.items !== payments) {
      setError('Os dados mudaram. Revise a fatura e tente novamente.'); return;
    }
    guard.current = true; setBusy(true); setError('');
    try { await commitInvoicePaymentAccount(cardId,dueDate,id || null,snapshot); }
    catch(cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a conta prevista.'); }
    finally {guard.current = false; setBusy(false);}
  }
  async function changeDate(clear = false) {
    if (guard.current) return;
    const parsed = brDateToIso(date);
    if (!clear && !parsed) { setError('Informe uma data válida.'); return; }
    guard.current = true; setBusy(true); setError('');
    try {
      await commitInvoicePaymentDate(cardId, dueDate, clear ? null : parsed!, snapshot);
      setEditingDate(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a data prevista.'); }
    finally { guard.current = false; setBusy(false); }
  }
  return <View style={{gap:4}}>
    {outstanding > 0 && <AppText variant="caption" color="muted">Pagamento previsto: {plannedName ? `${plannedName}${planned?.accountSource === 'primary' ? ' (principal)' : ''}` : 'Conta a definir'}</AppText>}
    {unavailable && <AppText variant="caption" color="expense">A conta informada não está disponível. Revise a previsão.</AppText>}
    <DetailDisclosure title="Alterar conta prevista">
      {busy ? <AppText color="muted" accessibilityLiveRegion="polite">Salvando previsão…</AppText> :
        <ChoiceField label="Conta de pagamento na previsão" value={value} icon="wallet-outline"
          options={outstanding > 0 ? options : [{id:'',name:'Usar conta principal'},{id:value,name:selected?.name ?? 'Conta indisponível'}]} onChange={id => void change(id)} />}
      <AppText variant="caption" color="muted">A conta principal é usada quando não houver uma conta específica. A escolha não registra pagamento.</AppText>
    </DetailDisclosure>
    {outstanding > 0 && (editingDate ? <>
      <DateInput label="Nova data prevista" value={date} onChangeText={setDate} leadingIcon="calendar-outline" />
      <AppText variant="caption" color="muted">Vencimento original: {isoDateToBr(dueDate)}. A alteração não registra pagamento.</AppText>
      <AppButton title="Salvar previsão" disabled={busy} onPress={() => void changeDate()} fullWidth />
      {!!plan?.plannedPaymentDate && <AppButton title="Voltar ao vencimento original" variant="secondary" disabled={busy} onPress={() => void changeDate(true)} fullWidth />}
      <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={() => {setEditingDate(false);setError('');}} fullWidth />
    </> : <>
      {!!plan?.plannedPaymentDate && <AppText variant="caption" color="muted">Pagamento previsto: {isoDateToBr(plan.plannedPaymentDate)}</AppText>}
      <AppButton title={plan?.plannedPaymentDate ? 'Alterar data prevista' : 'Adiar pagamento'} variant="ghost" disabled={busy} onPress={() => {setDate(plan?.plannedPaymentDate ? isoDateToBr(plan.plannedPaymentDate) : '');setEditingDate(true);setError('');}} />
    </>)}
    {!!error && <AppText color="expense" accessibilityRole="alert">{error}</AppText>}
  </View>;
}
