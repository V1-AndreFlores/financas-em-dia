import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { CreditCardPayment } from '../../domain/entities/CreditCardPayment';

const slice = createSlice({ name: 'creditCardPayments', initialState: { items: [] as CreditCardPayment[] }, reducers: {
  creditCardPaymentsReplaced(state, action: PayloadAction<CreditCardPayment[]>) { state.items = action.payload; },
} });
export const { creditCardPaymentsReplaced } = slice.actions;
export const creditCardPaymentsReducer = slice.reducer;
