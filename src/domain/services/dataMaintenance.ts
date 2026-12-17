import type { AppSnapshot, LocalRecoveryBackup } from '../entities/AppSnapshot';

/** Exclui todas as ocorrências e ajustes de saldo, mantendo os saldos iniciais e os cadastros. */
export function clearFinancialTransactions(snapshot: AppSnapshot): AppSnapshot {
  const { goals: _goals, budgets: _budgets, incomeRecords: _income, debts: _debts, creditCardPurchases: _purchases, creditCardPayments: _payments, ...remaining } = snapshot;
  const cards = remaining.creditCards?.map(({ plannedPayments: _plans, ...card }) => card);
  return { ...remaining, ...(cards ? {creditCards: cards} : {}), accounts: remaining.accounts.map(({ balanceAdjustments: _adjustments, ...account }) => account), transactions: [] };
}

export function createRecoveryBackup(snapshot: AppSnapshot): LocalRecoveryBackup {
  return {
    formatVersion: 1,
    createdAt: new Date().toISOString(),
    // O método de bloqueio pertence ao dispositivo, não à cópia.
    snapshot: { ...snapshot, settings: { ...snapshot.settings, appLockMode: 'none' } },
  };
}

export function restoreRecoverySnapshot(
  backup: LocalRecoveryBackup,
  current: AppSnapshot,
): AppSnapshot {
  return {
    ...backup.snapshot,
    settings: { ...backup.snapshot.settings, appLockMode: current.settings.appLockMode },
  };
}
