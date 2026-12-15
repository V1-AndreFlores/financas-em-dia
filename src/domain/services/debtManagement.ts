import { DEBT_KINDS, DEBT_OFFER_SOURCES, type DebtPayoffOffer, type Debt, type DebtKind, type DebtPriority, type DebtPayment, type DebtSettlement } from '../entities/Debt';
import { validateDebtSettlement, validateDebtSettlementLinks } from './debtSettlements';
import type { Account } from '../entities/Account';
import { debtOutstanding, validateDebtPayments } from './debtPayments';
import { buildDebtAdvancePayments, type DebtAdvanceDraft } from './debtAdvances';
import { addMonthsToIso, parseIsoDate } from '../../shared/utils/date';

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max && value === value.trim();
}
function isInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
function isDate(value: unknown): value is string {
  return typeof value === 'string' && parseIsoDate(value) !== null;
}
function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/** Uma proposta é informativa: nunca altera pagamentos, saldo ou cronograma. */
export function validateDebtPayoffOffer(value: unknown): DebtPayoffOffer {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Proposta inválida.');
  const offer = value as DebtPayoffOffer;
  if (Object.keys(offer).some(key => !['amountInCents','balanceInCents','source','validUntil','recordedOn'].includes(key)) ||
    !isInteger(offer.amountInCents, 1) || !isInteger(offer.balanceInCents, 1) || offer.amountInCents > offer.balanceInCents ||
    !isDate(offer.recordedOn) || (offer.validUntil !== undefined && !isDate(offer.validUntil)) ||
    (offer.source !== undefined && !DEBT_OFFER_SOURCES.includes(offer.source))) throw new Error('Informe uma proposta válida, até o valor da dívida.');
  return { amountInCents: offer.amountInCents, balanceInCents: offer.balanceInCents, recordedOn: offer.recordedOn,
    ...(offer.source !== undefined ? { source: offer.source } : {}), ...(offer.validUntil !== undefined ? { validUntil: offer.validUntil } : {}) };
}

export function debtPayoffOfferStatus(debt: Debt, today: string): 'none'|'valid'|'expired'|'outdated' {
  const offer = debt.payoffOffer;
  if (!offer) return 'none';
  if (offer.validUntil && offer.validUntil < today) return 'expired';
  if (offer.recordedOn > today || debtOutstanding(debt,today) !== offer.balanceInCents || debtOutstanding(debt,today) <= 0) return 'outdated';
  return 'valid';
}

export function summarizeDebtPayoffs(debts: Debt[], today: string) {
  if (!isDate(today)) throw new Error('Data de referência inválida.');
  return debts.reduce((summary,debt) => {
    const balance = debtOutstanding(debt,today);
    const estimate = debtPayoffOfferStatus(debt,today) === 'valid' ? debt.payoffOffer!.amountInCents : balance;
    return { totalInCents: summary.totalInCents + balance, estimatedInCents: summary.estimatedInCents + estimate,
      savingsInCents: summary.savingsInCents + balance - estimate, archivedOpenCount: summary.archivedOpenCount + (debt.archived && balance>0 ? 1 : 0) };
  }, {totalInCents:0,estimatedInCents:0,savingsInCents:0,archivedOpenCount:0});
}

function validateNewOffer(debt: Debt, offer: DebtPayoffOffer, today: string) {
  validateDebtPayoffOffer(offer);
  if (offer.recordedOn > today || offer.balanceInCents !== debtOutstanding(debt,today)) throw new Error('Confira o saldo atual antes de registrar a proposta.');
}

/** Valida o cadastro sem estimar juros, saldo devedor ou pagamentos inexistentes. */
export function validateDebts(value: unknown): Debt[] {
  if (!Array.isArray(value)) throw new Error('Cadastro de dívidas inválido.');
  const ids = new Set<string>();
  let total = 0;
  const result = value.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Dívida inválida.');
    const debt = item as Record<string, unknown>;
    if (!isText(debt.id, 128) || ids.has(debt.id) || !isText(debt.creditor, 100) || !isText(debt.description, 120) ||
      !DEBT_KINDS.includes(debt.kind as DebtKind) || !isInteger(debt.reportedBalanceInCents, 1) || !isDate(debt.balanceDate) ||
      (debt.originalAmountInCents !== undefined && !isInteger(debt.originalAmountInCents, 1)) ||
      (debt.monthlyInterestBasisPoints !== undefined && !isInteger(debt.monthlyInterestBasisPoints, 0, 1000000)) ||
      (debt.nextDueDate !== undefined && !isDate(debt.nextDueDate)) ||
      (debt.remainingInstallments !== undefined && !isInteger(debt.remainingInstallments, 1, 1200)) ||
      (debt.installmentAmountInCents !== undefined && !isInteger(debt.installmentAmountInCents, 1)) ||
      (debt.archived !== undefined && typeof debt.archived !== 'boolean') ||
      typeof debt.isPayrollDeducted !== 'boolean' || typeof debt.isNegativated !== 'boolean' ||
      (debt.kind === 'payroll' && !debt.isPayrollDeducted) ||
      !['low', 'normal', 'high'].includes(debt.priority as string) || !isTimestamp(debt.createdAt) || !isTimestamp(debt.updatedAt)) {
      throw new Error('Informe credor, descrição, saldo positivo, datas e condições válidas.');
    }
    total += debt.reportedBalanceInCents;
    if (!Number.isSafeInteger(total)) throw new Error('Total de dívidas fora do intervalo suportado.');
    ids.add(debt.id);
    const normalized: Debt = { id: debt.id, creditor: debt.creditor, description: debt.description, kind: debt.kind as DebtKind,
      reportedBalanceInCents: debt.reportedBalanceInCents, balanceDate: debt.balanceDate,
      ...(debt.originalAmountInCents !== undefined ? { originalAmountInCents: debt.originalAmountInCents as number } : {}),
      ...(debt.monthlyInterestBasisPoints !== undefined ? { monthlyInterestBasisPoints: debt.monthlyInterestBasisPoints as number } : {}),
      ...(debt.nextDueDate !== undefined ? { nextDueDate: debt.nextDueDate as string } : {}),
      ...(debt.remainingInstallments !== undefined ? { remainingInstallments: debt.remainingInstallments as number } : {}),
      ...(debt.installmentAmountInCents !== undefined ? { installmentAmountInCents: debt.installmentAmountInCents as number } : {}),
      isPayrollDeducted: debt.isPayrollDeducted, isNegativated: debt.isNegativated, priority: debt.priority as DebtPriority,
      createdAt: debt.createdAt, updatedAt: debt.updatedAt };
    if (normalized.nextDueDate && normalized.remainingInstallments && normalized.installmentAmountInCents &&
      (!Number.isSafeInteger(normalized.remainingInstallments * normalized.installmentAmountInCents) ||
       !parseIsoDate(addMonthsToIso(normalized.nextDueDate, normalized.remainingInstallments - 1)))) throw new Error('Cronograma fora do intervalo suportado.');
    if (debt.payoffOffer !== undefined) normalized.payoffOffer = validateDebtPayoffOffer(debt.payoffOffer);
    if (debt.archived !== undefined) normalized.archived = debt.archived as boolean;
    if (debt.payments !== undefined) normalized.payments = validateDebtPayments(normalized, debt.payments);
    if (debt.settlement !== undefined) normalized.settlement = validateDebtSettlement(normalized, debt.settlement);
    return normalized;
  });
  validateDebtSettlementLinks(result);
  return result;
}

export type DebtOperation = { type: 'organize'; id: string; archived?: boolean; offer?: DebtPayoffOffer | null } | { type: 'save'; draft: Debt } | { type: 'delete'; id: string } |
  { type: 'pay'; id: string; payment: DebtPayment } | { type: 'reverse'; id: string; paymentId: string } |
  { type: 'advance'; id: string; draft: DebtAdvanceDraft } |
  { type: 'settle'; id: string; settlement: DebtSettlement; successor?: Debt } | { type: 'reverseSettlement'; id: string };

export function planDebtOperation(debts: Debt[], operation: DebtOperation, today: string, accounts: Account[] = []): Debt[] {
  if (!isDate(today)) throw new Error('Data de referência inválida.');
  if (operation.type === 'organize') {
    const debt = debts.find(d=>d.id===operation.id);
    if (!debt) throw new Error('Dívida não encontrada.');
    const updated = { ...debt };
    if (operation.archived !== undefined) updated.archived = operation.archived;
    if (operation.offer !== undefined) {
      if (operation.offer === null) delete updated.payoffOffer;
      else { validateNewOffer(debt,operation.offer,today); updated.payoffOffer = operation.offer; }
    }
    return validateDebts(debts.map(d=>d.id===debt.id?updated:d));
  }
  if (operation.type === 'settle' || operation.type === 'reverseSettlement') {
    const debt = debts.find(d => d.id === operation.id);
    if (!debt) throw new Error('Dívida não encontrada.');
    if (operation.type === 'settle') {
      if (debt.settlement) throw new Error('Cronograma já encerrado.');
      const event = validateDebtSettlement(debt, operation.settlement, accounts);
      if (event.date > today || (event.mode === 'bank' && !accounts.some(a => a.id === event.accountId && a.isActive))) {
        throw new Error('Informe data não futura e conta ativa, quando aplicável.');
      }
      const next = operation.successor;
      if ((event.successorId !== undefined) !== (next !== undefined) ||
        (next && (next.id !== event.successorId || debts.some(d => d.id === next.id) || next.payments !== undefined || next.settlement !== undefined))) {
        throw new Error('Novo contrato inválido.');
      }
      return validateDebts([...debts.map(d => d.id === debt.id ? { ...d, settlement: event } : d), ...(next ? [next] : [])]);
    }
    if (!debt.settlement) throw new Error('Operação contratual não encontrada.');
    const next = debts.find(d => d.id === debt.settlement?.successorId);
    if (next?.payments?.length || next?.settlement || next?.payoffOffer) throw new Error('Corrija primeiro os registros e retire a proposta de quitação do contrato sucessor.');
    const { settlement: _event, ...original } = debt;
    return validateDebts(debts.filter(d => d.id !== next?.id).map(d => d.id === debt.id ? original : d));
  }
  if (operation.type === 'pay' || operation.type === 'reverse' || operation.type === 'advance') {
    const debt = debts.find(d => d.id === operation.id);
    if (!debt) throw new Error('Dívida não encontrada.');
    if (debt.settlement) throw new Error('Corrija primeiro a operação que encerrou este cronograma.');
    const previous = debt.payments ?? [];
    const additions = operation.type === 'advance' ? buildDebtAdvancePayments(debt, operation.draft) : operation.type === 'pay' ? [operation.payment] : [];
    if (operation.type === 'pay' && operation.payment.advanceDiscountInCents !== undefined) throw new Error('Use a operação de antecipação.');
    for (const p of additions) {
      if (p.paymentDate > today || (p.mode === 'bank' && !accounts.some(a => a.id === p.accountId && a.isActive))) {
        throw new Error('Informe data não futura e conta ativa, quando aplicável.');
      }
    }
    if (operation.type === 'reverse' && !previous.some(p => p.id === operation.paymentId)) throw new Error('Pagamento não encontrado.');
    const payments = validateDebtPayments(debt, operation.type === 'reverse' ? previous.filter(p => p.id !== operation.paymentId) : [...previous, ...additions], accounts);
    const { payments: _old, ...rest } = debt;
    return debts.map(d => d.id === debt.id ? { ...rest, ...(payments.length ? { payments } : {}) } : d);
  }
  if (operation.type === 'delete') {
    if (!debts.some(debt => debt.id === operation.id)) throw new Error('Dívida não encontrada.');
    if (debts.some(d => (d.id === operation.id && (d.payments?.length || d.settlement)) || d.settlement?.successorId === operation.id)) throw new Error('Corrija os pagamentos antes de excluir a dívida.');
    return debts.filter(debt => debt.id !== operation.id);
  }
  const { draft } = operation;
  const existing = debts.find(debt => debt.id === draft.id);
  if (draft.balanceDate > today) throw new Error('A data do saldo informado não pode estar no futuro.');
  if (draft.payments !== undefined || draft.settlement !== undefined) throw new Error('Use o registro de pagamentos para alterar o histórico.');
  if (existing && (existing.settlement || debts.some(d => d.settlement?.successorId === existing.id))) throw new Error('Contrato vinculado: corrija a operação contratual antes de editar o cadastro.');
  if (existing?.payments?.length && (['reportedBalanceInCents', 'balanceDate', 'nextDueDate', 'remainingInstallments', 'installmentAmountInCents', 'isPayrollDeducted'] as const).some(key => draft[key] !== existing[key])) {
    throw new Error('Preserve o saldo de referência e o cronograma enquanto houver pagamentos registrados.');
  }
  const [validated] = validateDebts([{ ...draft, ...(existing?.payments ? { payments: existing.payments } : {}), createdAt: existing?.createdAt ?? draft.createdAt }]);
  if (!validated) throw new Error('Dívida inválida.');
  if (validated.payoffOffer && (!existing?.payoffOffer || (['amountInCents','balanceInCents','recordedOn','source','validUntil'] as const).some(key=>validated.payoffOffer![key]!==existing.payoffOffer![key]))) validateNewOffer(validated, validated.payoffOffer,today);
  const next = existing ? debts.map(debt => debt.id === draft.id ? validated : debt) : [...debts, validated];
  validateDebts(next);
  return next;
}

export function summarizeReportedDebts(debts: Debt[]) {
  return debts.reduce((summary, debt) => ({
    totalInCents: summary.totalInCents + debtOutstanding(debt),
    negativatedInCents: summary.negativatedInCents + (debt.isNegativated ? debtOutstanding(debt) : 0),
    payrollInCents: summary.payrollInCents + (debt.isPayrollDeducted ? debtOutstanding(debt) : 0),
  }), { totalInCents: 0, negativatedInCents: 0, payrollInCents: 0 });
}
