import type { Debt, DebtPayment } from '../entities/Debt';
import { debtInstallments, debtOutstanding } from './debtPayments';
import { parseIsoDate } from '../../shared/utils/date';

export interface DebtAdvanceDraft {
  id: string;
  installments: number[];
  paymentDate: string;
  amountInCents: number;
  discountInCents: number;
  principalReductionInCents: number;
  mode: DebtPayment['mode'];
  accountId?: string;
  createdAt: string;
}

/** Distribuição inteira proporcional, com saldo de arredondamento absorvido no total. */
function allocate(total: number, weights: number[]): number[] {
  const weight = weights.reduce((sum, n) => sum + BigInt(n), 0n);
  if (weight === 0n) return weights.map(() => 0);
  let prefix = 0n;
  let previous = 0n;
  return weights.map(n => {
    prefix += BigInt(n);
    const next = BigInt(total) * prefix / weight;
    const value = Number(next - previous);
    previous = next;
    return value;
  });
}

export function buildDebtAdvancePayments(debt: Debt, draft: DebtAdvanceDraft): DebtPayment[] {
  const { installments, amountInCents, discountInCents, principalReductionInCents, paymentDate } = draft;
  const covered = amountInCents + discountInCents;
  if (debt.settlement || typeof draft.id !== 'string' || !draft.id.trim() || draft.id.length > 110 ||
      !parseIsoDate(paymentDate) || paymentDate < debt.balanceDate ||
      (debt.payments ?? []).some(p => p.paymentDate > paymentDate) ||
      !Array.isArray(installments) || !installments.length || installments.length > 1200 || new Set(installments).size !== installments.length ||
      ![amountInCents, discountInCents, principalReductionInCents, covered].every(n => Number.isSafeInteger(n) && n >= 0) ||
      amountInCents < installments.length || principalReductionInCents > covered || principalReductionInCents > debtOutstanding(debt, paymentDate)) {
    throw new Error('Confira a seleção, os valores e a data. A antecipação deve respeitar o histórico e ter pagamento positivo por parcela.');
  }
  const available = new Map(debtInstallments(debt, paymentDate).filter(p => p.dueDate > paymentDate && p.outstandingInCents > 0).map(p => [p.number, p]));
  const numbers = [...installments].sort((a, b) => a - b);
  const balances = numbers.map(n => {
    const item = available.get(n);
    if (!item) throw new Error('Selecione apenas parcelas futuras em aberto.');
    return item.outstandingInCents;
  });
  const nominal = balances.reduce((sum, n) => sum + n, 0);
  if (!Number.isSafeInteger(nominal) || covered > nominal || (numbers.length > 1 && covered !== nominal)) {
    throw new Error('Para várias parcelas, valor pago mais desconto deve quitar a seleção. Para pagamento parcial, escolha uma parcela.');
  }
  const nominalParts = numbers.length === 1 ? [covered] : balances;
  // Reserva um centavo de pagamento para cada parcela antes de ratear o desconto.
  const discounts = allocate(discountInCents, nominalParts.map(n => n - 1));
  const reductions = allocate(principalReductionInCents, nominalParts);
  return numbers.map((number, i) => ({
    id: `${draft.id}:${number}`, installment: number, paymentDate, createdAt: draft.createdAt,
    amountInCents: nominalParts[i]! - discounts[i]!, advanceDiscountInCents: discounts[i]!,
    principalReductionInCents: reductions[i]!, mode: draft.mode,
    ...(draft.accountId !== undefined ? { accountId: draft.accountId } : {}),
  }));
}
