import { useRef, useState } from 'react';
import type { FinancialTransaction } from '../../domain/entities/Transaction';
import { planTransactionTiming } from '../../domain/services/transactionTiming';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FinancialFormSheet } from './FinancialFormSheet';
import { MoneyInput } from './MoneyInput';
import { requestDiscard } from './discardChanges';

export function TransactionTimingSheet({ item, mode, onClose, onSave }: {
  item: FinancialTransaction;
  mode: 'delay' | 'status';
  onClose: () => void;
  onSave: (draft: FinancialTransaction) => Promise<void>;
}) {
  const today = todayIsoDate();
  const delay = mode === 'delay';
  const reopen = !delay && item.status === 'paid';
  const original = item.originalDueDate ?? item.date;
  const initialDate = delay ? item.plannedPaymentDate ? isoDateToBr(item.plannedPaymentDate) : '' : isoDateToBr(today);
  const [date, setDate] = useState(initialDate);
  const [amount, setAmount] = useState(item.amountInCents);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  const close = () => { if (!guard.current) requestDiscard(date !== initialDate || amount !== item.amountInCents, onClose); };
  async function save(clear = false) {
    if (guard.current) return;
    setError('');
    try {
      const parsed = brDateToIso(date);
      if (!reopen && !clear && !parsed) throw new Error('Informe uma data válida.');
      const draft = planTransactionTiming(item, reopen ? { kind: 'reopen' } : delay
        ? { kind: 'delay', date: clear ? null : parsed! } : { kind: 'confirm', date: parsed!, amountInCents: amount }, today);
      guard.current = true; setBusy(true);
      await onSave(draft);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    } finally { guard.current = false; setBusy(false); }
  }
  const title = delay ? 'Adiar pagamento' : reopen ? 'Marcar como pendente' : item.type === 'expense' ? 'Confirmar pagamento' : 'Confirmar recebimento';
  return <FinancialFormSheet visible title={title} busy={busy} onClose={close} footer={<>
      <AppButton title={busy ? 'Salvando...' : delay ? 'Salvar previsão' : title} disabled={busy} onPress={() => void save()} fullWidth />
      {delay && item.plannedPaymentDate && <AppButton title="Voltar ao vencimento original" disabled={busy} variant="secondary" onPress={() => void save(true)} fullWidth />}
      <AppButton title="Cancelar" variant="ghost" disabled={busy} onPress={close} fullWidth />
    </>}>
    <AppText>{item.description}</AppText>
    <AppText color="muted">Vencimento original: {isoDateToBr(original)}</AppText>
    {reopen ? <AppText color="muted">O valor voltará a compor os compromissos pendentes na data prevista ou no vencimento original.</AppText> : <>
      <DateInput label={delay ? 'Nova data prevista' : 'Data efetiva'} value={date} onChangeText={setDate} leadingIcon="calendar-outline" />
      {delay ? <AppText color="muted" variant="caption">Altera a previsão de saldo, mas mantém o vencimento original e não registra pagamento.</AppText> :
      <MoneyInput label={item.estimatedAmount ? 'Confirme o valor realizado' : 'Valor realizado'} valueInCents={amount} onChangeValue={setAmount} />}
    </>}
    {!!error && <AppText color="expense" accessibilityRole="alert">{error}</AppText>}
  </FinancialFormSheet>;
}
