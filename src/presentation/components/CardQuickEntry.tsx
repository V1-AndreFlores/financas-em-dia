import { useMemo, useState } from 'react';
import { useAppSelector } from '../../application/store/hooks';
import { cardControlMode } from '../../domain/services/creditCardManagement';
import { calculateCardInvoices } from '../../domain/services/creditCardPurchases';
import { calculateInvoiceBalances } from '../../domain/services/creditCardPayments';
import { formatCurrency } from '../../shared/utils/currency';
import { isoDateToBr, todayIsoDate } from '../../shared/utils/date';
import { resolveChoiceId } from '../models/transactionList';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { CreditCardPurchasesSection } from './CreditCardPurchasesSection';
import { CreditCardInvoicePayments } from './CreditCardInvoicePayments';

export function CardQuickEntry({ onManage, initialCardId, initialDueDate }: { onManage: () => void; initialCardId?: string; initialDueDate?: string }) {
  const cards = useAppSelector(s => s.creditCards.items);
  const purchases = useAppSelector(s => s.creditCardPurchases.items);
  const payments = useAppSelector(s => s.creditCardPayments.items);
  const today = todayIsoDate();
  const invoices = useMemo(() => calculateInvoiceBalances(calculateCardInvoices(cards, purchases), payments, today), [cards, purchases, payments, today]);
  const [cardId, setCardId] = useState(initialCardId ?? '');
  const [action, setAction] = useState<'record' | 'pay' | 'correct' | null>(initialDueDate ? 'correct' : null);
  const [dueDate, setDueDate] = useState(initialDueDate ?? '');
  const card = cards.find(c => c.id === (cardId || resolveChoiceId('', cards)));
  const payable = invoices.filter(i => i.cardId === card?.id && i.closingDate <= today && i.outstandingInCents > 0);
  const invoice = payable.find(i => i.dueDate === dueDate);
  const recordLabel = card && cardControlMode(card) === 'purchase' ? 'Registrar compra' : 'Registrar fatura';
  return <>
    {initialCardId && !card && <AppText color="muted">O cartão deste vencimento não está mais disponível. Selecione outro cartão.</AppText>}
    {cards.length === 0 ? <AppText color="muted">Cadastre seu primeiro cartão antes de registrar uma compra ou fatura.</AppText> : <>
      <ChoiceField label="Cartão" icon="card-outline" value={card?.id ?? ''} options={cards.map(c => ({ id: c.id, name: c.isActive ? c.name : `${c.name} (inativo)` }))} onChange={id => { setCardId(id); setAction(null); setDueDate(''); }} />
      {card && <AppCard style={{gap: 10}}>
        {action === null ? <>
          <AppButton title={recordLabel} leadingIcon="add-circle-outline" disabled={!card.isActive} onPress={() => setAction('record')} fullWidth />
          <AppButton title="Registrar pagamento de fatura" variant="secondary" leadingIcon="checkmark-circle-outline" onPress={() => { setDueDate(payable.length === 1 ? payable[0]?.dueDate ?? '' : ''); setAction('pay'); }} fullWidth />
          <AppButton title="Corrigir registros do cartão" variant="outline" onPress={() => { setDueDate(''); setAction('correct'); }} fullWidth />
        </> : <>
          {action === 'record' && card.isActive && <CreditCardPurchasesSection key={card.id} card={card} quickEntry onConsult={date => { setDueDate(date); setAction('correct'); }} />}
          {action === 'correct' && <CreditCardPurchasesSection key={`${card.id}-${dueDate}`} card={card} initialDueDate={dueDate || undefined} />}
          {action === 'pay' && <>
            {payable.length === 0 ? <AppText color="muted">Nenhuma fatura fechada com valor a pagar neste cartão.</AppText> : <>
              <ChoiceField label="Fatura a pagar" value={invoice?.dueDate ?? ''} options={payable.map(i => ({id: i.dueDate, name: `${isoDateToBr(i.dueDate)} · ${formatCurrency(i.outstandingInCents)}`}))} onChange={setDueDate} />
              {invoice && <CreditCardInvoicePayments key={`${card.id}-${invoice.dueDate}`} invoice={invoice} quickEntry />}
            </>}
          </>}
          <AppButton title="Escolher outra operação" variant="ghost" onPress={() => { setAction(null); setDueDate(''); }} fullWidth />
        </>}
      </AppCard>}
    </>}
    <AppButton title="Gerenciar cartões em Finanças" variant="outline" onPress={onManage} fullWidth />
  </>;
}
