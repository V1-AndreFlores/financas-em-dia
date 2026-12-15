import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Budget } from '../../domain/entities/Budget';
const initialState: { items: Budget[] } = { items: [] };
const slice = createSlice({ name: 'budgets', initialState, reducers: {
  budgetsReplaced(state, action: PayloadAction<Budget[]>) { state.items = action.payload; },
} });
export const { budgetsReplaced } = slice.actions;
export const budgetsReducer = slice.reducer;
