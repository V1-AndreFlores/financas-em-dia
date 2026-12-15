import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Debt } from '../../domain/entities/Debt';

const initialState: { items: Debt[] } = { items: [] };
const slice = createSlice({
  name: 'debts',
  initialState,
  reducers: {
    debtsReplaced(state, action: PayloadAction<Debt[]>) {
      state.items = action.payload;
    },
  },
});
export const { debtsReplaced } = slice.actions;
export const debtsReducer = slice.reducer;
