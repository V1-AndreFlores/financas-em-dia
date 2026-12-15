import type { Account } from '../entities/Account';
import type { FinancialTransaction } from '../entities/Transaction';
import { parseIsoDate } from '../../shared/utils/date';

export function supportsOverdraft(type: Account['type']): boolean {
  return type === 'checking' || type === 'digital' || type === 'cash' || type === 'savings';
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
  return previous ? accounts.map((account) => account.id === draft.id ? draft : account) : [...accounts, draft];
}

/** A conta permanece disponível no histórico enquanto houver qualquer referência. */
export function accountHasTransactionLinks(transactions: readonly FinancialTransaction[], id: string): boolean {
  return transactions.some(item => item.accountId === id || item.recurring?.template?.accountId === id);
}

export function planAccountDelete(accounts: Account[], transactions: FinancialTransaction[], id: string): Account[] {
  if (!accounts.some(account => account.id === id)) throw new Error('Conta não encontrada.');
  if (accounts.some(a => a.id === id && a.balanceAdjustments?.length) || accountHasTransactionLinks(transactions, id)) throw new Error('A conta possui lançamentos ou ajustes vinculados. Desative-a para preservar o histórico.');
  return accounts.filter(account => account.id !== id);
}
