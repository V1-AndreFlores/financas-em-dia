import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { FinancialTransaction } from '../../domain/entities/Transaction';

interface TransactionsState {
  items: FinancialTransaction[];
}

const initialState: TransactionsState = {
  items: [],
};

const transactionsSlice = createSlice({
  name: 'transactions',
  initialState,
  reducers: {
    transactionsReplaced(state, action: PayloadAction<FinancialTransaction[]>) {
      state.items = action.payload;
    },
    transactionAdded(state, action: PayloadAction<FinancialTransaction>) {
      if (!action.payload.transferId) state.items.push(action.payload);
    },
    transactionsAdded(state, action: PayloadAction<FinancialTransaction[]>) {
      state.items.push(...action.payload.filter(item => !item.transferId));
    },
    transactionUpdated(state, action: PayloadAction<FinancialTransaction>) {
      const index = state.items.findIndex((item) => item.id === action.payload.id);

      if (index >= 0 && !state.items[index]?.transferId && !action.payload.transferId) {
        state.items[index] = action.payload;
      }
    },
    transactionDeleted(state, action: PayloadAction<string>) {
      const transaction = state.items.find((item) => item.id === action.payload);

      if (transaction?.transferId) return;
      if (transaction?.recurring?.isOpenEnded) {
        const groupId = transaction.recurring.groupId;
        const excluded = new Set(transaction.recurring.excludedOccurrences ?? []);
        excluded.add(transaction.recurring.current);
        const excludedOccurrences = [...excluded].sort((a, b) => a - b);

        state.items.forEach((item) => {
          if (item.recurring?.groupId === groupId) {
            item.recurring.excludedOccurrences = excludedOccurrences;
            item.updatedAt = new Date().toISOString();
          }
        });
      }

      state.items = state.items.filter((item) => item.id !== action.payload);
    },
    transactionsDeletedByAccountId(state, action: PayloadAction<string>) {
      if (state.items.some(item => item.transferId && item.accountId === action.payload)) return;
      state.items = state.items.filter((item) => item.accountId !== action.payload);
    },
    transactionsCategoryReassigned(
      state,
      action: PayloadAction<{ fromCategoryId: string; toCategoryId: string }>,
    ) {
      const now = new Date().toISOString();

      state.items.forEach((item) => {
        if (item.recurring?.template?.categoryId === action.payload.fromCategoryId) {
          item.recurring.template.categoryId = action.payload.toCategoryId;
        }
        if (!item.transferId && item.categoryId === action.payload.fromCategoryId) {
          item.categoryId = action.payload.toCategoryId;
          item.updatedAt = now;
        }
      });
    },
    transactionStatusChanged(
      state,
      action: PayloadAction<Pick<FinancialTransaction, 'id' | 'status'>>,
    ) {
      const transaction = state.items.find((item) => item.id === action.payload.id);

      if (transaction && !transaction.transferId && !transaction.originalDueDate && !transaction.estimatedAmount) {
        transaction.status = action.payload.status;
        transaction.updatedAt = new Date().toISOString();
      }
    },
  },
});

export const {
  transactionAdded,
  transactionDeleted,
  transactionsAdded,
  transactionsCategoryReassigned,
  transactionsDeletedByAccountId,
  transactionsReplaced,
  transactionStatusChanged,
  transactionUpdated,
} = transactionsSlice.actions;
export const transactionsReducer = transactionsSlice.reducer;
