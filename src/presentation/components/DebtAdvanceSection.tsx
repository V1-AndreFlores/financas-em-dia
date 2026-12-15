import { useRef, useState } from 'react';
import { View } from 'react-native';
import { commitDebt, store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { Debt, DebtPayment } from '../../domain/entities/Debt';
import { debtInstallments, debtOutstanding } from '../../domain/services/debtPayments';
import { planDebtOperation, type DebtOperation } from '../../domain/services/debtManagement';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { ChoiceField } from './ChoiceField';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { MoneyInput } from './MoneyInput';

export function DebtAdvanceSection({ debt }: { debt: Debt }) {
  const accounts = useAppSelector(s => s.accounts.items);
  const [visible, setVisible] = useState(false);
  const [date, setDate] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [page, setPage] = useState(0);
  const [amount, setAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [reduction, setReduction] = useState(0);
  const [mode, setMode] = useState<DebtPayment['mode'] | null>(null);
  const [accountId, setAccountId] = useState('');
  const [operation, setOperation] = useState<Extract<DebtOperation, { type: 'advance' }> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const expected = useRef(store.getState());
  const today = todayIsoDate();
  const iso = brDateToIso(date);
  const available = iso ? debtInstallments(debt, iso).filter(p => p.dueDate > iso && p.outstandingInCents > 0) : [];
  const nominal = available.filter(p => selected.includes(p.number)).reduce((sum, p) => sum + p.outstandingInCents, 0);
  const pageCount = Math.max(1, Math.ceil(available.length / 6));
  const currentPage = Math.min(page, pageCount - 1);

  function open() {
    if (busyRef.current) return;
    expected.current = store.getState();
    setDate(isoDateToBr(todayIsoDate())); setSelected([]); setPage(0); setAmount(0); setDiscount(0); setReduction(0);
    setMode(null); setAccountId(''); setOperation(null); setError(''); setVisible(true);
  }
  function select(numbers: number[]) {
    setSelected(numbers); setDiscount(0); setReduction(0);
    setAmount(available.filter(p => numbers.includes(p.number)).reduce((sum, p) => sum + p.outstandingInCents, 0));
  }
  function review() {
    try {
      if (!iso || !mode) throw new Error('Informe data e forma de registro.');
      const op: Extract<DebtOperation, { type: 'advance' }> = { type: 'advance', id: debt.id, draft: {
        id: createId('debt-advance'), installments: selected, paymentDate: iso, amountInCents: amount, discountInCents: discount,
        principalReductionInCents: reduction, mode, ...(mode === 'bank' ? { accountId } : {}), createdAt: new Date().toISOString(),
      } };
      planDebtOperation(expected.current.debts.items, op, todayIsoDate(), expected.current.accounts.items);
      setOperation(op); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Antecipação inválida.'); }
  }
  async function confirm() {
    if (!operation || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try { await commitDebt(operation, expected.current.debts.items, expected.current.accounts.items); setVisible(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  if (debt.settlement || !debtInstallments(debt, today).some(p => p.dueDate > today && p.outstandingInCents > 0)) return null;
  return <View style={{ gap: 8 }}>
    <AppButton title="Antecipar parcelas futuras" variant="outline" leadingIcon="calendar-outline" onPress={open} fullWidth />
    <FinancialFormSheet visible={visible} title={operation ? 'Confirmar antecipação' : 'Antecipar parcelas'} onClose={() => { if (!busyRef.current) setVisible(false); }} busy={busy} bodyKey={operation ? 'review' : 'form'}>
      {operation ? <>
        <AppText>{operation.draft.installments.length} parcela(s) · {isoDateToBr(operation.draft.paymentDate)}</AppText>
        <AppText>Pago: {formatCurrency(operation.draft.amountInCents)} · Desconto: {formatCurrency(operation.draft.discountInCents)}</AppText>
        <AppText>Redução do saldo: {formatCurrency(operation.draft.principalReductionInCents)}. {operation.draft.mode === 'bank' ? `Saída bancária em ${accounts.find(a => a.id === operation.draft.accountId)?.name ?? 'conta selecionada'}.` : 'Sem nova saída de caixa.'}</AppText>
        <AppText color="muted">Valores rateados proporcionalmente, com ajuste em centavos. Correções individuais no histórico de pagamentos. Não realiza operação bancária.</AppText>
        <AppButton title="Confirmar" isLoading={busy} onPress={() => void confirm()} fullWidth />
        <AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => setOperation(null)} fullWidth />
      </> : <>
        <AppText color="muted">Registre somente antecipações realizadas e confirmadas pelo credor. Para quitar toda a dívida, use a operação contratual.</AppText>
        <DateInput label="Data da antecipação" value={date} onChangeText={value => { setDate(value); setSelected([]); setAmount(0); setDiscount(0); setReduction(0); setPage(0); }} />
        <AppCard emphasis style={{ gap: 4 }}>
          <AppText variant="caption" color="muted">Saldo nominal da seleção · {selected.length} parcela(s)</AppText>
          <AppText variant="hero">{formatCurrency(nominal)}</AppText>
        </AppCard>
        {!available.length && <AppText color="muted">Nenhuma parcela futura em aberto para a data informada.</AppText>}
        <AppButton title="Selecionar todas futuras" variant="secondary" onPress={() => select(available.map(p => p.number))} disabled={!available.length} />
        <AppButton title="Limpar seleção" variant="ghost" onPress={() => select([])} disabled={!selected.length} />
        {available.slice(currentPage * 6, currentPage * 6 + 6).map(p => <FilterChip key={p.number} label={`Parcela ${p.number} · ${isoDateToBr(p.dueDate)} · ${formatCurrency(p.outstandingInCents)}`} selected={selected.includes(p.number)} onPress={() => select(selected.includes(p.number) ? selected.filter(n => n !== p.number) : [...selected, p.number])} />)}
        {pageCount > 1 && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppButton title="Anterior" variant="ghost" disabled={currentPage === 0} onPress={() => setPage(currentPage - 1)} />
          <AppText variant="caption">{currentPage + 1}/{pageCount}</AppText>
          <AppButton title="Próxima" variant="ghost" disabled={currentPage >= pageCount - 1} onPress={() => setPage(currentPage + 1)} />
        </View>}
        <MoneyInput label="Desconto confirmado sobre parcelas" tone="income" valueInCents={discount} onChangeValue={value => { setDiscount(value); setAmount(Math.max(0, nominal - value)); }} />
        <MoneyInput label="Valor pago" emphasis tone="expense" valueInCents={amount} onChangeValue={setAmount} />
        <AppText variant="caption" color="muted">Para várias parcelas, o valor pago mais desconto deve cobrir todo o saldo selecionado. Para antecipar parte do valor, selecione uma parcela.</AppText>
        <MoneyInput label="Redução do saldo conforme credor" valueInCents={reduction} onChangeValue={setReduction} />
        <AppText variant="caption" color="muted">Saldo devedor: {formatCurrency(debtOutstanding(debt))}. Desconto de juros futuros não significa redução do principal pelo mesmo valor.</AppText>
        {selected.length > 0 && amount > 0 && Number.isSafeInteger(amount + discount) && amount + discount <= nominal && reduction <= debtOutstanding(debt) && <>
          <AppText variant="subtitle">Prévia sem gravação</AppText>
          <AppText>Saldo nominal da seleção após operação: {formatCurrency(nominal - amount - discount)}</AppText>
          <AppText>Saldo devedor após redução informada: {formatCurrency(debtOutstanding(debt) - reduction)}</AppText>
        </>}
        <AppText variant="subtitle">Forma de registro</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <FilterChip label="Nova saída bancária" selected={mode === 'bank'} onPress={() => setMode('bank')} />
          <FilterChip label="Já contabilizado / folha" selected={mode === 'recordOnly'} onPress={() => setMode('recordOnly')} />
        </View>
        {mode === 'bank' && <ChoiceField label="Conta utilizada" value={accountId} options={accounts.filter(a => a.isActive && a.type !== 'benefit')} onChange={setAccountId} icon="wallet-outline" />}
        <AppButton title="Revisar antecipação" onPress={review} disabled={!selected.length} fullWidth />
        <AppButton title="Cancelar" variant="ghost" onPress={() => setVisible(false)} fullWidth />
      </>}
      {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
    </FinancialFormSheet>
  </View>;
}
