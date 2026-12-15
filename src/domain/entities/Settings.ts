export type ThemePreference = 'light' | 'dark';
export type AppLockMode = 'none' | 'biometric' | 'pin';

export interface AppSettings {
  /** Absent in legacy backups; catalog expansion is applied once on activation. */
  categoryCatalogRevision?: 1;
  subcategoryCatalogRevision?: 1 | 2;
  /** Monthly gross family income, in cents; independent of cash movements. */
  housingGrossIncomeInCents?: number;
  theme: ThemePreference;
  locale: 'pt-BR';
  currency: 'BRL';
  financialMonthStartDay: number;
  notificationsEnabled: boolean;
  notificationDaysBefore: number;
  notificationHour: number;
  appLockMode: AppLockMode;
}

/** Gross income is a local reference, not a cash movement. */
export function isHousingGrossIncome(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 100_000_000_000;
}
