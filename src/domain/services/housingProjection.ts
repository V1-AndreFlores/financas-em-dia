import type { PlanningData } from './financialPlanning';
import { addDaysToIso, addMonthsToIso, parseIsoDate } from '../../shared/utils/date';
import { getFinancialPeriod } from '../../shared/utils/financialPeriod';
import { extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';
import { calculateCardInvoices } from './creditCardPurchases';
import { calculateInvoiceBalances } from './creditCardPayments';
import { debtHasSchedule, debtInstallments, debtOutstanding } from './debtPayments';
import { buildGoalProgress } from './goalManagement';
import { maxMortgagePrincipal, simulateMcmvMortgage, type McmvMortgageInput } from './mcmvMortgage';
import type { McmvRules } from './mcmvRules';

const MAX_MONEY = 100_000_000_000;
function money(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_MONEY) throw new Error('Informe valores válidos para a projeção habitacional.');
  return value;
}
function sum(values: number[]): number {
  return values.reduce((total, value) => {
    const next = total + value;
    if (!Number.isSafeInteger(next) || !Number.isSafeInteger(value) || value < 0) throw new Error('Total financeiro fora do intervalo suportado.');
    return next;
  }, 0);
}
export type HousingProjectionOptions = {
  cycles: 3 | 6 | 12;
  financialMonthStartDay: number;
  netIncomeInCents: number;
  manualExpenseFloorInCents: number;
  additionalExpensesInCents: number;
  safetyMarginInCents: number;
  goalId: string | null;
};

/** Goal amounts are earmarks, not additional resources or transfers. */
export function housingEntryProgress(data: PlanningData, asOf: string, goalId: string | null, targetInCents: number) {
  money(targetInCents);
  if (!parseIsoDate(asOf)) throw new Error('Data de referência inválida.');
  if (goalId === null) return null;
  const goal = buildGoalProgress(data.goals ?? [], asOf).find(g => g.kind === 'home' && g.id === goalId);
  if (!goal) throw new Error('Selecione uma meta habitacional válida.');
  return { accumulated: goal.accumulated, monthly: goal.monthlyInCents, target: targetInCents,
    remaining: Math.max(0, targetInCents - goal.accumulated), goalTarget: goal.targetInCents };
}

/** Future complete cycles, current rules held fixed as a hypothetical scenario. No forecasts of salary or bank approval. */
export function buildHousingProjection(data: PlanningData, rules: McmvRules, input: McmvMortgageInput, options: HousingProjectionOptions) {
  const asOf = input.referenceDate;
  const date = parseIsoDate(asOf);
  const { cycles, financialMonthStartDay: startDay, netIncomeInCents: net, manualExpenseFloorInCents: floor, additionalExpensesInCents: additional, safetyMarginInCents: margin, goalId } = options;
  if (!date || ![3, 6, 12].includes(cycles) || !Number.isInteger(startDay) || startDay < 1 || startDay > 28) throw new Error('Informe um horizonte de projeção válido.');
  [net, floor, additional, margin].forEach(money);
  if (net > input.grossIncomeInCents) throw new Error('A renda líquida não pode superar a bruta.');
  const sac = simulateMcmvMortgage(rules, { ...input, system: 'sac' });
  const price = simulateMcmvMortgage(rules, { ...input, system: 'price' });
  if (sac.status !== 'estimated' || price.status !== 'estimated') throw new Error('Recalcule a simulação com parâmetros válidos.');
  const current = getFinancialPeriod(date, startDay);
  const periods = Array.from({ length: cycles }, (_, i) => ({ start: addMonthsToIso(current.start, i + 1), end: addDaysToIso(addMonthsToIso(current.start, i + 2), -1) }));
  if (periods.some(p => !parseIsoDate(p.start) || !parseIsoDate(p.end))) throw new Error('Período fora do intervalo suportado.');
  const generated = extendOpenEndedRecurringTransactions(data.transactions, periods[cycles - 1]!.end);
  const bank = new Set(data.accounts.filter(a => a.type !== 'benefit').map(a => a.id));
  const manual = [...data.transactions, ...generated].filter(t => t.type === 'expense' && !t.transferId && bank.has(t.accountId));
  const payments = (data.creditCardPayments ?? []).filter(p => p.paymentDate <= asOf);
  const invoices = calculateInvoiceBalances(calculateCardInvoices(data.creditCards ?? [], data.creditCardPurchases ?? [], asOf), payments, asOf);
  const debts = (data.debts ?? []).filter(d => d.balanceDate <= asOf);
  const due = invoices.filter(i => i.outstandingInCents > 0).map(i => ({ date: i.dueDate, amount: i.outstandingInCents, kind: 'card' as const }));
  const debtDue = debts.flatMap(d => debtInstallments(d, asOf).filter(i => i.outstandingInCents > 0).map(i => ({ date: i.dueDate, amount: i.outstandingInCents, kind: d.isPayrollDeducted ? 'payroll' as const : 'debt' as const })));
  const commitments = [...due, ...debtDue];
  // Past/current obligations must be settled separately; do not repeat them in each future cycle.
  const priorManual = sum(manual.filter(t => t.status === 'pending' && t.date <= current.end).map(t => t.amountInCents));
  const priorDirect = sum(commitments.filter(c => c.kind !== 'payroll' && c.date <= current.end).map(c => c.amount));
  const upfront = sac.cashRequiredUpfrontInCents;
  const entry = housingEntryProgress(data, asOf, goalId, upfront);
  const goalStart = entry?.accumulated ?? 0;
  let projectedGoal = goalStart;
  const resources = sum([input.cashDownPaymentInCents, input.fgtsInCents, input.subsidyInCents]);
  function power(result: typeof sac | typeof price, cap: number) {
    if (result.status !== 'estimated') throw new Error('Resultado indisponível.');
    const { annualNominalRateBps, termMonths, system, monthlyChargesInCents } = result.schedule;
    const principal = maxMortgagePrincipal({ annualNominalRateBps, termMonths, system, monthlyChargesInCents }, cap, result.propertyCeilingInCents);
    const ltv = result.ltvRangeBps?.minBps;
    const ltvCeiling = ltv !== undefined && ltv < 10000 ? Math.floor(resources * 10000 / (10000 - ltv)) : result.propertyCeilingInCents;
    return { principal, property: Math.min(result.propertyCeilingInCents, principal + resources, ltvCeiling) };
  }
  const rows = periods.map(period => {
    const scheduled = sum(manual.filter(t => t.date >= period.start && t.date <= period.end).map(t => t.amountInCents));
    const inCycle = commitments.filter(c => c.date >= period.start && c.date <= period.end);
    const card = sum(inCycle.filter(c => c.kind === 'card').map(c => c.amount));
    const directDebt = sum(inCycle.filter(c => c.kind === 'debt').map(c => c.amount));
    const payroll = sum(inCycle.filter(c => c.kind === 'payroll').map(c => c.amount));
    const manualExpenses = Math.max(floor, scheduled);
    const expenses = sum([manualExpenses, card, directDebt, additional]);
    const remaining = net - sum([expenses, margin]);
    const cap = Math.min(sac.incomeReferenceInCents, Math.max(0, remaining));
    // Savings scenario is BEFORE contracting a mortgage, not simultaneous with its payment.
    const contribution = entry ? Math.min(entry.monthly, Math.max(0, remaining), Math.max(0, upfront - projectedGoal)) : 0;
    projectedGoal = sum([projectedGoal, contribution]);
    return { ...period, scheduled, manualExpenses, card, directDebt, payroll, expenses, remaining, cap,
      sac: power(sac, cap), price: power(price, cap), contribution: entry ? contribution : null, goalBalance: entry ? projectedGoal : null };
  });
  const generatedCounts = new Map<string, number>();
  for (const t of generated) { const id = t.recurring!.groupId; generatedCounts.set(id, (generatedCounts.get(id) ?? 0) + 1); }
  const goalTargetDate = entry ? entry.remaining === 0 ? asOf : rows.find(r => r.goalBalance !== null && r.goalBalance >= upfront)?.end ?? null : null;
  const goalRemaining = entry ? Math.max(0, upfront - projectedGoal) : null;
  return { asOf, rulesRevision: rules.revision, scenarioKey: JSON.stringify(input), options: { ...options }, rows, entry, priorManual, priorDirect, goalTargetDate, goalRemaining,
    upfront, sacExtra: sac.extraFundingNeededInCents, priceExtra: price.extraFundingNeededInCents,
    unscheduledDebts: debts.filter(d => debtOutstanding(d, asOf) > 0 && !debtHasSchedule(d)).length,
    recurrenceLimitReached: [...generatedCounts.values()].some(n => n >= 600),
    ltvUnknown: sac.ltvRangeBps === null || price.ltvRangeBps === null };
}
export type HousingProjection = ReturnType<typeof buildHousingProjection>;
