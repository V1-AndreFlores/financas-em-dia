import type { CategoryIcon } from '../services/categoryPreferences';

export type CategoryType = 'expense' | 'income' | 'both';

export interface Category {
  id: string;
  name: string;
  /** Optional parent; only one level of subcategories is supported. */
  parentId?: string;
  type: CategoryType;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  color?: string;
  icon?: CategoryIcon;
  favorite?: boolean;
  sortOrder?: number;
}
