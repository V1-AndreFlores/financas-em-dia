import { automaticIncomeCategory } from './categoryHierarchy';
import type { Category } from '../entities/Category';
import type { Account } from '../entities/Account';
import type { ComplementaryIncome, ComplementaryIncomeKind, IncomeRecord, IncomeReceipt } from '../entities/IncomeRecord';
import type { CashMovement } from './creditCardPayments';
import { addMonthsToIso, parseIsoDate } from '../../shared/utils/date';

export const COMPLEMENTARY_INCOME_LABELS: Readonly<Record<ComplementaryIncomeKind, string>> = {
  thirteenth: 'Décimo terceiro', vacation: 'Férias', overtime: 'Horas extras', bonus: 'Bonificação',
  profitSharing: 'PLR', commission: 'Comissão', occasional: 'Receita eventual', reimbursement: 'Reembolso',
};

const MAX_AMOUNT = 1_000_000_000_000;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && v === v.trim();
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT;
const isDate = (v: unknown): v is string => typeof v === 'string' && !!parseIsoDate(v);
const isTimestamp = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Registro de renda inválido.');
  return v as Record<string, unknown>;
};

function validateComplement(value: unknown, gross: number): ComplementaryIncome | undefined {
  if (value === undefined) return undefined;
  const c = record(value);
  if (typeof c.kind !== 'string' || !Object.prototype.hasOwnProperty.call(COMPLEMENTARY_INCOME_LABELS, c.kind) ||
      !isText(c.reference, 100) || gross <= 0) throw new Error('Informe tipo, referência e valor bruto da receita complementar.');
  const kind = c.kind as ComplementaryIncomeKind;
  if (kind === 'vacation') {
    if (!isAmount(c.vacationThirdInCents) || c.vacationThirdInCents > gross) throw new Error('O adicional de férias deve estar incluído no bruto e não pode excedê-lo.');
    return { kind, reference: c.reference, vacationThirdInCents: c.vacationThirdInCents };
  }
  if (c.vacationThirdInCents !== undefined) throw new Error('Adicional de férias somente na receita de férias.');
  return { kind, reference: c.reference };
}

export function incomeNet(r: Pick<IncomeRecord, 'grossInCents' | 'deductions'>): number {
  return r.grossInCents - r.deductions.inss - r.deductions.irrf - r.deductions.payroll - r.deductions.other;
}

export function validateIncomeAccounts(records: IncomeRecord[], accounts: Account[]): void {
  const byId = new Map(accounts.map(a => [a.id, a]));
  for (const r of records) for (const p of r.receipts) {
    const a = byId.get(p.accountId);
    if (!a || (a.type === 'benefit') !== (p.kind === 'benefit') ||
      (p.status === 'pending' && !a.isActive) ||
      (p.status !== 'recordOnly' && p.date < a.initialBalanceDate)) {
      throw new Error('Preserve a conta vinculada, seu tipo, abertura e recebimentos pendentes.');
    }
  }
}

export function validateIncomeRecords(value: unknown, accounts: Account[], categories?: readonly Category[]): IncomeRecord[] {
  if (!Array.isArray(value) || value.length > 2400) throw new Error('Cadastro de renda inválido ou limite de competências excedido.');
  const ids = new Set<string>(), keys = new Set<string>(), receiptIds = new Set<string>();
  const result = value.map((item: unknown): IncomeRecord => {
    const r = record(item);
    if (!isText(r.id, 128) || ids.has(r.id) || !isText(r.source, 100) || typeof r.month !== 'string' ||
      !/^\d{4}-\d{2}$/.test(r.month) || !isDate(`${r.month}-01`) || !isAmount(r.grossInCents) ||
      !isTimestamp(r.createdAt) || !isTimestamp(r.updatedAt) || !Array.isArray(r.receipts) || r.receipts.length > 20) {
      throw new Error('Informe fonte, competência, valores e recebimentos válidos.');
    }
    const complement = validateComplement(r.complement, r.grossInCents);
    const key = JSON.stringify([r.source.toLocaleLowerCase('pt-BR'), r.month, complement?.kind ?? 'salary', complement?.reference.toLocaleLowerCase('pt-BR') ?? '']);
    if (keys.has(key)) throw new Error('Já existe uma composição ou receita com esta fonte, competência e referência.');
    keys.add(key); ids.add(r.id);
    const d = record(r.deductions);
    if (!isAmount(d.inss) || !isAmount(d.irrf) || !isAmount(d.payroll) || !isAmount(d.other)) throw new Error('Descontos inválidos.');
    const deductions = { inss: d.inss, irrf: d.irrf, payroll: d.payroll, other: d.other };
    const net = incomeNet({ grossInCents: r.grossInCents, deductions });
    if (net < 0) throw new Error('Descontos não podem exceder a renda bruta.');
    let salary = 0;
    const receipts = r.receipts.map((entry: unknown): IncomeReceipt => {
      const p = record(entry);
      if (!isText(p.id, 128) || receiptIds.has(p.id) || (p.kind !== 'salary' && p.kind !== 'benefit') ||
        !isText(p.description, 100) || !isAmount(p.amountInCents) || p.amountInCents === 0 || !isDate(p.date) ||
        !isText(p.accountId, 128) || (p.status !== 'pending' && p.status !== 'paid' && p.status !== 'recordOnly')) {
        throw new Error('Informe recebimentos positivos, com data, situação e conta válidas.');
      }
      if (complement && p.kind === 'benefit') throw new Error('Benefícios devem ser cadastrados na composição salarial, não na receita complementar.');
      if (p.categoryId!==undefined && (!isText(p.categoryId,128) || (p.kind==='benefit' && p.categoryId!=='category-other') || (categories && !categories.some(c=>c.id===p.categoryId&&c.type!=='expense')))) throw new Error('Classificação do recebimento inválida.');
      receiptIds.add(p.id);
      if (p.kind === 'salary') salary += p.amountInCents;
      return { id: p.id, ...(p.categoryId!==undefined?{categoryId:p.categoryId as string}:{}), kind: p.kind, description: p.description, amountInCents: p.amountInCents, date: p.date, accountId: p.accountId, status: p.status };
    });
    if (salary !== net || (!r.grossInCents && !receipts.length)) throw new Error('A soma dos créditos monetários deve ser igual à renda líquida; benefícios são separados.');
    return { id: r.id, source: r.source, ...(complement ? { complement } : {}), month: r.month, grossInCents: r.grossInCents, deductions, receipts, createdAt: r.createdAt, updatedAt: r.updatedAt };
  });
  validateIncomeAccounts(result, accounts);
  return result;
}

export type IncomeOperation = { type: 'save'; draft: IncomeRecord } | { type: 'delete'; id: string };

export function planIncomeOperation(records: IncomeRecord[], accounts: Account[], operation: IncomeOperation, today: string, categories?: readonly Category[]): IncomeRecord[] {
  if (!isDate(today)) throw new Error('Data de referência inválida.');
  if (operation.type === 'delete') {
    if (!records.some(r => r.id === operation.id)) throw new Error('Registro não encontrado.');
    return records.filter(r => r.id !== operation.id);
  }
  const previous = records.find(r => r.id === operation.draft.id);
  const incoming=operation.draft;
  const draft:IncomeRecord=categories?{...incoming,receipts:incoming.receipts.map(p=>{
    const old=previous?.receipts.find(x=>x.id===p.id);
    const sameKind=old?.kind===p.kind&&previous?.complement?.kind===incoming.complement?.kind;
    // A new credit receives an explicit classification. Old cash credits retain their exact prior classification.
    const {categoryId:_input,...rest}=p;
    const suggested=suggestedIncomeCategory(incoming,p,categories);
    const id=sameKind&&old&&(old.status!=='recordOnly'||p.status==='recordOnly')?old.categoryId:p.status==='recordOnly'||suggested===legacyIncomeCategory(incoming,p,categories)?undefined:suggested;
    return {...rest,...(id!==undefined?{categoryId:id}:{})};
  })}:incoming;
  const next = validateIncomeRecords(previous ? records.map(r => r.id === draft.id ? { ...draft, createdAt: previous.createdAt } : r) : [...records, draft], accounts, categories);
  const saved = next.find(r => r.id === draft.id)!;
  for (const p of saved.receipts) {
    const old = previous?.receipts.find(x => x.id === p.id);
    if (p.status === 'paid' && p.date > today) throw new Error('Recebimento efetivado não pode ter data futura.');
    if (!accounts.some(a => a.id === p.accountId && a.isActive) && JSON.stringify(old) !== JSON.stringify(p)) throw new Error('Escolha uma conta ativa para novos recebimentos ou correções.');
  }
  return next;
}

/** Cópia explícita para a próxima competência; não cria recebimentos efetivados nem converte registros informativos em créditos. */
export function copyIncomeMonth(previous: IncomeRecord, newId: string, receiptId: () => string, timestamp: string): IncomeRecord {
  if (previous.complement) throw new Error('Receitas complementares não são copiadas como salários mensais.');
  return { ...previous, id: newId, month: addMonthsToIso(`${previous.month}-01`, 1).slice(0, 7),
    receipts: previous.receipts.map(p => ({ ...p, id: receiptId(), date: addMonthsToIso(p.date, 1), status: p.status === 'recordOnly' ? 'recordOnly' : 'pending' })),
    createdAt: timestamp, updatedAt: timestamp };
}

/** Keep historical records without a stored classification in their original group. */
export function legacyIncomeCategory(r:IncomeRecord,p:IncomeReceipt,categories?:readonly Category[]):string {
  return p.kind==='benefit'?'category-other':automaticIncomeCategory(categories,r.complement?r.complement.kind==='reimbursement'?'category-refund':'category-extra-income':'category-salary');
}

/** Only structured data drives automatic classification. Never infer an advance or refund subtype from free text. */
export function suggestedIncomeCategory(r:IncomeRecord,p:IncomeReceipt,categories:readonly Category[]):string {
  if(p.kind==='benefit')return 'category-other';
  if(!r.complement)return automaticIncomeCategory(categories,'category-salary',r.receipts.filter(x=>x.kind==='salary').length===1?'subcategory-salary-monthly':undefined);
  const childByKind:Partial<Record<ComplementaryIncomeKind,string>>={thirteenth:'thirteenth',vacation:'vacation',profitSharing:'plr',occasional:'occasional',overtime:'overtime',bonus:'bonus',commission:'commission'};
  const kind=r.complement.kind;
  return kind==='reimbursement'?automaticIncomeCategory(categories,'category-refund'):automaticIncomeCategory(categories,'category-extra-income',childByKind[kind]?`subcategory-extra-income-${childByKind[kind]}`:undefined);
}

/** Somente o crédito líquido entra no caixa. Descontos e registros já contabilizados não geram movimentos. */
export function withIncomeTransactions(transactions: CashMovement[], records: IncomeRecord[], categories?: Category[]): CashMovement[] {
  return [...transactions, ...records.flatMap(r => r.receipts.filter(p => p.status !== 'recordOnly').map((p): CashMovement => ({
    id: `income-receipt:${JSON.stringify([r.id, p.id])}`, incomeReceiptId: p.id, type: 'income', status: p.status === 'paid' ? 'paid' : 'pending',
    description: `${p.description} · ${r.source}`, amountInCents: p.amountInCents, date: p.date, accountId: p.accountId,
    categoryId: p.categoryId ?? legacyIncomeCategory(r,p,categories),
    notes: `Competência ${r.month}${r.complement ? ` · ${COMPLEMENTARY_INCOME_LABELS[r.complement.kind]}: ${r.complement.reference}` : ''} · correções no histórico de receitas detalhadas em Ajustes`,
    createdAt: r.createdAt, updatedAt: r.updatedAt,
  })))];
}
