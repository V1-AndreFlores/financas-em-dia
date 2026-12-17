import type { Account } from '../entities/Account';
import type { FinancialTransaction } from '../entities/Transaction';
import { parseIsoDate } from '../../shared/utils/date';

export function supportsOverdraft(type: Account['type']): boolean {
  return type === 'checking' || type === 'digital' || type === 'cash' || type === 'savings';
}

/** Somente uma conta ativa não benefício pode ser a principal. Sem preferência inequívoca, não escolha entre várias. */
export function primaryPaymentAccount<T extends Pick<Account, 'isActive' | 'isDefault' | 'type'>>(accounts: readonly T[]): T | undefined {
  const selected = accounts.filter(a => a.isActive && a.type !== 'benefit' && a.isDefault);
  return selected.length === 1 ? selected[0] : undefined;
}

/** Migração idempotente: preserva a escolha válida, e usa a única conta elegível quando houver. */
export function normalizePrimaryAccount(accounts: Account[], preferredId?: string): Account[] {
  const eligible = accounts.filter(a => a.isActive && a.type !== 'benefit');
  const selected = preferredId !== undefined ? eligible.find(a => a.id === preferredId)
    : primaryPaymentAccount(eligible) ?? (eligible.length === 1 ? eligible[0] : undefined);
  if (preferredId !== undefined && !selected) throw new Error('Escolha uma conta ativa que não seja de benefícios.');
  return accounts.map(a => a.isDefault === (a.id === selected?.id) ? a : { ...a, isDefault: a.id === selected?.id });
}

/** Conta prevista, nunca conta efetivamente utilizada; vínculo explícito inválido não é substituído silenciosamente. */
export function resolvePaymentAccount(accounts: readonly Account[], date: string, explicitId?: string) {
  const candidate = explicitId ? accounts.find(a => a.id === explicitId) : primaryPaymentAccount(accounts);
  return candidate?.isActive && candidate.type !== 'benefit' && candidate.initialBalanceDate <= date
    ? { accountId: candidate.id, accountSource: explicitId ? 'explicit' as const : 'primary' as const }
    : undefined;
}

export function planAccountSave(accounts: Account[], transactions: FinancialTransaction[], draft: Account): Account[] {
  const previous = accounts.find((account) => account.id === draft.id);
  if (!draft.name.trim() || !Number.isSafeInteger(draft.initialBalanceInCents) || !parseIsoDate(draft.initialBalanceDate)) {
    throw new Error('Informe nome, saldo inicial e data válidos.');
  }
  if (transactions.some(item => item.transferId && item.accountId === draft.id &&
    (draft.type === 'benefit' || draft.initialBalanceDate > item.date))) {
    throw new Error('A conta possui transferências: mantenha o tipo não benefício e a data de abertura anterior ou igual às movimentações.');
  }
  if (JSON.stringify(draft.balanceAdjustments) !== JSON.stringify(previous?.balanceAdjustments)) throw new Error('Use Ajustar saldo para registrar uma diferença.');
  if (previous?.balanceAdjustments?.length && (draft.initialBalanceDate !== previous.initialBalanceDate || draft.initialBalanceInCents !== previous.initialBalanceInCents || draft.type !== previous.type)) throw new Error('Esta conta possui ajustes de saldo. Preserve o saldo inicial, a data e o tipo para manter o histórico.');
  const limit = draft.overdraftLimitInCents;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit <= 0 || !supportsOverdraft(draft.type))) {
    throw new Error('Limite de cheque especial inválido para este tipo de conta.');
  }
  if (previous?.isActive && !draft.isActive && transactions.some((item) =>
    (item.accountId === draft.id && item.status === 'pending') ||
    (item.recurring?.isOpenEnded && (item.recurring.template?.accountId ?? item.accountId) === draft.id))) {
    throw new Error('Resolva os lançamentos pendentes e encerre ou redirecione as recorrências antes de inativar a conta.');
  }
  const next = previous ? accounts.map((account) => account.id === draft.id ? draft : account) : [...accounts, draft];
  return normalizePrimaryAccount(next, draft.isDefault && draft.isActive && draft.type !== 'benefit' ? draft.id : undefined);
}

/** A conta permanece disponível no histórico enquanto houver qualquer referência. */
export function accountHasTransactionLinks(transactions: readonly FinancialTransaction[], id: string): boolean {
  return transactions.some(item => item.accountId === id || item.recurring?.template?.accountId === id);
}

export function planAccountDelete(accounts: Account[], transactions: FinancialTransaction[], id: string): Account[] {
  if (!accounts.some(account => account.id === id)) throw new Error('Conta não encontrada.');
  if (accounts.some(a => a.id === id && a.balanceAdjustments?.length) || accountHasTransactionLinks(transactions, id)) throw new Error('A conta possui lançamentos ou ajustes vinculados. Desative-a para preservar o histórico.');
  return normalizePrimaryAccount(accounts.filter(account => account.id !== id));
}
