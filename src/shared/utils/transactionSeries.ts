import type {
  FinancialTransaction,
  RecurrenceFrequency,
  TransactionStatus,
  TransactionType,
} from '../../domain/entities/Transaction';
import { createId } from './createId';
import { addDaysToIso, addMonthsToIso, addYearsToIso, parseIsoDate, toIsoDate } from './date';

interface BaseTransactionInput {
  type: TransactionType;
  description: string;
  amountInCents: number;
  date: string;
  categoryId: string;
  accountId: string;
  status: TransactionStatus;
  notes?: string;
  estimatedAmount?: true;
}

const OPEN_ENDED_BATCH_SIZE = 12;
const MAX_GENERATED_PER_SYNC = 600;

function createBaseTransaction(
  input: BaseTransactionInput,
  date: string,
  now: string,
): FinancialTransaction {
  return {
    id: createId('transaction'),
    type: input.type,
    description: input.description,
    amountInCents: input.amountInCents,
    date,
    categoryId: input.categoryId,
    accountId: input.accountId,
    status: input.status,
    ...(input.estimatedAmount && input.status === 'pending' ? { estimatedAmount: true as const } : {}),
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
  };
}

export function addRecurrenceDate(
  startDate: string,
  occurrenceOffset: number,
  frequency: RecurrenceFrequency,
): string {
  switch (frequency) {
    case 'weekly':
      return addDaysToIso(startDate, occurrenceOffset * 7);
    case 'biweekly':
      return addDaysToIso(startDate, occurrenceOffset * 14);
    case 'yearly':
      return addYearsToIso(startDate, occurrenceOffset);
    case 'monthly':
    default:
      return addMonthsToIso(startDate, occurrenceOffset);
  }
}

export function createSingleTransaction(
  input: BaseTransactionInput,
): FinancialTransaction {
  const now = new Date().toISOString();

  return {
    ...createBaseTransaction(input, input.date, now),
    entryMode: 'single',
  };
}

/** Explicit month-end rule; dates are calendar days, not business days. */
export function monthEndOccurrence(date: string, offset = 0): string {
  const start = parseIsoDate(date);
  if (!start || !Number.isSafeInteger(offset)) throw new Error('Informe uma data válida.');
  return toIsoDate(new Date(start.getFullYear(), start.getMonth() + offset + 1, 0));
}

function monthEndAnchor(input: BaseTransactionInput) {
  let offset = 0;
  while (!monthEndOccurrence(input.date, offset).endsWith('-31')) offset++;
  return { type: input.type, description: input.description, amountInCents: input.amountInCents,
    accountId: input.accountId, categoryId: input.categoryId, notes: input.notes,
    ...(input.estimatedAmount ? { estimatedAmount: true as const } : {}),
    date: monthEndOccurrence(input.date, offset), anchorOccurrence: offset + 1 };
}

function validateMonthEnd(input: BaseTransactionInput, frequency: RecurrenceFrequency, monthEnd: boolean) {
  if (monthEnd && (frequency !== 'monthly' || input.date !== monthEndOccurrence(input.date))) {
    throw new Error('Informe o último dia do mês como data inicial.');
  }
}

export function createRecurringTransactions(
  input: BaseTransactionInput,
  frequency: RecurrenceFrequency,
  occurrenceCount: number,
  monthEnd = false,
): FinancialTransaction[] {
  validateMonthEnd(input, frequency, monthEnd);
  const safeCount = Math.min(60, Math.max(2, occurrenceCount));
  const now = new Date().toISOString();
  const groupId = createId('recurring');

  return Array.from({ length: safeCount }, (_, index) => ({
    ...createBaseTransaction(
      { ...input, status: index === 0 ? input.status : 'pending' },
      monthEnd ? monthEndOccurrence(input.date, index) : addRecurrenceDate(input.date, index, frequency),
      now,
    ),
    entryMode: 'recurring' as const,
    recurring: {
      groupId,
      current: index + 1,
      total: safeCount,
      frequency,
      isOpenEnded: false,
      seriesStartDate: input.date,
    },
  }));
}

export function createOpenEndedRecurringTransactions(
  input: BaseTransactionInput,
  frequency: RecurrenceFrequency,
  monthEnd = false,
): FinancialTransaction[] {
  validateMonthEnd(input, frequency, monthEnd);
  const template = monthEnd ? monthEndAnchor(input) : {
    type: input.type, description: input.description, amountInCents: input.amountInCents,
    accountId: input.accountId, categoryId: input.categoryId, notes: input.notes,
    ...(input.estimatedAmount ? { estimatedAmount: true as const } : {}),
    date: input.date, anchorOccurrence: 1,
  };
  const now = new Date().toISOString();
  const groupId = createId('recurring');

  return Array.from({ length: OPEN_ENDED_BATCH_SIZE }, (_, index) => ({
    ...createBaseTransaction(
      { ...input, status: index === 0 ? input.status : 'pending' },
      monthEnd ? monthEndOccurrence(input.date, index) : addRecurrenceDate(input.date, index, frequency),
      now,
    ),
    entryMode: 'recurring' as const,
    recurring: {
      groupId,
      current: index + 1,
      total: null,
      frequency,
      isOpenEnded: true,
      seriesStartDate: input.date,
      template: { ...template },
    },
  }));
}

function generationDate(transaction: FinancialTransaction): string {
  const recurring = transaction.recurring;
  const template = recurring?.template;
  return recurring && template
    ? addRecurrenceDate(template.date, recurring.current - template.anchorOccurrence, recurring.frequency)
    : transaction.originalDueDate ?? transaction.date;
}

export function extendOpenEndedRecurringTransactions(
  transactions: FinancialTransaction[],
  targetDate: string,
  mode: 'persist' | 'projection' = 'persist',
): FinancialTransaction[] {
  const groups = new Map<string, FinancialTransaction[]>();

  transactions.forEach((transaction) => {
    if (!transaction.recurring?.isOpenEnded || transaction.recurring.total !== null) {
      return;
    }

    const group = groups.get(transaction.recurring.groupId) ?? [];
    group.push(transaction);
    groups.set(transaction.recurring.groupId, group);
  });

  const generated: FinancialTransaction[] = [];
  const now = mode === 'persist' ? new Date().toISOString() : '';

  groups.forEach((group) => {
    const ordered = [...group].sort((a, b) => {
      const byOccurrence =
        (a.recurring?.current ?? 0) - (b.recurring?.current ?? 0);
      return byOccurrence !== 0 ? byOccurrence : a.date.localeCompare(b.date);
    });
    let latest: FinancialTransaction | undefined = ordered.at(-1);

    if (!latest?.recurring || generationDate(latest) >= targetDate) {
      return;
    }

    const excludedOccurrences = new Set(
      ordered.flatMap((item) => item.recurring?.excludedOccurrences ?? []),
    );
    // Legados sem modelo: preservar a âncora original se a data da última
    // ocorrência ainda corresponde à sequência. Não reescrever datas existentes.
    const recurring = latest.recurring;
    const originalDate = recurring.seriesStartDate;
    const originalMatches = parseIsoDate(originalDate) &&
      addRecurrenceDate(originalDate, recurring.current - 1, recurring.frequency) === (latest.originalDueDate ?? latest.date);
    const template = recurring.template ?? {
      type: latest.type, description: latest.description, amountInCents: latest.amountInCents,
      accountId: latest.accountId, categoryId: latest.categoryId, notes: latest.notes,
      date: originalMatches ? originalDate : latest.originalDueDate ?? latest.date,
      ...(latest.estimatedAmount ? { estimatedAmount: true as const } : {}),
      anchorOccurrence: originalMatches ? 1 : recurring.current,
    };
    let generatedForGroup = 0;

    while (
      latest &&
      generationDate(latest) < targetDate &&
      generatedForGroup < MAX_GENERATED_PER_SYNC
    ) {
      const batchStart: FinancialTransaction = latest;

      for (
        let offset = 1;
        offset <= OPEN_ENDED_BATCH_SIZE && generatedForGroup < MAX_GENERATED_PER_SYNC;
        offset += 1
      ) {
        const current = (batchStart.recurring?.current ?? 0) + offset;
        const date = addRecurrenceDate(template.date, current - template.anchorOccurrence, recurring.frequency);
        if (!parseIsoDate(date)) return;
        if (mode === 'projection' && date > targetDate) return;

        if (excludedOccurrences.has(current)) {
          latest = {
            ...batchStart,
            date,
            recurring: {
              ...batchStart.recurring!,
              current,
              template: { ...template },
            },
          };
          continue;
        }

        const { originalDueDate: _original, plannedPaymentDate: _planned, estimatedAmount: _estimate, ...base } = batchStart;
        const next: FinancialTransaction = {
          ...base,
          ...(template.estimatedAmount ? { estimatedAmount: true as const } : {}),
          type: template.type, description: template.description,
          amountInCents: template.amountInCents, categoryId: template.categoryId,
          accountId: template.accountId, notes: template.notes,
          id: mode === 'projection' ? `projected-recurrence:${JSON.stringify([recurring.groupId, current])}` : createId('transaction'),
          date,
          status: 'pending',
          createdAt: mode === 'projection' ? `${date}T00:00:00.000Z` : now,
          updatedAt: mode === 'projection' ? `${date}T00:00:00.000Z` : now,
          recurring: {
            ...batchStart.recurring!,
            current,
            total: null,
            isOpenEnded: true,
            template: { ...template },
            excludedOccurrences:
              excludedOccurrences.size > 0
                ? [...excludedOccurrences].sort((a, b) => a - b)
                : undefined,
          },
        };

        generated.push(next);
        latest = next;
        generatedForGroup += 1;
      }
    }
  });

  return generated;
}

/** Consulta determinística, limitada ao horizonte e sem criar registros editáveis. */
export function projectOpenEndedRecurringTransactions(transactions: FinancialTransaction[], horizonEnd: string) {
  if (!parseIsoDate(horizonEnd)) throw new Error('Horizonte de recorrências inválido.');
  const generated = extendOpenEndedRecurringTransactions(transactions, horizonEnd, 'projection');
  const counts = new Map<string, number>();
  for (const item of generated) {
    const id = item.recurring!.groupId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return { generated, limitReached: [...counts.values()].some(count => count >= MAX_GENERATED_PER_SYNC) };
}

export function createInstallmentTransactions(
  input: BaseTransactionInput,
  totalInstallments: number,
  startingInstallment: number,
): FinancialTransaction[] {
  const safeTotal = Math.min(120, Math.max(2, totalInstallments));
  const safeStart = Math.min(safeTotal, Math.max(1, startingInstallment));
  const remaining = safeTotal - safeStart + 1;
  const now = new Date().toISOString();
  const groupId = createId('installment');

  return Array.from({ length: remaining }, (_, index) => {
    const current = safeStart + index;

    return {
      ...createBaseTransaction(
        { ...input, status: index === 0 ? input.status : 'pending' },
        addMonthsToIso(input.date, index),
        now,
      ),
      entryMode: 'installment' as const,
      installment: {
        groupId,
        current,
        total: safeTotal,
      },
    };
  });
}

export function getTransactionSeriesLabel(
  transaction: FinancialTransaction,
): string | null {
  if (transaction.installment) {
    return `Parcela ${transaction.installment.current}/${transaction.installment.total}`;
  }

  if (transaction.recurring) {
    return transaction.recurring.isOpenEnded || transaction.recurring.total === null
      ? `Recorrente ${transaction.recurring.current} · sem término`
      : `Recorrente ${transaction.recurring.current}/${transaction.recurring.total}`;
  }

  return null;
}
