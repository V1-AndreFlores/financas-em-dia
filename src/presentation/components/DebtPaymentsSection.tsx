import { useRef, useState } from 'react';
import { View } from 'react-native';
import { commitDebt, store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { Debt } from '../../domain/entities/Debt';
import { planDebtOperation, type DebtOperation } from '../../domain/services/debtManagement';
import { debtHasSchedule, debtInstallments, debtOutstanding } from '../../domain/services/debtPayments';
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
import { FilterChip } from './FilterChip';
import { MoneyInput } from './MoneyInput';
import { ChoiceField } from './ChoiceField';
import { DetailDisclosure } from './ModuleMenu';

export function DebtPaymentsSection({ debt, initialInstallment }: { debt: Debt; initialInstallment?:number }) {
  const accounts = useAppSelector(state => state.accounts.items);
  const available = accounts.filter(a => a.isActive && a.type !== 'benefit');
  const today = todayIsoDate();
  const installments = debtInstallments(debt, today);
  const pending = installments.filter(p => p.outstandingInCents > 0);
  const scheduled = !debt.settlement && debtHasSchedule(debt);
  const outstanding = debtOutstanding(debt);
  const [visible, setVisible] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [page, setPage] = useState(Math.max(0,Math.floor(installments.findIndex(p=>p.number===initialInstallment)/6)));
  const [number, setNumber] = useState('');
  const [amount, setAmount] = useState(0);
  const [reduction, setReduction] = useState(0);
  const [knowsReduction, setKnowsReduction] = useState(false);
  const [date, setDate] = useState('');
  const [mode, setMode] = useState<'bank' | 'recordOnly' | null>(null);
  const [accountId, setAccountId] = useState('');
  const [operation, setOperation] = useState<DebtOperation | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const expected = useRef(store.getState());
  const pageCount = Math.max(1, Math.ceil(installments.length / 6));
  const currentPage = Math.min(page, pageCount - 1);
  const selected = pending.find(p => p.number === Number(number));
  const paymentChoices = pending.slice(0,12);
  if (selected && !paymentChoices.includes(selected)) paymentChoices.push(selected);

  const baseline=useRef<readonly unknown[]>([]);
  const close=()=>requestDiscard(draftChanged(baseline.current,[number,amount,reduction,knowsReduction,date,mode,accountId]),()=>setVisible(false),busyRef.current);
  function open(op: DebtOperation | null = null, installment = pending[0]?.number) {
    if (busyRef.current) return;
    expected.current = store.getState();
    baseline.current=[installment===undefined?'':String(installment),pending.find(p=>p.number===installment)?.outstandingInCents ?? 0,0,false,isoDateToBr(todayIsoDate()),debt.isPayrollDeducted?'recordOnly':null,''];
    setNumber(installment === undefined ? '' : String(installment));
    setAmount(pending.find(p => p.number === installment)?.outstandingInCents ?? 0);
    setReduction(0); setKnowsReduction(false); setMode(debt.isPayrollDeducted ? 'recordOnly' : null);
    setDate(isoDateToBr(todayIsoDate())); setAccountId(''); setOperation(op); setError(''); setVisible(true);
  }
  function review() {
    try {
      const paymentDate = brDateToIso(date);
      if (!paymentDate || !mode || (scheduled && (!/^\d+$/.test(number) || !selected))) throw new Error('Escolha uma parcela em aberto, data e forma de registro válidas.');
      const op: DebtOperation = { type: 'pay', id: debt.id, payment: {
        id: createId('debt-payment'), paymentDate, amountInCents: amount, principalReductionInCents: knowsReduction ? reduction : 0, mode,
        ...(mode === 'bank' ? { accountId } : {}), ...(scheduled ? { installment: Number(number) } : {}), createdAt: new Date().toISOString(),
      } };
      const state = expected.current;
      planDebtOperation(state.debts.items, op, todayIsoDate(), state.accounts.items);
      setOperation(op); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Pagamento inválido.'); }
  }
  async function confirm() {
    if (!operation || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try { await commitDebt(operation, expected.current.debts.items, expected.current.accounts.items); setVisible(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <View style={{ gap: 8 }}>
    {debt.settlement ? <AppText variant="caption" color="muted">Cronograma encerrado por operação contratual. Pagamentos anteriores preservados.</AppText> : scheduled ? <>
      {pending.length > 0 && <AppButton title={debt.isPayrollDeducted ? 'Confirmar desconto em folha' : 'Registrar pagamento'} leadingIcon="checkmark-circle-outline" onPress={() => open(null,pending.some(p=>p.number===initialInstallment)?initialInstallment:undefined)} fullWidth />}
      <DetailDisclosure initiallyExpanded={initialInstallment !== undefined} title={`Parcelas (${pending.length} em aberto de ${installments.length})`}>
      {installments.slice(currentPage * 6, currentPage * 6 + 6).map(p => <AppCard key={p.number} style={{ gap: 4, marginBottom: 8 }}>
        <AppText variant="subtitle">Parcela {p.number} · {isoDateToBr(p.dueDate)}</AppText>
        <AppText variant="caption" color={p.status === 'paid' ? 'income' : p.status === 'overdue' ? 'expense' : 'muted'}>{p.status === 'paid' ? 'Paga' : p.status === 'overdue' ? 'Vencida' : 'Pendente'}</AppText>
        <AppText variant="subtitle">{formatCurrency(p.outstandingInCents)} em aberto</AppText>
        <AppText variant="caption" color="muted">Pago: {formatCurrency(p.paidInCents)}{p.discountInCents > 0 ? ` · Desconto: ${formatCurrency(p.discountInCents)}` : ''}</AppText>
        {p.outstandingInCents > 0 && <AppButton title="Registrar pagamento" variant="ghost" onPress={() => open(null, p.number)} />}
      </AppCard>)}
      {pageCount > 1 && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppButton title="Anterior" variant="ghost" disabled={currentPage === 0} onPress={() => setPage(currentPage - 1)} />
        <AppText variant="caption">{currentPage + 1}/{pageCount}</AppText>
        <AppButton title="Próxima" variant="ghost" disabled={currentPage >= pageCount - 1} onPress={() => setPage(currentPage + 1)} />
      </View>}
      </DetailDisclosure>
    </> : <>
      {outstanding > 0 && <AppButton title="Registrar pagamento sem parcela" variant="outline" leadingIcon="checkmark-circle-outline" onPress={() => open()} fullWidth />}
    </>}
    {scheduled && !pending.length && outstanding > 0 && <AppText color="muted">Cronograma pago, mas há saldo devedor informado. Confira o extrato do credor.</AppText>}
    <AppButton title={`${showHistory ? 'Ocultar' : 'Ver'} histórico (${debt.payments?.length ?? 0})`} variant="ghost" onPress={() => setShowHistory(!showHistory)} />
    {showHistory && !debt.payments?.length && <AppText color="muted">Nenhum pagamento registrado.</AppText>}
    {showHistory && (debt.payments ?? []).map(p => <AppCard key={p.id} style={{ gap: 4 }}>
      <AppText variant="subtitle">{p.advanceDiscountInCents !== undefined ? 'Antecipação · ' : ''}{formatCurrency(p.amountInCents)} · {isoDateToBr(p.paymentDate)}{p.installment ? ` · Parcela ${p.installment}` : ''}</AppText>
      <AppText variant="caption" color="muted">Redução do saldo: {formatCurrency(p.principalReductionInCents)}{p.advanceDiscountInCents !== undefined ? ` · Desconto: ${formatCurrency(p.advanceDiscountInCents)}` : ''} · {p.mode === 'bank' ? accounts.find(a => a.id === p.accountId)?.name : 'Sem nova saída de caixa'}</AppText>
      {!debt.settlement && <AppButton title="Corrigir registro" variant="ghost" onPress={() => open({ type: 'reverse', id: debt.id, paymentId: p.id })} />}
    </AppCard>)}
    <FinancialFormSheet visible={visible} title={operation?.type === 'reverse' ? 'Confirmar correção' : operation ? 'Confirmar pagamento' : 'Registrar pagamento de dívida'} onClose={close} busy={busy} bodyKey={operation ? 'review' : 'form'} footer={<>
      {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
      {operation ? <><AppButton title="Confirmar" variant={operation.type === 'reverse' ? 'danger' : 'primary'} onPress={() => void confirm()} isLoading={busy} fullWidth /><AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => operation.type === 'reverse' ? close() : setOperation(null)} fullWidth /></> : <><AppButton title="Revisar pagamento" onPress={review} fullWidth /><AppButton title="Cancelar" variant="ghost" onPress={close} fullWidth /></>}
    </>}>
      {operation ? <>
        <AppText>{operation.type === 'reverse' ? 'O registro será removido, restaurando o saldo devedor, a parcela e, se aplicável, o saldo bancário. Não realiza estorno bancário.' : operation.type === 'pay' ? `Pagamento de ${formatCurrency(operation.payment.amountInCents)} em ${isoDateToBr(operation.payment.paymentDate)}. ${operation.payment.principalReductionInCents ? `Valor abatido: ${formatCurrency(operation.payment.principalReductionInCents)}.` : 'Saldo devedor informado será mantido.'} ${operation.payment.mode === 'bank' ? `Nova saída de caixa em ${accounts.find(a => a.id === operation.payment.accountId)?.name ?? 'conta selecionada'}.` : 'Nenhuma nova saída de caixa.'}` : ''}</AppText>

      </> : <>
        <AppText color="muted">Registre somente pagamentos realizados. O aplicativo não executa operações bancárias.</AppText>
        <AppCard emphasis style={{ gap: 4 }}>
          <AppText variant="caption" color="muted">Saldo devedor</AppText>
          <AppText variant="hero" color="expense">{formatCurrency(outstanding)}</AppText>
          {debt.isPayrollDeducted && <AppText variant="caption">Desconto em folha · sem duplicar saída de caixa</AppText>}
        </AppCard>
        {scheduled && <>
          <ChoiceField label="Parcela a pagar" value={number} options={paymentChoices.map(p => ({id:String(p.number),name:`Parcela ${p.number} · ${isoDateToBr(p.dueDate)} · ${formatCurrency(p.outstandingInCents)}`}))} onChange={id => { setNumber(id); setAmount(pending.find(p=>String(p.number)===id)?.outstandingInCents ?? 0); setReduction(0); setKnowsReduction(false); }} />
          {pending.length>12 && <AppText variant="caption" color="muted">Para selecionar outra parcela, abra a lista de parcelas da dívida.</AppText>}
        </>}
        <MoneyInput label="Valor pago" emphasis tone="expense" valueInCents={amount} onChangeValue={setAmount} />
        <FilterChip label="Sei quanto foi abatido da dívida" selected={knowsReduction} onPress={() => setKnowsReduction(v => !v)} />
        {knowsReduction ? <MoneyInput label="Valor abatido, sem juros" valueInCents={reduction} onChangeValue={setReduction} /> : <AppText variant="caption" color="muted">A parcela será registrada. O saldo devedor informado não será reduzido sem confirmação do credor.</AppText>}
        <DateInput label="Data do pagamento" value={date} onChangeText={setDate} />
        <AppText>Forma de registro</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {!debt.isPayrollDeducted && <FilterChip label="Debitar da conta" selected={mode === 'bank'} onPress={() => setMode('bank')} />}
          <FilterChip label={debt.isPayrollDeducted ? 'Descontado em folha' : 'Já registrei este pagamento'} selected={mode === 'recordOnly'} onPress={() => setMode('recordOnly')} />
        </View>
        {mode === 'bank' && <>
          <ChoiceField label="Conta utilizada" value={accountId} options={available} onChange={setAccountId} />
          {!available.length && <AppText color="muted">Cadastre ou reative uma conta não benefício.</AppText>}
        </>}
        {mode === 'recordOnly' && <AppText color="muted">Apenas controle da dívida. Não desconta novamente do salário líquido ou saldo bancário.</AppText>}

      </>}
    </FinancialFormSheet>
  </View>;
}
