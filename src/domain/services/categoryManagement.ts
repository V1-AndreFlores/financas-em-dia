import { categoryPreferences } from './categoryPreferences';
import type { AppSnapshot } from '../entities/AppSnapshot';
import type { Category } from '../entities/Category';
import { addMissingDefaults, categoryTypesOverlap, normalizedCategoryName } from './categoryCatalog';
import { supportsCategoryType, validateCategoryHierarchy } from './categoryHierarchy';
import { addMissingSubcategories } from './subcategoryCatalog';
import { validateIncomeRecords } from './incomeManagement';
import { validateBudgets } from './budgetManagement';
import { validateCreditCardPurchases } from './creditCardPurchases';

const protectedIds = new Set(['category-other', 'category-salary', 'category-extra-income', 'category-refund']);
export const isProtectedCategory = (id: string): boolean => protectedIds.has(id);
export type CategoryOperation = { kind: 'save'; draft: Category } | { kind: 'toggle'; id: string; active: boolean } |
  { kind: 'delete'; id: string } | { kind: 'restoreDefaults' } | { kind: 'restoreSubcategories' };

/** Include the future model even when the current occurrence was reclassified. */
export function categoryUsage(snapshot: Pick<AppSnapshot, 'transactions' | 'budgets' | 'creditCardPurchases' | 'incomeRecords'>, id: string) {
  const transactions = snapshot.transactions.filter(t => t.categoryId === id).length;
  const recurring = new Set(snapshot.transactions.filter(t => t.recurring?.template?.categoryId === id).map(t => t.recurring!.groupId)).size;
  const budgets = (snapshot.budgets ?? []).filter(b => b.categoryId === id).length;
  const purchases = (snapshot.creditCardPurchases ?? []).filter(p => p.categoryId === id).length;
  const receipts=(snapshot.incomeRecords??[]).reduce((n,r)=>n+r.receipts.filter(p=>p.categoryId===id).length,0);
  return { transactions, recurring, budgets, purchases, receipts, linked: transactions + recurring + budgets + purchases + receipts > 0 };
}

export function planCategoryOperation(snapshot: AppSnapshot, operation: CategoryOperation): Category[] {
  const current = snapshot.categories;
  validateCategoryHierarchy(current);
  if (operation.kind === 'restoreDefaults') return addMissingDefaults(current);
  if (operation.kind === 'restoreSubcategories') return addMissingSubcategories(current);
  const id = operation.kind === 'save' ? operation.draft.id : operation.id;
  const old = current.find(c => c.id === id);
  const children = current.filter(c => c.parentId === id);
  const sameScope = (c: Category, draft: Category) => c.id !== draft.id && c.parentId === draft.parentId && categoryTypesOverlap(c.type, draft.type) && normalizedCategoryName(c.name) === normalizedCategoryName(draft.name);
  if (operation.kind === 'delete' || operation.kind === 'toggle') {
    if (!old) throw new Error('Categoria não encontrada.');
    if (isProtectedCategory(id)) throw new Error('Esta categoria é utilizada automaticamente pelo aplicativo.');
    if (operation.kind === 'delete') {
      if (children.length) throw new Error('Trate as subcategorias antes de excluir a categoria principal.');
      if (categoryUsage(snapshot, id).linked) throw new Error('Categoria vinculada a registros financeiros. Inative-a ou altere os vínculos antes de excluir.');
      return current.filter(c => c.id !== id);
    }
    if (operation.active && old.parentId && !current.some(c => c.id === old.parentId && c.isActive)) throw new Error('Reative primeiro a categoria principal.');
    if (operation.active && current.some(c => c.isActive && sameScope(c,old))) throw new Error('Já existe uma categoria ativa equivalente.');
    // Deactivate children with the parent; reactivation is explicit for each child.
    const next = current.map(c => c.id === id ? { ...c, isActive: operation.active } : !operation.active && c.parentId === id && c.isActive ? { ...c, isActive: false } : c);
    validateCategoryHierarchy(next);
    return next;
  }
  const draft = operation.draft;
  const name = draft.name.trim();
  if (!draft.id.trim() || !name || name.length > 50 || !['expense', 'income', 'both'].includes(draft.type)) throw new Error('Informe nome e tipo válidos.');
  if (!old && (!Number.isFinite(Date.parse(draft.createdAt)) || isProtectedCategory(id) || draft.isDefault)) throw new Error('Identificador reservado.');
  if (isProtectedCategory(id) && (draft.type !== old?.type || draft.isActive !== old?.isActive || draft.parentId !== undefined)) throw new Error('Preserve o tipo e a situação da categoria utilizada pelo aplicativo.');
  if (old && Boolean(old.parentId) !== Boolean(draft.parentId)) throw new Error('Não é permitido converter categorias principais em subcategorias ou vice-versa.');
  const linked = Boolean(old && categoryUsage(snapshot, id).linked);
  if (old && old.type !== draft.type && (linked || children.length)) throw new Error('Categoria vinculada. Preserve o tipo para manter o histórico e os modelos de recorrência.');
  if (old && old.parentId !== draft.parentId && linked) throw new Error('Subcategoria vinculada. Reclassifique os registros antes de transferi-la.');
  if (draft.parentId !== undefined) {
    const parent = current.find(c => c.id === draft.parentId);
    if (!parent || parent.parentId !== undefined || parent.id === id || !supportsCategoryType(parent.type, draft.type) || ((!old || old.parentId !== draft.parentId) && !parent.isActive)) throw new Error('Selecione uma categoria principal ativa e de tipo compatível.');
  }
  if (current.some(c => sameScope(c,{...draft,name})) && (!old || normalizedCategoryName(old.name) !== normalizedCategoryName(name) || old.type !== draft.type || old.parentId !== draft.parentId)) throw new Error('Já existe uma categoria equivalente neste grupo, inclusive entre as inativas.');
  const preferences = categoryPreferences(draft);
  const previous = old && (({color,icon,favorite,sortOrder,...rest})=>rest)(old);
  const next: Category = previous ? { ...previous, ...preferences, name, type: draft.type, ...(draft.parentId !== undefined ? {parentId:draft.parentId} : {}) } : { id, ...preferences, name, type: draft.type, ...(draft.parentId !== undefined ? {parentId:draft.parentId} : {}), isDefault: false, isActive: true, createdAt: draft.createdAt };
  const result = old ? current.map(c => c.id === id ? next : c) : [...current, next];
  validateCategoryHierarchy(result);
  return result;
}

/** Explicitly move references only, never money, dates, invoice payments or automatic categories. */
export function planSubcategoryReclassification(snapshot: AppSnapshot, fromId: string, toId: string): AppSnapshot {
  const source = snapshot.categories.find(c => c.id === fromId);
  const target = snapshot.categories.find(c => c.id === toId);
  if (!source?.parentId || !target?.isActive || fromId === toId || !supportsCategoryType(target.type, source.type)) throw new Error('Selecione uma classificação de destino ativa e compatível.');
  if (!categoryUsage(snapshot, fromId).linked) throw new Error('Não há registros vinculados para reclassificar.');
  const transactions = snapshot.transactions.map(t => {
    const direct = t.categoryId === fromId;
    const template = t.recurring?.template?.categoryId === fromId;
    if (!direct && !template) return t;
    if (t.transferId || (direct && !supportsCategoryType(target.type,t.type)) || (template && !supportsCategoryType(target.type,t.recurring!.template!.type))) throw new Error('Registro incompatível com o destino.');
    return { ...t, ...(direct ? {categoryId:toId} : {}), ...(template ? {recurring:{...t.recurring!,template:{...t.recurring!.template!,categoryId:toId}}} : {}) };
  });
  const budgets = snapshot.budgets?.map(b => b.categoryId === fromId ? {...b,categoryId:toId} : b);
  const purchases = snapshot.creditCardPurchases?.map(p => p.categoryId === fromId ? {...p,categoryId:toId} : p);
  const incomeRecords=snapshot.incomeRecords?.map(r=>({...r,receipts:r.receipts.map(p=>p.categoryId===fromId?{...p,categoryId:toId}:p)}));
  if (incomeRecords) validateIncomeRecords(incomeRecords,snapshot.accounts,snapshot.categories);
  if (budgets) validateBudgets(budgets,snapshot.categories);
  if (purchases) validateCreditCardPurchases(purchases,snapshot.creditCards ?? [],snapshot.categories);
  return { ...snapshot, transactions, ...(incomeRecords?{incomeRecords}:{}), ...(budgets ? {budgets} : {}), ...(purchases ? {creditCardPurchases:purchases} : {}) };
}
