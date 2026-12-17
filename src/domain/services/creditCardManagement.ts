import type { CreditCard, CardControlMode } from '../entities/CreditCard';
import { parseIsoDate, toIsoDate } from '../../shared/utils/date';

function validDay(day: unknown): boolean {
  return typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 31;
}

/** Projeta somente os campos autorizados, rejeitando dados inválidos em vez de descartá-los. */
export function validateCreditCards(value: unknown): CreditCard[] {
  if (!Array.isArray(value)) throw new Error('Cadastro de cartões inválido.');
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Cartão inválido.');
    const card = item as Record<string, unknown>;
    if (typeof card.id !== 'string' || !card.id.trim() || ids.has(card.id) ||
        typeof card.name !== 'string' || !card.name.trim() || card.name !== card.name.trim() || card.name.length > 60 ||
        typeof card.limitInCents !== 'number' || !Number.isSafeInteger(card.limitInCents) || card.limitInCents < 0 ||
        !validDay(card.closingDay) || !validDay(card.dueDay) || card.closingDay === card.dueDay ||
        typeof card.isActive !== 'boolean' || typeof card.createdAt !== 'string' || !Number.isFinite(Date.parse(card.createdAt)) ||
        typeof card.updatedAt !== 'string' || !Number.isFinite(Date.parse(card.updatedAt))) {
      throw new Error('Informe nome, limite e dias de fechamento e vencimento válidos e distintos.');
    }
    if (card.controlMode !== undefined && card.controlMode !== 'invoice' && card.controlMode !== 'purchase') throw new Error('Modalidade de cartão inválida.');
    const reported = card.reportedUsage as CreditCard['reportedUsage'];
    if (reported !== undefined && (!reported || typeof reported !== 'object' || Array.isArray(reported) ||
      !Number.isSafeInteger(reported.amountInCents) || reported.amountInCents < 0 || typeof reported.date !== 'string' || !parseIsoDate(reported.date))) throw new Error('Limite utilizado informado inválido.');
    const plans = card.plannedPayments;
    const plannedPayments: NonNullable<CreditCard['plannedPayments']> = [];
    if (plans !== undefined) {
      if (!Array.isArray(plans)) throw new Error('Contas previstas inválidas.');
      const dates = new Set<string>();
      for (const item of plans) {
        if (!item || typeof item !== 'object' || typeof item.dueDate !== 'string' || !parseIsoDate(item.dueDate)
          || dates.has(item.dueDate) || (item.accountId !== undefined && (typeof item.accountId !== 'string' || !item.accountId.trim()))
          || (item.plannedPaymentDate !== undefined && (typeof item.plannedPaymentDate !== 'string' || !parseIsoDate(item.plannedPaymentDate) || item.plannedPaymentDate <= item.dueDate))
          || (!item.accountId && !item.plannedPaymentDate)) throw new Error('Conta ou data prevista de fatura inválida.');
        dates.add(item.dueDate);
        plannedPayments.push({ dueDate: item.dueDate, ...(item.accountId ? { accountId: item.accountId } : {}), ...(item.plannedPaymentDate ? { plannedPaymentDate: item.plannedPaymentDate } : {}) });
      }
    }
    ids.add(card.id);
    return { id: card.id, name: card.name, limitInCents: card.limitInCents,
      closingDay: card.closingDay as number, dueDay: card.dueDay as number,
      isActive: card.isActive, createdAt: card.createdAt, updatedAt: card.updatedAt,
      ...(card.controlMode !== undefined ? { controlMode: card.controlMode as CardControlMode } : {}),
      ...(plannedPayments.length ? { plannedPayments } : {}),
      ...(reported !== undefined ? { reportedUsage: { amountInCents: reported.amountInCents, date: reported.date } } : {}) };
  });
}

export function planCreditCardSave(cards: CreditCard[], draft: CreditCard): CreditCard[] {
  const existing = cards.find(card => card.id === draft.id);
  const [validated] = validateCreditCards([{ ...draft, plannedPayments: existing?.plannedPayments, createdAt: existing?.createdAt ?? draft.createdAt }]);
  if (!validated) throw new Error('Cartão inválido.');
  return existing ? cards.map(card => card.id === draft.id ? validated : card) : [...cards, validated];
}

export function cardControlMode(card: CreditCard): CardControlMode { return card.controlMode ?? 'purchase'; }

/** Competência pelo mês do vencimento, inclusive fechamento no mês anterior. */
export function invoiceDatesForMonth(card: Pick<CreditCard, 'closingDay' | 'dueDay'>, month: string) {
  const date = parseIsoDate(`${month}-01`);
  if (!date || !validDay(card.closingDay) || !validDay(card.dueDay) || card.closingDay === card.dueDay) throw new Error('Informe um mês de vencimento válido.');
  const year = date.getFullYear(), m = date.getMonth();
  const dueDate = dateForMonth(year, m, card.dueDay);
  const closingDate = dateForMonth(year, m - (card.dueDay < card.closingDay ? 1 : 0), card.closingDay);
  if (!parseIsoDate(dueDate) || !parseIsoDate(closingDate)) throw new Error('Ciclo fora do intervalo suportado.');
  return { dueDate, closingDate };
}

function dateForMonth(year: number, month: number, day: number): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return toIsoDate(new Date(year, month, Math.min(day, lastDay)));
}

/** Compras no dia de fechamento entram no ciclo seguinte. Dias inexistentes usam o fim do mês. */
export function getCreditCardInvoiceDates(card: Pick<CreditCard, 'closingDay' | 'dueDay'>, purchaseDate: string,
  installmentOffset = 0): { closingDate: string; dueDate: string } {
  const date = parseIsoDate(purchaseDate);
  if (!date || !validDay(card.closingDay) || !validDay(card.dueDay) || card.closingDay === card.dueDay ||
      !Number.isInteger(installmentOffset) || installmentOffset < 0 || installmentOffset > 359) {
    throw new Error('Data ou ciclo de fatura inválido.');
  }
  const year = date.getFullYear();
  let month = date.getMonth();
  if (purchaseDate >= dateForMonth(year, month, card.closingDay)) month += 1;
  month += installmentOffset;
  const closingDate = dateForMonth(year, month, card.closingDay);
  // A competência é definida pelos dias nominais, não pela coincidência após ajuste.
  const dueDate = dateForMonth(year, month + (card.dueDay < card.closingDay ? 1 : 0), card.dueDay);
  if (!parseIsoDate(closingDate) || !parseIsoDate(dueDate)) throw new Error('Ciclo fora do intervalo de datas suportado.');
  return { closingDate, dueDate };
}
