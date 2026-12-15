import { compareCategoryOrder } from './categoryPreferences';
import type { Category, CategoryType } from '../entities/Category';
import { normalizedCategoryName, categoryTypesOverlap } from './categoryCatalog';

export const supportsCategoryType = (parent: CategoryType, child: CategoryType): boolean => parent === 'both' || parent === child;
export const categoryParentId = (categories: readonly Category[], id: string): string => categories.find(c => c.id === id)?.parentId ?? id;
export const categoryMatches = (categories: readonly Category[], id: string, filter: string): boolean => id === filter || categoryParentId(categories, id) === filter;
export function categoryPath(categories: readonly Category[], id: string): string {
  const category = categories.find(c => c.id === id);
  if (!category) return 'Sem categoria';
  const parent = category.parentId && categories.find(c => c.id === category.parentId);
  return parent ? `${parent.name} › ${category.name}` : category.name;
}
export function categoryPaths(categories: readonly Category[]): Map<string, string> {
  const byId = new Map(categories.map(c => [c.id, c]));
  return new Map(categories.map(c => [c.id, c.parentId && byId.has(c.parentId) ? `${byId.get(c.parentId)!.name} › ${c.name}` : c.name]));
}

/** Reject orphaned, cyclic, nested or incompatible hierarchies instead of silently flattening them. */
export function validateCategoryHierarchy(categories: readonly Category[]): void {
  const byId = new Map(categories.map(c => [c.id, c]));
  if (byId.size !== categories.length) throw new Error('Identificadores de categorias duplicados.');
  const reserved = new Set(['category-other', 'category-salary', 'category-extra-income', 'category-refund']);
  const siblings = new Map<string, Category[]>();
  for (const c of categories) {
    if (c.parentId === undefined) continue;
    const parent = byId.get(c.parentId);
    if (!parent || parent.id === c.id || parent.parentId !== undefined || reserved.has(c.id) || !supportsCategoryType(parent.type, c.type) || (c.isActive && !parent.isActive)) {
      throw new Error('Hierarquia de categorias inválida.');
    }
    const name = normalizedCategoryName(c.name);
    if (!name || c.name.length > 50) throw new Error('Nome de subcategoria inválido.');
    const key = JSON.stringify([c.parentId,name]);
    const matching = siblings.get(key) ?? [];
    if (matching.some(other=>categoryTypesOverlap(other.type,c.type))) throw new Error('Subcategorias equivalentes no mesmo grupo.');
    matching.push(c); siblings.set(key,matching);
  }
}

/** Keep the full label for a child whose parent is not selectable. */
export function hierarchicalChoices(all: readonly Category[], eligible: readonly Category[] = all) {
  const ids = new Set(eligible.map(c=>c.id));
  return [...eligible].sort(compareCategoryOrder).map(c=>({ id:c.id, color:c.color, icon:c.icon, favorite:c.favorite, sortOrder:c.sortOrder, isActive:c.isActive, name:(c.parentId && !ids.has(c.parentId) ? categoryPath(all,c.id) : c.name)+(c.isActive?'':' (inativa)'), ...(c.parentId ? {parentId:c.parentId} : {}) }));
}

/** Automatic classification must never depend on a personalized label or moved child. */
export function automaticIncomeCategory(categories: readonly Category[] | undefined, root: string, child?: string): string {
  if (!categories) return root;
  const parent=categories.find(c=>c.id===root&&!c.parentId&&c.type!=='expense');
  if (!parent) return 'category-other';
  return parent.isActive && child && categories.some(c=>c.id===child&&c.parentId===root&&c.isActive&&c.type!=='expense') ? child : root;
}
