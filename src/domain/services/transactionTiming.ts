import type { FinancialTransaction } from '../entities/Transaction';
import { parseIsoDate } from '../../shared/utils/date';

export const timingFields = ['originalDueDate', 'plannedPaymentDate', 'estimatedAmount'] as const;
type Timing = Pick<FinancialTransaction, typeof timingFields[number]>;

export function validateTransactionTiming(raw: Record<string, unknown>): Timing {
  const { originalDueDate, plannedPaymentDate, estimatedAmount, date, status, type, transferId } = raw;
  const validDate = (value: unknown): value is string => typeof value === 'string' && !!parseIsoDate(value);
  if ((originalDueDate !== undefined && !validDate(originalDueDate)) ||
      (plannedPaymentDate !== undefined && (!validDate(plannedPaymentDate) || !validDate(originalDueDate) ||
        plannedPaymentDate <= originalDueDate || type !== 'expense')) ||
      (estimatedAmount !== undefined && (estimatedAmount !== true || status !== 'pending')) ||
      (transferId && timingFields.some(field => raw[field] !== undefined)) ||
      (status === 'pending' && originalDueDate !== undefined && date !== (plannedPaymentDate ?? originalDueDate))) {
    throw new Error('Datas ou valor estimado do lançamento inválidos.');
  }
  return {
    ...(validDate(originalDueDate) ? { originalDueDate } : {}),
    ...(validDate(plannedPaymentDate) ? { plannedPaymentDate } : {}),
    ...(estimatedAmount === true ? { estimatedAmount: true as const } : {}),
  };
}

export type TimingOperation =
  | { kind: 'delay'; date: string | null }
  | { kind: 'confirm'; date: string; amountInCents: number }
  | { kind: 'reopen' };

/** O vencimento original permanece estável; somente a data de caixa muda. */
export function planTransactionTiming(item: FinancialTransaction, operation: TimingOperation, today: string): FinancialTransaction {
  if (item.transferId || !parseIsoDate(today)) throw new Error('Operação indisponível.');
  const originalDueDate = item.originalDueDate ?? item.date;
  let next: FinancialTransaction;
  if (operation.kind === 'delay') {
    if (item.type !== 'expense' || item.status !== 'pending') throw new Error('Adie somente despesas pendentes.');
    if (operation.date !== null && (!parseIsoDate(operation.date) || operation.date <= originalDueDate || operation.date < today)) {
      throw new Error('Informe uma data posterior ao vencimento e não anterior a hoje.');
    }
    next = { ...item, originalDueDate, plannedPaymentDate: operation.date ?? undefined, date: operation.date ?? originalDueDate };
  } else if (operation.kind === 'confirm') {
    if (item.status !== 'pending' || !parseIsoDate(operation.date) || operation.date > today ||
        !Number.isSafeInteger(operation.amountInCents) || operation.amountInCents <= 0) {
      throw new Error('Informe a data efetiva (até hoje) e o valor realizado, maior que zero.');
    }
    next = { ...item, originalDueDate, date: operation.date, amountInCents: operation.amountInCents, status: 'paid', estimatedAmount: undefined };
  } else {
    if (item.status !== 'paid') throw new Error('O lançamento já está pendente.');
    next = { ...item, originalDueDate, date: item.plannedPaymentDate ?? originalDueDate, status: 'pending' };
  }
  validateTransactionTiming({ ...next });
  return next;
}
