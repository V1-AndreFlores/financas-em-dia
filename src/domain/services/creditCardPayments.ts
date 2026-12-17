import type { Account } from '../entities/Account';
import type { CreditCard } from '../entities/CreditCard';
import type { CreditCardPurchase } from '../entities/CreditCardPurchase';
import type { CreditCardPayment } from '../entities/CreditCardPayment';
import type { FinancialTransaction } from '../entities/Transaction';
import { parseIsoDate } from '../../shared/utils/date';
import { calculateCardInvoices, type CardInvoice } from './creditCardPurchases';

export type CardPaymentOperation = { type: 'pay'; payment: CreditCardPayment } | { type: 'reverse'; id: string };
export type CashMovement = FinancialTransaction & { cardPaymentId?: string; debtPaymentId?: string; incomeReceiptId?: string };

function invoiceKey(cardId: string, dueDate: string): string {
  return JSON.stringify([cardId, dueDate]);
}

export function calculateInvoiceBalances(invoices: CardInvoice[], payments: CreditCardPayment[], asOf: string) {
  const totals = new Map<string, number>();
  for (const payment of payments) {
    if (payment.paymentDate > asOf) continue;
    const key = invoiceKey(payment.cardId, payment.dueDate);
    totals.set(key, (totals.get(key) ?? 0) + payment.amountInCents);
  }
  return invoices.map(invoice => {
    const paidInCents = totals.get(invoiceKey(invoice.cardId, invoice.dueDate)) ?? 0;
    const outstandingInCents = invoice.totalInCents - paidInCents;
    const status = outstandingInCents === 0 ? 'paid' : invoice.dueDate < asOf ? 'overdue' : invoice.closingDate <= asOf ? 'closed' : 'open';
    return { ...invoice, paidInCents, outstandingInCents, status };
  });
}

export function calculatePaidCardLimit(card: CreditCard, purchases: CreditCardPurchase[], payments: CreditCardPayment[], asOf: string) {
  const usedInCents = calculateInvoiceBalances(calculateCardInvoices([card], purchases.filter(p => p.cardId === card.id), asOf), payments, asOf)
    .reduce((total, invoice) => total + invoice.outstandingInCents, 0);
  return { usedInCents, availableInCents: Math.max(0, card.limitInCents - usedInCents), exceededInCents: Math.max(0, usedInCents - card.limitInCents) };
}

export function validateCreditCardPayments(value: unknown, accounts: Account[], invoices: CardInvoice[]): CreditCardPayment[] {
  if (!Array.isArray(value)) throw new Error('Pagamentos de cartão inválidos.');
  const ids = new Set<string>();
  const accountMap = new Map(accounts.map(account => [account.id, account]));
  const invoiceMap = new Map(invoices.map(invoice => [invoiceKey(invoice.cardId, invoice.dueDate), invoice]));
  const totals = new Map<string, number>();
  return value.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Pagamento inválido.');
    const p = item as CreditCardPayment;
    const account = accountMap.get(p.accountId);
    const key = invoiceKey(p.cardId, p.dueDate);
    const invoice = invoiceMap.get(key);
    if (invoice?.estimatedAmount) throw new Error('Confirme o valor total da fatura antes de registrar o pagamento.');
    if (typeof p.id !== 'string' || !p.id.trim() || ids.has(p.id) || !invoice || !account || account.type === 'benefit' ||
        typeof p.paymentDate !== 'string' || !parseIsoDate(p.paymentDate) || p.paymentDate < account.initialBalanceDate || p.paymentDate < invoice.closingDate ||
        !Number.isSafeInteger(p.amountInCents) || p.amountInCents <= 0 || typeof p.createdAt !== 'string' || !Number.isFinite(Date.parse(p.createdAt))) {
      throw new Error('Informe fatura fechada, conta, data e valor válidos.');
    }
    const total = (totals.get(key) ?? 0) + p.amountInCents;
    if (!Number.isSafeInteger(total) || total > invoice.totalInCents) throw new Error('O pagamento ultrapassa o saldo da fatura.');
    totals.set(key, total);
    ids.add(p.id);
    return { id: p.id, cardId: p.cardId, dueDate: p.dueDate, accountId: p.accountId,
      amountInCents: p.amountInCents, paymentDate: p.paymentDate, createdAt: p.createdAt };
  });
}

export function planCardPayment(payments: CreditCardPayment[], accounts: Account[], invoices: CardInvoice[], operation: CardPaymentOperation, today: string): CreditCardPayment[] {
  if (operation.type === 'reverse') {
    if (!payments.some(p => p.id === operation.id)) throw new Error('Pagamento não encontrado.');
    return validateCreditCardPayments(payments.filter(p => p.id !== operation.id), accounts, invoices);
  }
  const p = operation.payment;
  if (!accounts.some(account => account.id === p.accountId && account.isActive) || p.paymentDate > today) {
    throw new Error('Escolha uma conta ativa e uma data de pagamento não futura.');
  }
  return validateCreditCardPayments([...payments, p], accounts, invoices);
}

/** Uma fatura com baixa registrada não pode ser recalculada silenciosamente. */
export function ensurePaidInvoicesUnchanged(before: CardInvoice[], after: CardInvoice[], payments: CreditCardPayment[]): void {
  const map = (items: CardInvoice[]) => new Map(items.map(i => [invoiceKey(i.cardId, i.dueDate), i]));
  const previous = map(before), next = map(after);
  const keys = new Set(payments.map(p => invoiceKey(p.cardId, p.dueDate)));
  for (const key of keys) {
    if (JSON.stringify(previous.get(key)) !== JSON.stringify(next.get(key))) {
      throw new Error('A compra afeta uma fatura com pagamento. Corrija primeiro os pagamentos vinculados.');
    }
  }
}

/** Projeção de leitura: o pagamento é a única saída de caixa. Não persistir estas linhas como lançamentos. */
export function withCardPaymentTransactions(transactions: FinancialTransaction[], payments: CreditCardPayment[], cards: CreditCard[]): CashMovement[] {
  const names = new Map(cards.map(c => [c.id, c.name]));
  return [...transactions, ...payments.map((p): CashMovement => ({ id: `card-payment:${p.id}`, cardPaymentId: p.id,
    description: `Pagamento de fatura · ${names.get(p.cardId) ?? 'Cartão'}`, type: 'expense', status: 'paid',
    amountInCents: p.amountInCents, date: p.paymentDate, originalDueDate: p.dueDate, accountId: p.accountId, categoryId: 'category-other',
    notes: `Fatura ${p.dueDate} · correções em Compras e faturas`, createdAt: p.createdAt, updatedAt: p.createdAt }))];
}
