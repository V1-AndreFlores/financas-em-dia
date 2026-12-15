import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { IncomeRecord } from '../../domain/entities/IncomeRecord';
const initialState: { items: IncomeRecord[] } = { items: [] };
const slice = createSlice({ name: 'income', initialState, reducers: {
  incomeReplaced(state, action: PayloadAction<IncomeRecord[]>) { state.items = action.payload; },
} });
export const { incomeReplaced } = slice.actions;
export const incomeReducer = slice.reducer;
