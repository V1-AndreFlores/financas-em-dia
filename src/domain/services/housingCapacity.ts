import type { PlanningData } from './financialPlanning';
import type { IncomeRecord } from '../entities/IncomeRecord';
import { parseIsoDate } from '../../shared/utils/date';
import { getFinancialPeriod } from '../../shared/utils/financialPeriod';
import { extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';
import { incomeNet } from './incomeManagement';
import { calculateCardInvoices } from './creditCardPurchases';
import { calculateInvoiceBalances, withCardPaymentTransactions } from './creditCardPayments';
import { debtHasSchedule, debtInstallments, debtOutstanding, withDebtPaymentTransactions } from './debtPayments';

const MAX_MONEY = 100_000_000_000;
function money(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MONEY) throw new Error('Informe valores financeiros válidos.');
  return value;
}
function sum(values: number[]): number {
  return values.reduce((total, value) => {
    const next = total + value;
    if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(next)) throw new Error('Total financeiro fora do intervalo suportado.');
    return next;
  }, 0);
}

/** Competências salariais, sem receitas complementares ou futuras. Não mistura meses. */
export function housingSalaryMonths(records: IncomeRecord[], asOf: string): string[] {
  if (!parseIsoDate(asOf)) throw new Error('Data de referência inválida.');
  return [...new Set(records.filter(r => !r.complement && r.month <= asOf.slice(0, 7) && parseIsoDate(`${r.month}-01`)).map(r => r.month))].sort().reverse();
}

/** Consulta de leitura: o caixa é separado das obrigações ainda não baixadas. */
export function buildHousingCapacityBasis(data: PlanningData, asOf: string, startDay: number, salaryMonth: string | null) {
  const date = parseIsoDate(asOf);
  if (!date || !Number.isInteger(startDay) || startDay < 1 || startDay > 28 ||
      (salaryMonth !== null && (!parseIsoDate(`${salaryMonth}-01`) || salaryMonth > asOf.slice(0, 7)))) throw new Error('Informe período e competência válidos.');
  const period = getFinancialPeriod(date, startDay);
  const salaries = (data.incomeRecords ?? []).filter(r => !r.complement && r.month === salaryMonth);
  const gross = sum(salaries.map(r => r.grossInCents));
  const net = sum(salaries.map(r => incomeNet(r)));
  const payrollDeductions = sum(salaries.map(r => r.deductions.payroll));
  const benefits = sum(salaries.flatMap(r => r.receipts.filter(p => p.kind === 'benefit').map(p => p.amountInCents)));
  const generated = extendOpenEndedRecurringTransactions(data.transactions, period.end);
  const bankAccounts = new Set(data.accounts.filter(a => a.type !== 'benefit').map(a => a.id));
  const manual = [...data.transactions, ...generated].filter(t => bankAccounts.has(t.accountId) && !t.transferId && t.date <= period.end);
  const manualExpenses = manual.filter(t => t.type === 'expense' && (t.date >= period.start || t.status === 'pending'));
  const currentManualExpenses = sum(manualExpenses.filter(t => t.date >= period.start).map(t => t.amountInCents));
  const priorPendingExpenses = sum(manualExpenses.filter(t => t.date < period.start).map(t => t.amountInCents));
  const manualIncome = sum(manual.filter(t => t.type === 'income' && t.date >= period.start).map(t => t.amountInCents));
  const ordinarySalaryIncome = sum(manual.filter(t => t.type === 'income' && t.date >= period.start &&
    (t.categoryId === 'category-salary' || ['subcategory-salary-advance', 'subcategory-salary-monthly'].includes(t.categoryId) && data.categories.some(c => c.id === t.categoryId && c.parentId === 'category-salary'))).map(t => t.amountInCents));
  const payments = (data.creditCardPayments ?? []).filter(p => p.paymentDate <= asOf);
  const debts = (data.debts ?? []).filter(d => d.balanceDate <= asOf);
  const derived = withDebtPaymentTransactions(withCardPaymentTransactions([], payments, data.creditCards ?? []), debts)
    .filter(t => bankAccounts.has(t.accountId) && t.date >= period.start && t.date <= asOf);
  const cardPaid = sum(derived.filter(t => t.cardPaymentId !== undefined).map(t => t.amountInCents));
  const debtPaid = sum(derived.filter(t => t.debtPaymentId !== undefined).map(t => t.amountInCents));
  const invoices = calculateInvoiceBalances(calculateCardInvoices(data.creditCards ?? [], data.creditCardPurchases ?? [], asOf), payments, asOf);
  const cardOutstanding = sum(invoices.filter(i => i.dueDate <= period.end && i.outstandingInCents > 0).map(i => i.outstandingInCents));
  const direct: number[] = [], payroll: number[] = [];
  for (const debt of debts) {
    for (const item of debtInstallments(debt, asOf)) {
      if (item.dueDate <= period.end && item.outstandingInCents > 0) (debt.isPayrollDeducted ? payroll : direct).push(item.outstandingInCents);
    }
  }
  const debtOutstandingInCycle = sum(direct);
  const payrollOutstanding = sum(payroll);
  const recordOnlyDirect = sum(debts.filter(d => !d.isPayrollDeducted).flatMap(d => [
    ...(d.payments ?? []).filter(p => p.mode === 'recordOnly' && p.paymentDate >= period.start && p.paymentDate <= asOf).map(p => p.amountInCents),
    ...(d.settlement?.mode === 'recordOnly' && d.settlement.date >= period.start && d.settlement.date <= asOf ? [d.settlement.amountInCents] : []),
  ]));
  const liveDebts = debts.filter(d => debtOutstanding(d, asOf) > 0);
  const generatedCounts = new Map<string, number>();
  for (const t of generated) {
    const group = t.recurring!.groupId;
    generatedCounts.set(group, (generatedCounts.get(group) ?? 0) + 1);
  }
  return {
    asOf, start: period.start, end: period.end, salaryMonth, salarySources: salaries.length,
    gross, net, payrollDeductions, benefits, manualIncome, ordinarySalaryIncome,
    currentManualExpenses, priorPendingExpenses, cardPaid, debtPaid, cardOutstanding, debtOutstandingInCycle, payrollOutstanding,
    recordOnlyDirect, unscheduledDebts: liveDebts.filter(d => !debtHasSchedule(d)).length,
    negativatedDebts: liveDebts.filter(d => d.isNegativated).length,
    recurrenceLimitReached: [...generatedCounts.values()].some(n => n >= 600),
    estimatedRecurrences: generated.filter(t => t.date <= period.end && bankAccounts.has(t.accountId) && t.type === 'expense' && !t.transferId).length,
  };
}
export type HousingCapacityBasis = ReturnType<typeof buildHousingCapacityBasis>;
export type HousingCapacityAdjustments = {
  grossIncomeInCents: number;
  netIncomeInCents: number;
  /** Only duplicate amounts from card/debt modules already included in manual expenses. */
  cardOverlapInCents: number;
  debtOverlapInCents: number;
  /** Explicitly confirmed rent already in current manual expenses. */
  replacedRentInCents: number;
  additionalExpensesInCents: number;
  safetyMarginInCents: number;
};
export function createHousingCapacityAdjustments(basis: HousingCapacityBasis): HousingCapacityAdjustments {
  return { grossIncomeInCents: basis.gross, netIncomeInCents: basis.salarySources ? basis.net : basis.ordinarySalaryIncome, cardOverlapInCents: 0, debtOverlapInCents: 0,
    replacedRentInCents: 0, additionalExpensesInCents: 0, safetyMarginInCents: 0 };
}

/** Conservative budget estimate, not a credit assessment or a prediction of future income. */
export function calculateHousingCapacity(basis: HousingCapacityBasis, adjustments: HousingCapacityAdjustments) {
  const { grossIncomeInCents, netIncomeInCents, cardOverlapInCents, debtOverlapInCents, replacedRentInCents, additionalExpensesInCents, safetyMarginInCents } = adjustments;
  [grossIncomeInCents, netIncomeInCents, cardOverlapInCents, debtOverlapInCents, replacedRentInCents, additionalExpensesInCents, safetyMarginInCents].forEach(money);
  if (grossIncomeInCents === 0 || netIncomeInCents > grossIncomeInCents) throw new Error('Informe a renda familiar bruta e líquida válidas. A líquida não pode superar a bruta.');
  if (replacedRentInCents > basis.currentManualExpenses) throw new Error('O aluguel substituído não pode superar as despesas manuais deste ciclo.');
  const cardTotal = sum([basis.cardPaid, basis.cardOutstanding]);
  const debtTotal = sum([basis.debtPaid, basis.debtOutstandingInCycle]);
  if (cardOverlapInCents > cardTotal || debtOverlapInCents > debtTotal ||
      sum([cardOverlapInCents, debtOverlapInCents, replacedRentInCents]) > sum([basis.currentManualExpenses, basis.priorPendingExpenses])) {
    throw new Error('Os valores conciliados devem estar nas despesas manuais e não podem ser descontados duas vezes.');
  }
  const cardAdditional = cardTotal - cardOverlapInCents;
  const debtAdditional = debtTotal - debtOverlapInCents;
  const expenses = sum([basis.currentManualExpenses - replacedRentInCents, basis.priorPendingExpenses, cardAdditional, debtAdditional, additionalExpensesInCents]);
  const remaining = netIncomeInCents - sum([expenses, safetyMarginInCents]);
  if (!Number.isSafeInteger(remaining)) throw new Error('Total financeiro fora do intervalo suportado.');
  return { grossIncomeInCents, netIncomeInCents, expenses, cardAdditional, debtAdditional, remaining, sustainablePaymentInCents: Math.max(0, remaining) };
}
export type HousingCapacityEstimate = ReturnType<typeof calculateHousingCapacity>;
