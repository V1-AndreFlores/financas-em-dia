/** Registro de antecipação confirmado pelo emissor; não representa pagamento bancário. */
export interface CreditCardAnticipation {
  id: string;
  date: string;
  installments: number[];
  discountInCents: number;
}

/** Compra registrada manualmente; não movimenta a conta bancária até o pagamento da fatura. */
export interface CreditCardPurchase {
  id: string;
  cardId: string;
  categoryId: string;
  description: string;
  amountInCents: number;
  purchaseDate: string;
  installments: number;
  anticipations?: CreditCardAnticipation[];
  /** Total consolidado de um ciclo, sem detalhamento de compras; datas históricas fixas. */
  consolidatedInvoice?: { closingDate: string; dueDate: string; estimatedAmount?: true };
  createdAt: string;
  updatedAt: string;
}
