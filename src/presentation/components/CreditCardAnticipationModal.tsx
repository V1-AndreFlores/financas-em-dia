import { useRef, useState } from 'react';
import { View } from 'react-native';
import { commitCreditCardPurchase } from '../../application/store';
import { useAppSelector } from '../../application/store/hooks';
import type { CreditCard } from '../../domain/entities/CreditCard';
import type { CreditCardPurchase } from '../../domain/entities/CreditCardPurchase';
import { getCreditCardInvoiceDates } from '../../domain/services/creditCardManagement';
import { ensurePaidInvoicesUnchanged } from '../../domain/services/creditCardPayments';
import { calculateCardInvoices, eligibleCardInstallments, planCreditCardPurchase, type CreditCardPurchaseOperation } from '../../domain/services/creditCardPurchases';
import { createId } from '../../shared/utils/createId';
import { formatCurrency } from '../../shared/utils/currency';
import { brDateToIso, isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { FinancialFormSheet } from './FinancialFormSheet';
import { AppText } from './AppText';
import { DateInput } from './DateInput';
import { FilterChip } from './FilterChip';
import { MoneyInput } from './MoneyInput';

type Operation = Extract<CreditCardPurchaseOperation, { type: 'anticipate' | 'reverse-anticipation' }>;

export function CreditCardAnticipationModal({ card, purchase, onClose }: { card: CreditCard; purchase: CreditCardPurchase; onClose: () => void }) {
  const cards = useAppSelector(state => state.creditCards.items);
  const purchases = useAppSelector(state => state.creditCardPurchases.items);
  const categories = useAppSelector(state => state.categories.items);
  const payments = useAppSelector(state => state.creditCardPayments.items);
  const expected = useRef({ cards, purchases, categories, payments });
  const [date, setDate] = useState(isoDateToBr(todayIsoDate()));
  const [selected, setSelected] = useState<number[]>([]);
  const [discount, setDiscount] = useState(0);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const iso = brDateToIso(date);
  const available = iso && iso <= todayIsoDate() ? eligibleCardInstallments(card, purchase, iso) : [];
  const nominal = available.filter(item => selected.includes(item.installment)).reduce((sum, item) => sum + item.amountInCents, 0);

  function review(op: Operation) {
    try {
      const previous = expected.current;
      const candidate = planCreditCardPurchase(previous.purchases, previous.cards, previous.categories, op);
      ensurePaidInvoicesUnchanged(calculateCardInvoices(previous.cards, previous.purchases), calculateCardInvoices(previous.cards, candidate), previous.payments);
      if (op.type === 'anticipate') {
        const target = getCreditCardInvoiceDates(card, op.anticipation.date);
        setSummary(`${selected.length} parcela(s) · Valor original: ${formatCurrency(nominal)} · Desconto: ${formatCurrency(discount)} · Valor antecipado: ${formatCurrency(nominal - discount)}. As parcelas passarão para a fatura de ${isoDateToBr(target.dueDate)}. Não registra pagamento bancário.`);
      } else {
        setSummary('A antecipação selecionada será removida e as parcelas voltarão aos vencimentos e valores originais. Esta operação corrige apenas o registro local.');
      }
      setError('');
      setOperation(op);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Antecipação inválida.');
    }
  }

  async function confirm() {
    if (!operation || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const previous = expected.current;
      await commitCreditCardPurchase(operation, previous.purchases, previous.cards, previous.categories, previous.payments);
      onClose();
    } catch (cause) {
      setOperation(null);
      setError(cause instanceof Error ? cause.message : 'Não foi possível gravar a antecipação.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return <FinancialFormSheet visible={true} title={operation ? 'Confirmar antecipação ou correção' : 'Antecipação de parcelas'} onClose={() => { if (!busyRef.current) onClose(); }} busy={busy} bodyKey={operation ? 'review' : 'form'}>
      <AppText>{purchase.description} · {card.name}</AppText>
      {operation ? <>
        <AppText>{summary}</AppText>
        <AppButton title="Confirmar" variant={operation.type === 'reverse-anticipation' ? 'danger' : 'primary'} isLoading={busy} onPress={() => void confirm()} fullWidth />
        <AppButton title="Voltar" variant="ghost" disabled={busy} onPress={() => setOperation(null)} fullWidth />
      </> : <>
        <AppText color="muted">Registre somente antecipações confirmadas pelo emissor. As parcelas serão movidas para a fatura aberta na data informada, sem baixa bancária.</AppText>
        {card.isActive && <>
          <DateInput label="Data da antecipação" value={date} onChangeText={value => { setDate(value); setSelected([]); setDiscount(0); setError(''); }} />
          <AppText>Parcelas disponíveis</AppText>
          {!available.length && <AppText color="muted">Nenhuma parcela de ciclo posterior disponível para esta data.</AppText>}
          {!!available.length && <>
            <AppButton title="Selecionar todas disponíveis" variant="ghost" onPress={() => { setSelected(available.map(item => item.installment)); setDiscount(0); }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {available.map(item => <FilterChip key={item.installment} label={`${item.installment}/${purchase.installments} · ${isoDateToBr(item.dueDate)} · ${formatCurrency(item.amountInCents)}`}
                selected={selected.includes(item.installment)} onPress={() => { setSelected(previous => previous.includes(item.installment) ? previous.filter(n => n !== item.installment) : [...previous, item.installment]); setDiscount(0); }} />)}
            </View>
            <AppText>Selecionadas: {selected.length} · {formatCurrency(nominal)}</AppText>
            <MoneyInput label="Desconto total concedido" valueInCents={discount} onChangeValue={setDiscount} />
            <AppCard emphasis style={{ gap: 4 }}>
              <AppText variant="caption" color="muted">Valor líquido da antecipação</AppText>
              <AppText variant="subtitle">{formatCurrency(nominal - discount)}</AppText>
            </AppCard>
            <AppButton title="Revisar antecipação" disabled={!iso || !selected.length} onPress={() => { if (iso) review({ type: 'anticipate', id: purchase.id, anticipation: { id: createId('anticipation'), date: iso, installments: [...selected].sort((a, b) => a - b), discountInCents: discount } }); }} fullWidth />
          </>}
        </>}
        <AppText variant="subtitle">Antecipações registradas</AppText>
        {!purchase.anticipations?.length && <AppText color="muted">Nenhuma antecipação registrada.</AppText>}
        {purchase.anticipations?.map(item => <View key={item.id} style={{ gap: 4 }}>
          <AppText>{isoDateToBr(item.date)} · Parcelas: {item.installments.join(', ')}</AppText>
          <AppText variant="caption" color="muted">Desconto: {formatCurrency(item.discountInCents)} · Fatura: {isoDateToBr(getCreditCardInvoiceDates(card, item.date).dueDate)}</AppText>
          <AppButton title="Corrigir antecipação" variant="ghost" onPress={() => review({ type: 'reverse-anticipation', id: purchase.id, anticipationId: item.id })} />
        </View>)}
        <AppButton title="Fechar" variant="ghost" onPress={onClose} fullWidth />
      </>}
      {!!error && <AppText accessibilityRole="alert" color="expense">{error}</AppText>}
    </FinancialFormSheet>;
}
