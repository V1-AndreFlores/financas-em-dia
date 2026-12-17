import { parseIsoDate } from '../../shared/utils/date';
import type { Account } from '../entities/Account';
import type { CreditCard } from '../entities/CreditCard';
import type { CardInvoice } from './creditCardPurchases';

/** Exclusivamente um vínculo de previsão por cartão e vencimento. */
export function planInvoicePaymentAccount(cards: CreditCard[], accounts: readonly Account[],
  invoices: readonly (CardInvoice & { outstandingInCents: number })[], cardId: string, dueDate: string,
  accountId: string | null, today: string, updatedAt: string): CreditCard[] {
  const card = cards.find(c => c.id === cardId);
  const invoice = invoices.find(i => i.cardId === cardId && i.dueDate === dueDate);
  if (!card || !invoice) throw new Error('Fatura não encontrada.');
  const plan = card.plannedPayments?.find(p => p.dueDate === dueDate);
  const projectedDate = plan?.plannedPaymentDate ?? dueDate;
  if (accountId !== null) {
    if (invoice.outstandingInCents <= 0) throw new Error('A fatura já está paga.');
    const account = accounts.find(a => a.id === accountId);
    if (!account?.isActive || account.type === 'benefit' || account.initialBalanceDate > (projectedDate < today ? today : projectedDate)) {
      throw new Error('Escolha uma conta ativa com saldo inicial definido até a data prevista.');
    }
  }
  const previous = plan?.accountId ?? null;
  if (previous === accountId) return cards;
  const plans = (card.plannedPayments ?? []).filter(p => p.dueDate !== dueDate);
  if (accountId !== null || plan?.plannedPaymentDate) plans.push({ dueDate, ...(accountId !== null ? { accountId } : {}), ...(plan?.plannedPaymentDate ? { plannedPaymentDate: plan.plannedPaymentDate } : {}) });
  plans.sort((a,b) => a.dueDate.localeCompare(b.dueDate));
  const { plannedPayments: _previous, ...rest } = card;
  const next = { ...rest, updatedAt, ...(plans.length ? { plannedPayments: plans } : {}) };
  return cards.map(c => c.id === cardId ? next : c);
}

/** Adia apenas o compromisso; o vencimento e o identificador da fatura não mudam. */
export function planInvoicePaymentDate(cards: CreditCard[], invoices: readonly (CardInvoice & { outstandingInCents: number })[],
  cardId: string, dueDate: string, date: string | null, today: string, updatedAt: string): CreditCard[] {
  const card = cards.find(c => c.id === cardId);
  const invoice = invoices.find(i => i.cardId === cardId && i.dueDate === dueDate);
  if (!card || !invoice || invoice.outstandingInCents <= 0) throw new Error('Fatura pendente não encontrada.');
  if (date !== null && (!parseIsoDate(date) || date <= dueDate || date < today)) throw new Error('Informe uma data posterior ao vencimento e não anterior a hoje.');
  const previous = card.plannedPayments?.find(p => p.dueDate === dueDate);
  if ((previous?.plannedPaymentDate ?? null) === date) return cards;
  const plans = (card.plannedPayments ?? []).filter(p => p.dueDate !== dueDate);
  if (date || previous?.accountId) plans.push({ dueDate, ...(previous?.accountId ? { accountId: previous.accountId } : {}), ...(date ? { plannedPaymentDate: date } : {}) });
  plans.sort((a,b) => a.dueDate.localeCompare(b.dueDate));
  const { plannedPayments: _old, ...rest } = card;
  return cards.map(c => c.id === cardId ? { ...rest, updatedAt, ...(plans.length ? { plannedPayments: plans } : {}) } : c);
}

/** A conta inativa continua referenciada, mas não participa da projeção como conta elegível. */
export function validateInvoicePaymentAccounts(cards: readonly CreditCard[], accounts: readonly Account[]) {
  const eligible = new Set(accounts.filter(a => a.type !== 'benefit').map(a => a.id));
  for (const card of cards) for (const plan of card.plannedPayments ?? []) {
    if (plan.accountId && !eligible.has(plan.accountId)) throw new Error('A conta prevista de uma fatura não está disponível.');
  }
}

/** Se uma fatura deixar de existir, a previsão correspondente não pode ser reaproveitada por outra. */
export function pruneInvoicePaymentPlans(cards: CreditCard[], invoices: readonly CardInvoice[]): CreditCard[] {
  const keys = new Set(invoices.map(i => JSON.stringify([i.cardId, i.dueDate])));
  let changed = false;
  const next = cards.map(card => {
    const plans = card.plannedPayments?.filter(p => keys.has(JSON.stringify([card.id, p.dueDate])));
    if (!card.plannedPayments || plans?.length === card.plannedPayments.length) return card;
    changed = true;
    const { plannedPayments: _previous, ...rest } = card;
    return { ...rest, ...(plans?.length ? { plannedPayments: plans } : {}) };
  });
  return changed ? next : cards;
}
