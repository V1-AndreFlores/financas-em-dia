import { automaticIncomeCategory, categoryParentId } from './categoryHierarchy';
import type { Account } from '../entities/Account';
import type { Category } from '../entities/Category';
import type { IncomeRecord } from '../entities/IncomeRecord';
import type { FinancialTransaction } from '../entities/Transaction';
import { addMonthsToIso, parseIsoDate } from '../../shared/utils/date';
import { createOpenEndedRecurringTransactions, extendOpenEndedRecurringTransactions } from '../../shared/utils/transactionSeries';
import { planTransactionEdit, validateTransactionEdit } from './transactionEditing';

export const SALARY_CATEGORY = 'category-salary';
export interface SalaryScheduleDraft {
  source: string;
  month: string;
  accountId: string;
  payments: { day: number; amountInCents: number }[];
}

export function salaryPaymentDate(month: string, day: number): string {
  if (!/^\d{4}-\d{2}$/.test(month) || !parseIsoDate(`${month}-01`) || !Number.isInteger(day) || day < 1 || day > 31) {
    throw new Error('Informe mês no formato AAAA-MM e dia entre 1 e 31.');
  }
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

export function isSalaryTransaction(item: FinancialTransaction, categories: readonly Category[] = []): boolean {
  return !item.transferId && item.type === 'income' && categoryParentId(categories,item.categoryId) === SALARY_CATEGORY;
}

/** O próprio lançamento recorrente é o cadastro: não há crédito derivado adicional. */
export function salaryRecurringGroups(items: FinancialTransaction[], categories: readonly Category[] = []): FinancialTransaction[] {
  const groups = new Map<string, FinancialTransaction>();
  for (const item of items) {
    const r = item.recurring;
    if (!r?.isOpenEnded || r.total !== null || item.transferId || (r.template?.type ?? item.type) !== 'income' ||
        categoryParentId(categories,r.template?.categoryId ?? item.categoryId) !== SALARY_CATEGORY) continue;
    const previous = groups.get(r.groupId);
    if (!previous || r.current > previous.recurring!.current) groups.set(r.groupId, item);
  }
  return [...groups.values()].sort((a, b) => (a.recurring?.template?.description ?? a.description).localeCompare(b.recurring?.template?.description ?? b.description));
}

export function salaryMonthTransactions(items: FinancialTransaction[], month: string, categories: readonly Category[] = []): FinancialTransaction[] {
  return items.filter(t => isSalaryTransaction(t,categories) && t.date.slice(0, 7) === month).sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function planSalarySchedule(items: FinancialTransaction[], accounts: Account[], categories: Category[], records: IncomeRecord[], draft: SalaryScheduleDraft, today: string): FinancialTransaction[] {
  if (!parseIsoDate(today) || !draft.source.trim() || draft.source.trim().length > 50 || !Array.isArray(draft.payments) || draft.payments.length < 1 || draft.payments.length > 2 ||
      draft.month < today.slice(0,7) || draft.month > addMonthsToIso(today, 12).slice(0,7)) throw new Error('Informe a fonte, o mês inicial (até 12 meses à frente) e um ou dois recebimentos.');
  const account = accounts.find(a => a.id === draft.accountId && a.isActive && a.type !== 'benefit');
  if (!account || !categories.some(c => c.id === SALARY_CATEGORY && c.isActive && c.type !== 'expense')) throw new Error('Selecione uma conta monetária ativa e mantenha a categoria Salário ativa.');
  const payments = [...draft.payments].sort((a,b) => a.day-b.day);
  const generated = payments.flatMap((payment,index) => {
    const date = salaryPaymentDate(draft.month,payment.day);
    if (date < account.initialBalanceDate || !Number.isSafeInteger(payment.amountInCents) || payment.amountInCents <= 0 || payment.amountInCents > 1_000_000_000_000) throw new Error('Informe valores positivos e datas a partir da abertura da conta.');
    const input = { type:'income' as const, description: `${draft.source.trim()} · ${payments.length === 1 ? 'Salário' : index === 0 ? 'Adiantamento' : 'Pagamento final'}`, amountInCents:payment.amountInCents, date, accountId:account.id, categoryId:automaticIncomeCategory(categories,SALARY_CATEGORY,payments.length===2&&index===0?'subcategory-salary-advance':'subcategory-salary-monthly'), status:'pending' as const };
    validateTransactionEdit(input, accounts, categories);
    // Âncora em um mês que comporta o dia escolhido, inclusive quando o início é fevereiro.
    let offset = 0;
    while (Number(salaryPaymentDate(addMonthsToIso(`${draft.month}-01`,offset).slice(0,7),payment.day).slice(-2)) !== payment.day) offset++;
    const anchor = salaryPaymentDate(addMonthsToIso(`${draft.month}-01`,offset).slice(0,7),payment.day);
    return createOpenEndedRecurringTransactions(input,'monthly').map((t,i) => ({...t, date:salaryPaymentDate(addMonthsToIso(`${draft.month}-01`,i).slice(0,7),payment.day), recurring:{...t.recurring!,template:{type:input.type,description:input.description,amountInCents:input.amountInCents,accountId:input.accountId,categoryId:input.categoryId,date:anchor,anchorOccurrence:offset+1}}}));
  });
  const dates = new Set<string>();
  const horizon = generated.reduce((max,t)=>t.date>max?t.date:max, today);
  const existing = [...items, ...extendOpenEndedRecurringTransactions(items.filter(t=>!t.transferId && (t.recurring?.template?.type ?? t.type)==='income' && (t.recurring?.template?.accountId ?? t.accountId)===account.id),horizon)];
  for (const t of generated) {
    if (dates.has(t.date)) throw new Error('Os dois recebimentos coincidem em algum mês. Escolha dias diferentes.');
    dates.add(t.date);
    if (existing.some(p => !p.transferId && p.type==='income' && p.accountId===t.accountId && p.date===t.date && (isSalaryTransaction(p,categories) || p.amountInCents===t.amountInCents)) ||
      records.some(r=>!r.complement && r.receipts.some(p=>p.kind==='salary' && p.status!=='recordOnly' && p.accountId===t.accountId && p.date===t.date))) {
      throw new Error('Há um recebimento possivelmente duplicado nessa conta e data. Aproveite o lançamento existente ou revise o detalhamento salarial.');
    }
  }
  if (new Set([...items,...generated].map(t=>t.id)).size !== items.length+generated.length) throw new Error('Identificadores repetidos. Tente novamente.');
  return [...items,...generated];
}

/** Confirma somente a ocorrência escolhida; não transforma previsões futuras em caixa. */
export function planSalaryConfirmation(items: FinancialTransaction[], accounts: Account[], categories: Category[], id: string, date: string, amountInCents: number, today: string, records: IncomeRecord[] = []): FinancialTransaction[] {
  const selected = items.find(t=>t.id===id);
  if (!selected || !isSalaryTransaction(selected,categories) || selected.status!=='pending' || !parseIsoDate(today) || !parseIsoDate(date) || date>today ||
      !Number.isSafeInteger(amountInCents) || amountInCents<=0 || amountInCents>1_000_000_000_000 ||
      !accounts.some(a=>a.id===selected.accountId && a.isActive && a.type!=='benefit' && a.initialBalanceDate<=date)) throw new Error('Informe um recebimento pendente, valor positivo, conta ativa e data efetiva válida até hoje.');
  if (items.some(t=>t.id!==id && isSalaryTransaction(t,categories) && t.accountId===selected.accountId && t.date===date && t.amountInCents===amountInCents && t.status==='paid') ||
      records.some(r=>!r.complement && r.receipts.some(p=>p.kind==='salary' && p.status==='paid' && p.accountId===selected.accountId && p.date===date && p.amountInCents===amountInCents))) throw new Error('Já existe um crédito recebido com esses dados. Revise os lançamentos antes de confirmar.');
  return planTransactionEdit(items,{...selected,date,amountInCents,status:'paid'},'single',accounts,categories).items;
}

/** Detecta coincidências exatas ao registrar créditos detalhados; os antigos permanecem editáveis. */
export function assertNoDuplicateSalaryReceipts(items: FinancialTransaction[], previous: IncomeRecord[], draft: IncomeRecord, categories: readonly Category[] = []): void {
  if (draft.complement) return;
  const old = previous.find(r=>r.id===draft.id);
  for (const p of draft.receipts) {
    if (p.kind!=='salary' || p.status==='recordOnly') continue;
    const before = old?.receipts.find(r=>r.id===p.id);
    if (before && before.status!=='recordOnly' && before.accountId===p.accountId && before.date===p.date && before.amountInCents===p.amountInCents) continue;
    if (items.some(t=>isSalaryTransaction(t,categories) && t.accountId===p.accountId && t.date===p.date && t.amountInCents===p.amountInCents)) throw new Error('Este recebimento já consta em Lançamentos. Use Já lançado para registrar apenas o detalhamento.');
  }
}
