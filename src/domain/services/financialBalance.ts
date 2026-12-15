import type { Account } from '../entities/Account';
import type { FinancialTransaction } from '../entities/Transaction';

export interface AccountBalance {
  accountId: string;
  hasOpeningBalance: boolean;
  balanceInCents: number;
  projectedBalanceInCents: number;
  pendingIncomeInCents: number;
  pendingExpensesInCents: number;
  availableOwnFundsInCents: number;
  overdraftLimitInCents: number;
  overdraftUsedInCents: number;
  overdraftAvailableInCents: number;
}

export function calculateAccountBalances(accounts: Account[], transactions: FinancialTransaction[], date: string): AccountBalance[] {
  const byId = new Map(accounts.map((account) => [account.id, {
    accountId: account.id,
    hasOpeningBalance: account.initialBalanceDate <= date,
    balanceInCents: account.initialBalanceDate <= date ? account.initialBalanceInCents : 0,
    projectedBalanceInCents: 0,
    pendingIncomeInCents: 0,
    pendingExpensesInCents: 0,
    availableOwnFundsInCents: 0,
    overdraftLimitInCents: account.overdraftLimitInCents ?? 0,
    overdraftUsedInCents: 0,
    overdraftAvailableInCents: 0,
  }]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  for (const transaction of transactions) {
    const balance = byId.get(transaction.accountId);
    const account = accountById.get(transaction.accountId);
    if (!balance || !account || transaction.date > date) continue;
    if (transaction.status === 'paid') {
      if (transaction.date >= account.initialBalanceDate) {
        balance.balanceInCents += transaction.type === 'income' ? transaction.amountInCents : -transaction.amountInCents;
      }
    } else if (transaction.type === 'income') {
      balance.pendingIncomeInCents += transaction.amountInCents;
    } else {
      balance.pendingExpensesInCents += transaction.amountInCents;
    }
  }
  for (const [id, balance] of byId) {
    const account = accountById.get(id)!;
    balance.projectedBalanceInCents = balance.balanceInCents + balance.pendingIncomeInCents - balance.pendingExpensesInCents;
    if (balance.hasOpeningBalance) {
      const adjustment = (account.balanceAdjustments ?? []).filter(a => a.date <= date).reduce((total,a) => total + a.differenceInCents, 0);
      balance.balanceInCents += adjustment;
      balance.projectedBalanceInCents += adjustment;
      if (!Number.isSafeInteger(balance.balanceInCents) || !Number.isSafeInteger(balance.projectedBalanceInCents)) throw new Error('Saldo fora do intervalo suportado.');
    }
    if (!balance.hasOpeningBalance) continue;
    balance.availableOwnFundsInCents = account.isActive ? Math.max(0, balance.balanceInCents) : 0;
    balance.overdraftUsedInCents = Math.min(balance.overdraftLimitInCents, Math.max(0, -balance.balanceInCents));
    balance.overdraftAvailableInCents = account.isActive ? Math.max(0, balance.overdraftLimitInCents - balance.overdraftUsedInCents) : 0;
  }
  return [...byId.values()];
}

export function calculateFinancialBalanceSummary(accounts: Account[], transactions: FinancialTransaction[], periodEnd: string) {
  const byId = new Map(calculateAccountBalances(accounts, transactions, periodEnd).map((balance) => [balance.accountId, balance]));
  const total = {
    consolidatedBalanceInCents: 0, projectedBalanceInCents: 0,
    pendingIncomeThroughPeriodEndInCents: 0, pendingExpensesThroughPeriodEndInCents: 0,
    bankBalanceInCents: 0, benefitBalanceInCents: 0,
    availableOwnFundsInCents: 0, availableBenefitsInCents: 0,
    overdraftUsedInCents: 0, overdraftAvailableInCents: 0, unknownAccountCount: 0,
  };
  for (const account of accounts) {
    const balance = byId.get(account.id)!;
    if (!balance.hasOpeningBalance) total.unknownAccountCount++;
    total.consolidatedBalanceInCents += balance.balanceInCents;
    total.projectedBalanceInCents += balance.projectedBalanceInCents;

    if (account.type === 'benefit') {
      total.benefitBalanceInCents += balance.balanceInCents;
      total.availableBenefitsInCents += balance.availableOwnFundsInCents;
    } else {
      total.bankBalanceInCents += balance.balanceInCents;
      total.availableOwnFundsInCents += balance.availableOwnFundsInCents;
      total.overdraftUsedInCents += balance.overdraftUsedInCents;
      total.overdraftAvailableInCents += balance.overdraftAvailableInCents;
    }
  }
  const knownAccounts = new Set(accounts.map(account => account.id));
  for (const item of transactions) {
    if (item.transferId || item.status !== 'pending' || item.date > periodEnd || !knownAccounts.has(item.accountId)) continue;
    if (item.type === 'income') total.pendingIncomeThroughPeriodEndInCents += item.amountInCents;
    else total.pendingExpensesThroughPeriodEndInCents += item.amountInCents;
  }
  return total;
}
