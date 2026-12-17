import { useEffect, useRef, useState } from 'react';
import { commitCardPayment, store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import { calculateCardInvoices, type CardInvoice } from '../../domain/services/creditCardPurchases';
import { planCardPayment, type CardPaymentOperation } from '../../domain/services/creditCardPayments';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { requestDiscard } from './discardChanges';
import { draftChanged } from '../models/dailyExperience';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { ChoiceField } from './ChoiceField';
import { DetailDisclosure } from './ModuleMenu';
import { resolvePaymentAccount } from '../../domain/services/accountManagement';
import { resolveChoiceId } from '../models/transactionList';
import { MoneyInput } from './MoneyInput';

export function CreditCardInvoicePayments({ invoice, quickEntry = false }: { invoice: CardInvoice & { outstandingInCents: number }; quickEntry?: boolean }) {
  const accounts = useAppSelector(state => state.accounts.items);
  const payments = useAppSelector(state => state.creditCardPayments.items);
  const available = accounts.filter(a => a.isActive && a.type !== 'benefit');
  const history = payments.filter(p => p.cardId === invoice.cardId && p.dueDate === invoice.dueDate)
    .sort((a,b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt));
  const [visible, setVisible] = useState(false);
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [operation, setOperation] = useState<CardPaymentOperation | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const expected = useRef(store.getState());

  const baseline=useRef<readonly unknown[]>([]);
  const close = () => requestDiscard(draftChanged(baseline.current,[amount,date,accountId]),()=>setVisible(false),busyRef.current);
  function open(op: CardPaymentOperation | null) {
    if (busyRef.current) return;
    expected.current = store.getState();
    const today = todayIsoDate();
    const explicitId = expected.current.creditCards.items.find(c=>c.id===invoice.cardId)?.plannedPayments?.find(p=>p.dueDate===invoice.dueDate)?.accountId;
    const eligible = available.filter(a=>a.initialBalanceDate <= today);
    const suggested = resolvePaymentAccount(accounts,today,explicitId)?.accountId ?? resolveChoiceId('',eligible);
    baseline.current=[invoice.outstandingInCents,isoDateToBr(today),suggested];
    setError(''); setOperation(op); setAmount(invoice.outstandingInCents);
    setDate(isoDateToBr(today)); setAccountId(suggested); setVisible(true);
  }
  function review() {
    if (invoice.estimatedAmount) {setError('Confirme o valor total da fatura antes de registrar o pagamento.'); return;}
    const paymentDate = brDateToIso(date);
    if (!paymentDate) { setError('Informe uma data válida.'); return; }
    const op: CardPaymentOperation = { type: 'pay', payment: { id: createId('payment'), cardId: invoice.cardId,
      dueDate: invoice.dueDate, accountId, amountInCents: amount, paymentDate, createdAt: new Date().toISOString() } };
    const state = expected.current;
    try {
      planCardPayment(state.creditCardPayments.items, state.accounts.items,
        calculateCardInvoices(state.creditCards.items, state.creditCardPurchases.items), op, todayIsoDate());
      setError(''); setOperation(op);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Pagamento inválido.'); }
  }
  async function confirm() {
    if (!operation || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try { await commitCardPayment(operation, expected.current); setVisible(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const payable = !invoice.estimatedAmount && invoice.closingDate <= todayIsoDate() && invoice.outstandingInCents > 0;
  useEffect(() => { if (quickEntry && payable && available.length) open(null); }, [quickEntry]);
  const pendingReversal = operation?.type === 'reverse' ? history.find(p => p.id === operation.id) : undefined;
  return <>
    {invoice.estimatedAmount && <AppText variant="caption" color="muted">Confirme o total da fatura antes de registrar o pagamento.</AppText>}
    {payable && <AppButton title="Pagar fatura" leadingIcon="checkmark-circle-outline" disabled={!available.length} onPress={() => open(null)} fullWidth />}
    {payable && !available.length && <AppText color="muted">Cadastre ou reative uma conta não benefício para registrar o pagamento.</AppText>}
    {invoice.closingDate > todayIsoDate() && <AppText variant="caption" color="muted">Pagamento disponível após o fechamento.</AppText>}
    {!quickEntry && history.length > 0 && <DetailDisclosure title={`Histórico de pagamentos (${history.length})`}>
    {history.map(p => <AppCard key={p.id} style={{ gap: 8 }}>
      <AppText variant="subtitle" color="income">{formatCurrency(p.amountInCents)}</AppText>
      <AppText variant="caption">{isoDateToBr(p.paymentDate)}</AppText>
      <AppText variant="caption" color="muted">{accounts.find(a => a.id === p.accountId)?.name}</AppText>
      <AppButton title="Corrigir (estornar registro)" variant="ghost" onPress={() => open({ type: 'reverse', id: p.id })} />
    </AppCard>)}
    </DetailDisclosure>}
    <FinancialFormSheet visible={visible} title={operation?.type === 'reverse' ? 'Confirmar correção' : operation ? 'Confirmar pagamento' : 'Registrar pagamento'} onClose={close} busy={busy} bodyKey={operation ? 'review' : 'form'} footer={operation ? <>
      <AppButton title="Confirmar" variant={operation.type === 'reverse' ? 'danger' : 'primary'} isLoading={busy} onPress={() => void confirm()} fullWidth />
      <AppButton title={operation.type === 'reverse' ? 'Cancelar' : 'Voltar'} variant="ghost" disabled={busy} onPress={() => operation.type === 'reverse' ? close() : setOperation(null)} fullWidth />
    </> : <>
      <AppButton title="Revisar pagamento" onPress={review} fullWidth />
      <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} fullWidth />
    </>}>
        {operation ? <>
          <AppText>{operation.type === 'reverse' ? `O registro de ${formatCurrency(pendingReversal?.amountInCents ?? 0)} será removido. O saldo da conta e o limite serão recalculados. Não realiza estorno bancário.` :
            `${formatCurrency(operation.payment.amountInCents)} · ${isoDateToBr(operation.payment.paymentDate)} · ${accounts.find(a => a.id === operation.payment.accountId)?.name}. O valor será descontado da conta e da fatura. Não realiza pagamento bancário.`}</AppText>
        </> : <>
          <AppText color="muted">Registre somente pagamentos já realizados e confirme a conta realmente utilizada. Não duplique um pagamento lançado anteriormente como despesa.</AppText>
          <AppCard emphasis style={{ gap: 4 }}>
            <AppText variant="caption" color="muted">Saldo devedor</AppText>
            <AppText variant="hero" color="expense">{formatCurrency(invoice.outstandingInCents)}</AppText>
          </AppCard>
          <MoneyInput label="Valor pago" valueInCents={amount} onChangeValue={setAmount} />
          <AppButton title="Usar saldo total da fatura" variant="ghost" onPress={() => setAmount(invoice.outstandingInCents)} />
          <DateInput label="Data do pagamento" value={date} onChangeText={setDate} />
          <ChoiceField label="Conta utilizada" value={accountId} options={available} onChange={setAccountId} />
        </>}
        {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
      </FinancialFormSheet>
  </>;
}
