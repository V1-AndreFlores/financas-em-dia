/** Composição de renda por fonte e competência, independente da data do crédito. */
export interface IncomeReceipt {
  id: string;
  /** Optional stable classification for credits recorded after UX10K3. */
  categoryId?: string;
  kind: 'salary' | 'benefit';
  description: string;
  amountInCents: number;
  date: string;
  accountId: string;
  status: 'pending' | 'paid' | 'recordOnly';
}

export type ComplementaryIncomeKind = 'thirteenth' | 'vacation' | 'overtime' | 'bonus' | 'profitSharing' | 'commission' | 'occasional' | 'reimbursement';

export interface ComplementaryIncome {
  kind: ComplementaryIncomeKind;
  reference: string;
  /** Adicional incluído no bruto, não um crédito extra. Exclusivo de férias. */
  vacationThirdInCents?: number;
}

export interface IncomeRecord {
  id: string;
  source: string;
  /** Ausente nos registros salariais, inclusive backups anteriores. */
  complement?: ComplementaryIncome;
  month: string;
  grossInCents: number;
  deductions: { inss: number; irrf: number; payroll: number; other: number };
  receipts: IncomeReceipt[];
  createdAt: string;
  updatedAt: string;
}
