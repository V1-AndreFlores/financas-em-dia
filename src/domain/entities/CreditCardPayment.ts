/** Baixa manual de uma fatura; não é uma ordem de pagamento bancário. */
export interface CreditCardPayment {
  id: string;
  cardId: string;
  dueDate: string;
  accountId: string;
  amountInCents: number;
  paymentDate: string;
  createdAt: string;
}
