import type { AppSnapshot, LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import { validateTransferPairs } from '../../domain/services/transferManagement';
import { parseIsoDate } from '../../shared/utils/date';
import { normalizeAppSnapshot } from './normalizeAppSnapshot';

export function canonicalSnapshotValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalSnapshotValue).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalSnapshotValue(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Rejeita versões desconhecidas e dados que seriam descartados pela normalização. */
export function validateRecoveryBackup(value: unknown): LocalRecoveryBackup {
  const invalid = () => new Error('A cópia de recuperação é inválida ou incompatível.');
  if (!value || typeof value !== 'object') throw invalid();
  const backup = value as Partial<LocalRecoveryBackup>;
  if (backup.formatVersion !== 1 || typeof backup.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(backup.createdAt)) || backup.snapshot?.version !== 3) throw invalid();
  const snapshot = normalizeAppSnapshot(backup.snapshot);
  // Permite somente a migração da preferência booleana de conta principal em backups anteriores.
  const previous = backup.snapshot;
  const comparable = Array.isArray(previous.accounts) && previous.accounts.every(a => a && typeof a.isDefault === 'boolean')
    ? { ...previous, accounts: previous.accounts.map((a,i) => ({ ...a, isDefault: snapshot.accounts[i]?.isDefault ?? a.isDefault })) }
    : previous;
  if (canonicalSnapshotValue(snapshot) !== canonicalSnapshotValue(comparable) || snapshot.settings.appLockMode !== 'none') throw invalid();
  assertSnapshotIntegrity(snapshot);
  return { formatVersion: 1, createdAt: backup.createdAt, snapshot };
}

/** Integridade referencial compartilhada entre inicialização e recuperação. */
export function assertSnapshotIntegrity(snapshot: AppSnapshot): void {
  const invalid = () => new Error('Dados financeiros inválidos ou incompatíveis.');
  const accountIds = new Set(snapshot.accounts.map((account) => account.id));
  const categoryIds = new Set(snapshot.categories.map((category) => category.id));
  if (accountIds.size !== snapshot.accounts.length || categoryIds.size !== snapshot.categories.length ||
      new Set(snapshot.transactions.map((transaction) => transaction.id)).size !== snapshot.transactions.length ||
      snapshot.accounts.some((account) => !Number.isSafeInteger(account.initialBalanceInCents) || !parseIsoDate(account.initialBalanceDate)) ||
      snapshot.transactions.some((transaction) => !Number.isSafeInteger(transaction.amountInCents) || transaction.amountInCents < 0 ||
        !parseIsoDate(transaction.date) || !accountIds.has(transaction.accountId) || !categoryIds.has(transaction.categoryId) ||
        (transaction.recurring?.template && (!accountIds.has(transaction.recurring.template.accountId) ||
          !categoryIds.has(transaction.recurring.template.categoryId))))) throw invalid();
  validateTransferPairs(snapshot.transactions, snapshot.accounts);
}
