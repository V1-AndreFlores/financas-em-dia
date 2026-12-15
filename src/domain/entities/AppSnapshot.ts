import type { FinancialGoal } from './FinancialGoal';
import type { Budget } from './Budget';
import type { IncomeRecord } from './IncomeRecord';
import type { Debt } from './Debt';
import type { Account } from './Account';
import type { CreditCard } from './CreditCard';
import type { CreditCardPayment } from './CreditCardPayment';
import type { CreditCardPurchase } from './CreditCardPurchase';
import type { Category } from './Category';
import type { AppSettings } from './Settings';
import type { FinancialTransaction } from './Transaction';

export interface AppSnapshot {
  version: 3;
  accounts: Account[];
  debts?: Debt[];
  budgets?: Budget[];
  goals?: FinancialGoal[];
  incomeRecords?: IncomeRecord[];
  creditCards?: CreditCard[];
  creditCardPurchases?: CreditCardPurchase[];
  creditCardPayments?: CreditCardPayment[];
  categories: Category[];
  transactions: FinancialTransaction[];
  settings: AppSettings;
}

/** Cópia local de recuperação; não contém credenciais do dispositivo. */
export interface LocalRecoveryBackup {
  formatVersion: 1;
  createdAt: string;
  snapshot: AppSnapshot;
}
