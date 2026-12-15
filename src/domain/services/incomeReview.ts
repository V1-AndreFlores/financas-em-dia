import type { IncomeRecord, IncomeReceipt } from '../entities/IncomeRecord';
import type { FinancialTransaction } from '../entities/Transaction';
import { incomeNet } from './incomeManagement';

/** Totais por competência, sem somar benefícios ou registros informativos ao caixa. */
export function summarizeIncomeDetails(records: readonly IncomeRecord[]) {
  const salary = records.filter(r => !r.complement);
  const complementary = records.filter(r => r.complement);
  const receipts = records.flatMap(r => r.receipts);
  const sum = (items: readonly IncomeReceipt[]) => items.reduce((total, p) => total + p.amountInCents, 0);
  return {
    salaryNet: salary.reduce((total, r) => total + incomeNet(r), 0),
    complementaryNet: complementary.reduce((total, r) => total + incomeNet(r), 0),
    benefits: sum(receipts.filter(p => p.kind === 'benefit')),
    received: sum(receipts.filter(p => p.kind === 'salary' && p.status === 'paid')),
    pending: sum(receipts.filter(p => p.kind === 'salary' && p.status === 'pending')),
    recordOnly: sum(receipts.filter(p => p.kind === 'salary' && p.status === 'recordOnly')),
  };
}

/** Apenas indícios: coincidências não provam que dois créditos sejam a mesma operação. */
export function findIncomeReceiptMatches(receipt: IncomeReceipt, draftId: string, transactions: readonly FinancialTransaction[], records: readonly IncomeRecord[]) {
  const same = (p: Pick<IncomeReceipt, 'accountId' | 'date' | 'amountInCents'>) =>
    p.accountId === receipt.accountId && p.date === receipt.date && p.amountInCents === receipt.amountInCents;
  if (!receipt.accountId || receipt.amountInCents <= 0) return [];
  return [
    ...transactions.filter(t => t.type === 'income' && !t.transferId && same(t)).map(t => ({ id: t.id, description: t.description, status: t.status, origin: 'Lançamentos' })),
    ...records.filter(r => r.id !== draftId).flatMap(r => r.receipts.filter(p => p.kind === receipt.kind && p.status !== 'recordOnly' && same(p))
      .map(p => ({ id: p.id, description: `${p.description} · ${r.source}`, status: p.status, origin: 'Receitas detalhadas' }))),
  ];
}

/** Exact coincidences are only warnings, not proof of duplication. Ignore informational credits and transfers. */
export function hasMatchingIncomeCredit(candidates: readonly FinancialTransaction[], transactions: readonly FinancialTransaction[], records: readonly IncomeRecord[]): boolean {
  const key = (p: { accountId: string; date: string; amountInCents: number }) => JSON.stringify([p.accountId, p.date, p.amountInCents]);
  const keys = new Set([
    ...transactions.filter(t => t.type === 'income' && !t.transferId).map(key),
    ...records.flatMap(r => r.receipts.filter(p => p.status !== 'recordOnly').map(key)),
  ]);
  return candidates.some(t => t.type === 'income' && !t.transferId && keys.has(key(t)));
}
