export type AccountType = 'checking' | 'digital' | 'cash' | 'savings' | 'benefit';

/** Ajuste explícito, não é receita, despesa ou transferência. */
export interface BalanceAdjustment {
  id: string;
  date: string;
  previousBalanceInCents: number;
  targetBalanceInCents: number;
  differenceInCents: number;
  reason: string;
  createdAt: string;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  initialBalanceInCents: number;
  initialBalanceDate: string;
  /** Limite contratado, em centavos; ausente significa nenhum limite. */
  overdraftLimitInCents?: number;
  balanceAdjustments?: BalanceAdjustment[];
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
