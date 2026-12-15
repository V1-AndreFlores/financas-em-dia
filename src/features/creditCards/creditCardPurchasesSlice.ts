import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { CreditCardPurchase } from '../../domain/entities/CreditCardPurchase';

const initialState: { items: CreditCardPurchase[] } = { items: [] };
const slice = createSlice({
  name: 'creditCardPurchases',
  initialState,
  reducers: {
    creditCardPurchasesReplaced(state, action: PayloadAction<CreditCardPurchase[]>) {
      state.items = action.payload;
    },
  },
});
export const { creditCardPurchasesReplaced } = slice.actions;
export const creditCardPurchasesReducer = slice.reducer;
