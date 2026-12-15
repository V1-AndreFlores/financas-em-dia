import { useRef, useState } from 'react';
import { View } from 'react-native';
import { commitDebt, store } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { Debt, DebtSettlement } from '../../domain/entities/Debt';
import { planDebtOperation, type DebtOperation } from '../../domain/services/debtManagement';
import { balanceBeforeSettlement, confirmedPayoffAmounts } from '../../domain/services/debtSettlements';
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
import { FormTextInput } from './FormTextInput';
import { MoneyInput } from './MoneyInput';
import { requestDiscard } from './discardChanges';
import { draftChanged } from '../models/dailyExperience';

const LABELS: Record<DebtSettlement['kind'], string> = { amortization: 'Amortização', payoff: 'Quitação', renegotiation: 'Renegociação' };
const KINDS = ['amortization', 'payoff', 'renegotiation'] as const;

export function DebtSettlementSection({ debt, simplified = false }: { debt: Debt; simplified?:boolean }) {
  const accounts = useAppSelector(state => state.accounts.items);
  const debts = useAppSelector(state => state.debts.items);
  const before = balanceBeforeSettlement(debt);
  const successor = debts.find(d => d.id === debt.settlement?.successorId);
  const [visible, setVisible] = useState(false);
  const [simplePayoff,setSimplePayoff]=useState(false);
  const baseline=useRef<readonly unknown[]>([]);
  const [kind, setKind] = useState<DebtSettlement['kind']>('amortization');
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [charges, setCharges] = useState(0);
  const [mode, setMode] = useState<'bank' | 'recordOnly' | null>(null);
  const [accountId, setAccountId] = useState('');
  const [due, setDue] = useState('');
  const [count, setCount] = useState('');
  const [installment, setInstallment] = useState(0);
  const [rate, setRate] = useState('');
  const [operation, setOperation] = useState<DebtOperation | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const expected = useRef(store.getState());
  const actualDiscount = simplePayoff ? Math.max(0,before-amount) : discount;
  const actualCharges = simplePayoff ? Math.max(0,amount-before) : charges;
  const after = before + actualCharges - amount - actualDiscount;
  const close=()=>requestDiscard(draftChanged(baseline.current,[kind,date,amount,discount,charges,mode,accountId,due,count,installment,rate]),()=>setVisible(false),busyRef.current);

  function open(reverse = false, simple = false) {
    if (busyRef.current) return;
    expected.current = store.getState();
    const initialKind = simple?'payoff':'amortization';
    const initialDate=isoDateToBr(todayIsoDate());
    setSimplePayoff(simple);
    baseline.current=[initialKind,initialDate,0,0,0,null,'','','',0,''];
    setKind(initialKind); setDate(initialDate); setAmount(0); setDiscount(0); setCharges(0);
    setMode(null); setAccountId(''); setDue(''); setCount(''); setInstallment(0); setRate(''); setError('');
    setOperation(reverse ? { type: 'reverseSettlement', id: debt.id } : null); setVisible(true);
  }
  function review() {
    try {
      const iso = brDateToIso(date);
      if (!iso || (amount > 0 && !mode) || (simplePayoff && amount <= 0)) throw new Error('Informe a data e a forma de registro.');
      const nextDue = due.trim() ? brDateToIso(due) : undefined;
      if (kind !== 'payoff' && (nextDue === null || (count.trim() && !/^\d{1,4}$/.test(count.trim())) ||
          (rate.trim() && !/^\d{1,5}([,.]\d{1,2})?$/.test(rate.trim())))) throw new Error('Informe as condições revisadas válidas.');
      const now = new Date().toISOString();
      const next: Debt | undefined = kind === 'payoff' ? undefined : {
        id: createId('debt'), creditor: debt.creditor, description: debt.description,
        kind: kind === 'renegotiation' ? 'agreement' : debt.kind,
        reportedBalanceInCents: after, balanceDate: iso,
        ...(nextDue ? { nextDueDate: nextDue } : {}), ...(count.trim() ? { remainingInstallments: Number(count) } : {}),
        ...(installment > 0 ? { installmentAmountInCents: installment } : {}),
        ...(rate.trim() ? { monthlyInterestBasisPoints: Math.round(Number(rate.replace(',', '.')) * 100) } : {}),
        isPayrollDeducted: debt.isPayrollDeducted, isNegativated: debt.isNegativated, priority: debt.priority, createdAt: now, updatedAt: now,
      };
      const values=simplePayoff?confirmedPayoffAmounts(before,amount):{amountInCents:amount,discountInCents:actualDiscount,chargesInCents:actualCharges,balanceAfterInCents:after};
      const event: DebtSettlement = { id: createId('debt-settlement'), kind, date: iso, ...values, mode: amount > 0 ? mode! : 'recordOnly',
        ...(amount > 0 && mode === 'bank' ? { accountId } : {}), ...(next ? { successorId: next.id } : {}), createdAt: now };
      const op: DebtOperation = { type: 'settle', id: debt.id, settlement: event, ...(next ? { successor: next } : {}) };
      planDebtOperation(expected.current.debts.items, op, todayIsoDate(), expected.current.accounts.items);
      setOperation(op); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Operação inválida.'); }
  }
  async function confirm() {
    if (!operation || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try { await commitDebt(operation, expected.current.debts.items, expected.current.accounts.items); setVisible(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { busyRef.current = false; setBusy(false); }
  }
  if (!debt.settlement && before <= 0) return null;
  return <View style={{ gap: 8 }}>
    {debt.settlement ? <>
      <AppText variant="subtitle">Cronograma encerrado · {LABELS[debt.settlement.kind]}</AppText>
      <AppText variant="caption">{isoDateToBr(debt.settlement.date)} · Pago: {formatCurrency(debt.settlement.amountInCents)} · Desconto: {formatCurrency(debt.settlement.discountInCents)} · Encargos: {formatCurrency(debt.settlement.chargesInCents)}</AppText>
      <AppText variant="caption" color="muted">{successor ? `Saldo transferido ao contrato revisado: ${formatCurrency(debt.settlement.balanceAfterInCents)} em ${isoDateToBr(successor.balanceDate)}.` : 'Quitação registrada.'} O cronograma anterior é mantido no cadastro histórico.</AppText>
      <AppButton title="Corrigir operação contratual" variant="ghost" onPress={() => open(true)} />
    </> : simplified ? <>
      <AppButton title="Registrar quitação" variant="outline" leadingIcon="checkmark-circle-outline" onPress={()=>open(false,true)} fullWidth/>
    </> : <AppButton title="Amortizar, quitar ou renegociar" variant="outline" leadingIcon="swap-horizontal-outline" onPress={() => open()} fullWidth />}
    <FinancialFormSheet visible={visible} title={operation?.type === 'reverseSettlement' ? 'Corrigir operação' : operation ? 'Confirmar operação' : simplePayoff?'Registrar quitação':'Revisar condições da dívida'} onClose={close} busy={busy} bodyKey={operation ? 'review' : 'form'}>
      {operation ? <>
        {operation.type === 'reverseSettlement' ? <AppText>Remove a operação e o contrato sucessor, se houver, reabrindo o cronograma anterior. Corrija primeiro pagamentos e operações vinculados ao sucessor. Não executa estorno bancário.</AppText> : operation.type === 'settle' ? <>
          <AppText>{LABELS[operation.settlement.kind]} · {isoDateToBr(operation.settlement.date)}</AppText>
          <AppText>Saldo anterior: {formatCurrency(before)} · Pago: {formatCurrency(operation.settlement.amountInCents)} · Desconto: {formatCurrency(operation.settlement.discountInCents)} · Encargos: {formatCurrency(operation.settlement.chargesInCents)}</AppText>
          <AppText>Saldo após operação: {formatCurrency(operation.settlement.balanceAfterInCents)}</AppText>
          <AppText>{operation.successor?.remainingInstallments ? `Novo cronograma: ${operation.successor.remainingInstallments} parcelas de ${formatCurrency(operation.successor.installmentAmountInCents!)}. Primeiro vencimento: ${isoDateToBr(operation.successor.nextDueDate!)}.` : operation.successor ? 'Novo contrato sem cronograma informado.' : 'Nenhuma parcela futura deste contrato.'}</AppText>
          <AppText>{operation.settlement.mode === 'bank' ? 'Registra uma nova saída bancária.' : 'Não registra nova saída bancária.'} O cronograma anterior será encerrado sem apagar o histórico.</AppText>
        </> : null}
        <AppButton title="Confirmar" variant={operation.type === 'reverseSettlement' ? 'danger' : 'primary'} onPress={() => void confirm()} isLoading={busy} fullWidth />
        <AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => operation.type === 'reverseSettlement' ? setVisible(false) : setOperation(null)} fullWidth />
      </> : <>
        <AppText color="muted">{simplePayoff?'Registre somente após o credor confirmar a quitação integral.':'Informe condições confirmadas pelo credor. Registre somente após a operação real.'}</AppText>
        {!simplePayoff&&<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{KINDS.map(k => <FilterChip key={k} label={LABELS[k]} selected={kind === k} onPress={() => setKind(k)} />)}</View>}
        <DateInput label="Data da operação" value={date} onChangeText={setDate} />
        <AppCard style={{ gap: 4 }}>
          <AppText variant="caption" color="muted">Saldo antes da operação</AppText>
          <AppText variant="title">{formatCurrency(before)}</AppText>
        </AppCard>
        <MoneyInput label="Valor pago" emphasis tone="expense" valueInCents={amount} onChangeValue={setAmount} />
        {simplePayoff?<>{amount>0&&<AppText variant="caption">{actualDiscount>0?`Diferença negociada: ${formatCurrency(actualDiscount)}`:actualCharges>0?`Valor acima do saldo informado: ${formatCurrency(actualCharges)}`:'Quitação pelo saldo informado.'}</AppText>}</>:<>
          <MoneyInput label="Desconto confirmado" tone="income" valueInCents={discount} onChangeValue={setDiscount} />
          <MoneyInput label="Encargos adicionais confirmados" tone="expense" valueInCents={charges} onChangeValue={setCharges} />
        </>}
        {(!simplePayoff||amount>0)&&<AppCard emphasis style={{ gap: 4 }}>
          <AppText variant="caption" color="muted">Saldo após operação · prévia</AppText>
          <AppText variant="hero" color={after < 0 ? 'expense' : 'default'}>{formatCurrency(after)}</AppText>
          {after < 0 && <AppText color="expense">Confira o valor pago, o desconto e os encargos.</AppText>}
        </AppCard>}
        {amount > 0 && <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <FilterChip label="Nova saída bancária" selected={mode === 'bank'} onPress={() => setMode('bank')} />
            <FilterChip label="Já contabilizado / folha" selected={mode === 'recordOnly'} onPress={() => setMode('recordOnly')} />
          </View>
          {mode === 'bank' && <ChoiceField label="Conta utilizada" value={accountId} options={accounts.filter(a => a.isActive && a.type !== 'benefit')} onChange={setAccountId} icon="wallet-outline" />}
        </>}
        {kind !== 'payoff' && <>
          <AppText variant="subtitle">Novo cronograma confirmado</AppText>
          <AppText variant="caption" color="muted">Informe todas as condições do cronograma ou deixe os três campos vazios, quando permitido. Não serão recalculadas automaticamente pelo aplicativo.</AppText>
          <DateInput label="Primeiro vencimento" value={due} onChangeText={setDue} />
          <FormTextInput label="Quantidade de parcelas" value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={4} />
          <MoneyInput label="Valor da parcela" valueInCents={installment} onChangeValue={setInstallment} />
          <FormTextInput label="Juros mensais (%) — opcional" value={rate} onChangeText={setRate} keyboardType="decimal-pad" maxLength={8} />
          <AppText variant="caption">Total nominal do novo cronograma: {formatCurrency(Number.isSafeInteger(Number(count) * installment) ? Number(count) * installment : 0)}</AppText>
        </>}
        <AppButton title="Revisar operação" onPress={review} fullWidth />
        <AppButton title="Cancelar" variant="ghost" onPress={close} fullWidth />
      </>}
      {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
    </FinancialFormSheet>
  </View>;
}
