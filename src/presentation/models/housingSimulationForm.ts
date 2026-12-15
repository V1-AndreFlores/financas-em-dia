import { classifyMcmvIncome, mcmvRulesStatus, type McmvRules } from '../../domain/services/mcmvRules';
import type { HousingCapacityEstimate } from '../../domain/services/housingCapacity';
import { simulateMcmvMortgage, type McmvMortgageInput, type MortgageSchedule } from '../../domain/services/mcmvMortgage';

export type HousingDraft = Omit<McmvMortgageInput, 'referenceDate' | 'termMonths' | 'system' | 'municipalLimitInCents' | 'sustainablePaymentInCents'> & {
  termText: string;
  municipalLimitInCents: number;
  sustainablePaymentInCents: number;
  sustainableCapacityKnown: boolean;
};

export function createHousingDraft(maxTermMonths: number): HousingDraft {
  return {
    grossIncomeInCents: 0, region: null, fgtsStatus: 'unknown', propertyKind: 'unknown',
    propertyValueInCents: 0, cashDownPaymentInCents: 0, fgtsInCents: 0, subsidyInCents: 0,
    municipalLimitInCents: 0, termText: String(maxTermMonths), monthlyChargesInCents: 0,
    acquisitionCostsInCents: 0, sustainablePaymentInCents: 0, sustainableCapacityKnown: false,
  };
}

/** Explicit transfer of reviewed values, never writes back to the financial records. */
export function applyHousingCapacity(draft: HousingDraft, estimate: HousingCapacityEstimate): HousingDraft {
  return { ...draft, grossIncomeInCents: estimate.grossIncomeInCents, sustainableCapacityKnown: true,
    sustainablePaymentInCents: estimate.sustainablePaymentInCents, municipalLimitInCents: 0 };
}

/** Dropping imported capacity also drops its value unless a new manual amount is explicit. */
export function updateHousingDraft(draft: HousingDraft, changes: Partial<HousingDraft>, imported: boolean): HousingDraft {
  const incomeChanged = changes.grossIncomeInCents !== undefined;
  const manualToggle = changes.sustainableCapacityKnown !== undefined;
  const clear = (imported && (incomeChanged || manualToggle)) || changes.sustainableCapacityKnown === false;
  return { ...draft, ...(clear ? { sustainableCapacityKnown: false, sustainablePaymentInCents: 0 } : {}), ...changes };
}

export function getHousingIncomeMatch(rules: McmvRules, grossIncomeInCents: number, referenceDate: string) {
  if (!Number.isSafeInteger(grossIncomeInCents) || grossIncomeInCents < 0) return null;
  return classifyMcmvIncome(rules, grossIncomeInCents, referenceDate);
}

/** Both systems use exactly the same user-confirmed inputs and public rule revision. */
export function calculateHousingComparison(rules: McmvRules, draft: HousingDraft, referenceDate: string) {
  if (!/^\d{1,3}$/.test(draft.termText.trim())) throw new Error('Informe o prazo em meses inteiros.');
  const termMonths = Number(draft.termText);
  if (termMonths < 1 || termMonths > rules.maxTermMonths) throw new Error(`Informe um prazo entre 1 e ${rules.maxTermMonths} meses.`);
  if (draft.grossIncomeInCents <= 0) throw new Error('Informe a renda familiar bruta mensal.');
  if (draft.propertyValueInCents <= 0) throw new Error('Informe o valor do imóvel.');
  const { termText: _termText, sustainableCapacityKnown, municipalLimitInCents, sustainablePaymentInCents, ...amounts } = draft;
  const input: McmvMortgageInput = {
    ...amounts, referenceDate, termMonths, system: 'sac',
    municipalLimitInCents: municipalLimitInCents === 0 ? null : municipalLimitInCents,
    sustainablePaymentInCents: sustainableCapacityKnown ? sustainablePaymentInCents : null,
  };
  const sac = simulateMcmvMortgage(rules, input);
  const price = simulateMcmvMortgage(rules, { ...input, system: 'price' });
  return { input, sac, price };
}

export type HousingCalculation = { comparison: ReturnType<typeof calculateHousingComparison>; revision: number; date: string };

/** Do not display results computed using another revision or date. */
export function visibleHousingComparison(calculation: HousingCalculation | null, rules: McmvRules | undefined, referenceDate: string) {
  if (!rules || !calculation || calculation.revision !== rules.revision || calculation.date !== referenceDate || mcmvRulesStatus(rules, referenceDate) !== 'current') return null;
  return calculation.comparison;
}

export const HOUSING_SCHEDULE_PAGE_SIZE = 6;
export function housingSchedulePage(schedule: MortgageSchedule, requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(schedule.installments.length / HOUSING_SCHEDULE_PAGE_SIZE));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pageCount - 1, Math.max(0, requestedPage)) : 0;
  return { page, pageCount, rows: schedule.installments.slice(page * HOUSING_SCHEDULE_PAGE_SIZE, (page + 1) * HOUSING_SCHEDULE_PAGE_SIZE) };
}
