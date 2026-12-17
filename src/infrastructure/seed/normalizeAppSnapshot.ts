import { validateTransactionTiming } from '../../domain/services/transactionTiming';
import { isHousingGrossIncome } from '../../domain/entities/Settings';
import { validateBalanceAdjustments } from '../../domain/services/balanceAdjustments';
import { categoryPreferences } from '../../domain/services/categoryPreferences';
import { validateCategoryHierarchy } from '../../domain/services/categoryHierarchy';
import { validateGoals } from '../../domain/services/goalManagement';
import { validateBudgets } from '../../domain/services/budgetManagement';
import { validateDebtPaymentAccounts } from '../../domain/services/debtPayments';
import { validateDebts } from '../../domain/services/debtManagement';
import { validateIncomeRecords } from '../../domain/services/incomeManagement';
import type { Account } from '../../domain/entities/Account';
import { normalizePrimaryAccount, supportsOverdraft } from '../../domain/services/accountManagement';
import { validateCreditCardPayments } from '../../domain/services/creditCardPayments';
import { calculateCardInvoices, validateCreditCardPurchases } from '../../domain/services/creditCardPurchases';
import { pruneInvoicePaymentPlans, validateInvoicePaymentAccounts } from '../../domain/services/invoicePaymentPlanning';
import { validateCreditCards } from '../../domain/services/creditCardManagement';
import type { AppSnapshot } from '../../domain/entities/AppSnapshot';
import type { Category, CategoryType } from '../../domain/entities/Category';
import type { AppLockMode, ThemePreference } from '../../domain/entities/Settings';
import type {
  FinancialTransaction,
  RecurringTransactionMetadata,
  RecurrenceTemplate,
  RecurrenceFrequency,
  TransactionEntryMode,
  TransactionStatus,
  TransactionType,
} from '../../domain/entities/Transaction';
import { parseIsoDate, todayIsoDate } from '../../shared/utils/date';
import { createInitialSnapshot } from './createInitialSnapshot';

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark';
}

function isAppLockMode(value: unknown): value is AppLockMode {
  return value === 'none' || value === 'biometric' || value === 'pin';
}

function isTransactionType(value: unknown): value is TransactionType {
  return value === 'expense' || value === 'income';
}

function isTransactionStatus(value: unknown): value is TransactionStatus {
  return value === 'paid' || value === 'pending';
}

function isEntryMode(value: unknown): value is TransactionEntryMode {
  return value === 'single' || value === 'recurring' || value === 'installment';
}

function isRecurrenceFrequency(value: unknown): value is RecurrenceFrequency {
  return (
    value === 'weekly' ||
    value === 'biweekly' ||
    value === 'monthly' ||
    value === 'yearly'
  );
}

function isCategoryType(value: unknown): value is CategoryType {
  return value === 'expense' || value === 'income' || value === 'both';
}

function normalizeInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max
    ? Number(value)
    : fallback;
}

function normalizeAccounts(value: unknown, defaults: Account[]): Account[] {
  if (!Array.isArray(value)) {
    return defaults;
  }

  return value
    .filter(isRecord)
    .map((account) => {
      const createdAt =
        typeof account.createdAt === 'string'
          ? account.createdAt
          : new Date().toISOString();

      const type = account.type === 'checking' || account.type === 'digital' ||
        account.type === 'cash' || account.type === 'savings' || account.type === 'benefit'
        ? account.type : 'digital';
      return {
        id: typeof account.id === 'string' ? account.id : `account-${createdAt}`,
        name: typeof account.name === 'string' ? account.name : 'Conta',
        type,
        initialBalanceInCents:
          typeof account.initialBalanceInCents === 'number'
            ? Math.round(account.initialBalanceInCents)
            : 0,
        initialBalanceDate:
          typeof account.initialBalanceDate === 'string'
            ? account.initialBalanceDate
            : createdAt.slice(0, 10) || todayIsoDate(),
        ...(typeof account.overdraftLimitInCents === 'number' &&
          Number.isSafeInteger(account.overdraftLimitInCents) && account.overdraftLimitInCents > 0 &&
          supportsOverdraft(type)
          ? { overdraftLimitInCents: account.overdraftLimitInCents } : {}),
        ...(account.balanceAdjustments !== undefined ? { balanceAdjustments: validateBalanceAdjustments(account.balanceAdjustments, typeof account.initialBalanceDate === 'string' ? account.initialBalanceDate : createdAt.slice(0, 10)) } : {}),
        isDefault: account.isDefault === true,
        isActive: account.isActive !== false,
        createdAt,
        updatedAt:
          typeof account.updatedAt === 'string' ? account.updatedAt : createdAt,
      } satisfies Account;
    });
}

function normalizeCategories(value: unknown, defaults: Category[]): Category[] {
  const normalized = Array.isArray(value)
    ? value.filter(isRecord).flatMap((category) => {
        if (category.parentId !== undefined && (typeof category.parentId !== 'string' || !category.parentId.trim())) throw new Error('Categoria superior inválida.');
        if (
          typeof category.id !== 'string' ||
          typeof category.name !== 'string' ||
          !isCategoryType(category.type)
        ) {
          return [];
        }

        return [
          {
            ...categoryPreferences(category),
            id: category.id,
            name: category.name,
            ...(typeof category.parentId === 'string' ? { parentId: category.parentId } : {}),
            type: category.id === 'category-other' ? 'both' : category.type,
            isDefault: category.isDefault === true,
            isActive: category.id === 'category-other' ? true : category.isActive !== false,
            createdAt:
              typeof category.createdAt === 'string'
                ? category.createdAt
                : new Date().toISOString(),
          } satisfies Category,
        ];
      })
    : [...defaults];

  if (!normalized.some((category) => category.id === 'category-other')) {
    const fallback = defaults.find((category) => category.id === 'category-other');

    if (fallback) {
      normalized.push(fallback);
    }
  }

  validateCategoryHierarchy(normalized);
  return normalized;
}

function normalizeInstallmentMetadata(value: unknown) {
  if (!isRecord(value)) {
    return undefined;
  }

  if (
    typeof value.groupId !== 'string' ||
    !Number.isInteger(value.current) ||
    !Number.isInteger(value.total)
  ) {
    return undefined;
  }

  return {
    groupId: value.groupId,
    current: Math.max(1, Number(value.current)),
    total: Math.max(1, Number(value.total)),
  };
}

function normalizeRecurrenceTemplate(value: unknown): RecurrenceTemplate | undefined {
  if (!isRecord(value) || typeof value.anchorOccurrence !== 'number' ||
      !Number.isSafeInteger(value.anchorOccurrence) || value.anchorOccurrence < 1 ||
      typeof value.date !== 'string' || !parseIsoDate(value.date) || !isTransactionType(value.type) ||
      typeof value.description !== 'string' || !value.description.trim() ||
      typeof value.amountInCents !== 'number' || !Number.isSafeInteger(value.amountInCents) || value.amountInCents < 0 ||
      typeof value.categoryId !== 'string' || typeof value.accountId !== 'string' ||
      (value.notes !== undefined && typeof value.notes !== 'string')) return undefined;
  return { anchorOccurrence: value.anchorOccurrence, date: value.date, type: value.type,
    description: value.description, amountInCents: value.amountInCents,
    categoryId: value.categoryId, accountId: value.accountId, notes: value.notes as string | undefined,
    ...(value.estimatedAmount === true ? { estimatedAmount: true as const } : {}) };
}

function normalizeRecurringMetadata(
  value: unknown,
  transactionDate: string,
): RecurringTransactionMetadata | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  if (
    typeof value.groupId !== 'string' ||
    !Number.isInteger(value.current) ||
    !isRecurrenceFrequency(value.frequency)
  ) {
    return undefined;
  }

  const isOpenEnded = value.isOpenEnded === true || value.total === null;

  if (!isOpenEnded && !Number.isInteger(value.total)) {
    return undefined;
  }

  const total: number | null = isOpenEnded
    ? null
    : Math.max(1, Number(value.total));

  const excludedOccurrences = Array.isArray(value.excludedOccurrences)
    ? [...new Set(
        value.excludedOccurrences
          .filter((item) => Number.isInteger(item) && Number(item) > 0)
          .map(Number),
      )].sort((a, b) => a - b)
    : undefined;

  return {
    groupId: value.groupId,
    current: Math.max(1, Number(value.current)),
    total,
    frequency: value.frequency,
    isOpenEnded,
    seriesStartDate:
      typeof value.seriesStartDate === 'string'
        ? value.seriesStartDate
        : transactionDate,
    template: isOpenEnded ? normalizeRecurrenceTemplate(value.template) : undefined,
    excludedOccurrences:
      excludedOccurrences && excludedOccurrences.length > 0
        ? excludedOccurrences
        : undefined,
  };
}

function normalizeTransactions(value: unknown): FinancialTransaction[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isRecord).flatMap((transaction) => {
    if (
      typeof transaction.id !== 'string' ||
      typeof transaction.description !== 'string' ||
      typeof transaction.amountInCents !== 'number' ||
      typeof transaction.date !== 'string' ||
      typeof transaction.categoryId !== 'string' ||
      typeof transaction.accountId !== 'string' ||
      !isTransactionType(transaction.type) ||
      !isTransactionStatus(transaction.status)
    ) {
      return [];
    }

    const recurring = normalizeRecurringMetadata(
      transaction.recurring,
      transaction.date,
    );
    const installment = normalizeInstallmentMetadata(transaction.installment);
    const now = new Date().toISOString();

    return [
      {
        id: transaction.id,
        ...(typeof transaction.transferId === 'string' ? { transferId: transaction.transferId } : {}),
        type: transaction.type,
        description: transaction.description,
        amountInCents: Math.max(0, Math.round(transaction.amountInCents)),
        date: transaction.date,
        categoryId: transaction.categoryId,
        accountId: transaction.accountId,
        status: transaction.status,
        ...validateTransactionTiming(transaction),
        notes: typeof transaction.notes === 'string' ? transaction.notes : undefined,
        entryMode: isEntryMode(transaction.entryMode)
          ? transaction.entryMode
          : recurring
            ? 'recurring'
            : installment
              ? 'installment'
              : 'single',
        recurring,
        installment,
        createdAt:
          typeof transaction.createdAt === 'string' ? transaction.createdAt : now,
        updatedAt:
          typeof transaction.updatedAt === 'string' ? transaction.updatedAt : now,
      },
    ];
  });
}

/** Normaliza snapshots antigos e incompletos antes da hidratação do Redux. */
export function normalizeAppSnapshot(snapshot: unknown): AppSnapshot {
  const defaults = createInitialSnapshot();

  if (!isRecord(snapshot)) {
    return defaults;
  }

  const persistedSettings = isRecord(snapshot.settings) ? snapshot.settings : {};
  const categories = normalizeCategories(snapshot.categories, defaults.categories);
  let cards = snapshot.creditCards !== undefined ? validateCreditCards(snapshot.creditCards) : [];

  const accounts = normalizePrimaryAccount(normalizeAccounts(snapshot.accounts, defaults.accounts));
  const debts = snapshot.debts !== undefined ? validateDebts(snapshot.debts) : [];
  validateDebtPaymentAccounts(debts, accounts);
  const purchases = snapshot.creditCardPurchases !== undefined ? validateCreditCardPurchases(snapshot.creditCardPurchases, cards, categories) : [];
  cards = pruneInvoicePaymentPlans(cards, calculateCardInvoices(cards, purchases));
  validateInvoicePaymentAccounts(cards, accounts);
  return {
    version: 3,
    accounts,
    ...(snapshot.goals !== undefined ? { goals: validateGoals(snapshot.goals) } : {}),
    ...(snapshot.budgets !== undefined ? { budgets: validateBudgets(snapshot.budgets, categories) } : {}),
    ...(snapshot.incomeRecords !== undefined ? { incomeRecords: validateIncomeRecords(snapshot.incomeRecords, accounts, categories) } : {}),
    ...(snapshot.debts !== undefined ? { debts } : {}),
    ...(snapshot.creditCards !== undefined ? { creditCards: cards } : {}),
    ...(snapshot.creditCardPurchases !== undefined ? { creditCardPurchases: purchases } : {}),
    ...(snapshot.creditCardPayments !== undefined ? { creditCardPayments: validateCreditCardPayments(snapshot.creditCardPayments, accounts, calculateCardInvoices(cards, purchases)) } : {}),
    categories,
    transactions: normalizeTransactions(snapshot.transactions),
    settings: {
      ...(isHousingGrossIncome(persistedSettings.housingGrossIncomeInCents) ? { housingGrossIncomeInCents: persistedSettings.housingGrossIncomeInCents } : {}),
      ...(persistedSettings.categoryCatalogRevision === 1 ? { categoryCatalogRevision: 1 as const } : {}),
      ...((persistedSettings.subcategoryCatalogRevision === 1 || persistedSettings.subcategoryCatalogRevision === 2) ? { subcategoryCatalogRevision: persistedSettings.subcategoryCatalogRevision } : {}),
      theme:
        persistedSettings.theme === 'system'
          ? 'light'
          : isThemePreference(persistedSettings.theme)
            ? persistedSettings.theme
            : defaults.settings.theme,
      locale: 'pt-BR',
      currency: 'BRL',
      financialMonthStartDay: normalizeInteger(
        persistedSettings.financialMonthStartDay,
        defaults.settings.financialMonthStartDay,
        1,
        28,
      ),
      notificationsEnabled: persistedSettings.notificationsEnabled === true,
      notificationDaysBefore: normalizeInteger(
        persistedSettings.notificationDaysBefore,
        defaults.settings.notificationDaysBefore,
        0,
        7,
      ),
      notificationHour: normalizeInteger(
        persistedSettings.notificationHour,
        defaults.settings.notificationHour,
        0,
        23,
      ),
      appLockMode: isAppLockMode(persistedSettings.appLockMode)
        ? persistedSettings.appLockMode
        : defaults.settings.appLockMode,
    },
  };
}
