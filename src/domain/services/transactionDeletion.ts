import type { FinancialTransaction } from '../entities/Transaction';

export type TransactionDeletionScope = 'single' | 'following' | 'all';

export interface TransactionDeletionPlan {
  items: FinancialTransaction[];
  deletedCount: number;
  preservedPaidCount: number;
  endsRecurrence: boolean;
}

function sameSeries(a: FinancialTransaction, b: FinancialTransaction): boolean {
  if (a.recurring) return b.recurring?.groupId === a.recurring.groupId;
  if (a.installment) return b.installment?.groupId === a.installment.groupId;
  return a.id === b.id;
}

function occurrence(transaction: FinancialTransaction): number {
  return transaction.recurring?.current ?? transaction.installment?.current ?? 1;
}

/** Escopos coletivos afetam somente pendências, inclusive fora do ciclo exibido. */
export function planTransactionDeletion(
  items: FinancialTransaction[],
  id: string,
  scope: TransactionDeletionScope,
): TransactionDeletionPlan {
  const selected = items.find((item) => item.id === id);
  if (!selected) throw new Error('Lançamento não encontrado.');
  if (selected.transferId) throw new Error('Utilize a edição de transferência para alterar as duas contrapartidas.');
  if (scope !== 'single' && !selected.recurring && !selected.installment) {
    throw new Error('Este lançamento não pertence a uma série.');
  }
  const group = items.filter((item) => sameSeries(selected, item));
  const openEnded = group.some((item) => item.recurring?.isOpenEnded);
  const endsRecurrence = scope !== 'single' && openEnded;
  const inScope = group.filter((item) => scope === 'single' ? item.id === id :
    scope === 'all' || occurrence(item) >= occurrence(selected));
  const removed = inScope.filter((item) => scope === 'single' || item.status === 'pending');
  const removedIds = new Set(removed.map((item) => item.id));
  const remaining = group.filter((item) => !removedIds.has(item.id));
  if (scope === 'single' && openEnded && remaining.length === 0) {
    throw new Error('Encerre a recorrência antes de excluir sua última ocorrência.');
  }
  // A união preserva exclusões anteriores, inclusive em snapshots legados inconsistentes.
  const excluded = [...new Set(group.flatMap((item) => item.recurring?.excludedOccurrences ?? [])
    .concat(removed.map(occurrence)))].sort((a, b) => a - b);
  const total = remaining.reduce((max, item) => Math.max(max, occurrence(item)), 1);
  const now = new Date().toISOString();
  const next = items.filter((item) => !removedIds.has(item.id)).map((item) => {
    if (!item.recurring || !sameSeries(selected, item) || !openEnded) return item;
    return {
      ...item,
      // Encerrar a série inteira impede que um registro efetivado posterior reative a geração.
      recurring: endsRecurrence
        ? { ...item.recurring, isOpenEnded: false, total, template: undefined }
        : { ...item.recurring, excludedOccurrences: excluded },
      updatedAt: now,
    };
  });
  return { items: next, deletedCount: removed.length,
    preservedPaidCount: inScope.length - removed.length, endsRecurrence };
}
