import type { Account, BalanceAdjustment } from '../entities/Account';
import type { AppSnapshot } from '../entities/AppSnapshot';
import { parseIsoDate } from '../../shared/utils/date';
import { calculateAccountBalances } from './financialBalance';
import { withCardPaymentTransactions } from './creditCardPayments';
import { withDebtPaymentTransactions } from './debtPayments';
import { withIncomeTransactions } from './incomeManagement';

export function validateBalanceAdjustments(value: unknown, openingDate: string): BalanceAdjustment[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('Histórico de ajustes inválido.');
  const ids = new Set<string>();
  let lastDate = openingDate;
  let total = 0;
  return value.map(raw => {
    const a = raw as BalanceAdjustment;
    if (!a || typeof a !== 'object' || Array.isArray(a) || typeof a.id !== 'string' || !a.id.trim() || a.id.length > 128 || ids.has(a.id) ||
        typeof a.date !== 'string' || !parseIsoDate(a.date) || a.date < lastDate ||
        ![a.previousBalanceInCents, a.targetBalanceInCents, a.differenceInCents].every(Number.isSafeInteger) ||
        !a.differenceInCents || a.targetBalanceInCents - a.previousBalanceInCents !== a.differenceInCents ||
        typeof a.reason !== 'string' || !a.reason.trim() || a.reason !== a.reason.trim() || a.reason.length > 120 ||
        typeof a.createdAt !== 'string' || !Number.isFinite(Date.parse(a.createdAt))) throw new Error('Ajuste de saldo inválido.');
    total += a.differenceInCents;
    if (!Number.isSafeInteger(total)) throw new Error('Total de ajustes fora do intervalo suportado.');
    ids.add(a.id); lastDate = a.date;
    return { id:a.id, date:a.date, previousBalanceInCents:a.previousBalanceInCents, targetBalanceInCents:a.targetBalanceInCents, differenceInCents:a.differenceInCents, reason:a.reason, createdAt:a.createdAt };
  });
}

export type BalanceAdjustmentDraft = Pick<BalanceAdjustment, 'id' | 'date' | 'targetBalanceInCents' | 'reason' | 'createdAt'>;
/** Calcula a diferença sobre todos os créditos/débitos efetivados, inclusive módulos vinculados. */
export function planBalanceAdjustment(snapshot: AppSnapshot, accountId: string, draft: BalanceAdjustmentDraft, today: string): Account[] {
  const account = snapshot.accounts.find(a => a.id === accountId);
  if (!account?.isActive || !parseIsoDate(today) || draft.date !== today || account.initialBalanceDate > today) throw new Error('Escolha uma conta ativa com saldo disponível hoje.');
  const movements = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(snapshot.transactions, snapshot.creditCardPayments ?? [], snapshot.creditCards ?? []), snapshot.debts ?? []), snapshot.incomeRecords ?? [], snapshot.categories);
  const previous = calculateAccountBalances([account], movements, today)[0]!.balanceInCents;
  const difference = draft.targetBalanceInCents - previous;
  if (!difference) throw new Error('O saldo informado já coincide com o aplicativo.');
  const adjustments = validateBalanceAdjustments([...(account.balanceAdjustments ?? []), { ...draft, reason:draft.reason.trim(), previousBalanceInCents:previous, differenceInCents:difference }], account.initialBalanceDate);
  return snapshot.accounts.map(a => a.id === accountId ? { ...a, balanceAdjustments:adjustments, updatedAt:draft.createdAt } : a);
}
