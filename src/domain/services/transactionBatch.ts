import type { Account } from '../entities/Account';
import type { Category } from '../entities/Category';
import type { FinancialTransaction, RecurrenceTemplate, TransactionStatus } from '../entities/Transaction';
import { parseIsoDate, todayIsoDate } from '../../shared/utils/date';
import { planTransactionTiming, validateTransactionTiming } from './transactionTiming';
import { validateTransactionEdit } from './transactionEditing';

type EditFields = Pick<FinancialTransaction, 'description' | 'amountInCents' | 'date' | 'accountId' | 'categoryId' | 'notes'>;
export type BatchOperation =
  | { kind: 'edit'; changes: Partial<EditFields> }
  | { kind: 'delete' }
  | { kind: 'status'; status: TransactionStatus }
  | { kind: 'settle'; date: string; mode: 'selected' | 'all' };
export interface BatchPlan {
  items: FinancialTransaction[];
  affectedCount: number;
  preservedPaidCount: number;
  settlementTotal: number;
}

export function pendingInstallmentIds(items: FinancialTransaction[], id: string): string[] {
  const selected = items.find(item => item.id === id);
  if (!selected?.installment || selected.type !== 'expense') return [];
  const pending = items.filter(item => item.installment?.groupId === selected.installment?.groupId && item.status === 'pending');
  return pending.some(item => item.type !== 'expense') ? [] : pending.map(item => item.id);
}

/** Seleção explícita: nunca propaga campos ou situação para ocorrências não selecionadas. */
export function planTransactionBatch(items: FinancialTransaction[], ids: string[], operation: BatchOperation,
  accounts: Account[], categories: Category[]): BatchPlan {
  const selectedIds = new Set(ids);
  const selected = items.filter(item => selectedIds.has(item.id));
  if (selected.some(item => item.transferId)) throw new Error('Transferências devem ser processadas individualmente em pares.');
  if (!selected.length || selected.length !== selectedIds.size) throw new Error('Seleção inválida ou desatualizada.');
  if (operation.kind === 'status' && operation.status !== 'paid' && operation.status !== 'pending') throw new Error('Situação inválida.');
  if (operation.kind === 'status' && selected.some(item => item.status !== operation.status &&
      (item.originalDueDate || item.estimatedAmount || (operation.status === 'paid' && item.date > todayIsoDate())))) {
    throw new Error('Confirme individualmente a data e o valor dos lançamentos selecionados.');
  }
  if (operation.kind === 'settle') {
    if (selected.some(item => item.estimatedAmount)) throw new Error('Confirme individualmente o valor das parcelas estimadas.');
    if (!parseIsoDate(operation.date) || operation.date > todayIsoDate()) throw new Error('Informe a data efetiva do pagamento, até hoje.');
    if (selected.some(item => !item.installment || item.status !== 'pending' || item.type !== 'expense')) {
      throw new Error('Selecione somente parcelas de despesas pendentes.');
    }
    if (operation.mode === 'all') {
      const all = pendingInstallmentIds(items, selected[0]!.id);
      if (all.length !== selectedIds.size || all.some(id => !selectedIds.has(id))) throw new Error('A quitação exige todas as parcelas pendentes da mesma série.');
    } else if (operation.mode !== 'selected' || selected.some(item => item.date <= operation.date)) {
      throw new Error('A antecipação exige parcelas com vencimento posterior à data de pagamento.');
    }
  }
  const protectsPaid = operation.kind === 'edit' || operation.kind === 'delete';
  const affected = new Set(selected.filter(item => !protectsPaid || item.status === 'pending').map(item => item.id));
  const preservedPaidCount = selected.length - affected.size;
  const changedGroups = new Set<string>();
  const removedOccurrences = new Map<string, Set<number>>();
  const groups = new Map<string, FinancialTransaction[]>();
  const openTemplates = new Map<string, RecurrenceTemplate>();
  for (const item of items) {
    if (!item.recurring?.isOpenEnded || item.recurring.total !== null) continue;
    const id = item.recurring.groupId;
    const group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
    if (affected.has(item.id) && (operation.kind === 'edit' || operation.kind === 'delete')) changedGroups.add(id);
  }
  for (const id of changedGroups) {
    const group = groups.get(id)!;
    const latest = group.reduce((a, b) => b.recurring!.current > a.recurring!.current ? b : a);
    const { type, description, amountInCents, categoryId, accountId, notes, date } = latest;
    openTemplates.set(id, latest.recurring!.template ?? { type, description, amountInCents, categoryId, accountId, notes, date: latest.originalDueDate ?? date, ...(latest.estimatedAmount ? { estimatedAmount: latest.estimatedAmount } : {}), anchorOccurrence: latest.recurring!.current });
    if (operation.kind === 'delete') {
      if (group.every(item => affected.has(item.id))) throw new Error('Encerre a recorrência aberta antes de excluir todas as suas ocorrências.');
      removedOccurrences.set(id, new Set(group.flatMap(item => [...(item.recurring!.excludedOccurrences ?? []), ...(affected.has(item.id) ? [item.recurring!.current] : [])])));
    }
  }
  let affectedCount = 0;
  let settlementTotal = 0;
  const now = new Date().toISOString();
  const fields = ['description', 'amountInCents', 'date', 'accountId', 'categoryId', 'notes'] as const;
  if (operation.kind === 'edit' && (!Object.keys(operation.changes).length || Object.keys(operation.changes).some(key => !fields.includes(key as typeof fields[number])))) throw new Error('Selecione campos válidos para alteração.');
  const next = items.flatMap(item => {
    let result = item;
    if (affected.has(item.id)) {
      if (operation.kind === 'delete') { affectedCount++; return []; }
      if (operation.kind === 'edit') {
        const candidate = { ...item, ...operation.changes };
        validateTransactionTiming({ ...candidate });
        validateTransactionEdit(candidate, accounts, categories, item);
        if (fields.some(field => candidate[field] !== item[field])) { affectedCount++; result = { ...candidate, updatedAt: now }; }
      } else if (operation.kind === 'status' && item.status !== operation.status) {
        affectedCount++; result = { ...item, status: operation.status, updatedAt: now };
      } else if (operation.kind === 'settle') {
        const candidate = planTransactionTiming(item, { kind: 'confirm', date: operation.date, amountInCents: item.amountInCents }, todayIsoDate());
        validateTransactionEdit(candidate, accounts, categories, item);
        settlementTotal += item.amountInCents;
        if (!Number.isSafeInteger(settlementTotal)) throw new Error('Total de pagamento inválido.');
        affectedCount++; result = { ...candidate, updatedAt: now };
      }
    }
    const template = result.recurring?.isOpenEnded ? openTemplates.get(result.recurring.groupId) : undefined;
    if (template && result.recurring) {
      const excluded = removedOccurrences.get(result.recurring.groupId);
      result = { ...result, recurring: { ...result.recurring, template: { ...template },
        ...(excluded ? { excludedOccurrences: [...excluded].sort((a,b) => a-b) } : {}) } };
    }
    return [result];
  });
  return { items: affectedCount ? next : items, affectedCount, preservedPaidCount, settlementTotal };
}
