import { categoryPaths } from './categoryHierarchy';
import type { PlanningData } from './financialPlanning';
import { buildGoalProgress, GOAL_LABELS, GOAL_STATUS } from './goalManagement';
import { BUDGET_STATUS, budgetCycleEnd, buildBudgetProgress } from './budgetManagement';
import { BASE_PLANNING_SCENARIO, buildFinancialPlan } from './financialPlanning';
import { buildConsolidatedMovements, openCashThrough } from './financialConsolidation';
import { calculateAccountBalances, calculateFinancialBalanceSummary } from './financialBalance';
import { calculateInvoiceBalances } from './creditCardPayments';
import { calculateCardInvoices } from './creditCardPurchases';
import { debtHasSchedule, debtInstallments, debtOutstanding } from './debtPayments';
import { COMPLEMENTARY_INCOME_LABELS, incomeNet } from './incomeManagement';
import { addDaysToIso, addMonthsToIso, isoDateToBr, parseIsoDate } from '../../shared/utils/date';
import { buildDailyFinancialProjection } from './dailyFinancialProjection';
import { findFinancialQualityIssues } from './financialDataQuality';
import { buildFollowupTables, buildDebtOfferTables, type FollowupDays } from './financialFollowup';

export interface StatementOptions {
  start: string;
  end: string;
  asOf: string;
  financialMonthStartDay: number;
  projectionCycles: number;
  /** Ausente nos relatórios legados; perfil público evita calcular módulos ocultos. */
  publicOnly?: true;
  followup?: { days: FollowupDays; generatedAt: string; appVersion: string };
}
export type StatementSection = 'summary' | 'accounts' | 'movements' | 'income' | 'cards' | 'debts' | 'planning' | 'budgets' | 'goals';
export type StatementCell = string | number | null;
export type StatementColumn = { label: string; format: 'text' | 'date' | 'money' | 'integer' | 'ratio' };
export interface StatementTable {
  id: string;
  section: StatementSection;
  title: string;
  scope: string;
  columns: StatementColumn[];
  rows: StatementCell[][];
  compact?: true;
}
export interface FinancialStatement {
  schemaVersion: 1;
  currency: 'BRL';
  options: StatementOptions;
  notices: string[];
  tables: StatementTable[];
}
const text = (label: string): StatementColumn => ({ label, format: 'text' });
const date = (label: string): StatementColumn => ({ label, format: 'date' });
const money = (label: string): StatementColumn => ({ label, format: 'money' });
const integer = (label: string): StatementColumn => ({ label, format: 'integer' });
const ratio = (label: string): StatementColumn => ({ label, format: 'ratio' });
const sum = (values: number[]): number => values.reduce((total, value) => {
  const next = total + value;
  if (!Number.isSafeInteger(next)) throw new Error('Total fora do intervalo financeiro suportado.');
  return next;
}, 0);
const accountTypes = { checking: 'Corrente', digital: 'Digital', cash: 'Dinheiro', savings: 'Poupança', benefit: 'Benefício' };
const debtKinds = { personal: 'Pessoal', payroll: 'Consignado', financing: 'Financiamento', overdue: 'Dívida em atraso', agreement: 'Acordo', other: 'Outra' };
const priorities = { low: 'Baixa', normal: 'Normal', high: 'Alta' };
const settlementKinds = { amortization: 'Amortização', payoff: 'Quitação', renegotiation: 'Renegociação' };
const frequencies = { weekly: 'Semanal', biweekly: 'Quinzenal', monthly: 'Mensal', yearly: 'Anual' };
const statuses: Record<string, string> = { paid: 'Pago', pending: 'Pendente', overdue: 'Vencido', open: 'Aberta', closed: 'Fechada', recordOnly: 'Já contabilizado / informativo' };
const yesNo = (value: boolean) => value ? 'Sim' : 'Não';
const refMap = <T extends { id: string }>(items: T[], prefix: string, label: (item: T) => string) => new Map(items.map((item, i) => [item.id, `${prefix}${i + 1} · ${label(item)}`]));

/** Modelo de leitura para exportação. Não contém configurações de segurança, IDs internos ou notas livres. */
export function buildFinancialStatement(data: PlanningData, options: StatementOptions): FinancialStatement {
  const { start, end, asOf, financialMonthStartDay, projectionCycles } = options;
  if (![start, end, asOf].every(d => typeof d === 'string' && parseIsoDate(d)) || start > end) throw new Error('Informe um período de extrato válido.');
  if (!Number.isInteger(financialMonthStartDay) || financialMonthStartDay < 1 || financialMonthStartDay > 28 ||
      !Number.isInteger(projectionCycles) || projectionCycles < 1 || projectionCycles > 12) throw new Error('Ciclo financeiro inválido.');
  const followup = options.followup;
  if (followup && (![30,60,90].includes(followup.days) || !Number.isFinite(Date.parse(followup.generatedAt)) ||
      typeof followup.appVersion !== 'string' || !/^[0-9A-Za-z.+-]{1,40}$/.test(followup.appVersion))) throw new Error('Informe o horizonte e a identificação do acompanhamento.');
  const publicOnly = options.publicOnly || !!followup;
  const plan = !publicOnly ? buildFinancialPlan(data, asOf, financialMonthStartDay, projectionCycles, {...BASE_PLANNING_SCENARIO, includeCardCommitments:true, includeDirectDebtCommitments:true}) : null;
  const tables: StatementTable[] = [];
  const add = (id: string, section: StatementSection, title: string, scope: string, columns: StatementColumn[], rows: StatementCell[][]) => {
    for (const row of rows) {
      if (row.length !== columns.length || row.some((value, index) => typeof value === 'number' && (!Number.isFinite(value) || (columns[index]!.format !== 'ratio' && !Number.isSafeInteger(value))))) {
        throw new Error('Valor inválido na estrutura do extrato.');
      }
    }
    tables.push({ id, section, title, scope, columns, rows });
  };
  const period = `Período selecionado: ${start} a ${end}`;
  const position = `Posição em ${asOf}, conforme dados atualmente cadastrados`;
  const schedule = `${position}; todos os compromissos em aberto, inclusive fora do período`;
  const within = (d: string) => d >= start && d <= end;
  const accounts = new Map(data.accounts.map(a => [a.id, a]));
  const accountRefs = refMap(data.accounts, 'C', a => a.name);
  const categoryRefs = categoryPaths(data.categories);
  const cardRefs = refMap(data.creditCards ?? [], 'K', c => c.name);
  const purchaseRefs = refMap(data.creditCardPurchases ?? [], 'P', p => p.description);
  const debtRefs = refMap(data.debts ?? [], 'D', d => `${d.creditor} · ${d.description}`);
  const incomeRefs = refMap(data.incomeRecords ?? [], 'R', r => r.source);
  const account = (id?: string) => id ? accountRefs.get(id) ?? 'Conta não identificada' : 'Não se aplica';
  const category = (id: string) => categoryRefs.get(id) ?? 'Sem categoria';
  const card = (id: string) => cardRefs.get(id) ?? 'Cartão não identificado';
  const purchase = (id: string) => purchaseRefs.get(id) ?? 'Compra não identificada';
  const debt = (id: string) => debtRefs.get(id) ?? 'Dívida não identificada';
  const income = (id: string) => incomeRefs.get(id) ?? 'Fonte não identificada';
  const mode = (v: 'bank' | 'recordOnly') => v === 'bank' ? 'Saída bancária' : 'Sem nova saída bancária';
  const movementStatus = (status: string, d: string) => status === 'paid' && d > asOf ? 'Efetivado com data futura' : statuses[status] ?? status;
  const payments = data.creditCardPayments ?? [];
  const debts = data.debts ?? [];
  const records = data.incomeRecords ?? [];
  const cards = data.creditCards ?? [];
  const purchases = data.creditCardPurchases ?? [];
  const {cash, movements, commitments, estimatedRecurrenceIds, recurrenceLimitReached} = buildConsolidatedMovements(data, asOf, end > asOf ? end : asOf);
  const inPeriod = movements.filter(t => within(t.date)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const operational = inPeriod.filter(t => !t.transferId && (t.commitment || accounts.has(t.accountId)));
  const flow = (benefit: boolean, type: 'income' | 'expense', realized: boolean) => sum(operational.filter(t => (accounts.get(t.accountId)?.type === 'benefit') === benefit && t.type === type && (t.status === 'paid' && t.date <= asOf) === realized).map(t => t.amountInCents));
  const bankIn = flow(false, 'income', true), bankOut = flow(false, 'expense', true);
  const bankExpectedIn = flow(false, 'income', false), bankExpectedOut = flow(false, 'expense', false);
  const balances = calculateAccountBalances(data.accounts, movements, asOf);
  const summary = calculateFinancialBalanceSummary(data.accounts, cash, asOf);
  const dailyEnd = followup ? addDaysToIso(asOf, followup.days) : end < addMonthsToIso(asOf, 12) ? end : addMonthsToIso(asOf, 12);
  const daily = dailyEnd >= asOf ? buildDailyFinancialProjection(data, asOf, dailyEnd) : null;
  const lowestPooled = daily?.days.reduce((worst, day) => day.pooledShortfallLowerBound > worst.pooledShortfallLowerBound ? day : worst);
  const lowestAccounts = daily?.days.reduce((worst, day) => day.knownAccountShortfall > worst.knownAccountShortfall ? day : worst);
  const mostUsedCredit = daily?.days.reduce((worst, day) => day.knownUsedCredit > worst.knownUsedCredit ? day : worst);
  const quality = findFinancialQualityIssues(data, asOf);
  add('flow-summary', 'summary', 'Fluxo do período (sem transferências)', period, [text('Indicador'), money('Valor')], [
    ['Receitas bancárias efetivadas', bankIn], ['Despesas bancárias efetivadas', bankOut], ['Resultado bancário efetivado', sum([bankIn, -bankOut])],
    ['Receitas bancárias previstas / data futura', bankExpectedIn], ['Despesas bancárias previstas / data futura', bankExpectedOut],
    ['Resultado bancário (efetivado + previsto)', sum([bankIn, bankExpectedIn, -bankOut, -bankExpectedOut])],
    ['Créditos de benefícios efetivados', flow(true, 'income', true)], ['Débitos de benefícios efetivados', flow(true, 'expense', true)],
    ['Créditos de benefícios previstos / data futura', flow(true, 'income', false)], ['Débitos de benefícios previstos / data futura', flow(true, 'expense', false)],
  ]);
  add('position-summary', 'summary', 'Posição consolidada', `${position}; previsão no fim do período em ${end}${daily ? `; análise diária até ${daily.horizonEnd}` : ''}`, [text('Indicador'), money('Valor')], [
    ['Saldo bancário contábil (inclui inativas)', summary.bankBalanceInCents],
    ['Saldo bancário previsto no fim do período', sum([...calculateAccountBalances(data.accounts, cash, end).filter(b => accounts.get(b.accountId)?.type !== 'benefit').map(b => b.projectedBalanceInCents), -openCashThrough(commitments, end)])], ['Recursos próprios disponíveis em contas ativas', summary.availableOwnFundsInCents],
    ['Saldo de benefícios (separado)', summary.benefitBalanceInCents], ['Benefícios disponíveis em contas ativas', summary.availableBenefitsInCents],
    ['Cheque especial utilizado', summary.overdraftUsedInCents], ['Cheque especial disponível (não é renda)', summary.overdraftAvailableInCents],
    ['Saldo devedor atualizado informado', sum(debts.map(d => debtOutstanding(d, asOf)))],
    ...(!followup && daily && lowestPooled && lowestAccounts && mostUsedCredit ? [
      [`Menor saldo diário previsto (${isoDateToBr(daily.minimumClosing.date)})`, daily.minimumClosing.balance],
      [`Maior uso previsto dos limites por conta${mostUsedCredit.knownUsedCredit ? ` (${isoDateToBr(mostUsedCredit.date)})` : ''}`, mostUsedCredit.knownUsedCredit],
      [`Maior falta nas contas (somada${lowestAccounts.knownAccountShortfall ? `, ${isoDateToBr(lowestAccounts.date)}` : ''})`, lowestAccounts.knownAccountShortfall],
      [`Maior falta mesmo somando limites${lowestPooled.pooledShortfallLowerBound ? ` (${isoDateToBr(lowestPooled.date)})` : ''}`, lowestPooled.pooledShortfallLowerBound],
      [`Compromissos sem conta até ${isoDateToBr(daily.horizonEnd)}`, daily.unassignedOutstanding],
    ] : []),
  ]);
  add('accounts', 'accounts', 'Contas', `${position}; carteiras de benefícios antigas, quando existentes, são identificadas separadamente`, [text('Conta'), text('Tipo'), text('Ativa'), date('Data de abertura'), money('Saldo inicial'), money('Saldo efetivado'), money('Créditos pendentes até referência'), money('Débitos pendentes até referência'), money('Saldo projetado até referência'), money('Limite contratado'), money('Limite usado'), money('Limite disponível')], balances.map(b => {
    const a = accounts.get(b.accountId)!;
    return [account(a.id), accountTypes[a.type], yesNo(a.isActive), a.initialBalanceDate, a.initialBalanceInCents, b.hasOpeningBalance ? b.balanceInCents : null, b.pendingIncomeInCents, b.pendingExpensesInCents, b.hasOpeningBalance ? b.projectedBalanceInCents : null, a.type === 'benefit' ? null : b.overdraftLimitInCents, a.type === 'benefit' || !b.hasOpeningBalance ? null : b.overdraftUsedInCents, a.type === 'benefit' || !b.hasOpeningBalance ? null : b.overdraftAvailableInCents];
  }));
  const adjustmentRows = data.accounts.flatMap(a => (a.balanceAdjustments ?? []).filter(e => e.date >= start && e.date <= end && e.date <= asOf).map(e => [account(a.id), e.date, e.previousBalanceInCents, e.targetBalanceInCents, e.differenceInCents]));
  if (adjustmentRows.length) add('account-adjustments','accounts','Ajustes de saldo (não são receitas ou despesas)',period,[text('Conta'),date('Data'),money('Saldo antes'),money('Saldo informado'),money('Diferença')],adjustmentRows);
  const categoryTotals = new Map<string, { label: string; kind: string; type: string; realized: number; expected: number }>();
  for (const t of operational) {
    const kind = accounts.get(t.accountId)?.type === 'benefit' ? 'Benefício' : 'Bancário';
    const key = JSON.stringify([t.categoryId, kind, t.type]);
    const row = categoryTotals.get(key) ?? { label: category(t.categoryId), kind, type: t.type === 'income' ? 'Receita' : 'Despesa', realized: 0, expected: 0 };
    if (t.status === 'paid' && t.date <= asOf) row.realized = sum([row.realized, t.amountInCents]);
    else row.expected = sum([row.expected, t.amountInCents]);
    categoryTotals.set(key, row);
  }
  add('category-totals', 'movements', 'Totais por categoria', period, [text('Categoria'), text('Recursos'), text('Tipo'), money('Efetivado'), money('Previsto / data futura')], [...categoryTotals.values()].map(r => [r.label, r.kind, r.type, r.realized, r.expected]));
  const seriesRefs = new Map<string, string>();
  const transferRefs = new Map<string, string>();
  const group = (map: Map<string, string>, key: string, prefix: string) => { if (!map.has(key)) map.set(key, `${prefix}${map.size + 1}`); return map.get(key)!; };
  const movementColumns = [date('Data'), text('Descrição'), text('Conta'), text('Categoria'), text('Tipo'), text('Situação'), text('Origem / série'), money('Valor')];
  const movementRow = (t: typeof movements[number]): StatementCell[] => {
    const origin = t.commitment ? (t.commitment.kind === 'card' ? 'Fatura em aberto' : 'Parcela de dívida em aberto') : t.transferId ? `Transferência ${group(transferRefs, t.transferId, 'T')}` : t.cardPaymentId ? 'Baixa de fatura' : t.debtPaymentId ? 'Pagamento / operação de dívida' : t.incomeReceiptId ? 'Recebimento de renda' : t.recurring ? `Recorrência ${group(seriesRefs, t.recurring.groupId, 'S')} · ${frequencies[t.recurring.frequency]} · ${t.recurring.current}/${t.recurring.total ?? 'aberta'}` : t.installment ? `Parcelamento ${group(seriesRefs, t.installment.groupId, 'S')} · ${t.installment.current}/${t.installment.total}` : 'Avulso';
    return [t.date, t.originalDueDate ? `${t.description} · Vencimento: ${isoDateToBr(t.originalDueDate)}${t.plannedPaymentDate ? ` · Previsto: ${isoDateToBr(t.plannedPaymentDate)}` : ''}` : t.description, t.commitment ? (t.commitment.accountId ? `${account(t.commitment.accountId)} (${t.commitment.accountSource === 'primary' ? 'principal · prevista' : 'prevista'})` : 'A definir no pagamento') : account(t.accountId), category(t.categoryId), t.type === 'income' ? 'Crédito' : 'Débito', (t.type === 'expense' && t.status === 'pending' && (t.originalDueDate ?? t.date) < asOf ? 'Vencido' : movementStatus(t.status, t.date)), (t.estimatedAmount || estimatedRecurrenceIds.has(t.id)) ? `${origin} · Estimada` : origin, t.amountInCents];
  };
  add('movements', 'movements', 'Receitas, despesas e transferências', period, movementColumns, inPeriod.map(movementRow));
  add('pending-outside-period', 'movements', 'Lançamentos pendentes fora do período', 'Pendências cadastradas anteriores ou posteriores ao período; não integram o total do fluxo selecionado', movementColumns, movements.filter(t => t.status === 'pending' && !within(t.date) && !estimatedRecurrenceIds.has(t.id)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map(movementRow));
  if (!publicOnly) {
    const selectedIncome = records.filter(r => (r.month >= start.slice(0, 7) && r.month <= end.slice(0, 7)) || r.receipts.some(p => within(p.date)));
    add('income-composition', 'income', 'Composição de renda', `${period}; competências intersectadas ou com recebimento no período, composição integral`, [text('Fonte / registro'), text('Competência'), text('Tipo'), text('Referência complementar'), money('Bruto'), money('INSS'), money('IRRF'), money('Consignado'), money('Outros descontos'), money('Líquido'), money('1/3 de férias incluído no bruto')], selectedIncome.map(r => [income(r.id), r.month, r.complement ? COMPLEMENTARY_INCOME_LABELS[r.complement.kind] : 'Salário', r.complement?.reference ?? null, r.grossInCents, r.deductions.inss, r.deductions.irrf, r.deductions.payroll, r.deductions.other, incomeNet(r), r.complement?.vacationThirdInCents ?? null]));
    add('income-receipts', 'income', 'Recebimentos da composição', 'Todos os créditos das composições selecionadas, mesmo fora do período; não somar novamente ao fluxo', [text('Fonte / registro'), date('Data'), text('Descrição'), text('Tipo'), text('Conta'), text('Situação'), money('Valor')], selectedIncome.flatMap(r => r.receipts.map(p => [income(r.id), p.date, p.description, p.kind === 'benefit' ? 'Benefício' : 'Líquido', account(p.accountId), movementStatus(p.status, p.date), p.amountInCents])));
  }
  const invoices = calculateInvoiceBalances(calculateCardInvoices(cards, purchases.filter(p => p.purchaseDate <= asOf), asOf), payments, asOf);
  const periodPayments = payments.filter(p => within(p.paymentDate));
  const paidKeys = new Set(periodPayments.map(p => JSON.stringify([p.cardId, p.dueDate])));
  const selectedInvoices = invoices.filter(i => i.outstandingInCents > 0 || within(i.dueDate) || paidKeys.has(JSON.stringify([i.cardId, i.dueDate])));
  const invoicePurchaseIds = new Set(selectedInvoices.flatMap(i => i.items.map(item => item.purchaseId)));
  const consolidatedIds = new Set(purchases.filter(p => p.consolidatedInvoice).map(p => p.id));
  const selectedPurchases = purchases.filter(p => within(p.purchaseDate) || invoicePurchaseIds.has(p.id) || (p.anticipations ?? []).some(a => within(a.date)));
  const cardOutstanding = new Map<string, number>();
  for (const i of invoices) cardOutstanding.set(i.cardId, sum([cardOutstanding.get(i.cardId) ?? 0, i.outstandingInCents]));
  add('card-limits', 'cards', 'Cartões e limites', position, [text('Cartão'), text('Ativo'), integer('Dia fechamento'), integer('Dia vencimento'), money('Limite'), money('Utilizado'), money('Disponível calculado'), money('Excedido')], cards.map(c => { const used = cardOutstanding.get(c.id) ?? 0; return [card(c.id), yesNo(c.isActive), c.closingDay, c.dueDay, c.limitInCents, used, Math.max(0, c.limitInCents - used), Math.max(0, used - c.limitInCents)]; }));
  add('purchases', 'cards', 'Compras de cartão', `${period}; também compras ligadas a faturas selecionadas ou antecipações no período`, [text('Compra'), text('Cartão'), text('Categoria'), date('Data da compra'), money('Valor original'), integer('Parcelas')], selectedPurchases.filter(p => !p.consolidatedInvoice).map(p => [purchase(p.id), card(p.cardId), category(p.categoryId), p.purchaseDate, p.amountInCents, p.installments]));
  add('invoices', 'cards', 'Faturas', `${schedule}; também faturas com vencimento ou pagamento no período`, [text('Cartão'), date('Fechamento'), date('Vencimento'), text('Situação'), money('Total'), money('Pago até referência'), money('Em aberto')], selectedInvoices.map(i => [card(i.cardId), i.closingDate, i.dueDate, `${statuses[i.status]!}${i.items.some(p => consolidatedIds.has(p.purchaseId)) ? ' · Total informado' : ''}${i.estimatedAmount ? ' · Estimada' : ''}`, i.totalInCents, i.paidInCents, i.outstandingInCents]));
  add('invoice-items', 'cards', 'Parcelas das faturas selecionadas', 'Detalhamento integral das faturas; não representa nova saída de caixa', [text('Cartão'), date('Vencimento atual'), text('Compra'), text('Categoria'), text('Parcela'), date('Vencimento original'), date('Antecipação'), money('Desconto'), money('Valor líquido')], selectedInvoices.flatMap(i => i.items.filter(p => !consolidatedIds.has(p.purchaseId)).map(p => [card(i.cardId), i.dueDate, purchase(p.purchaseId), category(p.categoryId), `${p.installment}/${p.totalInstallments}`, p.originalDueDate ?? i.dueDate, p.anticipationDate ?? null, p.discountInCents ?? 0, p.amountInCents])));
  add('card-anticipations', 'cards', 'Antecipações de cartão', 'Eventos das compras selecionadas; não representam pagamento bancário', [text('Compra'), text('Cartão'), date('Data'), text('Parcelas selecionadas'), money('Desconto')], selectedPurchases.flatMap(p => (p.anticipations ?? []).map(a => [purchase(p.id), card(p.cardId), a.date, a.installments.join(', '), a.discountInCents])));
  add('card-payments', 'cards', 'Pagamentos de fatura', period, [text('Cartão'), date('Vencimento da fatura'), date('Pagamento'), text('Conta'), money('Valor')], periodPayments.map(p => [card(p.cardId), p.dueDate, p.paymentDate, account(p.accountId), p.amountInCents]));
  add('debts', 'debts', 'Contratos de dívida', 'Todos os contratos cadastrados; saldo atualizado na referência, inclusive vínculos de histórico', [text('Contrato'), text('Tipo'), text('Prioridade'), text('Negativada'), text('Em folha'), date('Data saldo informado'), money('Valor original'), money('Saldo informado'), money('Saldo atualizado'), ratio('Juros mensais'), date('Primeiro vencimento'), integer('Parcelas originais do cronograma'), money('Valor da parcela'), text('Situação'), text('Sucessor')], debts.map(d => [debt(d.id), debtKinds[d.kind], priorities[d.priority], yesNo(d.isNegativated), yesNo(d.isPayrollDeducted), d.balanceDate, d.originalAmountInCents ?? null, d.reportedBalanceInCents, d.balanceDate > asOf ? null : debtOutstanding(d, asOf), d.monthlyInterestBasisPoints === undefined ? null : d.monthlyInterestBasisPoints / 10000, d.nextDueDate ?? null, d.remainingInstallments ?? null, d.installmentAmountInCents ?? null, d.balanceDate > asOf ? 'Posterior à referência' : d.settlement && d.settlement.date <= asOf ? 'Encerrado' : debtOutstanding(d, asOf) === 0 ? 'Sem saldo informado' : debtHasSchedule(d) ? 'Com cronograma' : 'Sem cronograma', d.settlement?.successorId ? debt(d.settlement.successorId) : null]));
  add('debt-installments', 'debts', 'Parcelas de dívidas', `${schedule}; inclui parcelas pagas com vencimento no período; cronogramas encerrados não projetam novas parcelas`, [text('Contrato'), integer('Parcela'), date('Vencimento'), text('Situação'), text('Em folha'), money('Valor nominal'), money('Pago'), money('Desconto'), money('Em aberto')], debts.filter(d => d.balanceDate <= asOf).flatMap(d => debtInstallments(d, asOf).filter(p => p.outstandingInCents > 0 || within(p.dueDate)).map(p => [debt(d.id), p.number, p.dueDate, statuses[p.status]!, yesNo(d.isPayrollDeducted), d.installmentAmountInCents!, p.paidInCents, p.discountInCents, p.outstandingInCents])));
  add('debt-payments', 'debts', 'Pagamentos e antecipações de dívida', period, [text('Contrato'), date('Pagamento'), integer('Parcela'), text('Modo'), text('Conta'), money('Valor pago'), money('Redução do saldo'), money('Desconto de antecipação')], debts.flatMap(d => (d.payments ?? []).filter(p => within(p.paymentDate)).map(p => [debt(d.id), p.paymentDate, p.installment ?? null, mode(p.mode), account(p.accountId), p.amountInCents, p.principalReductionInCents, p.advanceDiscountInCents ?? 0])));
  add('debt-settlements', 'debts', 'Amortizações, quitações e renegociações', 'Histórico de todos os contratos; não somar novamente ao fluxo', [text('Contrato anterior'), date('Data'), text('Operação'), text('Modo'), text('Conta'), money('Valor pago'), money('Desconto'), money('Encargos'), money('Saldo após operação'), text('Novo contrato')], debts.flatMap(d => d.settlement ? [[debt(d.id), d.settlement.date, settlementKinds[d.settlement.kind], mode(d.settlement.mode), account(d.settlement.accountId), d.settlement.amountInCents, d.settlement.discountInCents, d.settlement.chargesInCents, d.settlement.balanceAfterInCents, d.settlement.successorId ? debt(d.settlement.successorId) : null]] : []));
  for (const table of buildDebtOfferTables(data, asOf, debt)) tables.push(table);
  if (plan) {
    const planScope = `Projeção de ${plan.rows[0]!.start} a ${plan.horizonEnd}; inclui recorrências estimadas e compromissos diretos; atrasos anteriores entram no saldo, não no resultado do ciclo; sem repetir consignados`;
    add('planning', 'planning', 'Projeção financeira por ciclo', planScope, [date('Início'), date('Fim'), money('Receitas efetivadas'), money('Receitas previstas'), money('Despesas efetivadas'), money('Despesas previstas'), money('Resultado'), money('Saldo projetado'), money('Benefícios projetados'), money('Faturas em aberto (incluídas)'), money('Dívidas fora da folha (incluídas)'), money('Dívidas em folha'), ratio('Despesas / receitas'), integer('Contas sem abertura')], plan.rows.map(r => {
      const expenses = sum([r.expenses, r.card, r.directDebt, -r.beforeCycle]);
      return [r.start, r.end, r.paidIncome, r.pendingIncome, r.paidExpenses, expenses - r.paidExpenses, sum([r.income, -expenses]), r.scenarioBalance, r.benefitBalance, r.card, r.directDebt, r.payroll, r.income > 0 ? expenses / r.income : null, r.unknownAccounts];
    }));
    add('planning-commitments', 'planning', 'Compromissos e horizonte', planScope, [text('Indicador'), money('Valor')], [['Faturas em aberto (todos os ciclos)', plan.cardCommitmentsRemaining], ['Parcelas nominais de dívida em aberto (inclui folha)', plan.debtCommitmentsRemaining], ['Compromissos após horizonte', plan.commitmentsAfterHorizon], ['Receitas pendentes de ciclos anteriores', plan.priorPendingIncome], ['Despesas pendentes de ciclos anteriores', plan.priorPendingExpenses]]);
    add('planning-dates', 'planning', 'Últimos vencimentos previstos', planScope, [text('Indicador'), date('Data')], [['Cartões', plan.lastCardDue], ['Dívidas', plan.lastDebtDue], ['Parcelamentos manuais', plan.lastManualInstallmentDue]]);
    const budgetRows = buildBudgetProgress(data, (data.budgets ?? []).filter(b => b.cycleStart <= end && budgetCycleEnd(b.cycleStart) >= start), asOf);
    add('budgets', 'budgets', 'Orçamentos por categoria', 'Ciclos completos que intersectam o período selecionado; despesas bancárias, sem benefícios ou transferências. Inclui recorrências abertas estimadas em memória. Não há rateio proporcional ao período.', [text('Categoria'), date('Início'), date('Fim'), money('Limite'), money('Efetivado'), money('Pendente'), money('Total previsto'), money('Disponível previsto'), ratio('Utilização efetivada'), text('Situação')], budgetRows.map(b => [b.categoryName, b.cycleStart, b.end, b.limitInCents, b.paid, b.pending, b.projected, b.projectedRemaining, b.ratio, BUDGET_STATUS[b.status]]));
    const goalRows = buildGoalProgress(data.goals ?? [], asOf);
    const goalRefs = refMap(goalRows, 'M', g => g.name);
    add('goals', 'goals', 'Metas financeiras', `${position}; valores informativos, não são saldos adicionais nem reservas bancárias.`, [text('Meta'), text('Tipo'), date('Início'), date('Prazo'), money('Alvo'), money('Acumulado'), money('Restante'), ratio('Conclusão'), money('Aporte mensal planejado'), money('Aporte mensal necessário'), date('Conclusão estimada'), text('Situação')], goalRows.map(g => [goalRefs.get(g.id)!, GOAL_LABELS[g.kind], g.startDate, g.deadline, g.targetInCents, g.accumulated, g.remaining, g.ratio, g.monthlyInCents, g.requiredMonthly, g.projectedDate, GOAL_STATUS[g.status]]));
    add('goal-contributions', 'goals', 'Contribuições e retiradas de metas', `${period}; registros até a data de referência, sem movimentação bancária adicional.`, [text('Meta'), date('Data'), text('Operação'), money('Valor')], goalRows.flatMap(g => g.contributions.filter(e => within(e.date) && e.date <= asOf).map(e => [goalRefs.get(g.id)!, e.date, e.kind === 'deposit' ? 'Contribuição' : 'Retirada', e.amountInCents])));
  }
  const notices = [
    'Dados cadastrados manualmente; não constituem extrato bancário oficial. Relatório de leitura, sem alteração da base.',
    'O período do fluxo e a posição na referência são independentes. Valores monetários em BRL; dados ausentes são nulos, não zero.',
    'Receitas e despesas do período excluem transferências; benefícios ficam separados. Saldo inclui contas inativas e abertura na data cadastrada. Movimentos anteriores à abertura não alteram o saldo inicial.',
    'Faturas e parcelas diretas em aberto integram as despesas previstas na data planejada, se houver, ou no vencimento. Compras e pagamentos não são somados novamente ao compromisso; pagamentos efetivos entram na data da baixa.',
    'Registros já contabilizados dependem de classificação manual. Não há conciliação automática; lançamentos manuais correspondentes podem duplicar valores se classificados incorretamente.',
    'O saldo previsto inclui compromissos anteriores ao período ainda em aberto. Consignados não são descontados novamente da renda líquida. Compromissos sem conta definida não são atribuídos a contas individuais. Limites de crédito não são patrimônio.',
    'Cronogramas nominais não equivalem ao saldo devedor. Não há estimativa automática de juros futuros, nem reconstrução de versões anteriores dos cadastros.',
    'Datas de vencimento não garantem quitação. Receitas futuras dependem dos registros cadastrados. Compras com data futura podem integrar os compromissos previstos, mas não o limite utilizado na referência.',
    'Notas livres, identificadores internos e configurações de segurança não integram o relatório. Nomes e descrições cadastrados ainda podem conter informações pessoais.',
  ];
  if (daily) {
    notices.push(`Previsão diária: ${isoDateToBr(asOf)} a ${isoDateToBr(daily.horizonEnd)} (até 12 meses); posição ao fim do dia. Limites não são compartilhados; compromissos sem conta entram somente no consolidado.`);
    if (daily.partial) notices.push('Previsão diária parcial: há contas sem abertura em alguma data ou limite de recorrências atingido.');
    if (daily.days.some(d => d.orderUncertain)) notices.push('Há entradas e saídas previstas no mesmo dia: a ordem intradiária é desconhecida.');
  }
  const invoiceIssues = quality.filter(i => i.kind === 'possible-invoice-duplicate').length;
  const recurrenceIssues = quality.filter(i => i.kind === 'review-thirteenth-frequency').length;
  if (invoiceIssues) notices.push(`Possível duplicidade de faturas: ${invoiceIssues} coincidência(s) de data e valor entre despesa de cartão e fatura em aberto. Revise; nenhum lançamento foi excluído.`);
  if (recurrenceIssues) notices.push(`Revisão de recorrências: ${recurrenceIssues} série(s) de 13º salário com frequência diferente de anual. Confirme o cadastro; nenhum lançamento foi alterado.`);
  if (summary.unknownAccountCount) notices.push(`${summary.unknownAccountCount} conta(s) sem abertura na referência: saldo consolidado parcial.`);
  const unscheduledDebts = debts.filter(d => d.balanceDate <= asOf && !d.isPayrollDeducted && !debtHasSchedule(d) && debtOutstanding(d, asOf) > 0).length;
  if (unscheduledDebts) notices.push(`${unscheduledDebts} dívida(s) sem cronograma: saldo não distribuído como despesa futura.`);
  if (recurrenceLimitReached) notices.push('Previsão do extrato possivelmente incompleta: limite de geração de recorrências atingido.');
  if (plan?.recurrenceLimitReached) notices.push('Limite de geração de recorrências atingido: projeção possivelmente incompleta.');
  if (movements.some(t => t.estimatedAmount && t.status === 'pending' && t.date <= end)) notices.push('A previsão inclui valores informados como estimados; confirme o valor real antes da baixa.');
  const estimatedInPeriod = inPeriod.filter(t => estimatedRecurrenceIds.has(t.id)).length;
  if (estimatedRecurrenceIds.size) notices.push(`Recorrências estimadas no extrato: ${estimatedInPeriod} ocorrência(s) no período e ${estimatedRecurrenceIds.size - estimatedInPeriod} antes/depois do período consideradas no saldo quando aplicável. São estimadas em memória, sem gravação; consulte a origem "Estimada".`);
  if (plan?.estimatedRecurrences) notices.push(`${plan.estimatedRecurrences} ocorrência(s) estimadas em memória, sem gravação, no horizonte de planejamento.`);
  if (followup && daily) {
    const extra = buildFollowupTables(data, options, daily, tables, account, debt, category, quality);
    tables.push(...extra.tables);
    notices.push(...extra.notices);
  }
  return { schemaVersion: 1, currency: 'BRL', options: { start, end, asOf, financialMonthStartDay, projectionCycles, ...(options.publicOnly ? {publicOnly:true as const} : {}), ...(followup ? {followup:{days:followup.days,generatedAt:followup.generatedAt,appVersion:followup.appVersion}} : {}) }, notices, tables };
}
