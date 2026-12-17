export type TransactionType = 'expense' | 'income';
export type TransactionStatus = 'paid' | 'pending';
export type TransactionEntryMode = 'single' | 'recurring' | 'installment';
export type RecurrenceFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface TransactionSeriesMetadata {
  groupId: string;
  current: number;
  total: number;
}

/** Modelo independente de ocorrências que podem ser editadas isoladamente. */
export interface RecurrenceTemplate {
  anchorOccurrence: number;
  date: string;
  type: TransactionType;
  description: string;
  amountInCents: number;
  categoryId: string;
  accountId: string;
  estimatedAmount?: true;
  notes?: string;
}

export interface RecurringTransactionMetadata {
  groupId: string;
  current: number;
  total: number | null;
  frequency: RecurrenceFrequency;
  isOpenEnded: boolean;
  seriesStartDate: string;
  excludedOccurrences?: number[];
  template?: RecurrenceTemplate;
}

export interface FinancialTransaction {
  id: string;
  /** Identificador comum às duas contrapartidas de uma transferência. */
  transferId?: string;
  type: TransactionType;
  description: string;
  amountInCents: number;
  /** Data do fluxo: prevista enquanto pendente e efetiva após confirmação. */
  date: string;
  originalDueDate?: string;
  plannedPaymentDate?: string;
  estimatedAmount?: true;
  categoryId: string;
  accountId: string;
  status: TransactionStatus;
  notes?: string;
  entryMode?: TransactionEntryMode;
  recurring?: RecurringTransactionMetadata;
  installment?: TransactionSeriesMetadata;
  createdAt: string;
  updatedAt: string;
}
