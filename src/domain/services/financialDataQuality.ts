import type { PlanningData } from './financialPlanning';
import { buildOpenCommitments } from './financialConsolidation';

export type FinancialQualityIssue =
  | { kind: 'possible-invoice-duplicate'; transactionId: string; commitmentKey: string; date: string; amount: number }
  | { kind: 'review-thirteenth-frequency'; seriesId: string; transactionId: string };

/** Indícios para revisão voluntária; nunca suprimir, classificar ou modificar movimentos. */
export function findFinancialQualityIssues(data: PlanningData, asOf: string): FinancialQualityIssue[] {
  const issues: FinancialQualityIssue[] = [];
  const accounts = new Set(data.accounts.filter(a => a.type !== 'benefit').map(a => a.id));
  const invoiceMatches = new Map<string, ReturnType<typeof buildOpenCommitments>>();
  for (const commitment of buildOpenCommitments(data, asOf)) {
    if (commitment.kind !== 'card') continue;
    for (const date of new Set([commitment.date, commitment.originalDueDate ?? commitment.date])) {
      const key = JSON.stringify([date, commitment.amount]);
      const candidates = invoiceMatches.get(key) ?? [];
      candidates.push(commitment);
      invoiceMatches.set(key, candidates);
    }
  }
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const reviewedSeries = new Set<string>();
  for (const t of data.transactions) {
    if (t.transferId || !accounts.has(t.accountId)) continue;
    const description = normalize(t.description);
    // Não inferir que toda despesa avulsa ou toda compra seja uma fatura.
    if (t.type === 'expense' && /\b(?:fatura|cartao)\b/.test(description)) {
      const matches = new Map([...new Set([t.date, t.originalDueDate ?? t.date])].flatMap(date =>
        (invoiceMatches.get(JSON.stringify([date, t.amountInCents])) ?? []).map(candidate => [candidate.key, candidate] as const)));
      for (const candidate of matches.values()) {
        issues.push({ kind: 'possible-invoice-duplicate', transactionId: t.id, commitmentKey: candidate.key, date: t.date, amount: t.amountInCents });
      }
    }
    const r = t.recurring;
    if (t.type !== 'income' || t.status !== 'pending' || !r || reviewedSeries.has(r.groupId) || r.frequency === 'yearly') continue;
    const isThirteenth = (r.template?.categoryId ?? t.categoryId) === 'subcategory-extra-income-thirteenth' ||
      /(?:\b13\s*[º°o]?\s*salario\b|\bdecimo\s+terceiro\b)/.test(normalize(r.template?.description ?? t.description));
    if (isThirteenth) {
      reviewedSeries.add(r.groupId);
      issues.push({ kind: 'review-thirteenth-frequency', seriesId: r.groupId, transactionId: t.id });
    }
  }
  return issues;
}
