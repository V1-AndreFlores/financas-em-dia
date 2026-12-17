import { isoDateToBr, parseIsoDate } from '../../shared/utils/date';
import type { FinancialTransaction } from '../../domain/entities/Transaction';

export function normalizeTransactionSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}

export function groupTransactionsByDate<T extends { date: string }>(ordered: readonly T[]): { date: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of ordered) {
    const items = groups.get(item.date);
    if (items) items.push(item);
    else groups.set(item.date, [item]);
  }
  return Array.from(groups, ([date, items]) => ({ date, items }));
}

export function resolveChoiceId(current: string, options: readonly { id: string }[], useFirst = false): string {
  if (options.some(option => option.id === current)) return current;
  return useFirst || options.length === 1 ? options[0]?.id ?? '' : '';
}

export type QuickFilter = 'all' | 'pending' | 'paid' | 'income' | 'expense';

/** Keep all quick filters visible, grouping status and movement type on separate rows. */
export function transactionQuickFilterRows(availableWidth: number, fontScale: number): QuickFilter[][] {
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  const width = Number.isFinite(availableWidth) ? Math.max(0, availableWidth) : 0;
  const columns = Math.max(1, Math.min(3, Math.floor((width + 6) / (114 * scale + 6))));
  const groups: QuickFilter[][] = [['all', 'pending', 'paid'], ['income', 'expense']];
  return groups.flatMap(group => {
    const rows: QuickFilter[][] = [];
    for (let index = 0; index < group.length; index += columns) {
      rows.push(group.slice(index, index + columns));
    }
    return rows;
  });
}
export function applyTransactionQuickFilter<T extends { type: 'all' | 'transfer' | 'income' | 'expense'; status: 'all' | 'pending' | 'paid' }>(current: T, filter: QuickFilter): T {
  if (filter === 'all') return { ...current, type: 'all', status: 'all' };
  if (filter === 'pending' || filter === 'paid') return { ...current, status: current.status === filter ? 'all' : filter };
  return { ...current, type: current.type === filter ? 'all' : filter };
}

/** A primeira ocorrência futura não pode ser registrada como efetivada no novo cadastro. */
export function canSaveEntryStatus(status: 'paid' | 'pending', date: string, today: string): boolean {
  return status === 'pending' || date <= today;
}

/** Presentation of the visible records, not an account balance or a cash forecast. */
export function transactionListSummary(items: readonly Pick<FinancialTransaction, 'type' | 'amountInCents' | 'transferId'>[]) {
  return items.reduce((totals, item) => {
    if (!item.transferId) {
      if (item.type === 'income') totals.income += item.amountInCents;
      else totals.expense += item.amountInCents;
    }
    return totals;
  }, { income: 0, expense: 0 });
}

export function transactionDateHeading(value: string) {
  const date = parseIsoDate(value);
  return date ? {
    label: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(date),
    weekday: new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(date),
  } : { label: isoDateToBr(value), weekday: '' };
}

export function transactionDisplayStatus(item: Pick<FinancialTransaction, 'type' | 'status' | 'date' | 'transferId' | 'originalDueDate'>, today: string) {
  if (item.status === 'paid') return { label: item.transferId ? 'Efetivada' : item.type === 'income' ? 'Recebido' : 'Pago', tone: 'income' } as const;
  if (!item.transferId && item.type === 'expense' && (item.originalDueDate ?? item.date) < today) return { label: 'Em atraso', tone: 'expense' } as const;
  return { label: 'Pendente', tone: 'warning' } as const;
}

const categoryIcons = {
  'category-food': 'cart-outline', 'category-home': 'home-outline', 'category-transport': 'car-outline',
  'category-health': 'medkit-outline', 'category-education': 'school-outline', 'category-leisure': 'game-controller-outline',
  'category-subscriptions': 'repeat-outline', 'category-shopping': 'bag-handle-outline',
  'category-salary': 'wallet-outline', 'category-extra-income': 'cash-outline', 'category-refund': 'return-up-back-outline',
} as const;
export function transactionCategoryIcon(item: Pick<FinancialTransaction, 'type' | 'transferId' | 'categoryId'> & { cardPaymentId?: string; debtPaymentId?: string }) {
  if (item.transferId) return 'swap-horizontal-outline' as const;
  if (item.cardPaymentId) return 'card-outline' as const;
  if (item.debtPaymentId) return 'receipt-outline' as const;
  return Object.prototype.hasOwnProperty.call(categoryIcons, item.categoryId)
    ? categoryIcons[item.categoryId as keyof typeof categoryIcons]
    : item.type === 'income' ? 'arrow-up-outline' as const : 'arrow-down-outline' as const;
}

/** Empty selection means all; inactive categories remain available only when already selected. */
export function transactionFilterChoices(items: readonly { id: string; name: string; isActive: boolean }[], selectedId: string | null, includeInactive: boolean) {
  return [{ id: '', name: 'Todas' }, ...items.filter(item => includeInactive || item.isActive || item.id === selectedId)
    .map(item => ({ id: item.id, name: item.isActive ? item.name : `${item.name} (inativa)` }))];
}

/** Prefer only an explicitly configured active default; never silently choose among several. */
export function suggestEntryAccount(current: string, accounts: readonly { id: string; isDefault: boolean; isActive: boolean }[]): string {
  const active = accounts.filter(a => a.isActive);
  return resolveChoiceId(current, active) || (active.filter(a => a.isDefault).length === 1 ? active.find(a => a.isDefault)!.id : '');
}

export function suggestedEntryStatus(status: 'paid' | 'pending', date: string, today: string): 'paid' | 'pending' {
  return date > today ? 'pending' : status;
}

/** Suggest only a single unambiguous category from real, paid entries. Never select automatically. */
export function suggestHistoricalCategory(description: string, type: FinancialTransaction['type'], items: readonly FinancialTransaction[], eligible: readonly {id:string}[], today: string): string | undefined {
  const key = normalizeTransactionSearch(description);
  if (!key) return undefined;
  const ids = new Set(items.filter(t=>t.status==='paid' && t.date<=today && !t.transferId && t.type===type && normalizeTransactionSearch(t.description)===key).map(t=>t.categoryId));
  const id = ids.size===1 ? [...ids][0] : undefined;
  return id && eligible.some(c=>c.id===id) ? id : undefined;
}
