import type { CreditCard } from '../../domain/entities/CreditCard';
import type { CreditCardPurchase } from '../../domain/entities/CreditCardPurchase';
import type { CreditCardPayment } from '../../domain/entities/CreditCardPayment';
import { cardLimitDetails } from '../models/accountCardPresentation';
import { LimitDetails } from './AccountLimitDetails';

export function CardLimitBar({ card, purchases, payments, today }: { card: CreditCard; purchases: CreditCardPurchase[]; payments: CreditCardPayment[]; today: string }) {
  return <LimitDetails title="Limite do cartão" display={cardLimitDetails(card, purchases, payments, today)}
    inactiveMessage={!card.isActive ? 'Cartão desativado, sem limite disponível para uso.' : undefined}
    caption="Valores estimados pelos registros do aplicativo." />;
}
