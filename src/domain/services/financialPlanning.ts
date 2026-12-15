import type { AppSnapshot } from '../entities/AppSnapshot';
import { addDaysToIso, addMonthsToIso, parseIsoDate } from '../../shared/utils/date';
import { getFinancialPeriod } from '../../shared/utils/financialPeriod';
import { extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';
import { calculateAccountBalances } from './financialBalance';
import { calculateInvoiceBalances, withCardPaymentTransactions } from './creditCardPayments';
import { calculateCardInvoices } from './creditCardPurchases';
import { debtHasSchedule, debtInstallments, debtOutstanding, withDebtPaymentTransactions } from './debtPayments';
import { withIncomeTransactions } from './incomeManagement';

export type PlanningData = Pick<AppSnapshot, 'accounts' | 'categories' | 'transactions' | 'creditCards' | 'creditCardPurchases' | 'creditCardPayments' | 'debts' | 'incomeRecords' | 'budgets' | 'goals'>;
export interface PlanningScenario {
  /** Habilitar somente se os compromissos ainda não estiverem lançados no caixa. */
  includeCardCommitments: boolean;
  includeDirectDebtCommitments: boolean;
  extraIncomeInCents: number;
  extraExpenseInCents: number;
  incomeReductionInCents: number;
  expenseReductionInCents: number;
}
export const BASE_PLANNING_SCENARIO: PlanningScenario = {
  includeCardCommitments: false, includeDirectDebtCommitments: false, extraIncomeInCents: 0, extraExpenseInCents: 0, incomeReductionInCents: 0, expenseReductionInCents: 0,
};

function sum(values: number[]): number {
  return values.reduce((total, value) => {
    const next = total + value;
    if (!Number.isSafeInteger(next)) throw new Error('Total fora do intervalo financeiro suportado.');
    return next;
  }, 0);
}

/** Do ciclo que contém a data de referência em diante, sem alterar a base. */
export function buildFinancialPlan(data: PlanningData, asOf: string, startDay: number, months = 12, scenario = BASE_PLANNING_SCENARIO) {
  const date = parseIsoDate(asOf);
  if (!date || !Number.isInteger(startDay) || startDay < 1 || startDay > 28 || !Number.isInteger(months) || months < 1 || months > 12 ||
    typeof scenario.includeCardCommitments !== 'boolean' || typeof scenario.includeDirectDebtCommitments !== 'boolean' ||
    ![scenario.extraIncomeInCents, scenario.extraExpenseInCents, scenario.incomeReductionInCents, scenario.expenseReductionInCents].every(v => Number.isSafeInteger(v) && v >= 0 && v <= 100000000000)) {
    throw new Error('Informe período e valores de simulação válidos.');
  }
  const first = getFinancialPeriod(date, startDay);
  const periods = Array.from({ length: months }, (_, i) => {
    const start = addMonthsToIso(first.start, i);
    const end = addDaysToIso(addMonthsToIso(first.start, i + 1), -1);
    if (!parseIsoDate(start) || !parseIsoDate(end)) throw new Error('Período fora do intervalo suportado.');
    return { start, end };
  });
  const horizonEnd = periods[months - 1]!.end;
  const generated = extendOpenEndedRecurringTransactions(data.transactions, horizonEnd);
  const projectedRecurrences = generated.filter(t => t.date <= horizonEnd);
  const movements = withIncomeTransactions(withDebtPaymentTransactions(withCardPaymentTransactions(
    [...data.transactions, ...projectedRecurrences], data.creditCardPayments ?? [], data.creditCards ?? []), data.debts ?? []), data.incomeRecords ?? [], data.categories);
  const accountMap = new Map(data.accounts.map(a => [a.id, a]));
  const bank = movements.filter(t => accountMap.has(t.accountId) && accountMap.get(t.accountId)!.type !== 'benefit');
  const operating = bank.filter(t => !t.transferId);
  const invoices = calculateInvoiceBalances(calculateCardInvoices(data.creditCards ?? [], data.creditCardPurchases ?? []), data.creditCardPayments ?? [], asOf);
  const commitments: { dueDate: string; amount: number; kind: 'card' | 'debt' | 'payroll' }[] = invoices.filter(i => i.outstandingInCents > 0)
    .map(i => ({ dueDate: i.dueDate, amount: i.outstandingInCents, kind: 'card' }));
  const debts = data.debts ?? [];
  for (const debt of debts) {
    if (debt.balanceDate > asOf) continue;
    for (const item of debtInstallments(debt, asOf)) {
      if (item.outstandingInCents > 0) commitments.push({ dueDate: item.dueDate, amount: item.outstandingInCents, kind: debt.isPayrollDeducted ? 'payroll' : 'debt' });
    }
  }
  const totalFor = (items: typeof operating, type: 'income' | 'expense', status?: 'paid' | 'pending') => sum(items.filter(t => t.type === type && (!status || t.status === status)).map(t => t.amountInCents));
  const priorPending = operating.filter(t => t.status === 'pending' && t.date < first.start);
  const latest = (dates: string[]) => dates.reduce<string | null>((max, d) => max === null || d > max ? d : max, null);
  let cumulativeAdjustment = 0;
  const rows = periods.map((period, index) => {
    const cycle = operating.filter(t => t.date >= period.start && t.date <= period.end);
    const paidIncome = totalFor(cycle, 'income', 'paid');
    const paidExpenses = totalFor(cycle, 'expense', 'paid');
    const pendingIncome = totalFor(cycle, 'income', 'pending');
    const pendingExpenses = totalFor(cycle, 'expense', 'pending');
    const income = sum([paidIncome, pendingIncome]);
    const expenses = sum([paidExpenses, pendingExpenses]);
    const due = commitments.filter(c => c.dueDate <= period.end && (index === 0 || c.dueDate >= period.start));
    const amountFor = (kind: typeof commitments[number]['kind']) => sum(due.filter(c => c.kind === kind).map(c => c.amount));
    const card = amountFor('card'), directDebt = amountFor('debt'), payroll = amountFor('payroll');
    const beforeCycle = index === 0 ? sum(due.filter(c => c.dueDate < period.start && c.kind !== 'payroll').map(c => c.amount)) : 0;
    const balances = calculateAccountBalances(data.accounts, movements, period.end);
    const bankBalances = balances.filter(b => accountMap.get(b.accountId)!.type !== 'benefit');
    const benefitBalances = balances.filter(b => accountMap.get(b.accountId)!.type === 'benefit');
    const baseline = sum(bankBalances.map(b => b.projectedBalanceInCents));
    const scenarioIncome = sum([income, scenario.extraIncomeInCents, -Math.min(pendingIncome, scenario.incomeReductionInCents)]);
    const scenarioExpenses = sum([expenses, scenario.extraExpenseInCents, -Math.min(pendingExpenses, scenario.expenseReductionInCents), scenario.includeCardCommitments ? card : 0, scenario.includeDirectDebtCommitments ? directDebt : 0]);
    cumulativeAdjustment = sum([cumulativeAdjustment, scenarioIncome, -income, expenses, -scenarioExpenses]);
    return { ...period, paidIncome, paidExpenses, pendingIncome, pendingExpenses, income, expenses,
      result: sum([income, -expenses]), baseline, benefitBalance: sum(benefitBalances.map(b => b.projectedBalanceInCents)),
      unknownAccounts: balances.filter(b => !b.hasOpeningBalance).length, card, directDebt, payroll, beforeCycle,
      cardAfterCycle: sum(commitments.filter(c => c.kind === 'card' && c.dueDate > period.end).map(c => c.amount)),
      debtAfterCycle: sum(commitments.filter(c => c.kind !== 'card' && c.dueDate > period.end).map(c => c.amount)),
      scenarioIncome, scenarioExpenses, scenarioResult: sum([scenarioIncome, -scenarioExpenses]),
      scenarioBalance: sum([baseline, cumulativeAdjustment]),
      commitmentRatio: scenarioIncome > 0 ? scenarioExpenses / scenarioIncome : null,
    };
  });
  const current = calculateAccountBalances(data.accounts, movements, asOf);
  const total = (key: 'income' | 'expenses' | 'scenarioIncome' | 'scenarioExpenses') => sum(rows.map(r => r[key]));
  return {
    rows, asOf, horizonEnd, currentBankBalance: sum(current.filter(b => accountMap.get(b.accountId)!.type !== 'benefit').map(b => b.balanceInCents)),
    priorPendingIncome: totalFor(priorPending, 'income'), priorPendingExpenses: totalFor(priorPending, 'expense'),
    income: total('income'), expenses: total('expenses'), scenarioIncome: total('scenarioIncome'), scenarioExpenses: total('scenarioExpenses'),
    deficitCycles: rows.filter(r => r.scenarioBalance < 0).length, negativeResultCycles: rows.filter(r => r.scenarioResult < 0).length,
    debtBalance: sum(debts.map(d => debtOutstanding(d, asOf))),
    unscheduledDebts: debts.filter(d => !debtHasSchedule(d) && debtOutstanding(d, asOf) > 0).length,
    cardCommitmentsRemaining: sum(commitments.filter(c => c.kind === 'card').map(c => c.amount)),
    debtCommitmentsRemaining: sum(commitments.filter(c => c.kind !== 'card').map(c => c.amount)),
    commitmentsAfterHorizon: sum(commitments.filter(c => c.dueDate > horizonEnd).map(c => c.amount)),
    lastCardDue: latest(commitments.filter(c => c.kind === 'card').map(c => c.dueDate)),
    lastDebtDue: latest(commitments.filter(c => c.kind !== 'card').map(c => c.dueDate)),
    lastManualInstallmentDue: latest(operating.filter(t => t.status === 'pending' && t.installment).map(t => t.date)),
    estimatedRecurrences: projectedRecurrences.length,
    // O gerador existente limita cada série a 600 ocorrências por sincronização.
    recurrenceLimitReached: [...generated.reduce((m, t) => {
      const id = t.recurring!.groupId; m.set(id, (m.get(id) ?? 0) + 1); return m;
    }, new Map<string, number>()).values()].some(n => n >= 600),
  };
}
