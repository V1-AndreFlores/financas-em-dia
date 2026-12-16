import type { CashMovement } from '../../domain/services/creditCardPayments';
import type { ConsolidatedMovement } from '../../domain/services/financialConsolidation';
import { brDateToIso, getBrDateValidationError, parseIsoDate } from '../../shared/utils/date';

export type DuplicateDraft = Pick<CashMovement, 'type' | 'description' | 'amountInCents' | 'accountId' | 'categoryId' | 'notes'>;

/** A copy is a new single pending entry, never a copy of an existing financial event. */
export function duplicateEntryDraft(item: ConsolidatedMovement): DuplicateDraft | null {
  if (item.commitment || item.transferId || item.cardPaymentId || item.debtPaymentId || item.incomeReceiptId) return null;
  return { type: item.type, description: item.description, amountInCents: item.amountInCents,
    accountId: item.accountId, categoryId: item.categoryId, notes: item.notes };
}

export type DueDestination = { module: 'movement'; id: string }
  | { module: 'cards'; cardId: string; dueDate: string }
  | { module: 'debts'; debtId: string; installment: number };

export function dueDestination(key: string): DueDestination | null {
  const separator = key.indexOf(':');
  if (separator < 0) return null;
  const kind = key.slice(0, separator), value = key.slice(separator + 1);
  if (kind === 'movement') return value ? { module: 'movement', id: value } : null;
  try {
    const pair: unknown = JSON.parse(value);
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || !pair[0]) return null;
    if (kind === 'invoice' && typeof pair[1] === 'string' && parseIsoDate(pair[1])) return { module: 'cards', cardId: pair[0], dueDate: pair[1] };
    if (kind === 'debt' && typeof pair[1] === 'number' && Number.isSafeInteger(pair[1]) && pair[1] > 0) return { module: 'debts', debtId: pair[0], installment: pair[1] };
  } catch { /* invalid destination: never open an unrelated record */ }
  return null;
}

/** All comparisons use explicit editable values, not timestamps or internal IDs. */
export function draftChanged(initial: readonly unknown[], current: readonly unknown[]): boolean {
  return initial.length !== current.length || initial.some((value, index) => !Object.is(value, current[index]));
}

export function entryFieldErrors(input: { description:string; amountInCents:number; date:string; accountId:string; categoryId:string }, accountIds: readonly string[], categoryIds:readonly string[]) {
  return {
    description: !input.description.trim() ? 'Informe uma descrição.' : undefined,
    amount: input.amountInCents <= 0 ? 'Informe um valor maior que zero.' : undefined,
    date: getBrDateValidationError(input.date) ?? (!brDateToIso(input.date) ? 'Informe uma data válida.' : undefined),
    account: !accountIds.includes(input.accountId) ? 'Escolha uma conta ou carteira.' : undefined,
    category: !categoryIds.includes(input.categoryId) ? 'Escolha uma categoria.' : undefined,
  };
}

/** Keep the full form scrollable when fixed controls could consume the useful viewport. */
export function shouldScrollFormActions(height: number, fontScale: number): boolean {
  const scale = Number.isFinite(fontScale) ? Math.max(1,fontScale) : 1;
  return !Number.isFinite(height) || height / scale < 410 || scale >= 1.7;
}
