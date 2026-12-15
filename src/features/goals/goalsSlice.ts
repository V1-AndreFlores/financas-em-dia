import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { FinancialGoal } from '../../domain/entities/FinancialGoal';
const initialState: { items: FinancialGoal[] } = { items: [] };
const slice = createSlice({ name: 'goals', initialState, reducers: {
  goalsReplaced(state, action: PayloadAction<FinancialGoal[]>) { state.items = action.payload; },
} });
export const { goalsReplaced } = slice.actions;
export const goalsReducer = slice.reducer;
