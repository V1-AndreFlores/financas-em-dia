import { useRef, useState } from 'react';
import type { Account } from '../../domain/entities/Account';
import type { FinancialTransaction, TransactionStatus } from '../../domain/entities/Transaction';
import { planTransfer, type TransferOperation } from '../../domain/services/transferManagement';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { formatCurrency } from '../../shared/utils/currency';
import { FinancialFormSheet } from './FinancialFormSheet';
import { draftChanged } from '../models/dailyExperience';
import { suggestedEntryStatus } from '../models/transactionList';
import { AppText } from './AppText';
import { requestDiscard } from './discardChanges';
import { AppButton } from './AppButton';
import { EntryOptions } from './EntryOptions';
import { FormTextInput } from './FormTextInput';
import { DateInput } from './DateInput';
import { MoneyInput } from './MoneyInput';
import { ChoiceField } from './ChoiceField';
import { DetailDisclosure } from './ModuleMenu';

export interface TransferSession { items: FinancialTransaction[]; accounts: Account[]; transferId?: string }

export function TransferFormModal({ session, onClose, onCommit }: {
  session: TransferSession; onClose: () => void; onCommit: (operation: TransferOperation) => Promise<void>;
}) {
  const existing = session.transferId ? session.items.filter(item => item.transferId === session.transferId) : [];
  const outgoing = existing.find(item => item.type === 'expense');
  const incoming = existing.find(item => item.type === 'income');
  const eligible = session.accounts.filter(account => account.isActive && account.type !== 'benefit');
  const [sourceId, setSource] = useState(outgoing?.accountId ?? eligible[0]?.id ?? '');
  const [destinationId, setDestination] = useState(incoming?.accountId ?? eligible[1]?.id ?? '');
  const [amount, setAmount] = useState(outgoing?.amountInCents ?? 0);
  const [date, setDate] = useState(isoDateToBr(outgoing?.date ?? todayIsoDate()));
  const [status, setStatus] = useState<TransactionStatus>(outgoing?.status ?? 'paid');
  const [description, setDescription] = useState(outgoing?.description ?? 'Transferência');
  const [notes, setNotes] = useState(outgoing?.notes ?? '');
  const baseline = useRef([sourceId,destinationId,amount,date,status,description,notes]);
  const dirty = draftChanged(baseline.current,[sourceId,destinationId,amount,date,status,description,notes]);
  const changeDate = (value:string) => {setDate(value);const parsed=brDateToIso(value);if(parsed)setStatus(current=>suggestedEntryStatus(current,parsed,todayIsoDate()));};
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [review, setReview] = useState<{ operation: TransferOperation; message: string } | null>(null);
  const name = (id: string) => session.accounts.find(account => account.id === id)?.name ?? 'Conta indisponível';
  const prepare = (deleting = false) => {
    try {
      const operation: TransferOperation = deleting && session.transferId
        ? { kind: 'delete', transferId: session.transferId }
        : { kind: 'save', transferId: session.transferId, draft: { sourceId, destinationId, amountInCents: amount,
          date: brDateToIso(date) ?? '', status, description, notes } };
      planTransfer(session.items, session.accounts, operation);
      setError('');
      setReview({ operation, message: operation.kind === 'delete'
        ? `Excluir definitivamente a transferência de ${formatCurrency(outgoing?.amountInCents ?? 0)} de ${name(outgoing?.accountId ?? '')} para ${name(incoming?.accountId ?? '')}? As duas movimentações serão removidas e os saldos recalculados.`
        : `${formatCurrency(amount)} de ${name(sourceId)} para ${name(destinationId)}, em ${date}, ${status === 'paid' ? 'realizada' : 'pendente'}. As duas contas serão atualizadas juntas, sem registrar receita ou despesa.` });
    } catch (err) { setError(err instanceof Error ? err.message : 'Transferência inválida.'); }
  };
  const confirm = async () => {
    if (!review || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try { await onCommit(review.operation); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar a transferência.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const close = () => requestDiscard(dirty,onClose,busyRef.current);
  return <FinancialFormSheet visible title={session.transferId ? 'Editar transferência' : 'Nova transferência'} onClose={close} busy={busy} footer={review ? <>
    <AppButton title="Confirmar" variant={review.operation.kind === 'delete' ? 'danger' : 'primary'} isLoading={busy} onPress={() => void confirm()} fullWidth />
    <AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => { setReview(null); setError(''); }} fullWidth />
  </> : <>
    <AppButton title="Revisar transferência" onPress={() => prepare()} fullWidth />
    <AppButton title="Cancelar" variant="ghost" onPress={close} fullWidth />
  </>}>
      {review ? <>
        <AppText>{review.message}</AppText>
      </> : <>
        <AppText color="muted">Movimentação interna entre contas ativas. Não altera o total de receitas e despesas.</AppText>
        <ChoiceField compact icon="wallet-outline" label="Conta de origem" value={sourceId} options={eligible} onChange={setSource} />
        <ChoiceField compact icon="wallet-outline" label="Conta de destino" value={destinationId} options={eligible} onChange={setDestination} />
        <MoneyInput emphasis compact label="Valor" valueInCents={amount} onChangeValue={setAmount} />
        <DateInput leadingIcon="calendar-outline" compact label="Data da transferência" value={date} onChangeText={changeDate} />
        <DetailDisclosure title="Mais opções">
          <FormTextInput label="Descrição" value={description} onChangeText={setDescription} maxLength={100} />
          <FormTextInput label="Observação (opcional)" value={notes} onChangeText={setNotes} maxLength={250} />
        </DetailDisclosure>
        <EntryOptions label="Situação" value={status} onChange={next=>setStatus(suggestedEntryStatus(next,brDateToIso(date) ?? todayIsoDate(),todayIsoDate()))} options={[
          { id: 'paid', label: 'Realizada', icon: 'checkmark-circle-outline', tone: 'income' },
          { id: 'pending', label: 'Pendente', icon: 'time-outline' },
        ]} />
        {session.transferId && <AppButton title="Excluir transferência" variant="danger" onPress={() => prepare(true)} fullWidth />}
      </>}
      {!!error && <AppText color="expense" accessibilityLiveRegion="polite">{error}</AppText>}
  </FinancialFormSheet>;
}
