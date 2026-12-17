import {
  configureStore,
  combineReducers,
  createAction,
  type UnknownAction,
  createListenerMiddleware,
  isAnyOf,
} from '@reduxjs/toolkit';

import type { FinancialGoal } from '../../domain/entities/FinancialGoal';
import { planGoalOperation, type GoalOperation } from '../../domain/services/goalManagement';
import { goalsReducer, goalsReplaced } from '../../features/goals/goalsSlice';
import type { Budget } from '../../domain/entities/Budget';
import { planBudgetOperation, type BudgetOperation } from '../../domain/services/budgetManagement';
import { budgetsReducer, budgetsReplaced } from '../../features/budgets/budgetsSlice';
import type { Category } from '../../domain/entities/Category';
import { planCategoryOperation, planSubcategoryReclassification, type CategoryOperation } from '../../domain/services/categoryManagement';
import { upgradeSubcategoryCatalog } from '../../domain/services/subcategoryCatalog';
import { upgradeCategoryCatalog } from '../../domain/services/categoryCatalog';
import type { IncomeRecord } from '../../domain/entities/IncomeRecord';
import { planIncomeOperation, validateIncomeAccounts, type IncomeOperation } from '../../domain/services/incomeManagement';
import { assertNoDuplicateSalaryReceipts, planSalaryConfirmation, planSalarySchedule, type SalaryScheduleDraft } from '../../domain/services/salarySchedule';
import { incomeReducer, incomeReplaced } from '../../features/income/incomeSlice';
import type { Debt } from '../../domain/entities/Debt';
import { debtAccountReferences } from '../../domain/services/debtSettlements';
import { validateDebtPaymentAccounts } from '../../domain/services/debtPayments';
import { planDebtOperation, type DebtOperation } from '../../domain/services/debtManagement';
import { debtsReducer, debtsReplaced } from '../../features/debts/debtsSlice';
import type { Account } from '../../domain/entities/Account';
import type { CreditCardPayment } from '../../domain/entities/CreditCardPayment';
import { calculateInvoiceBalances, ensurePaidInvoicesUnchanged, planCardPayment, type CardPaymentOperation } from '../../domain/services/creditCardPayments';
import { creditCardPaymentsReducer, creditCardPaymentsReplaced } from '../../features/creditCards/creditCardPaymentsSlice';
import { todayIsoDate } from '../../shared/utils/date';
import type { CreditCardPurchase } from '../../domain/entities/CreditCardPurchase';
import { calculateCardInvoices, planCreditCardPurchase, type CreditCardPurchaseOperation } from '../../domain/services/creditCardPurchases';
import { creditCardPurchasesReducer, creditCardPurchasesReplaced } from '../../features/creditCards/creditCardPurchasesSlice';
import type { CreditCard } from '../../domain/entities/CreditCard';
import { planCreditCardSave } from '../../domain/services/creditCardManagement';
import { planInvoicePaymentAccount, planInvoicePaymentDate, pruneInvoicePaymentPlans, validateInvoicePaymentAccounts } from '../../domain/services/invoicePaymentPlanning';
import { creditCardsReducer, creditCardsReplaced } from '../../features/creditCards/creditCardsSlice';
import { planTransfer, type TransferOperation } from '../../domain/services/transferManagement';
import { planBalanceAdjustment, type BalanceAdjustmentDraft } from '../../domain/services/balanceAdjustments';
import { accountHasTransactionLinks, planAccountDelete, planAccountSave } from '../../domain/services/accountManagement';
import type { AppSnapshot, LocalRecoveryBackup } from '../../domain/entities/AppSnapshot';
import { planTransactionBatch, type BatchOperation } from '../../domain/services/transactionBatch';
import { planTransactionEdit } from '../../domain/services/transactionEditing';
import { planTransactionDeletion, type TransactionDeletionScope } from '../../domain/services/transactionDeletion';
import type { FinancialTransaction } from '../../domain/entities/Transaction';
import { clearFinancialTransactions, createRecoveryBackup, restoreRecoverySnapshot } from '../../domain/services/dataMaintenance';
import { createInitialSnapshot } from '../../infrastructure/seed/createInitialSnapshot';
import { validateRecoveryBackup } from '../../infrastructure/seed/validateRecoveryBackup';
import { securityService } from '../../infrastructure/security/securityService';
import { appDataRepository } from '../../infrastructure/persistence/appDataRepository';
import { notificationService } from '../../infrastructure/notifications/notificationService';
import {
  accountAdded,
  accountArchived,
  accountDeleted,
  accountsReducer,
  accountUpdated,
} from '../../features/accounts/accountsSlice';
import { appHydrated, appReducer } from '../../features/app/appSlice';
import {
  categoryAdded,
  categoryArchived,
  categoryDeleted,
  categoriesReducer,
  categoriesReplaced,
  categoryUpdated,
} from '../../features/categories/categoriesSlice';
import {
  financialPeriodChanged,
  financialPeriodMoved,
  financialPeriodReducer,
  financialPeriodReset,
} from '../../features/financialPeriod/financialPeriodSlice';
import {
  appLockModeChanged,
  financialMonthStartDayChanged,
  housingGrossIncomeChanged,
  notificationSettingsChanged,
  settingsReducer,
  themeChanged,
} from '../../features/settings/settingsSlice';
import {
  transactionAdded,
  transactionDeleted,
  transactionsAdded,
  transactionsCategoryReassigned,
  transactionsDeletedByAccountId,
  transactionsReducer,
  transactionStatusChanged,
  transactionUpdated,
} from '../../features/transactions/transactionsSlice';
import {
  getFinancialPeriod,
  getFinancialPeriodReferenceDate,
} from '../../shared/utils/financialPeriod';
import { extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';

const persistenceListener = createListenerMiddleware();
const recurringSeriesListener = createListenerMiddleware();

const combinedReducer = combineReducers({
  app: appReducer,
  accounts: accountsReducer,
  debts: debtsReducer,
  income: incomeReducer,
  budgets: budgetsReducer,
  goals: goalsReducer,
  creditCards: creditCardsReducer,
  creditCardPurchases: creditCardPurchasesReducer,
  creditCardPayments: creditCardPaymentsReducer,
  categories: categoriesReducer,
  financialPeriod: financialPeriodReducer,
  settings: settingsReducer,
  transactions: transactionsReducer,
});

const snapshotReplaced = createAction<AppSnapshot>('app/snapshotReplaced');
const accountDataCommitted = createAction<Account[]>('app/accountDataCommitted');
const categoriesCommitted = createAction<Category[]>('app/categoriesCommitted');
const categoryReferencesCommitted = createAction<AppSnapshot>('app/categoryReferencesCommitted');
const goalsCommitted = createAction<FinancialGoal[]>('app/goalsCommitted');
const budgetsCommitted = createAction<Budget[]>('app/budgetsCommitted');
const incomeCommitted = createAction<IncomeRecord[]>('app/incomeCommitted');
const debtsCommitted = createAction<Debt[]>('app/debtsCommitted');
const creditCardPaymentsCommitted = createAction<CreditCardPayment[]>('app/creditCardPaymentsCommitted');
const creditCardPurchasesCommitted = createAction<{purchases: CreditCardPurchase[]; cards: CreditCard[]}>('app/creditCardPurchasesCommitted');
const creditCardDataCommitted = createAction<CreditCard[]>('app/creditCardDataCommitted');
const transactionDataCommitted = createAction<FinancialTransaction[]>('app/transactionDataCommitted');
let replacing = false;
let revision = 0;
let queue: Promise<void> = Promise.resolve();

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function rootReducer(state: ReturnType<typeof combinedReducer> | undefined, action: UnknownAction) {
  if (state && categoryReferencesCommitted.match(action)) {
    const snapshot = action.payload;
    return { ...state, transactions: {items:snapshot.transactions}, budgets: {items:snapshot.budgets ?? []}, creditCardPurchases: {items:snapshot.creditCardPurchases ?? []}, income: {items:snapshot.incomeRecords ?? []} };
  }
  if (state && categoriesCommitted.match(action)) return { ...state, categories: { items: action.payload } };
  if (state?.app.isHydrated && (categoryAdded.match(action) || categoryUpdated.match(action) || categoryDeleted.match(action) || categoryArchived.match(action) || categoriesReplaced.match(action) || transactionsCategoryReassigned.match(action))) return state;
  if (state && goalsCommitted.match(action)) return { ...state, goals: { items: action.payload } };
  if (state && budgetsCommitted.match(action)) return { ...state, budgets: { items: action.payload } };
  if (state && incomeCommitted.match(action)) return { ...state, income: { items: action.payload } };
  if (state && debtsCommitted.match(action)) {
    return { ...state, debts: { items: action.payload } };
  }
  if (state && creditCardPaymentsCommitted.match(action)) {
    return { ...state, creditCardPayments: { items: action.payload } };
  }
  if (state && creditCardPurchasesCommitted.match(action)) {
    return { ...state, creditCardPurchases: { items: action.payload.purchases }, creditCards: { items: action.payload.cards } };
  }
  if (state && creditCardDataCommitted.match(action)) {
    return { ...state, creditCards: { items: action.payload } };
  }
  if (state && accountDataCommitted.match(action)) {
    return { ...state, accounts: { items: action.payload } };
  }
  if (state && transactionDataCommitted.match(action)) {
    return { ...state, transactions: { items: action.payload } };
  }
  if (state && snapshotReplaced.match(action)) {
    const snapshot = action.payload;
    return { ...state, accounts: { items: snapshot.accounts }, categories: { items: snapshot.categories },
      debts: { items: snapshot.debts ?? [] },
      income: { items: snapshot.incomeRecords ?? [] },
      budgets: { items: snapshot.budgets ?? [] },
      goals: { items: snapshot.goals ?? [] },
      creditCards: { items: snapshot.creditCards ?? [] },
      creditCardPurchases: { items: snapshot.creditCardPurchases ?? [] },
      creditCardPayments: { items: snapshot.creditCardPayments ?? [] },
      transactions: { items: snapshot.transactions }, settings: snapshot.settings, financialPeriod: { monthOffset: 0 } };
  }
  if (state && goalsReplaced.match(action) && (replacing || state.app.isHydrated)) return state;
  if (state && budgetsReplaced.match(action) && (replacing || state.app.isHydrated)) return state;
  if (state && categoryDeleted.match(action) && state.budgets.items.some(b => b.categoryId === action.payload)) return state;
  if (state && categoryUpdated.match(action) && action.payload.type === 'income' && state.budgets.items.some(b => b.categoryId === action.payload.id)) return state;
  if (state && transactionsCategoryReassigned.match(action) && state.budgets.items.some(b => b.categoryId === action.payload.fromCategoryId)) return state;
  if (state && incomeReplaced.match(action) && (replacing || state.app.isHydrated)) return state;
  if (state && (accountDeleted.match(action) || transactionsDeletedByAccountId.match(action)) &&
    state.income.items.some(r => r.receipts.some(p => p.accountId === action.payload))) return state;
  if (state && accountUpdated.match(action)) {
    const previous = state.accounts.items.find(a => a.id === action.payload.id);
    if (JSON.stringify(previous?.balanceAdjustments) !== JSON.stringify(action.payload.balanceAdjustments) || (previous?.balanceAdjustments?.length && (previous.initialBalanceDate !== action.payload.initialBalanceDate || previous.initialBalanceInCents !== action.payload.initialBalanceInCents || previous.type !== action.payload.type))) return state;
  }
  if (state && accountAdded.match(action) && action.payload.balanceAdjustments !== undefined) return state;
  if (state && accountDeleted.match(action) && (state.accounts.items.some(a => a.id === action.payload && a.balanceAdjustments?.length) || state.creditCards.items.some(c => c.plannedPayments?.some(p => p.accountId === action.payload)))) return state;
  if (state && (accountUpdated.match(action) || accountArchived.match(action))) {
    const accounts = state.accounts.items.map(a => accountUpdated.match(action) && a.id === action.payload.id ? action.payload : accountArchived.match(action) && a.id === action.payload ? { ...a, isActive: false } : a);
    try { validateIncomeAccounts(state.income.items, accounts); validateInvoicePaymentAccounts(state.creditCards.items, accounts); } catch { return state; }
  }
  if (state && debtsReplaced.match(action) && (replacing || state.app.isHydrated)) return state;
  if (state && replacing && (persistedActions(action) || creditCardsReplaced.match(action) || creditCardPurchasesReplaced.match(action) || creditCardPaymentsReplaced.match(action))) return state;
  if (state?.app.isHydrated && (creditCardsReplaced.match(action) || creditCardPurchasesReplaced.match(action) || creditCardPaymentsReplaced.match(action))) return state;
  if (state && categoryDeleted.match(action) && state.creditCardPurchases.items.some(item => item.categoryId === action.payload)) return state;
  if (state && categoryUpdated.match(action) && action.payload.type === 'income' &&
      state.creditCardPurchases.items.some(item => item.categoryId === action.payload.id)) return state;
  if (state && (accountDeleted.match(action) || transactionsDeletedByAccountId.match(action)) &&
    state.debts.items.some(d => debtAccountReferences(d).some(p => p.accountId === action.payload))) return state;
  if (state && accountUpdated.match(action) && state.debts.items.some(d => debtAccountReferences(d).some(p => p.accountId === action.payload.id &&
    (action.payload.type === 'benefit' || action.payload.initialBalanceDate > p.paymentDate)))) return state;
  if (state && (accountDeleted.match(action) || transactionsDeletedByAccountId.match(action)) &&
    state.creditCardPayments.items.some(p => p.accountId === action.payload)) return state;
  if (state && accountUpdated.match(action) && state.creditCardPayments.items.some(p => p.accountId === action.payload.id &&
    (action.payload.type === 'benefit' || action.payload.initialBalanceDate > p.paymentDate))) return state;
  if (state && (accountDeleted.match(action) || transactionsDeletedByAccountId.match(action)) &&
    accountHasTransactionLinks(state.transactions.items, action.payload)) return state;
  return combinedReducer(state, action);
}

export const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().prepend(
      recurringSeriesListener.middleware,
      persistenceListener.middleware,
    ),
});

const persistedActions = isAnyOf(
  accountAdded,
  accountArchived,
  accountDeleted,
  accountUpdated,
  appLockModeChanged,
  categoryAdded,
  categoryArchived,
  categoryDeleted,
  categoryUpdated,
  financialMonthStartDayChanged,
  housingGrossIncomeChanged,
  notificationSettingsChanged,
  themeChanged,
  transactionAdded,
  transactionDeleted,
  transactionsAdded,
  transactionsCategoryReassigned,
  transactionsDeletedByAccountId,
  transactionStatusChanged,
  transactionUpdated,
);

persistenceListener.startListening({
  matcher: persistedActions,
  effect: async (_action, listenerApi) => {
    if (replacing) return;
    const currentRevision = revision;
    listenerApi.cancelActiveListeners();
    await listenerApi.delay(250);

    const state = listenerApi.getState() as RootState;

    if (!state.app.isHydrated) {
      return;
    }

    const snapshot = getSnapshot(state);
    await enqueue(async () => {
      if (currentRevision !== revision || replacing) return;
      await appDataRepository.save(snapshot);
      await synchronizeNotifications(snapshot);
    });
  },
});

recurringSeriesListener.startListening({
  matcher: isAnyOf(
    appHydrated,
    financialPeriodChanged,
    financialPeriodMoved,
    financialPeriodReset,
  ),
  effect: async (_action, listenerApi) => {
    const state = listenerApi.getState() as RootState;

    if (!state.app.isHydrated || replacing) {
      return;
    }

    const targetPeriod = getFinancialPeriod(
      getFinancialPeriodReferenceDate(state.financialPeriod.monthOffset),
      state.settings.financialMonthStartDay,
    );
    const generated = extendOpenEndedRecurringTransactions(
      state.transactions?.items ?? [],
      targetPeriod.end,
    );

    if (generated.length > 0) {
      listenerApi.dispatch(transactionsAdded(generated));
    }
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

function getSnapshot(state: RootState): AppSnapshot {
  return {
    version: 3,
    accounts: state.accounts.items,
    ...(state.goals.items.length ? { goals: state.goals.items } : {}),
    ...(state.budgets.items.length ? { budgets: state.budgets.items } : {}),
    ...(state.income.items.length ? { incomeRecords: state.income.items } : {}),
    ...(state.debts.items.length ? { debts: state.debts.items } : {}),
    ...(state.creditCards.items.length ? { creditCards: state.creditCards.items } : {}),
    ...(state.creditCardPurchases.items.length ? { creditCardPurchases: state.creditCardPurchases.items } : {}),
    ...(state.creditCardPayments.items.length ? { creditCardPayments: state.creditCardPayments.items } : {}),
    categories: state.categories.items,
    transactions: state.transactions.items,
    settings: state.settings,
  };
}

async function synchronizeNotifications(snapshot: AppSnapshot): Promise<boolean> {
  try {
    await notificationService.sync(snapshot.transactions, snapshot.settings);
    return true;
  } catch {
    return false;
  }
}

export function syncHydratedNotifications(): Promise<boolean> {
  return enqueue(() => synchronizeNotifications(getSnapshot(store.getState())));
}

export function loadLocalRecoveryBackup(): Promise<LocalRecoveryBackup | null> {
  return enqueue(async () => {
    const backup = await appDataRepository.loadRecoveryBackup();
    return backup === null ? null : validateRecoveryBackup(backup);
  });
}

export function captureRecoveryBackup(): LocalRecoveryBackup {
  if (replacing || !store.getState().app.isHydrated) throw new Error('Operação indisponível.');
  return validateRecoveryBackup(createRecoveryBackup(getSnapshot(store.getState())));
}

export function saveLocalRecoveryBackup(): Promise<void> {
  const backup = captureRecoveryBackup();
  return enqueue(() => appDataRepository.saveRecoveryBackup(backup));
}

export function deleteLocalRecoveryBackup(): Promise<void> {
  return enqueue(() => appDataRepository.deleteRecoveryBackup());
}

/** Grava antes de substituir o Redux e impede que escritas antigas ressuscitem dados. */
export function replaceLocalData(
  mode: 'transactions' | 'factory' | 'restore',
  backupFirst = false,
): Promise<{ warnings: boolean }> {
  return replaceData(mode, backupFirst);
}

export async function restoreExternalRecoveryBackup(backup: LocalRecoveryBackup): Promise<{ warnings: boolean }> {
  return replaceData('restore', false, validateRecoveryBackup(backup));
}

async function replaceData(
  mode: 'transactions' | 'factory' | 'restore',
  backupFirst: boolean,
  externalBackup?: LocalRecoveryBackup,
): Promise<{ warnings: boolean }> {
  if (replacing || !store.getState().app.isHydrated) throw new Error('Operação indisponível.');
  replacing = true;
  revision += 1;
  const current = getSnapshot(store.getState());
  try {
    return await enqueue(async () => {
      // Primeiro garante a persistência de alterações que estavam no debounce.
      await appDataRepository.save(current);
      const next = mode === 'restore'
        ? upgradeSubcategoryCatalog(upgradeCategoryCatalog(restoreRecoverySnapshot(externalBackup ?? validateRecoveryBackup(await appDataRepository.loadRecoveryBackup()), current)))
        : mode === 'factory' ? upgradeSubcategoryCatalog(createInitialSnapshot()) : clearFinancialTransactions(current);
      if (backupFirst) {
        if (mode !== 'transactions') throw new Error('Cópia interna indisponível para esta operação.');
        await appDataRepository.saveRecoveryBackup(validateRecoveryBackup(createRecoveryBackup(current)));
      }
      if (mode === 'factory') await appDataRepository.resetToFactory(next);
      else await appDataRepository.save(next);
      store.dispatch(snapshotReplaced(next));
      let warnings = false;
      if (mode === 'factory') {
        try { await securityService.clearPin(); } catch { warnings = true; }
      }
      if (!(await synchronizeNotifications(next))) warnings = true;
      return { warnings };
    });
  } finally {
    replacing = false;
  }
}

/** Persiste a exclusão como uma operação única, sem alterar o ciclo selecionado. */
export async function deleteTransactionScope(
  id: string,
  scope: TransactionDeletionScope,
  expectedItems: FinancialTransaction[],
): Promise<{ deletedCount: number; endsRecurrence: boolean; warnings: boolean }> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.transactions.items !== expectedItems) {
    throw new Error('Os dados mudaram. Revise a operação e tente novamente.');
  }
  const current = getSnapshot(state);
  const plan = planTransactionDeletion(current.transactions, id, scope);
  if (!plan.deletedCount && !plan.endsRecurrence) throw new Error('Não há lançamentos pendentes neste escopo.');
  replacing = true;
  revision += 1;
  try {
    return await enqueue(async () => {
      await appDataRepository.save(current);
      const next = { ...current, transactions: plan.items };
      await appDataRepository.save(next);
      store.dispatch(transactionDataCommitted(plan.items));
      return { deletedCount: plan.deletedCount, endsRecurrence: plan.endsRecurrence,
        warnings: !(await synchronizeNotifications(next)) };
    });
  } finally {
    replacing = false;
  }
}

/** Confirma alterações somente após persistir o snapshot completo. */
export async function editTransactionScope(
  draft: FinancialTransaction,
  scope: TransactionDeletionScope,
  expectedItems: FinancialTransaction[],
  expectedAccounts: RootState['accounts']['items'],
  expectedCategories: RootState['categories']['items'],
): Promise<{ editedCount: number; updatesFuture: boolean; warnings: boolean }> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.transactions.items !== expectedItems ||
      state.accounts.items !== expectedAccounts || state.categories.items !== expectedCategories) {
    throw new Error('Os dados mudaram. Revise a operação e tente novamente.');
  }
  const current = getSnapshot(state);
  const plan = planTransactionEdit(current.transactions, draft, scope, current.accounts, current.categories);
  if (!plan.editedCount && !plan.updatesFuture) throw new Error('Não há alterações neste escopo.');
  replacing = true;
  revision += 1;
  try {
    return await enqueue(async () => {
      await appDataRepository.save(current);
      const next = { ...current, transactions: plan.items };
      await appDataRepository.save(next);
      store.dispatch(transactionDataCommitted(plan.items));
      return { editedCount: plan.editedCount, updatesFuture: plan.updatesFuture,
        warnings: !(await synchronizeNotifications(next)) };
    });
  } finally {
    replacing = false;
  }
}

/** Operação coletiva com confirmação vinculada à revisão exibida. */
export async function commitTransactionBatch(ids: string[], operation: BatchOperation,
  expectedItems: FinancialTransaction[], expectedAccounts: RootState['accounts']['items'],
  expectedCategories: RootState['categories']['items'],
): Promise<{ affectedCount: number; warnings: boolean }> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.transactions.items !== expectedItems ||
      state.accounts.items !== expectedAccounts || state.categories.items !== expectedCategories) {
    throw new Error('Os dados mudaram. Revise a operação e tente novamente.');
  }
  const current = getSnapshot(state);
  const plan = planTransactionBatch(current.transactions, ids, operation, current.accounts, current.categories);
  if (!plan.affectedCount) throw new Error('Nenhum lançamento será alterado.');
  replacing = true;
  revision += 1;
  try {
    return await enqueue(async () => {
      await appDataRepository.save(current);
      const next = { ...current, transactions: plan.items };
      await appDataRepository.save(next);
      store.dispatch(transactionDataCommitted(plan.items));
      return { affectedCount: plan.affectedCount, warnings: !(await synchronizeNotifications(next)) };
    });
  } finally {
    replacing = false;
  }
}

/** Persiste alterações de conta sem substituir o histórico ou o ciclo selecionado. */
export async function commitAccount(draft: Account, expectedAccounts: Account[], expectedItems: FinancialTransaction[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.accounts.items !== expectedAccounts || state.transactions.items !== expectedItems) {
    throw new Error('Os dados mudaram. Revise a conta e tente novamente.');
  }
  const current = getSnapshot(state);
  if (state.creditCardPayments.items.some(p => p.accountId === draft.id &&
    (draft.type === 'benefit' || draft.initialBalanceDate > p.paymentDate))) {
    throw new Error('A conta possui pagamentos de fatura; preserve o tipo e a data de abertura.');
  }
  const nextAccounts = planAccountSave(current.accounts, current.transactions, draft);
  validateInvoicePaymentAccounts(state.creditCards.items, nextAccounts);
  validateDebtPaymentAccounts(state.debts.items, nextAccounts);
  validateIncomeAccounts(state.income.items, nextAccounts);
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save({ ...current, accounts: nextAccounts });
      store.dispatch(accountDataCommitted(nextAccounts));
    });
  } finally {
    replacing = false;
  }
}

/** Ajuste explícito: exige a mesma revisão de todos os módulos que compõem o saldo. */
export async function commitBalanceAdjustment(id: string, draft: BalanceAdjustmentDraft, expected: RootState, previewBalanceInCents: number): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.accounts.items !== expected.accounts.items || state.transactions.items !== expected.transactions.items || state.categories.items !== expected.categories.items || state.creditCardPayments.items !== expected.creditCardPayments.items || state.creditCards.items !== expected.creditCards.items || state.debts.items !== expected.debts.items || state.income.items !== expected.income.items) throw new Error('O saldo mudou. Abra o ajuste novamente e confira os valores.');
  const current = getSnapshot(state);
  const accounts = planBalanceAdjustment(current,id,draft,todayIsoDate());
  if (accounts.find(a=>a.id===id)?.balanceAdjustments?.at(-1)?.previousBalanceInCents !== previewBalanceInCents) throw new Error('O saldo mudou. Abra o ajuste novamente e confira os valores.');
  replacing = true; revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save({ ...current, accounts });
      store.dispatch(accountDataCommitted(accounts));
    });
  } finally { replacing = false; }
}

/** Remove somente uma conta sem referências; nunca elimina lançamentos em cascata. */
export async function deleteAccount(id: string, expectedAccounts: Account[], expectedItems: FinancialTransaction[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.accounts.items !== expectedAccounts || state.transactions.items !== expectedItems) {
    throw new Error('Os dados mudaram. Revise a conta e tente novamente.');
  }
  if (state.creditCardPayments.items.some(p => p.accountId === id)) throw new Error('A conta possui pagamentos de fatura.');
  if (state.creditCards.items.some(c => c.plannedPayments?.some(p => p.accountId === id))) throw new Error('Remova ou altere a conta prevista das faturas antes de excluir a conta.');
  if (state.income.items.some(r => r.receipts.some(p => p.accountId === id))) throw new Error('A conta possui recebimentos vinculados.');
  if (state.debts.items.some(d => debtAccountReferences(d).some(p => p.accountId === id))) throw new Error('A conta possui pagamentos de dívida.');
  const current = getSnapshot(state);
  const nextAccounts = planAccountDelete(current.accounts, current.transactions, id);
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save({ ...current, accounts: nextAccounts });
      store.dispatch(accountDataCommitted(nextAccounts));
    });
  } finally { replacing = false; }
}

/** Grava ambas as contrapartidas no mesmo snapshot antes de confirmar no Redux. */
export async function commitTransfer(operation: TransferOperation, expectedItems: FinancialTransaction[],
  expectedAccounts: Account[]): Promise<{ warnings: boolean }> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.transactions.items !== expectedItems || state.accounts.items !== expectedAccounts) {
    throw new Error('Os dados mudaram. Revise a transferência e tente novamente.');
  }
  const current = getSnapshot(state);
  const items = planTransfer(current.transactions, current.accounts, operation);
  replacing = true;
  revision += 1;
  try {
    return await enqueue(async () => {
      await appDataRepository.save(current);
      const next = { ...current, transactions: items };
      await appDataRepository.save(next);
      store.dispatch(transactionDataCommitted(items));
      return { warnings: !(await synchronizeNotifications(next)) };
    });
  } finally { replacing = false; }
}

/** Grava o cadastro antes da confirmação e preserva todos os demais dados. */
export async function commitCreditCard(draft: CreditCard, expectedCards: CreditCard[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.creditCards.items !== expectedCards) {
    throw new Error('Os dados mudaram. Revise o cartão e tente novamente.');
  }
  const current = getSnapshot(state);
  const existing = state.creditCards.items.find(item => item.id === draft.id);
  if (existing && state.creditCardPurchases.items.some(item => item.cardId === draft.id && !item.consolidatedInvoice) &&
      (existing.closingDay !== draft.closingDay || existing.dueDay !== draft.dueDay)) {
    throw new Error('Não é possível alterar o ciclo de um cartão com compras registradas.');
  }
  const cards = planCreditCardSave(state.creditCards.items, draft);
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save({ ...current, creditCards: cards });
      store.dispatch(creditCardDataCommitted(cards));
    });
  } finally { replacing = false; }
}

/** Salva exclusivamente a previsão da fatura, sem gerar movimentação de caixa. */
type InvoicePlanExpected = Pick<RootState, 'accounts' | 'creditCards' | 'creditCardPurchases' | 'creditCardPayments'>;
export function commitInvoicePaymentAccount(cardId: string, dueDate: string, accountId: string | null, expected: InvoicePlanExpected): Promise<void> {
  return commitInvoicePlan(cardId, dueDate, 'account', accountId, expected);
}
export function commitInvoicePaymentDate(cardId: string, dueDate: string, date: string | null, expected: InvoicePlanExpected): Promise<void> {
  return commitInvoicePlan(cardId, dueDate, 'date', date, expected);
}
async function commitInvoicePlan(cardId: string, dueDate: string, kind: 'account' | 'date', value: string | null, expected: InvoicePlanExpected): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.accounts !== expected.accounts || state.creditCards !== expected.creditCards ||
      state.creditCardPurchases !== expected.creditCardPurchases || state.creditCardPayments !== expected.creditCardPayments) {
    throw new Error('Os dados mudaram. Revise a fatura e tente novamente.');
  }
  const today = todayIsoDate();
  const invoices = calculateInvoiceBalances(calculateCardInvoices(state.creditCards.items, state.creditCardPurchases.items), state.creditCardPayments.items, today);
  const cards = kind === 'account'
    ? planInvoicePaymentAccount(state.creditCards.items, state.accounts.items, invoices, cardId, dueDate, value, today, new Date().toISOString())
    : planInvoicePaymentDate(state.creditCards.items, invoices, cardId, dueDate, value, today, new Date().toISOString());
  if (cards === state.creditCards.items) return;
  const current = getSnapshot(state);
  replacing = true; revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save({ ...current, creditCards: cards });
      store.dispatch(creditCardDataCommitted(cards));
    });
  } finally { replacing = false; }
}

/** Exclui exclusivamente cartões sem histórico, com a mesma proteção de revisão e gravação do cadastro. */
export async function deleteCreditCard(id: string, expectedCards: CreditCard[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.creditCards.items !== expectedCards) throw new Error('Os dados mudaram. Revise o cartão.');
  if (!state.creditCards.items.some(c => c.id === id)) throw new Error('Cartão não encontrado.');
  if (state.creditCardPurchases.items.some(p => p.cardId === id) || state.creditCardPayments.items.some(p => p.cardId === id)) throw new Error('Cartão com histórico financeiro. Inative-o em vez de excluir.');
  const current = getSnapshot(state);
  const cards = state.creditCards.items.filter(c => c.id !== id);
  replacing = true; revision += 1;
  try { await enqueue(async () => {
    await appDataRepository.save(current);
    const { creditCards: _previous, ...remaining } = current;
    await appDataRepository.save({...remaining, ...(cards.length ? {creditCards: cards} : {})});
    store.dispatch(creditCardDataCommitted(cards));
  }); } finally { replacing = false; }
}

/** Persiste compras e mantém a confirmação vinculada aos cadastros exibidos. */
export async function commitCreditCardPurchase(operation: CreditCardPurchaseOperation,
  expectedPurchases: CreditCardPurchase[], expectedCards: CreditCard[], expectedCategories: RootState['categories']['items'],
  expectedPayments?: CreditCardPayment[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || (expectedPayments !== undefined && state.creditCardPayments.items !== expectedPayments) ||
      state.creditCardPurchases.items !== expectedPurchases ||
      state.creditCards.items !== expectedCards || state.categories.items !== expectedCategories) {
    throw new Error('Os dados mudaram. Revise a compra e tente novamente.');
  }
  const current = getSnapshot(state);
  const purchases = planCreditCardPurchase(state.creditCardPurchases.items, state.creditCards.items, state.categories.items, operation);
  const invoices = calculateCardInvoices(state.creditCards.items, purchases);
  if (state.creditCardPayments.items.length) ensurePaidInvoicesUnchanged(calculateCardInvoices(state.creditCards.items, state.creditCardPurchases.items),
    invoices, state.creditCardPayments.items);
  const cards = pruneInvoicePaymentPlans(state.creditCards.items, invoices);
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      const { creditCardPurchases: _previous, ...remaining } = current;
      await appDataRepository.save({ ...remaining, ...(cards.length ? { creditCards: cards } : {}), ...(purchases.length ? { creditCardPurchases: purchases } : {}) });
      store.dispatch(creditCardPurchasesCommitted({purchases, cards}));
    });
  } finally { replacing = false; }
}

/** Persiste a baixa ou sua correção antes de atualizar os saldos derivados. */
export async function commitCardPayment(operation: CardPaymentOperation, expected: Pick<RootState, 'accounts' | 'creditCards' | 'creditCardPurchases' | 'creditCardPayments'>): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.accounts !== expected.accounts || state.creditCards !== expected.creditCards ||
      state.creditCardPurchases !== expected.creditCardPurchases || state.creditCardPayments !== expected.creditCardPayments) {
    throw new Error('Os dados mudaram. Revise o pagamento e tente novamente.');
  }
  const current = getSnapshot(state);
  const payments = planCardPayment(state.creditCardPayments.items, state.accounts.items,
    calculateCardInvoices(state.creditCards.items, state.creditCardPurchases.items), operation, todayIsoDate());
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      const { creditCardPayments: _previous, ...remaining } = current;
      await appDataRepository.save({ ...remaining, ...(payments.length ? { creditCardPayments: payments } : {}) });
      store.dispatch(creditCardPaymentsCommitted(payments));
    });
  } finally { replacing = false; }
}

/** Cadastro e pagamentos: persiste o snapshot antes de atualizar o Redux. */
export async function commitDebt(operation: DebtOperation, expectedDebts: Debt[], expectedAccounts?: Account[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.debts.items !== expectedDebts ||
      ((operation.type === 'pay' || operation.type === 'reverse' || operation.type === 'settle' || operation.type === 'reverseSettlement' || operation.type === 'advance') && state.accounts.items !== expectedAccounts)) {
    throw new Error('Os dados mudaram. Revise a dívida e tente novamente.');
  }
  const current = getSnapshot(state);
  const debts = planDebtOperation(state.debts.items, operation, todayIsoDate(), state.accounts.items);
  validateDebtPaymentAccounts(debts, state.accounts.items);
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      const { debts: _previous, ...remaining } = current;
      await appDataRepository.save({ ...remaining, ...(debts.length ? { debts } : {}) });
      store.dispatch(debtsCommitted(debts));
    });
  } finally { replacing = false; }
}

/** Reutiliza as transações recorrentes e grava o conjunto antes de confirmar na interface. */
export async function commitSalarySchedule(operation: { type: 'create'; draft: SalaryScheduleDraft } | { type: 'confirm'; id: string; date: string; amountInCents: number },
  expectedItems: FinancialTransaction[], expectedAccounts: Account[], expectedCategories: Category[], expectedIncome: IncomeRecord[]): Promise<{ warnings: boolean }> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.transactions.items !== expectedItems || state.accounts.items !== expectedAccounts ||
      state.categories.items !== expectedCategories || state.income.items !== expectedIncome) throw new Error('Os dados mudaram. Feche e revise o recebimento.');
  const current = getSnapshot(state);
  const items = operation.type === 'create'
    ? planSalarySchedule(current.transactions, current.accounts, current.categories, state.income.items, operation.draft, todayIsoDate())
    : planSalaryConfirmation(current.transactions, current.accounts, current.categories, operation.id, operation.date, operation.amountInCents, todayIsoDate(), state.income.items);
  replacing = true; revision += 1;
  try {
    return await enqueue(async () => {
      await appDataRepository.save(current);
      const next = { ...current, transactions: items };
      await appDataRepository.save(next);
      store.dispatch(transactionDataCommitted(items));
      return { warnings: !(await synchronizeNotifications(next)) };
    });
  } finally { replacing = false; }
}

/** Persiste a composição completa antes de publicar os créditos derivados. */
export async function commitIncome(operation: IncomeOperation, expectedRecords: IncomeRecord[], expectedAccounts: Account[], expectedTransactions?: FinancialTransaction[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.income.items !== expectedRecords || state.accounts.items !== expectedAccounts || (expectedTransactions !== undefined && state.transactions.items !== expectedTransactions)) {
    throw new Error('Os dados mudaram. Revise a renda e tente novamente.');
  }
  const current = getSnapshot(state);
  if (operation.type === 'save') assertNoDuplicateSalaryReceipts(state.transactions.items, state.income.items, operation.draft, state.categories.items);
  const incomeRecords = planIncomeOperation(state.income.items, state.accounts.items, operation, todayIsoDate(), state.categories.items);
  replacing = true;
  revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      const { incomeRecords: _old, ...remaining } = current;
      await appDataRepository.save({ ...remaining, ...(incomeRecords.length ? { incomeRecords } : {}) });
      store.dispatch(incomeCommitted(incomeRecords));
    });
  } finally { replacing = false; }
}

/** Persiste o orçamento completo antes de atualizar a interface. */
export async function commitBudget(operation: BudgetOperation, expected: Budget[], expectedCategories: Category[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.budgets.items !== expected || state.categories.items !== expectedCategories) throw new Error('Os dados mudaram. Revise os orçamentos e tente novamente.');
  const current = getSnapshot(state);
  const budgets = planBudgetOperation(state.budgets.items, state.categories.items, operation);
  replacing = true; revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      const { budgets: _old, ...remaining } = current;
      await appDataRepository.save({ ...remaining, ...(budgets.length ? { budgets } : {}) });
      store.dispatch(budgetsCommitted(budgets));
    });
  } finally { replacing = false; }
}

/** Persiste as metas antes de atualizar a interface. Não gera lançamentos. */
export async function commitGoal(operation: GoalOperation, expected: FinancialGoal[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.goals.items !== expected) throw new Error('Os dados mudaram. Revise as metas e tente novamente.');
  const current = getSnapshot(state);
  const goals = planGoalOperation(state.goals.items, operation, todayIsoDate());
  replacing = true; revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      const { goals: _old, ...remaining } = current;
      await appDataRepository.save({ ...remaining, ...(goals.length ? { goals } : {}) });
      store.dispatch(goalsCommitted(goals));
    });
  } finally { replacing = false; }
}

/** Category mutations are persisted atomically; no financial transaction is rewritten. */
export async function commitCategory(operation: CategoryOperation, expected: Category[]): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.categories.items !== expected) throw new Error('Os dados mudaram. Revise as categorias e tente novamente.');
  const current = getSnapshot(state);
  const categories = planCategoryOperation(current, operation);
  if (categories === current.categories) return;
  replacing = true; revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save({ ...current, categories });
      store.dispatch(categoriesCommitted(categories));
    });
  } finally { replacing = false; }
}

/** Reclassify references as one atomic operation, preserving the selected financial cycle. */
export async function commitSubcategoryReclassification(fromId: string, toId: string, expected: Pick<RootState, 'categories' | 'transactions' | 'budgets' | 'creditCardPurchases' | 'creditCards' | 'income'>): Promise<void> {
  const state = store.getState();
  if (replacing || !state.app.isHydrated || state.categories.items !== expected.categories.items || state.transactions.items !== expected.transactions.items || state.budgets.items !== expected.budgets.items || state.creditCardPurchases.items !== expected.creditCardPurchases.items || state.creditCards.items !== expected.creditCards.items || state.income.items !== expected.income.items) throw new Error('Os dados mudaram. Revise os vínculos e tente novamente.');
  const current = getSnapshot(state);
  const next = planSubcategoryReclassification(current, fromId, toId);
  replacing = true; revision += 1;
  try {
    await enqueue(async () => {
      await appDataRepository.save(current);
      await appDataRepository.save(next);
      store.dispatch(categoryReferencesCommitted(next));
    });
  } finally { replacing = false; }
}
