import { categoryPaths } from './categoryHierarchy';
import type { Budget } from '../entities/Budget';
import type { Category } from '../entities/Category';
import type { PlanningData } from './financialPlanning';
import { addDaysToIso, addMonthsToIso, parseIsoDate } from '../../shared/utils/date';
import { withCardPaymentTransactions } from './creditCardPayments';
import { withDebtPaymentTransactions } from './debtPayments';
import { withIncomeTransactions } from './incomeManagement';
import { extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';

export function budgetCycleEnd(start: string): string {
  const date = typeof start === 'string' && parseIsoDate(start);
  if (!date || date.getDate() > 28) throw new Error('Informe um início de ciclo válido, entre os dias 1 e 28.');
  const next = addMonthsToIso(start, 1);
  if (!parseIsoDate(next)) throw new Error('Ciclo fora do intervalo suportado.');
  const end = addDaysToIso(next, -1);
  if (!parseIsoDate(end) || end < start) throw new Error('Ciclo fora do intervalo suportado.');
  return end;
}
const validId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v;
const validAmount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 1_000_000_000_000;
export function validateBudgets(value: unknown, categories: Category[]): Budget[] {
  if (!Array.isArray(value) || value.length > 5000) throw new Error('Orçamentos inválidos ou limite de registros excedido.');
  const eligible = new Set(categories.filter(c => c.type !== 'income').map(c => c.id));
  const ids = new Set<string>();
  const byCategory = new Map<string, Budget[]>();
  const result = value.map((raw: unknown): Budget => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Orçamento inválido.');
    const b = raw as Record<string, unknown>;
    if (Object.keys(b).some(k => !['id','categoryId','cycleStart','limitInCents'].includes(k)) || !validId(b.id) || ids.has(b.id) || !validId(b.categoryId) || !eligible.has(b.categoryId) || typeof b.cycleStart !== 'string' || !validAmount(b.limitInCents)) throw new Error('Informe categoria, ciclo e limite válidos.');
    budgetCycleEnd(b.cycleStart);
    const budget = { id: b.id, categoryId: b.categoryId, cycleStart: b.cycleStart, limitInCents: b.limitInCents };
    ids.add(b.id);
    const group = byCategory.get(b.categoryId) ?? [];
    group.push(budget); byCategory.set(b.categoryId, group);
    return budget;
  });
  for (const group of byCategory.values()) {
    group.sort((a,b) => a.cycleStart.localeCompare(b.cycleStart));
    for (let i=1; i<group.length; i++) if (group[i]!.cycleStart <= budgetCycleEnd(group[i-1]!.cycleStart)) throw new Error('Já existe orçamento desta categoria em um ciclo sobreposto.');
  }
  return result;
}
export type BudgetOperation = { type: 'save'; draft: Budget } | { type: 'delete'; id: string } | { type: 'copy'; from: string; ids: string[] };
export function planBudgetOperation(current: Budget[], categories: Category[], operation: BudgetOperation): Budget[] {
  if (operation.type === 'delete') {
    if (!current.some(b => b.id === operation.id)) throw new Error('Orçamento não encontrado.');
    return validateBudgets(current.filter(b => b.id !== operation.id), categories);
  }
  if (operation.type === 'save') {
    const old = current.find(b => b.id === operation.draft.id);
    if (!old || old.categoryId !== operation.draft.categoryId || old.cycleStart !== operation.draft.cycleStart) {
      if (!categories.some(c => c.id === operation.draft.categoryId && c.isActive && c.type !== 'income')) throw new Error('Selecione uma categoria de despesa ativa.');
    }
    if (old && (old.categoryId !== operation.draft.categoryId || old.cycleStart !== operation.draft.cycleStart)) throw new Error('Preserve a categoria e o ciclo do orçamento existente.');
    return validateBudgets(old ? current.map(b => b.id === old.id ? operation.draft : b) : [...current, operation.draft], categories);
  }
  budgetCycleEnd(operation.from);
  const next = addMonthsToIso(operation.from, 1);
  const sources = current.filter(b => b.cycleStart === operation.from && categories.some(c => c.id === b.categoryId && c.isActive) && !current.some(n => n.cycleStart === next && n.categoryId === b.categoryId));
  if (!sources.length || sources.length !== operation.ids.length) throw new Error('Não há novos orçamentos ativos a copiar ou os dados mudaram.');
  return validateBudgets([...current, ...sources.map((b,i) => ({...b, id: operation.ids[i]!, cycleStart: next}))], categories);
}
function add(a: number, b: number): number {
  const total = a+b;
  if (!Number.isSafeInteger(b) || !Number.isSafeInteger(total)) throw new Error('Total fora do intervalo financeiro suportado.');
  return total;
}
/** Despesas bancárias pelo regime de caixa cadastrado. Benefícios, transferências e compras de cartão não são somados ao pagamento da fatura. */
export function buildBudgetProgress(data: PlanningData, budgets: readonly Budget[], asOf: string) {
  if (!parseIsoDate(asOf)) throw new Error('Data de referência inválida.');
  if (!budgets.length) return [];
  const accounts = new Set(data.accounts.filter(a => a.type !== 'benefit').map(a => a.id));
  const names = categoryPaths(data.categories);
  const parentById = new Map(data.categories.map(c => [c.id, c.parentId]));
  // O orçamento também deve incluir recorrências ainda não materializadas no ciclo consultado.
  const horizon = budgets.reduce((end, b) => {
    const next = budgetCycleEnd(b.cycleStart);
    return next > end ? next : end;
  }, budgets[0]!.cycleStart);
  const projectedRecurrences = extendOpenEndedRecurringTransactions(data.transactions, horizon).filter(t => t.date <= horizon);
  const movements = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions([...data.transactions, ...projectedRecurrences], data.creditCardPayments ?? [], data.creditCards ?? []), data.debts ?? []), data.incomeRecords ?? [], data.categories);
  const groups = new Map<string, typeof movements>();
  for (const t of movements) {
    if (t.type !== 'expense' || t.transferId || !accounts.has(t.accountId)) continue;
    const parent = parentById.get(t.categoryId);
    for (const id of parent ? [t.categoryId,parent] : [t.categoryId]) {
      const group = groups.get(id) ?? []; group.push(t); groups.set(id,group);
    }
  }
  return budgets.map(b => {
    const end = budgetCycleEnd(b.cycleStart);
    let paid = 0, pending = 0;
    for (const t of groups.get(b.categoryId) ?? []) {
      if (t.date < b.cycleStart || t.date > end) continue;
      if (t.status === 'paid' && t.date <= asOf) paid = add(paid,t.amountInCents); else pending = add(pending,t.amountInCents);
    }
    const projected = add(paid,pending);
    return { ...b, categoryName: names.get(b.categoryId) ?? 'Sem categoria', end, paid, pending, projected,
      remaining: b.limitInCents - paid, projectedRemaining: b.limitInCents - projected,
      ratio: paid/b.limitInCents, projectedRatio: projected/b.limitInCents,
      status: paid > b.limitInCents ? 'exceeded' as const : projected > b.limitInCents ? 'risk' as const : 'within' as const };
  }).sort((a,b) => a.cycleStart.localeCompare(b.cycleStart) || a.categoryName.localeCompare(b.categoryName));
}
export const BUDGET_STATUS = { exceeded: 'Excedido', risk: 'Previsão de excesso', within: 'Dentro do limite' };
