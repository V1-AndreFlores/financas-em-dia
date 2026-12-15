import { validateDebtSettlement, validateDebtSettlementLinks } from './debtSettlements';
import type { Account } from '../entities/Account';
import type { Debt, DebtPayment } from '../entities/Debt';
import type { CashMovement } from './creditCardPayments';
import { addMonthsToIso, parseIsoDate } from '../../shared/utils/date';

export function debtHasSchedule(debt: Debt): boolean {
  return debt.nextDueDate !== undefined && debt.remainingInstallments !== undefined && debt.installmentAmountInCents !== undefined;
}

export function debtOutstanding(debt: Debt, asOf?: string): number {
  if (asOf && debt.balanceDate > asOf) return 0;
  if (debt.settlement && (!asOf || debt.settlement.date <= asOf)) return 0;
  return debt.reportedBalanceInCents - (debt.payments ?? []).filter(p => !asOf || p.paymentDate <= asOf)
    .reduce((sum, p) => sum + p.principalReductionInCents, 0);
}

export function debtInstallments(debt: Debt, asOf: string) {
  if (!debtHasSchedule(debt) || (debt.settlement && debt.settlement.date <= asOf)) return [];
  const paid = new Map<number, number>();
  const discounts = new Map<number, number>();
  for (const p of debt.payments ?? []) {
    if (p.installment !== undefined && p.paymentDate <= asOf) {
      paid.set(p.installment, (paid.get(p.installment) ?? 0) + p.amountInCents);
      discounts.set(p.installment, (discounts.get(p.installment) ?? 0) + (p.advanceDiscountInCents ?? 0));
    }
  }
  return Array.from({ length: debt.remainingInstallments! }, (_, i) => {
    const dueDate = addMonthsToIso(debt.nextDueDate!, i);
    const paidInCents = paid.get(i + 1) ?? 0;
    const discountInCents = discounts.get(i + 1) ?? 0;
    const outstandingInCents = debt.installmentAmountInCents! - paidInCents - discountInCents;
    return { number: i + 1, dueDate, paidInCents, discountInCents, outstandingInCents,
      status: outstandingInCents === 0 ? 'paid' : dueDate < asOf ? 'overdue' : 'pending' };
  });
}

/** Valores pagos e redução do saldo são independentes: juros não amortizam principal. */
export function validateDebtPayments(debt: Debt, value: unknown, accounts?: Account[]): DebtPayment[] {
  if (!Array.isArray(value)) throw new Error('Histórico de pagamentos inválido.');
  const ids = new Set<string>();
  const totals = new Map<number, number>();
  let reduction = 0;
  let amountTotal = 0;
  const scheduled = debtHasSchedule(debt);
  return value.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Pagamento inválido.');
    const p = item as DebtPayment;
    const account = accounts?.find(a => a.id === p.accountId);
    const advance = p.advanceDiscountInCents !== undefined;
    const covered = p.amountInCents + (p.advanceDiscountInCents ?? 0);
    if (typeof p.id !== 'string' || !p.id.trim() || p.id.length > 128 || ids.has(p.id) ||
      typeof p.paymentDate !== 'string' || !parseIsoDate(p.paymentDate) || p.paymentDate < debt.balanceDate ||
      typeof p.createdAt !== 'string' || !Number.isFinite(Date.parse(p.createdAt)) ||
      !Number.isSafeInteger(p.amountInCents) || p.amountInCents <= 0 ||
      !Number.isSafeInteger(p.principalReductionInCents) || p.principalReductionInCents < 0 || p.principalReductionInCents > covered ||
      (advance && (!Number.isSafeInteger(p.advanceDiscountInCents) || p.advanceDiscountInCents! < 0 || !scheduled ||
        !Number.isSafeInteger(p.installment) || p.installment! < 1 || p.installment! > debt.remainingInstallments! ||
        p.paymentDate >= addMonthsToIso(debt.nextDueDate!, p.installment! - 1))) ||
      !Number.isSafeInteger(covered) ||
      !['bank', 'recordOnly'].includes(p.mode) ||
      (p.mode === 'bank' && ((debt.isPayrollDeducted && !advance) || typeof p.accountId !== 'string' || !p.accountId.trim() ||
        (accounts !== undefined && (!account || account.type === 'benefit' || account.initialBalanceDate > p.paymentDate)))) ||
      (p.mode === 'recordOnly' && p.accountId !== undefined) ||
      (scheduled ? (!Number.isSafeInteger(p.installment) || p.installment! < 1 || p.installment! > debt.remainingInstallments!) : p.installment !== undefined)) {
      throw new Error('Informe parcela, data, valor, redução do saldo e forma de registro válidos.');
    }
    reduction += p.principalReductionInCents;
    amountTotal += p.amountInCents;
    if (!Number.isSafeInteger(amountTotal) || !Number.isSafeInteger(reduction) || reduction > debt.reportedBalanceInCents) {
      throw new Error('A redução supera o saldo devedor informado.');
    }
    if (p.installment !== undefined) {
      const total = (totals.get(p.installment) ?? 0) + covered;
      if (!Number.isSafeInteger(total) || total > debt.installmentAmountInCents!) throw new Error('O pagamento supera o saldo da parcela.');
      totals.set(p.installment, total);
    }
    ids.add(p.id);
    return { id: p.id, paymentDate: p.paymentDate, amountInCents: p.amountInCents,
      principalReductionInCents: p.principalReductionInCents, mode: p.mode, createdAt: p.createdAt,
      ...(p.accountId !== undefined ? { accountId: p.accountId } : {}),
      ...(p.installment !== undefined ? { installment: p.installment } : {}),
      ...(advance ? { advanceDiscountInCents: p.advanceDiscountInCents } : {}) };
  });
}

export function validateDebtPaymentAccounts(debts: Debt[], accounts: Account[]) {
  validateDebtSettlementLinks(debts);
  for (const debt of debts) {
    validateDebtPayments(debt, debt.payments ?? [], accounts);
    if (debt.settlement) validateDebtSettlement(debt, debt.settlement, accounts);
  }
}

export function withDebtPaymentTransactions(transactions: CashMovement[], debts: Debt[]): CashMovement[] {
  return [...transactions, ...debts.flatMap(debt => [
    ...(debt.payments ?? []).filter(p => p.mode === 'bank').map((p): CashMovement => ({
      id: `debt-payment:${JSON.stringify([debt.id, p.id])}`, debtPaymentId: p.id,
      description: `${p.advanceDiscountInCents !== undefined ? 'Antecipação de dívida' : 'Pagamento de dívida'} · ${debt.creditor}`, type: 'expense', status: 'paid',
      amountInCents: p.amountInCents, date: p.paymentDate, accountId: p.accountId!, categoryId: 'category-other',
      notes: 'Correções em Ajustes → Dívidas e empréstimos', createdAt: p.createdAt, updatedAt: p.createdAt,
    })),
    ...(debt.settlement?.mode === 'bank' ? [{
      id: `debt-settlement:${JSON.stringify([debt.id, debt.settlement.id])}`, debtPaymentId: debt.settlement.id,
      description: `Operação contratual · ${debt.creditor}`, type: 'expense' as const, status: 'paid' as const,
      amountInCents: debt.settlement.amountInCents, date: debt.settlement.date, accountId: debt.settlement.accountId!, categoryId: 'category-other',
      notes: 'Correções em Ajustes → Dívidas e empréstimos', createdAt: debt.settlement.createdAt, updatedAt: debt.settlement.createdAt,
    }] : []),
  ])];
}

/** Compromissos nominais separados da projeção bancária para não duplicar lançamentos manuais. */
export function summarizeDebtCommitments(debts: Debt[], start: string, end: string) {
  const summary = { directDueInCents: 0, directOverdueInCents: 0, payrollDueInCents: 0, payrollOverdueInCents: 0, withoutSchedule: 0 };
  for (const debt of debts) {
    if (debt.balanceDate > end || (debt.settlement && debt.settlement.date <= end)) continue;
    if (!debtHasSchedule(debt)) { if (debtOutstanding(debt, end) > 0) summary.withoutSchedule++; continue; }
    for (const installment of debtInstallments(debt, end)) {
      if (installment.dueDate > end) continue;
      const key = debt.isPayrollDeducted ? (installment.dueDate < start ? 'payrollOverdueInCents' : 'payrollDueInCents') :
        (installment.dueDate < start ? 'directOverdueInCents' : 'directDueInCents');
      summary[key] += installment.outstandingInCents;
    }
  }
  return summary;
}
