import type { Category } from '../entities/Category';
import type { CreditCard } from '../entities/CreditCard';
import type { CreditCardPurchase, CreditCardAnticipation } from '../entities/CreditCardPurchase';
import { parseIsoDate, todayIsoDate } from '../../shared/utils/date';
import { cardControlMode, getCreditCardInvoiceDates, invoiceDatesForMonth } from './creditCardManagement';

export interface CardInvoiceItem {
  purchaseId: string;
  categoryId: string;
  description: string;
  installment: number;
  totalInstallments: number;
  amountInCents: number;
  originalDueDate?: string;
  anticipationDate?: string;
  discountInCents?: number;
}

export interface CardInvoice {
  cardId: string;
  closingDate: string;
  dueDate: string;
  totalInCents: number;
  estimatedAmount?: true;
  items: CardInvoiceItem[];
}

function nominalAmount(purchase: CreditCardPurchase, installment: number): number {
  return Math.floor(purchase.amountInCents / purchase.installments) +
    (installment <= purchase.amountInCents % purchase.installments ? 1 : 0);
}

/** Somente parcelas de ciclos posteriores ao ciclo aberto na data informada. */
export function eligibleCardInstallments(card: CreditCard, purchase: CreditCardPurchase, date: string) {
  if (purchase.consolidatedInvoice || !parseIsoDate(date) || date < purchase.purchaseDate) return [];
  const target = getCreditCardInvoiceDates(card, date);
  const moved = new Set((purchase.anticipations ?? []).flatMap(item => item.installments));
  return Array.from({ length: purchase.installments }, (_, index) => ({
    installment: index + 1, ...getCreditCardInvoiceDates(card, purchase.purchaseDate, index),
    amountInCents: nominalAmount(purchase, index + 1),
  })).filter(item => !moved.has(item.installment) && item.dueDate > target.dueDate);
}

function validateAnticipations(value: unknown, card: CreditCard, purchase: CreditCardPurchase): CreditCardAnticipation[] {
  if (!Array.isArray(value) || !value.length || value.length > purchase.installments) throw new Error('Antecipações inválidas.');
  const ids = new Set<string>();
  const previous: CreditCardAnticipation[] = [];
  const moved = new Set<number>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Antecipação inválida.');
    const { id, date, installments, discountInCents } = item as CreditCardAnticipation;
    if (typeof id !== 'string' || !id.trim() || ids.has(id) || typeof date !== 'string' || !parseIsoDate(date) ||
        date < purchase.purchaseDate || !Array.isArray(installments) || !installments.length || installments.length > purchase.installments ||
        !Number.isSafeInteger(discountInCents) || discountInCents < 0) throw new Error('Informe data, parcelas e desconto válidos.');
    const target = getCreditCardInvoiceDates(card, date);
    const selected = new Set<number>();
    let nominal = 0;
    for (const installment of installments) {
      if (!Number.isInteger(installment) || installment < 1 || installment > purchase.installments || moved.has(installment) ||
          getCreditCardInvoiceDates(card, purchase.purchaseDate, installment - 1).dueDate <= target.dueDate) throw new Error('Parcela indisponível para antecipação.');
      selected.add(installment);
      moved.add(installment);
      nominal += nominalAmount(purchase, installment);
    }
    if (discountInCents > nominal - installments.length) throw new Error('O desconto deve deixar pelo menos um centavo por parcela.');
    ids.add(id);
    previous.push({ id, date, installments: [...selected].sort((a, b) => a - b), discountInCents });
  }
  return previous;
}

export function validateCreditCardPurchases(value: unknown, cards: CreditCard[], categories: Category[]): CreditCardPurchase[] {
  if (!Array.isArray(value)) throw new Error('Compras de cartão inválidas.');
  const ids = new Set<string>();
  const cardMap = new Map(cards.map(card => [card.id, card]));
  const categoryMap = new Map(categories.map(category => [category.id, category]));
  let total = 0;
  let totalInstallments = 0;
  const validated = value.map((item: unknown): CreditCardPurchase => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Compra inválida.');
    const purchase = item as CreditCardPurchase;
    const card = cardMap.get(purchase.cardId);
    const category = categoryMap.get(purchase.categoryId);
    if (typeof purchase.id !== 'string' || !purchase.id.trim() || ids.has(purchase.id) || !card ||
        !category || category.type === 'income' || typeof purchase.description !== 'string' ||
        !purchase.description.trim() || purchase.description !== purchase.description.trim() || purchase.description.length > 120 ||
        !Number.isSafeInteger(purchase.amountInCents) || !Number.isInteger(purchase.installments) ||
        purchase.installments < 1 || purchase.installments > 360 || purchase.amountInCents < purchase.installments ||
        typeof purchase.purchaseDate !== 'string' || !parseIsoDate(purchase.purchaseDate) ||
        typeof purchase.createdAt !== 'string' || !Number.isFinite(Date.parse(purchase.createdAt)) ||
        typeof purchase.updatedAt !== 'string' || !Number.isFinite(Date.parse(purchase.updatedAt))) {
      throw new Error('Informe cartão, categoria, descrição, data, valor e número de parcelas válidos.');
    }
    const consolidated = purchase.consolidatedInvoice;
    if (consolidated !== undefined) {
      if (!consolidated || typeof consolidated !== 'object' || Array.isArray(consolidated) || purchase.installments !== 1 || purchase.anticipations !== undefined ||
          (consolidated.estimatedAmount !== undefined && consolidated.estimatedAmount !== true) || typeof consolidated.closingDate !== 'string' || typeof consolidated.dueDate !== 'string' || !parseIsoDate(consolidated.closingDate) || !parseIsoDate(consolidated.dueDate) || consolidated.closingDate > consolidated.dueDate || purchase.purchaseDate > consolidated.closingDate ||
          consolidated.closingDate.slice(0, 7) !== consolidated.dueDate.slice(0, 7) && consolidated.closingDate.slice(0, 7) !== previousMonth(consolidated.dueDate)) {
        throw new Error('Fatura consolidada inválida.');
      }
    } else {
      getCreditCardInvoiceDates(card, purchase.purchaseDate);
      getCreditCardInvoiceDates(card, purchase.purchaseDate, purchase.installments - 1);
    }
    totalInstallments += purchase.installments;
    if (totalInstallments > 100_000) throw new Error('Quantidade total de parcelas acima do limite suportado.');
    total += purchase.amountInCents;
    if (!Number.isSafeInteger(total)) throw new Error('Total de compras fora do intervalo suportado.');
    ids.add(purchase.id);
    return { id: purchase.id, cardId: purchase.cardId, categoryId: purchase.categoryId,
      description: purchase.description, amountInCents: purchase.amountInCents, purchaseDate: purchase.purchaseDate,
      installments: purchase.installments, createdAt: purchase.createdAt, updatedAt: purchase.updatedAt,
      ...(consolidated !== undefined ? { consolidatedInvoice: { closingDate: consolidated.closingDate, dueDate: consolidated.dueDate, ...(consolidated.estimatedAmount ? { estimatedAmount: true as const } : {}) } } : {}),
      ...(purchase.anticipations !== undefined ? { anticipations: validateAnticipations(purchase.anticipations, card, purchase) } : {}) };
  });
  ensureExclusiveInvoiceMonths(cards, validated);
  return validated;
}

function previousMonth(dueDate: string) {
  const date = parseIsoDate(dueDate)!;
  date.setDate(1); date.setMonth(date.getMonth() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Uma fatura informada substitui o detalhamento, nunca se soma a ele. Reserva também os ciclos originais de parcelas antecipadas. */
function ensureExclusiveInvoiceMonths(cards: CreditCard[], purchases: CreditCardPurchase[]) {
  const key = (cardId: string, date: string) => JSON.stringify([cardId, date.slice(0, 7)]);
  const consolidated = new Set<string>();
  const consolidatedCards = new Set<string>();
  for (const p of purchases) if (p.consolidatedInvoice) {
    const k = key(p.cardId, p.consolidatedInvoice.dueDate);
    if (consolidated.has(k)) throw new Error('Já existe uma fatura informada para este mês. Edite a existente.');
    consolidated.add(k);
    consolidatedCards.add(p.cardId);
  }
  if (!consolidated.size) return;
  const byId = new Map(cards.map(c => [c.id, c]));
  for (const p of purchases) if (!p.consolidatedInvoice && consolidatedCards.has(p.cardId)) {
    const card = byId.get(p.cardId)!;
    const dates = Array.from({length: p.installments}, (_, i) => getCreditCardInvoiceDates(card, p.purchaseDate, i).dueDate);
    dates.push(...(p.anticipations ?? []).map(a => getCreditCardInvoiceDates(card, a.date).dueDate));
    if (dates.some(date => consolidated.has(key(p.cardId, date)))) throw new Error('Este mês já possui compras ou parcelas vinculadas. Não some o total da fatura às compras.');
  }
}

/** Registro consolidado reutiliza a infraestrutura de faturas e pagamentos, mas não é uma compra categorizada. */
export function createConsolidatedInvoice(card: CreditCard, month: string, amountInCents: number, id: string, now: string, today: string, existing?: CreditCardPurchase, estimated = !!existing?.consolidatedInvoice?.estimatedAmount): CreditCardPurchase {
  if (!parseIsoDate(today) || !Number.isSafeInteger(amountInCents) || amountInCents <= 0) throw new Error('Informe um valor de fatura positivo e válido.');
  const dates = invoiceDatesForMonth(card, month);
  if (existing && (!existing.consolidatedInvoice || existing.cardId !== card.id || existing.consolidatedInvoice.dueDate.slice(0,7) !== month)) throw new Error('Edite a fatura no mês original.');
  const originalDates = existing?.consolidatedInvoice ?? dates;
  return { id: existing?.id ?? id, cardId: card.id, categoryId: existing?.categoryId ?? 'category-other', description: existing?.description ?? `Fatura ${month}`,
    amountInCents, purchaseDate: existing?.purchaseDate ?? (today < dates.closingDate ? today : dates.closingDate), installments: 1,
    consolidatedInvoice: { closingDate: originalDates.closingDate, dueDate: originalDates.dueDate, ...(estimated ? { estimatedAmount: true as const } : {}) }, createdAt: existing?.createdAt ?? now, updatedAt: now };
}

export type CreditCardPurchaseOperation = { type: 'save'; draft: CreditCardPurchase } | { type: 'delete'; id: string }
  | { type: 'anticipate'; id: string; anticipation: CreditCardAnticipation }
  | { type: 'reverse-anticipation'; id: string; anticipationId: string }
  | { type: 'consolidate'; id: string };

export function planCreditCardPurchase(purchases: CreditCardPurchase[], cards: CreditCard[], categories: Category[],
  operation: CreditCardPurchaseOperation, today = todayIsoDate()): CreditCardPurchase[] {
  if (operation.type === 'consolidate') {
    const existing = purchases.find(p => p.id === operation.id);
    const card = cards.find(c => c.id === existing?.cardId);
    if (!existing || !card || existing.consolidatedInvoice || existing.installments !== 1 || existing.anticipations?.length) throw new Error('Somente um registro único, sem parcelamento ou antecipação, pode ser convertido.');
    if (cardControlMode(card) !== 'invoice') throw new Error('Configure o cartão para controle por fatura antes de converter.');
    const dates = getCreditCardInvoiceDates(card, existing.purchaseDate);
    const invoice = calculateCardInvoices(cards, purchases).find(i => i.cardId === card.id && i.dueDate === dates.dueDate);
    if (invoice?.items.length !== 1 || invoice.items[0]?.purchaseId !== existing.id) throw new Error('A fatura possui outros itens. Preserve o detalhamento existente.');
    return validateCreditCardPurchases(purchases.map(p => p.id === existing.id ? {...p, consolidatedInvoice: dates} : p), cards, categories);
  }
  if (operation.type === 'anticipate' || operation.type === 'reverse-anticipation') {
    const purchase = purchases.find(item => item.id === operation.id);
    if (!purchase || purchase.consolidatedInvoice) throw new Error('Compra não encontrada ou fatura sem parcelas individuais.');
    const card = cards.find(item => item.id === purchase.cardId);
    if (!card) throw new Error('Cartão não encontrado.');
    const previous = purchase.anticipations ?? [];
    let anticipations: CreditCardAnticipation[];
    if (operation.type === 'anticipate') {
      if (!card.isActive || operation.anticipation.date > today) throw new Error('Escolha um cartão ativo e uma data não futura.');
      anticipations = [...previous, operation.anticipation];
    } else {
      if (!previous.some(item => item.id === operation.anticipationId)) throw new Error('Antecipação não encontrada.');
      anticipations = previous.filter(item => item.id !== operation.anticipationId);
    }
    const { anticipations: _previous, ...rest } = purchase;
    const candidate = { ...rest, ...(anticipations.length ? { anticipations } : {}), updatedAt: new Date().toISOString() };
    return validateCreditCardPurchases(purchases.map(item => item.id === purchase.id ? candidate : item), cards, categories);
  }
  if (operation.type === 'delete') {
    const existing = purchases.find(item => item.id === operation.id);
    if (!existing) throw new Error('Compra não encontrada.');
    if (existing.anticipations?.length) throw new Error('Corrija as antecipações antes de excluir a compra.');
    return purchases.filter(item => item.id !== operation.id);
  }
  const draft = operation.draft;
  const existing = purchases.find(item => item.id === draft.id);
  if (existing?.anticipations?.length || draft.anticipations !== undefined) throw new Error('Corrija as antecipações antes de editar a compra.');
  const card = cards.find(item => item.id === draft.cardId);
  const category = categories.find(item => item.id === draft.categoryId);
  if (!card || (!card.isActive && existing?.cardId !== card.id) ||
      !category || (!category.isActive && existing?.categoryId !== category.id)) {
    throw new Error('Escolha um cartão e uma categoria ativos para novas compras.');
  }
  if (!existing && cardControlMode(card) !== (draft.consolidatedInvoice ? 'invoice' : 'purchase')) throw new Error('Use a modalidade configurada no cartão.');
  if (existing && (existing.consolidatedInvoice?.dueDate !== draft.consolidatedInvoice?.dueDate || existing.consolidatedInvoice?.closingDate !== draft.consolidatedInvoice?.closingDate || Boolean(existing.consolidatedInvoice) !== Boolean(draft.consolidatedInvoice))) throw new Error('Use a conversão explícita. As datas de uma fatura consolidada não podem mudar.');
  if (existing?.consolidatedInvoice && (draft.cardId !== existing.cardId || draft.purchaseDate !== existing.purchaseDate || draft.categoryId !== existing.categoryId || draft.description !== existing.description)) throw new Error('Edite somente o valor da fatura no mês original.');
  if (!existing && draft.consolidatedInvoice) {
    if (typeof draft.consolidatedInvoice.dueDate !== 'string') throw new Error('Informe um vencimento válido.');
    const dates = invoiceDatesForMonth(card, draft.consolidatedInvoice.dueDate.slice(0,7));
    if (draft.consolidatedInvoice.closingDate !== dates.closingDate || draft.consolidatedInvoice.dueDate !== dates.dueDate || draft.categoryId !== 'category-other') throw new Error('Use o ciclo do cartão e informe somente o total da fatura.');
  }
  const candidate = { ...draft, createdAt: existing?.createdAt ?? draft.createdAt };
  return validateCreditCardPurchases(existing ? purchases.map(item => item.id === draft.id ? candidate : item)
    : [...purchases, candidate], cards, categories);
}

/** Faturas derivadas; antecipações movem parcelas, sem criar uma segunda compra. */
export function calculateCardInvoices(cards: CreditCard[], purchases: CreditCardPurchase[], asOf?: string): CardInvoice[] {
  const cardMap = new Map(cards.map(card => [card.id, card]));
  const invoices = new Map<string, CardInvoice>();
  for (const purchase of purchases) {
    const card = cardMap.get(purchase.cardId);
    if (!card) throw new Error('Cartão da compra não encontrado.');
    const movements = new Map<number, { date: string; discount: number; dates: ReturnType<typeof getCreditCardInvoiceDates> }>();
    for (const event of purchase.anticipations ?? []) {
      if (asOf !== undefined && event.date > asOf) continue;
      const dates = getCreditCardInvoiceDates(card, event.date);
      const baseDiscount = Math.floor(event.discountInCents / event.installments.length);
      const remainder = event.discountInCents % event.installments.length;
      event.installments.forEach((installment, index) => movements.set(installment, {
        date: event.date, discount: baseDiscount + (index < remainder ? 1 : 0), dates,
      }));
    }
    for (let index = 0; index < purchase.installments; index += 1) {
      const originalDates = purchase.consolidatedInvoice ?? getCreditCardInvoiceDates(card, purchase.purchaseDate, index);
      const movement = movements.get(index + 1);
      const dates = movement?.dates ?? originalDates;
      const key = JSON.stringify([card.id, dates.dueDate]);
      let invoice = invoices.get(key);
      if (!invoice) {
        invoice = { cardId: card.id, ...dates, totalInCents: 0, items: [] };
        invoices.set(key, invoice);
      }
      const amountInCents = nominalAmount(purchase, index + 1) - (movement?.discount ?? 0);
      invoice.items.push({ purchaseId: purchase.id, categoryId: purchase.categoryId,
        description: purchase.description, installment: index + 1, totalInstallments: purchase.installments, amountInCents,
        ...(movement ? { originalDueDate: originalDates.dueDate, anticipationDate: movement.date, discountInCents: movement.discount } : {}) });
      invoice.totalInCents += amountInCents;
    }
  }
  return [...invoices.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.cardId.localeCompare(b.cardId));
}

export function calculateCardLimit(card: CreditCard, purchases: CreditCardPurchase[]) {
  const usedInCents = calculateCardInvoices([card], purchases.filter(item => item.cardId === card.id)).reduce((sum, item) => sum + item.totalInCents, 0);
  return { usedInCents, availableInCents: Math.max(0, card.limitInCents - usedInCents),
    exceededInCents: Math.max(0, usedInCents - card.limitInCents) };
}
