import type { McmvRules } from '../../domain/services/mcmvRules';
import { mcmvRulesStatus } from '../../domain/services/mcmvRules';
import type { MortgageSchedule } from '../../domain/services/mcmvMortgage';
import { getHousingIncomeMatch, type HousingDraft } from './housingSimulationForm';
import { barMagnitude } from './chartScale';

export type HousingStep = 1 | 2 | 3;

/** Visual progress reflects navigation only, never credit eligibility. */
export function housingStepPresentation(step: HousingStep) {
  const names = ['Perfil financeiro', 'Imóvel e financiamento', 'Resultado'] as const;
  return { label: `Etapa ${step} de 3 · ${names[step - 1]}`, segments: [1, 2, 3].map(index => index <= step) };
}

/** Early validation only. The full scenario still goes through the existing mortgage service. */
export function housingProfileError(rules: McmvRules | undefined, draft: HousingDraft, date: string, capacityOutdated: boolean): string | null {
  if (!rules || mcmvRulesStatus(rules, date) !== 'current') return 'Parâmetros indisponíveis ou fora da janela de revisão. Atualize para calcular.';
  if (capacityOutdated) return 'Atualize a capacidade calculada pelo orçamento ou informe um valor manual.';
  const match = getHousingIncomeMatch(rules, draft.grossIncomeInCents, date);
  if (!match || match.status === 'incomeUnavailable') return 'Informe a renda familiar bruta mensal.';
  if (match.status === 'aboveLimit') return 'Renda acima do limite de enquadramento.';
  if (match.status !== 'matched') return 'Parâmetros indisponíveis para esta data.';
  if (draft.sustainableCapacityKnown && (!Number.isSafeInteger(draft.sustainablePaymentInCents) || draft.sustainablePaymentInCents < 0 || draft.sustainablePaymentInCents > 100_000_000_000)) return 'Informe um valor mensal disponível válido.';
  return null;
}

type PaymentSummary = Pick<MortgageSchedule, 'firstPaymentInCents' | 'lastPaymentInCents' | 'peakPaymentInCents'>;

/** A single scale for both systems and the limit; never recomputes installments. */
export function housingPaymentBars(sac: PaymentSummary, price: PaymentSummary, cap: number) {
  const rows = [
    { label: 'SAC · primeira', amount: sac.firstPaymentInCents, kind: 'sac' as const },
    { label: 'SAC · última', amount: sac.lastPaymentInCents, kind: 'sac' as const },
    { label: 'Price · primeira', amount: price.firstPaymentInCents, kind: 'price' as const },
    { label: 'Price · última', amount: price.lastPaymentInCents, kind: 'price' as const },
    { label: 'Limite mensal considerado', amount: cap, kind: 'cap' as const },
  ];
  const max = Math.max(0, sac.peakPaymentInCents, price.peakPaymentInCents, ...rows.map(row => row.amount));
  return rows.map(row => ({ ...row, ratio: barMagnitude(row.amount, max) }));
}

/** Copy distinguishes unknown capacity from a user-confirmed zero or positive amount. */
export function housingCapacityMessage(known: boolean, amountInCents: number): string {
  if (!known) return 'Sem capacidade mensal informada, será usado apenas o percentual de referência sobre a renda bruta. Não equivale à capacidade real de pagamento.';
  if (amountInCents === 0) return 'Capacidade mensal informada: zero. O limite mensal considerado será zero.';
  return 'O limite mensal considerado será o menor entre a capacidade informada e o percentual de referência sobre a renda bruta. Não representa aprovação de crédito.';
}

/** Present the existing limit range without implying a bank-approved quota. */
export function housingQuotaReference(range: { minBps: number; maxBps: number } | null): string | null {
  if (!range) return null;
  const percent = (bps: number) => `${(bps / 100).toFixed(2).replace('.', ',')}%`;
  return range.minBps === range.maxBps
    ? `Cota máxima de referência: ${percent(range.maxBps)}.`
    : `Cota máxima de referência: de ${percent(range.minBps)} a ${percent(range.maxBps)}, conforme condições do imóvel.`;
}
