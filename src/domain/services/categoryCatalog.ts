import type { AppSnapshot } from '../entities/AppSnapshot';
import type { Category, CategoryType } from '../entities/Category';

/** Stable IDs; the first twelve entries are the original catalog, in original order. */
const original: readonly [string, string, CategoryType][] = [
  ['food', 'Alimentação', 'expense'], ['home', 'Moradia', 'expense'],
  ['transport', 'Transporte', 'expense'], ['health', 'Saúde', 'expense'],
  ['education', 'Educação', 'expense'], ['leisure', 'Lazer', 'expense'],
  ['subscriptions', 'Assinaturas', 'expense'], ['shopping', 'Compras', 'expense'],
  ['salary', 'Salário', 'income'], ['extra-income', 'Renda extra', 'income'],
  ['refund', 'Reembolso', 'income'], ['other', 'Outros', 'both'],
];
const expansion: readonly [string, string, CategoryType][] = [
  ['banking', 'Despesas bancárias e financeiras', 'expense'],
  ['loans', 'Dívidas e empréstimos', 'expense'],
  ['personal-care', 'Cuidados pessoais', 'expense'],
  ['family', 'Família e dependentes', 'expense'],
  ['pets', 'Animais de estimação', 'expense'],
  ['taxes', 'Impostos e documentação', 'expense'],
  ['insurance', 'Seguros e proteção', 'expense'],
  ['travel', 'Viagens', 'expense'],
  ['professional', 'Despesas profissionais', 'expense'],
  ['gifts', 'Presentes e doações', 'expense'],
  ['self-employed', 'Trabalho autônomo', 'income'],
  ['retirement', 'Aposentadoria e pensões', 'income'],
  ['government-benefits', 'Benefícios governamentais', 'income'],
  ['investment-income', 'Rendimentos financeiros', 'income'],
  ['property-income', 'Renda patrimonial', 'income'],
  ['sales', 'Vendas', 'income'],
  ['other-income', 'Outras receitas', 'income'],
];
export const CATEGORY_CATALOG_REVISION = 1;
const createdAt = '2026-01-01T00:00:00.000Z';
const toCategory = ([id, name, type]: readonly [string, string, CategoryType]): Category => ({
  id: `category-${id}`, name, type, isDefault: true, isActive: true, createdAt,
});
export const defaultCategories = (): Category[] => [...original, ...expansion].map(toCategory);
export function normalizedCategoryName(name: string): string {
  return name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}
export const categoryTypesOverlap = (a: CategoryType, b: CategoryType): boolean => a === b || a === 'both' || b === 'both';

/** Add only missing definitions, never overwrite, reactivate or duplicate an equivalent name. */
export function addMissingDefaults(current: Category[], candidates = defaultCategories()): Category[] {
  const result = [...current];
  for (const candidate of candidates) {
    if (result.some(c => c.id === candidate.id || (c.parentId === candidate.parentId && categoryTypesOverlap(c.type, candidate.type) && normalizedCategoryName(c.name) === normalizedCategoryName(candidate.name)))) continue;
    result.push({ ...candidate });
  }
  return result.length === current.length ? current : result;
}

/** Apply to active data after normalization or validated restore, not to the backup validator. */
export function upgradeCategoryCatalog(snapshot: AppSnapshot): AppSnapshot {
  if ((snapshot.settings.categoryCatalogRevision ?? 0) >= CATEGORY_CATALOG_REVISION) return snapshot;
  return { ...snapshot, categories: addMissingDefaults(snapshot.categories, expansion.map(toCategory)),
    settings: { ...snapshot.settings, categoryCatalogRevision: CATEGORY_CATALOG_REVISION } };
}
