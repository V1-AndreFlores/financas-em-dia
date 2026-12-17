import type { Account } from '../entities/Account';
import type { Category } from '../entities/Category';
import type { FinancialTransaction, RecurrenceTemplate } from '../entities/Transaction';
import { parseIsoDate } from '../../shared/utils/date';
import { addRecurrenceDate } from '../../shared/utils/transactionSeries';
import { timingFields, validateTransactionTiming } from './transactionTiming';
import type { TransactionDeletionScope } from './transactionDeletion';

const fields = ['type', 'description', 'amountInCents', 'categoryId', 'accountId', 'notes'] as const;
type Fields = Pick<FinancialTransaction, typeof fields[number]>;

function occurrence(item: FinancialTransaction): number {
  return item.recurring?.current ?? item.installment?.current ?? 1;
}

function sameSeries(a: FinancialTransaction, b: FinancialTransaction): boolean {
  if (a.recurring) return b.recurring?.groupId === a.recurring.groupId;
  if (a.installment) return b.installment?.groupId === a.installment.groupId;
  return a.id === b.id;
}

function dataFields(item: FinancialTransaction): Fields {
  return { type: item.type, description: item.description, amountInCents: item.amountInCents,
    categoryId: item.categoryId, accountId: item.accountId, notes: item.notes };
}

export function validateTransactionEdit(item: Fields & { date: string }, accounts: Account[], categories: Category[], previous?: Fields): void {
  const account = accounts.find((entry) => entry.id === item.accountId);
  const category = categories.find((entry) => entry.id === item.categoryId);
  if (!account || !category || (!account.isActive && previous?.accountId !== item.accountId) ||
      (!category.isActive && previous?.categoryId !== item.categoryId) ||
      (category.type !== 'both' && category.type !== item.type) ||
      (item.type !== 'expense' && item.type !== 'income') ||
      !Number.isSafeInteger(item.amountInCents) || item.amountInCents <= 0 ||
      !item.description.trim() || item.description.length > 80 || (item.notes?.length ?? 0) > 250 ||
      !parseIsoDate(item.date)) throw new Error('Revise os dados, a data, a conta e a categoria dos lançamentos afetados.');
}

export interface TransactionEditPlan {
  items: FinancialTransaction[];
  editedCount: number;
  preservedPaidCount: number;
  updatesFuture: boolean;
}

/** Aplica somente campos alterados; nunca replica situação ou identificadores em uma série. */
export function planTransactionEdit(items: FinancialTransaction[], draft: FinancialTransaction,
  scope: TransactionDeletionScope, accounts: Account[], categories: Category[]): TransactionEditPlan {
  const selected = items.find((item) => item.id === draft.id);
  if (!selected) throw new Error('Lançamento não encontrado.');
  if (selected.transferId) throw new Error('Utilize a edição de transferência para alterar as duas contrapartidas.');
  const collective = scope !== 'single';
  if (collective && !selected.recurring && !selected.installment) throw new Error('Lançamento sem série.');
  if (draft.status !== 'paid' && draft.status !== 'pending') throw new Error('Situação inválida.');
  if (collective && selected.status !== draft.status) throw new Error('Altere a situação somente na opção individual.');
  const changed = Object.fromEntries(fields.filter((key) => draft[key] !== selected[key])
    .map((key) => [key, draft[key]])) as Partial<Fields>;
  const dateChanged = selected.date !== draft.date;
  const timingChanged = timingFields.some(key => selected[key] !== draft[key]);
  if (collective && timingChanged) throw new Error('Altere a previsão ou a confirmação somente neste lançamento.');
  if (dateChanged && !parseIsoDate(draft.date)) throw new Error('Data inválida.');
  if (!Object.keys(changed).length && !dateChanged && !timingChanged && selected.status === draft.status) {
    return { items, editedCount: 0, preservedPaidCount: 0, updatesFuture: false };
  }
  const group = items.filter((item) => sameSeries(selected, item));
  if (collective && dateChanged && group.some(item => item.status === 'pending' && item.originalDueDate)) {
    throw new Error('A série possui datas planejadas ou efetivas. Altere os vencimentos individualmente.');
  }
  const latest = group.reduce((last, item) => occurrence(item) > occurrence(last) ? item : last, selected);
  const open = latest.recurring?.isOpenEnded === true && latest.recurring.total === null;
  const frequency = selected.recurring?.frequency ?? 'monthly';
  const now = new Date().toISOString();
  let template: RecurrenceTemplate | undefined;
  if (open) {
    const previous = latest.recurring?.template ?? { ...dataFields(latest), date: latest.originalDueDate ?? latest.date, ...(latest.estimatedAmount ? { estimatedAmount: latest.estimatedAmount } : {}), anchorOccurrence: occurrence(latest) };
    template = collective ? { ...previous, ...changed,
      ...(dateChanged ? { date: draft.date, anchorOccurrence: occurrence(selected) } : {}) } : previous;
    // A situação de uma ocorrência nunca se propaga à geração futura.
    if (collective) validateTransactionEdit(template, accounts, categories, previous);
  }
  let editedCount = 0;
  let preservedPaidCount = 0;
  const next = items.map((item) => {
    if (!sameSeries(selected, item)) return item;
    const inScope = collective ? scope === 'all' || occurrence(item) >= occurrence(selected) : item.id === selected.id;
    let result = item;
    if (inScope && collective && item.status === 'paid') preservedPaidCount++;
    else if (inScope) {
      const candidate = { ...item, ...changed,
        date: dateChanged ? collective ? addRecurrenceDate(draft.date, occurrence(item) - occurrence(selected), frequency) : draft.date : item.date,
        status: collective ? item.status : draft.status,
        ...(!collective && timingChanged ? Object.fromEntries(timingFields.map(key => [key, draft[key]])) : {}) };
      validateTransactionTiming({ ...candidate });
      validateTransactionEdit(candidate, accounts, categories, item);
      if (candidate.date !== item.date || candidate.status !== item.status || timingFields.some(key => candidate[key] !== item[key]) || fields.some((key) => candidate[key] !== item[key])) {
        editedCount++;
        result = { ...candidate, updatedAt: now };
      }
    }
    if (template && result.recurring?.isOpenEnded) result = { ...result, recurring: { ...result.recurring, template: { ...template } } };
    return result;
  });
  return { items: next, editedCount, preservedPaidCount, updatesFuture: open && collective };
}
