import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { CreditCard } from '../../domain/entities/CreditCard';

const initialState: { items: CreditCard[] } = { items: [] };
const slice = createSlice({
  name: 'creditCards',
  initialState,
  reducers: {
    creditCardsReplaced(state, action: PayloadAction<CreditCard[]>) {
      state.items = action.payload;
    },
  },
});
export const { creditCardsReplaced } = slice.actions;
export const creditCardsReducer = slice.reducer;
