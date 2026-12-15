import type { Account } from '../entities/Account';
import type { FinancialTransaction, TransactionStatus } from '../entities/Transaction';
import { createId } from '../../shared/utils/createId';
import { parseIsoDate, todayIsoDate } from '../../shared/utils/date';

export interface TransferDraft {
  sourceId: string;
  destinationId: string;
  amountInCents: number;
  date: string;
  description: string;
  status: TransactionStatus;
  notes?: string;
}

export type TransferOperation = { kind: 'save'; transferId?: string; draft: TransferDraft } | { kind: 'delete'; transferId: string };

/** Cada transferência tem exatamente duas contrapartidas inseparáveis. */
export function validateTransferPairs(items: FinancialTransaction[], accounts?: Account[]): void {
  const groups = new Map<string, FinancialTransaction[]>();
  const byAccount = accounts ? new Map(accounts.map(account => [account.id, account])) : undefined;
  for (const item of items) {
    if (item.transferId === undefined) continue;
    const account = byAccount?.get(item.accountId);
    if (byAccount && (!account || account.type === 'benefit' || item.date < account.initialBalanceDate)) throw new Error('Conta ou data de transferência inválida.');
    if (typeof item.transferId !== 'string' || !item.transferId.trim() || item.recurring || item.installment || item.entryMode !== 'single' ||
      item.categoryId !== 'category-other' || !Number.isSafeInteger(item.amountInCents) || item.amountInCents <= 0 ||
      !parseIsoDate(item.date)) throw new Error('Transferência inválida.');
    const group = groups.get(item.transferId) ?? [];
    group.push(item);
    groups.set(item.transferId, group);
  }
  for (const group of groups.values()) {
    const [a, b] = group;
    if (group.length !== 2 || !a || !b || a.type === b.type || a.accountId === b.accountId ||
      a.amountInCents !== b.amountInCents || a.date !== b.date || a.status !== b.status ||
      a.description !== b.description || a.notes !== b.notes || a.id === b.id) throw new Error('Transferência sem contrapartida válida.');
  }
}

export function planTransfer(items: FinancialTransaction[], accounts: Account[], operation: TransferOperation): FinancialTransaction[] {
  validateTransferPairs(items, accounts);
  const id = operation.transferId;
  if (id !== undefined && !id.trim()) throw new Error('Identificador de transferência inválido.');
  const existing = id ? items.filter(item => item.transferId === id) : [];
  if (id && existing.length !== 2) throw new Error('Transferência não encontrada.');
  if (operation.kind === 'delete') return items.filter(item => item.transferId !== id);
  const { draft } = operation;
  const source = accounts.find(account => account.id === draft.sourceId);
  const destination = accounts.find(account => account.id === draft.destinationId);
  if (!source?.isActive || !destination?.isActive || source.id === destination.id ||
    source.type === 'benefit' || destination.type === 'benefit') throw new Error('Selecione duas contas ou carteiras ativas, sem benefícios.');
  if (!Number.isSafeInteger(draft.amountInCents) || draft.amountInCents <= 0 || !draft.description.trim() ||
    draft.description.length > 100 || (draft.notes?.length ?? 0) > 250 ||
    !parseIsoDate(draft.date) || draft.date < source.initialBalanceDate || draft.date < destination.initialBalanceDate ||
    (draft.status !== 'paid' && draft.status !== 'pending') || (draft.status === 'paid' && draft.date > todayIsoDate())) {
    throw new Error('Informe valor, descrição, situação e data válidos (a partir dos saldos iniciais; efetivadas até hoje).');
  }
  const transferId = id ?? createId('transfer');
  if (!id && items.some(item => item.transferId === transferId)) throw new Error('Não foi possível gerar o identificador.');
  const now = new Date().toISOString();
  const pair = (['expense', 'income'] as const).map(type => {
    const old = existing.find(item => item.type === type);
    return { id: old?.id ?? `${transferId}-${type}`, transferId, type,
      accountId: type === 'expense' ? source.id : destination.id, categoryId: 'category-other',
      description: draft.description.trim(), amountInCents: draft.amountInCents, date: draft.date,
      status: draft.status, notes: draft.notes?.trim() || undefined, entryMode: 'single' as const,
      createdAt: old?.createdAt ?? now, updatedAt: now };
  });
  const remaining = items.filter(item => !id || item.transferId !== id);
  if (remaining.some(item => pair.some(leg => leg.id === item.id))) throw new Error('Identificador duplicado.');
  return [...remaining, ...pair];
}
