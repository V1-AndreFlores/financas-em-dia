/** Registro manual do credor, não representa contratação ou movimentação bancária. */
export const DEBT_KINDS = ['personal', 'payroll', 'financing', 'overdue', 'agreement', 'other'] as const;
export type DebtKind = typeof DEBT_KINDS[number];
export type DebtPriority = 'low' | 'normal' | 'high';

export interface Debt {
  id: string;
  creditor: string;
  description: string;
  kind: DebtKind;
  originalAmountInCents?: number;
  reportedBalanceInCents: number;
  balanceDate: string;
  monthlyInterestBasisPoints?: number;
  nextDueDate?: string;
  remainingInstallments?: number;
  installmentAmountInCents?: number;
  isPayrollDeducted: boolean;
  isNegativated: boolean;
  priority: DebtPriority;
  createdAt: string;
  updatedAt: string;
  payments?: DebtPayment[];
  settlement?: DebtSettlement;
  payoffOffer?: DebtPayoffOffer;
  /** Oculta da lista cotidiana, sem alterar compromissos ou saldo. */
  archived?: boolean;
}

export const DEBT_OFFER_SOURCES = ['serasa', 'bank', 'direct', 'other'] as const;
export type DebtOfferSource = typeof DEBT_OFFER_SOURCES[number];
export interface DebtPayoffOffer {
  amountInCents: number;
  balanceInCents: number;
  source?: DebtOfferSource;
  validUntil?: string;
  recordedOn: string;
}

export interface DebtPayment {
  id: string;
  paymentDate: string;
  amountInCents: number;
  /** Redução efetiva do saldo, informada conforme extrato do credor. */
  principalReductionInCents: number;
  mode: 'bank' | 'recordOnly';
  accountId?: string;
  /** Presente apenas na antecipação; desconto nominal não é saída de caixa. */
  advanceDiscountInCents?: number;
  /** Posição dentro do cronograma originalmente informado. */
  installment?: number;
  createdAt: string;
}

/** Encerramento do cronograma conforme condições confirmadas pelo credor. */
export interface DebtSettlement {
  id: string;
  kind: 'amortization' | 'payoff' | 'renegotiation';
  date: string;
  amountInCents: number;
  discountInCents: number;
  chargesInCents: number;
  balanceAfterInCents: number;
  mode: 'bank' | 'recordOnly';
  accountId?: string;
  successorId?: string;
  createdAt: string;
}
