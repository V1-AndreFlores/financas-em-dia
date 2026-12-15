import type { Account, AccountType } from '../../domain/entities/Account';
import type { CreditCard } from '../../domain/entities/CreditCard';
import type { AccountBalance } from '../../domain/services/financialBalance';
import type { CreditCardPurchase } from '../../domain/entities/CreditCardPurchase';
import type { CreditCardPayment } from '../../domain/entities/CreditCardPayment';
import { supportsOverdraft } from '../../domain/services/accountManagement';
import { calculatePaidCardLimit } from '../../domain/services/creditCardPayments';
import { getCreditCardInvoiceDates } from '../../domain/services/creditCardManagement';

/** Preserva os tipos legados. O formulário comum cria somente contas digitais. */
export function accountFormType(account: Pick<Account, 'type'> | null, benefitWallet = false): AccountType {
  return account?.type ?? (benefitWallet ? 'benefit' : 'digital');
}

/** Editing a registered account changes its display name and limit, not its opening or movements. */
export function accountDetailsDraft(account: Account, name: string, limit: number, updatedAt: string): Account {
  const { overdraftLimitInCents: _previousLimit, ...previous } = account;
  return { ...previous, name: name.trim(), updatedAt,
    ...(supportsOverdraft(account.type) && limit > 0 ? { overdraftLimitInCents: limit } : {}) };
}

export function summarizeAccountPositions(accounts: readonly Account[], balances: ReadonlyMap<string, AccountBalance>) {
  const result = { bankBalanceInCents: 0, benefitsInCents: 0, unknownCount: 0 };
  for (const account of accounts) {
    if (!account.isActive) continue;
    const balance = balances.get(account.id);
    if (!balance?.hasOpeningBalance) { result.unknownCount++; continue; }
    if (account.type === 'benefit') result.benefitsInCents += balance.availableOwnFundsInCents;
    else result.bankBalanceInCents += balance.balanceInCents;
  }
  return result;
}

/** Presentation only: measured natural widths at 15sp, including system font scaling. */
export const limitMetricTypography = { fontSize: 15, minFontSize: 12, gap: 8, dividerInset: 9, safetyInset: 2, minRowWidth: 258 } as const;

export function limitMetricsLayout(width: number, fontScale: number, naturalWidths: readonly (number | null)[]) {
  const { fontSize, minFontSize, gap, dividerInset, safetyInset, minRowWidth } = limitMetricTypography;
  const stacked = { horizontal: false, fontSize };
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(fontScale) || fontScale <= 0 || naturalWidths.length !== 3 ||
      naturalWidths.some(value => value === null || !Number.isFinite(value) || value <= 0)) return stacked;
  const longest = Math.max(...naturalWidths as number[]);
  const fit = (space: number) => Math.min(fontSize, Math.floor((space - safetyInset) / longest * fontSize * 2) / 2);
  // Use the smallest possible content width, including the separator and its padding.
  const columnWidth = (width - 2 * gap) / 3 - dividerInset;
  const rowFontSize = fit(columnWidth);
  if (width >= minRowWidth * Math.max(1, fontScale) && rowFontSize >= minFontSize) {
    return { horizontal: true, fontSize: rowFontSize };
  }
  // Never shrink below the readable floor. In exceptional widths, allow normal text wrapping.
  return { horizontal: false, fontSize: Math.max(minFontSize, fit(width)) };
}

/** Read-only representation of the account credit already calculated by the domain. */
export function accountLimitDisplay(balance: AccountBalance) {
  const total = balance.overdraftLimitInCents;
  if (!balance.hasOpeningBalance) return { total, used: null, available: null, percent: null, exceeded: 0 };
  const used = balance.overdraftUsedInCents;
  const available = balance.overdraftAvailableInCents;
  return {
    total, used, available,
    percent: total > 0 ? Math.min(100, Math.max(0, used / total * 100)) : null,
    exceeded: total > 0 ? Math.max(0, -balance.balanceInCents - total) : 0,
  };
}

export function cardLimitDisplay(limit: number, used: number, active: boolean) {
  return {
    percent: limit > 0 ? Math.min(100, Math.max(0, used / limit * 100)) : used > 0 ? 100 : 0,
    available: active ? Math.max(0, limit - used) : 0,
    exceeded: Math.max(0, used - limit),
  };
}

/** Summary derived exclusively from registered commitments and payments. */
export function cardLimitDetails(card: CreditCard, purchases: CreditCardPurchase[], payments: CreditCardPayment[], today: string) {
  const total = card.limitInCents;
  const { usedInCents: used } = calculatePaidCardLimit(card, purchases, payments, today);
  const display = cardLimitDisplay(total, used, card.isActive);
  return { total, used, available: display.available, percent: total > 0 ? display.percent : null, exceeded: display.exceeded };
}

/** Preview only; uses the same cent allocation and cycle rules as persisted purchases. */
export function previewCardPurchase(card: Pick<CreditCard, 'closingDay' | 'dueDay'>, amount: number, count: string, date: string | null) {
  if (!date || !/^\d{1,3}$/.test(count)) return null;
  const installments = Number(count);
  if (!Number.isSafeInteger(amount) || installments < 1 || installments > 360 || amount < installments) return null;
  try {
    const minimumInCents = Math.floor(amount / installments);
    return { installments, minimumInCents, maximumInCents: minimumInCents + (amount % installments ? 1 : 0),
      firstDueDate: getCreditCardInvoiceDates(card, date).dueDate,
      lastDueDate: getCreditCardInvoiceDates(card, date, installments - 1).dueDate };
  } catch { return null; }
}

/** Cadastros de benefícios anteriores ficam acessíveis apenas na manutenção da listagem. */
export function partitionAccountsForManagement(accounts: readonly Account[], showInactive: boolean) {
  return { ordinary: accounts.filter(a => a.type !== 'benefit' && (a.isActive || showInactive)),
    legacyBenefits: accounts.filter(a => a.type === 'benefit'),
    hasInactive: accounts.some(a => a.type !== 'benefit' && !a.isActive) };
}

/** Soma a disponibilidade individual; excesso de um cartão não consome limite de outro. */
export function summarizeCardAvailability(cards: CreditCard[], purchases: CreditCardPurchase[], payments: CreditCardPayment[], today: string) {
  return cards.filter(card => card.isActive).reduce((sum, card) => sum + cardLimitDetails(card, purchases, payments, today).available, 0);
}
