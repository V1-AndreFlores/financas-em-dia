import type { AppSnapshot } from '../../domain/entities/AppSnapshot';
import { CATEGORY_CATALOG_REVISION, defaultCategories } from '../../domain/services/categoryCatalog';

const createdAt = '2026-01-01T00:00:00.000Z';

export function createInitialSnapshot(): AppSnapshot {
  return {
    version: 3,
    accounts: [
      {
        id: 'account-main',
        name: 'Conta principal',
        type: 'checking',
        initialBalanceInCents: 0,
        initialBalanceDate: '2026-01-01',
        isDefault: true,
        isActive: true,
        createdAt,
        updatedAt: createdAt,
      },
    ],
    categories: defaultCategories(),
    transactions: [],
    settings: {
      categoryCatalogRevision: CATEGORY_CATALOG_REVISION,
      theme: 'light',
      locale: 'pt-BR',
      currency: 'BRL',
      financialMonthStartDay: 1,
      notificationsEnabled: false,
      notificationDaysBefore: 1,
      notificationHour: 9,
      appLockMode: 'none',
    },
  };
}
