import type { Account } from '../entities/Account';
import type { Debt, DebtSettlement } from '../entities/Debt';
import { parseIsoDate } from '../../shared/utils/date';

function cents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Apenas após confirmação da quitação integral pelo credor. A diferença não é pagamento. */
export function confirmedPayoffAmounts(balanceInCents: number, paidInCents: number) {
  if (!cents(balanceInCents) || balanceInCents <= 0 || !cents(paidInCents) || paidInCents <= 0) throw new Error('Informe o valor efetivamente pago e confirme a quitação.');
  return { amountInCents: paidInCents, discountInCents: Math.max(0,balanceInCents-paidInCents), chargesInCents: Math.max(0,paidInCents-balanceInCents), balanceAfterInCents: 0 };
}

/** A conferência é contábil, não uma simulação das condições de crédito do emissor. */
export function balanceBeforeSettlement(debt: Debt): number {
  return debt.reportedBalanceInCents - (debt.payments ?? []).reduce((sum, payment) => sum + payment.principalReductionInCents, 0);
}

export function validateDebtSettlement(debt: Debt, value: unknown, accounts?: Account[]): DebtSettlement {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Operação contratual inválida.');
  const event = value as DebtSettlement;
  const before = balanceBeforeSettlement(debt);
  const account = accounts?.find(item => item.id === event.accountId);
  if (typeof event.id !== 'string' || !event.id.trim() || event.id.length > 128 ||
    !['amortization', 'payoff', 'renegotiation'].includes(event.kind) ||
    typeof event.date !== 'string' || !parseIsoDate(event.date) || event.date < debt.balanceDate ||
    (debt.payments ?? []).some(payment => payment.paymentDate > event.date) ||
    typeof event.createdAt !== 'string' || !Number.isFinite(Date.parse(event.createdAt)) || before <= 0 ||
    !cents(event.amountInCents) || !cents(event.discountInCents) || !cents(event.chargesInCents) || !cents(event.balanceAfterInCents) ||
    !Number.isSafeInteger(before + event.chargesInCents) || !Number.isSafeInteger(event.amountInCents + event.discountInCents) ||
    before + event.chargesInCents - event.amountInCents - event.discountInCents !== event.balanceAfterInCents ||
    !['bank', 'recordOnly'].includes(event.mode) ||
    (event.mode === 'bank' && (event.amountInCents === 0 || typeof event.accountId !== 'string' || !event.accountId.trim() ||
      (accounts !== undefined && (!account || account.type === 'benefit' || account.initialBalanceDate > event.date)))) ||
    (event.mode === 'recordOnly' && event.accountId !== undefined) ||
    (event.kind === 'payoff' ? (event.balanceAfterInCents !== 0 || event.successorId !== undefined) :
      (event.balanceAfterInCents <= 0 || typeof event.successorId !== 'string' || !event.successorId.trim() || event.successorId.length > 128 || event.successorId === debt.id)) ||
    (event.kind === 'amortization' && (event.amountInCents <= 0 || event.balanceAfterInCents >= before))) {
    throw new Error('Confira a data, os valores, a conta e as condições confirmadas pelo credor.');
  }
  return { id: event.id, kind: event.kind, date: event.date, amountInCents: event.amountInCents,
    discountInCents: event.discountInCents, chargesInCents: event.chargesInCents, balanceAfterInCents: event.balanceAfterInCents,
    mode: event.mode, ...(event.accountId !== undefined ? { accountId: event.accountId } : {}),
    ...(event.successorId !== undefined ? { successorId: event.successorId } : {}), createdAt: event.createdAt };
}

export function validateDebtSettlementLinks(debts: Debt[]): void {
  const byId = new Map(debts.map(debt => [debt.id, debt]));
  const incoming = new Set<string>();
  const ids = new Set<string>();
  for (const debt of debts) {
    const event = debt.settlement;
    if (!event) continue;
    if (ids.has(event.id)) throw new Error('Operação contratual duplicada.');
    ids.add(event.id);
    if (!event.successorId) continue;
    const next = byId.get(event.successorId);
    if (!next || incoming.has(next.id) || next.reportedBalanceInCents !== event.balanceAfterInCents || next.balanceDate !== event.date ||
      next.creditor !== debt.creditor || next.isPayrollDeducted !== debt.isPayrollDeducted ||
      (event.kind === 'amortization' && next.kind !== debt.kind) || (event.kind === 'renegotiation' && next.kind !== 'agreement') ||
      (next.nextDueDate !== undefined && next.nextDueDate < event.date)) throw new Error('Vínculo do novo contrato inválido.');
    const scheduleFields = [next.nextDueDate, next.remainingInstallments, next.installmentAmountInCents].filter(field => field !== undefined).length;
    if (scheduleFields !== 0 && scheduleFields !== 3) throw new Error('Informe o novo cronograma completo ou deixe todos os campos vazios.');
    if (event.kind === 'amortization' && debt.nextDueDate && debt.remainingInstallments && debt.installmentAmountInCents && scheduleFields !== 3) {
      throw new Error('Informe o cronograma revisado pelo credor após a amortização.');
    }
    incoming.add(next.id);
  }
  // Cada contrato pode ter no máximo um predecessor e um sucessor; não são permitidos ciclos.
  const visited = new Set<string>();
  for (const debt of debts) {
    if (incoming.has(debt.id)) continue;
    let current: Debt | undefined = debt;
    while (current) {
      if (visited.has(current.id)) throw new Error('Ciclo de contratos inválido.');
      visited.add(current.id);
      current = current.settlement?.successorId ? byId.get(current.settlement.successorId) : undefined;
    }
  }
  if (visited.size !== debts.length) throw new Error('Ciclo de contratos inválido.');
}

export function debtAccountReferences(debt: Debt): { accountId?: string; paymentDate: string }[] {
  return [...(debt.payments ?? []), ...(debt.settlement ? [{ accountId: debt.settlement.accountId, paymentDate: debt.settlement.date }] : [])];
}
