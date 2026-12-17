/** Cadastro exclusivamente para controle financeiro manual; sem dados de autenticação do cartão. */
export type CardControlMode = 'invoice' | 'purchase';

export interface CreditCard {
  /** Ausência identifica cartões legados, controlados por compras. */
  controlMode?: CardControlMode;
  /** Consulta manual ao emissor, não substitui compromissos calculados. */
  reportedUsage?: { amountInCents: number; date: string };
  /** Conta prevista por vencimento; não representa um pagamento realizado. */
  plannedPayments?: { dueDate: string; accountId?: string; plannedPaymentDate?: string }[];
  id: string;
  name: string;
  limitInCents: number;
  closingDay: number;
  dueDay: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
