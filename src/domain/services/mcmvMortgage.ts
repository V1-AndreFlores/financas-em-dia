import { classifyMcmvIncome, mcmvInterestRange, type McmvBandId, type McmvFgtsStatus, type McmvRegion, type McmvRules } from './mcmvRules';

export type MortgageSystem = 'sac' | 'price';
export type MortgagePropertyKind = 'new' | 'used' | 'unknown';
export type MortgageTerms = {
  principalInCents: number;
  annualNominalRateBps: number;
  termMonths: number;
  system: MortgageSystem;
  monthlyChargesInCents: number;
};
export type MortgageInstallment = {
  month: number;
  openingBalanceInCents: number;
  principalInCents: number;
  interestInCents: number;
  chargesInCents: number;
  paymentInCents: number;
  closingBalanceInCents: number;
};
export type MortgageSchedule = MortgageTerms & {
  installments: MortgageInstallment[];
  firstPaymentInCents: number;
  lastPaymentInCents: number;
  peakPaymentInCents: number;
  totalInterestInCents: number;
  totalChargesInCents: number;
  totalPaymentsInCents: number;
};
// Same bounds as the public rules. Products and totals remain safe integers.
const MAX_MONEY = 100_000_000_000;
const RATE_DENOMINATOR = 120_000;
function integer(value: number, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error('Valor habitacional inválido.');
  return value;
}
function money(value: number): number { return integer(value, 0, MAX_MONEY); }
function validateTerms(terms: MortgageTerms): void {
  money(terms.principalInCents);
  money(terms.monthlyChargesInCents);
  integer(terms.annualNominalRateBps, 0, 10_000);
  integer(terms.termMonths, 1, 600);
  if (terms.system !== 'sac' && terms.system !== 'price') throw new Error('Sistema de amortização inválido.');
}
function fractionFloor(amount: number, bps: number): number { return Math.floor(amount * bps / 10_000); }
function monthlyInterest(balance: number, bps: number): number {
  return Math.floor((balance * bps + RATE_DENOMINATOR / 2) / RATE_DENOMINATOR);
}
function regularPrice(principal: number, bps: number, months: number): number {
  if (bps === 0) return Math.ceil(principal / months);
  const rate = bps / RATE_DENOMINATOR;
  // Round upward to a cent, then adjust the final payment to the outstanding balance.
  const rounded = Math.ceil(principal * rate / -Math.expm1(-months * Math.log1p(rate)));
  // Monthly interest is rounded independently. If accumulated rounding would leave
  // a residual, one extra cent per regular payment covers the rounding error.
  let balance = principal;
  for (let month = 0; month < months && balance > 0; month++) {
    balance = Math.max(0, balance + monthlyInterest(balance, bps) - rounded);
  }
  return balance === 0 ? rounded : rounded + 1;
}
function peakPayment(terms: MortgageTerms): number {
  if (terms.principalInCents === 0) return 0;
  const payment = terms.system === 'sac'
    ? Math.ceil(terms.principalInCents / terms.termMonths) + monthlyInterest(terms.principalInCents, terms.annualNominalRateBps)
    : regularPrice(terms.principalInCents, terms.annualNominalRateBps, terms.termMonths);
  return Math.min(payment, terms.principalInCents + monthlyInterest(terms.principalInCents, terms.annualNominalRateBps)) + terms.monthlyChargesInCents;
}
/** Deterministic monthly model: nominal rate / 12, no TR, no daily accrual or automatic insurance. */
export function buildMortgageSchedule(terms: MortgageTerms): MortgageSchedule {
  validateTerms(terms);
  const { principalInCents, annualNominalRateBps, termMonths, system, monthlyChargesInCents } = terms;
  const installments: MortgageInstallment[] = [];
  let balance = principalInCents;
  const baseSac = Math.floor(principalInCents / termMonths);
  const remainder = principalInCents % termMonths;
  const price = regularPrice(principalInCents, annualNominalRateBps, termMonths);
  let totalInterestInCents = 0, totalChargesInCents = 0, totalPaymentsInCents = 0, peakPaymentInCents = 0;
  for (let month = 1; month <= termMonths && balance > 0; month++) {
    const interest = monthlyInterest(balance, annualNominalRateBps);
    const scheduledPrincipal = system === 'sac' ? baseSac + (month <= remainder ? 1 : 0) : Math.max(0, price - interest);
    const principal = month === termMonths ? balance : Math.min(balance, scheduledPrincipal);
    const payment = principal + interest + monthlyChargesInCents;
    installments.push({ month, openingBalanceInCents: balance, principalInCents: principal, interestInCents: interest, chargesInCents: monthlyChargesInCents, paymentInCents: payment, closingBalanceInCents: balance - principal });
    balance -= principal;
    totalInterestInCents += interest;
    totalChargesInCents += monthlyChargesInCents;
    totalPaymentsInCents += payment;
    peakPaymentInCents = Math.max(peakPaymentInCents, payment);
  }
  return { ...terms, installments, firstPaymentInCents: installments[0]?.paymentInCents ?? 0, lastPaymentInCents: installments[installments.length - 1]?.paymentInCents ?? 0, peakPaymentInCents, totalInterestInCents, totalChargesInCents, totalPaymentsInCents };
}
/** Maximum principal whose largest modeled installment fits the supplied cap. */
export function maxMortgagePrincipal(terms: Omit<MortgageTerms, 'principalInCents'>, paymentCapInCents: number, principalCeilingInCents: number): number {
  validateTerms({ ...terms, principalInCents: 0 });
  money(paymentCapInCents);
  money(principalCeilingInCents);
  let low = 0, high = principalCeilingInCents;
  while (low < high) {
    const middle = low + Math.ceil((high - low) / 2);
    if (peakPayment({ ...terms, principalInCents: middle }) <= paymentCapInCents) low = middle;
    else high = middle - 1;
  }
  return low;
}
export type McmvMortgageInput = {
  referenceDate: string;
  grossIncomeInCents: number;
  region: McmvRegion | null;
  fgtsStatus: McmvFgtsStatus;
  propertyKind: MortgagePropertyKind;
  propertyValueInCents: number;
  /** Excludes FGTS, subsidy and separate acquisition costs. */
  cashDownPaymentInCents: number;
  fgtsInCents: number;
  /** Explicit hypothetical amount, not an entitlement calculation. */
  subsidyInCents: number;
  /** Optional municipal ceiling confirmed by the user from an official source. */
  municipalLimitInCents: number | null;
  termMonths: number;
  system: MortgageSystem;
  monthlyChargesInCents: number;
  acquisitionCostsInCents: number;
  /** Net budget available for the new installment, after other expenses; null means unknown. */
  sustainablePaymentInCents: number | null;
};
export type MortgageLimitStatus = 'withinKnownLimit' | 'outsideKnownLimit' | 'confirmationRequired' | 'unavailable';
export type McmvMortgageResult =
  | { status: 'rulesUnavailable' | 'incomeUnavailable' | 'aboveLimit' }
  | {
    status: 'estimated'; rulesRevision: number; bandId: McmvBandId;
    rateRange: { minBps: number; maxBps: number };
    propertyLimitStatus: MortgageLimitStatus; propertyCeilingInCents: number;
    ltvStatus: MortgageLimitStatus; ltvRangeBps: { minBps: number; maxBps: number } | null;
    subsidyCeilingInCents: number;
    incomeReferenceInCents: number; paymentCapInCents: number; sustainableCapacityKnown: boolean;
    fitsPaymentCap: boolean; schedule: MortgageSchedule;
    maxPrincipalByPaymentInCents: number; maxPrincipalForPropertyInCents: number | null;
    extraFundingNeededInCents: number | null;
    cashRequiredUpfrontInCents: number; totalPersonalOutlayInCents: number;
  };
function propertyCheck(input: McmvMortgageInput, limit: McmvRules['bands'][number]['propertyLimit']): { status: MortgageLimitStatus; ceiling: number } {
  const confirmed = input.municipalLimitInCents;
  if (confirmed !== null) {
    if (limit.kind !== 'municipal' || confirmed < limit.minInCents || confirmed > limit.maxInCents) throw new Error('Limite municipal informado incompatível.');
    return { status: input.propertyValueInCents > confirmed ? 'outsideKnownLimit' : 'withinKnownLimit', ceiling: confirmed };
  }
  const status = input.propertyValueInCents > limit.maxInCents ? 'outsideKnownLimit' : input.propertyValueInCents > limit.minInCents ? 'confirmationRequired' : 'withinKnownLimit';
  return { status, ceiling: limit.minInCents };
}
function ltvRange(rules: McmvRules, input: McmvMortgageInput, bandId: McmvBandId): { minBps: number; maxBps: number } | null {
  if (bandId !== 4) return null;
  const ltv = rules.classMediaProgramLtv;
  const normal = input.system === 'price' ? ltv.otherPriceBps : ltv.otherSacBps;
  const possibleUsed = input.propertyKind !== 'new';
  const possibleSouth = input.region === null || input.region === 'south' || input.region === 'southeast';
  const definitelySpecial = input.propertyKind === 'used' && (input.region === 'south' || input.region === 'southeast');
  if (definitelySpecial) return { minBps: ltv.usedSouthSoutheastBps, maxBps: ltv.usedSouthSoutheastBps };
  if (possibleUsed && possibleSouth) return { minBps: Math.min(normal, ltv.usedSouthSoutheastBps), maxBps: Math.max(normal, ltv.usedSouthSoutheastBps) };
  return { minBps: normal, maxBps: normal };
}
/** Read-only scenario. No bank approval, no inferred subsidy, no account or goal mutation. */
export function simulateMcmvMortgage(rules: McmvRules, input: McmvMortgageInput): McmvMortgageResult {
  money(input.grossIncomeInCents);
  integer(input.propertyValueInCents, 1, MAX_MONEY);
  for (const amount of [input.cashDownPaymentInCents, input.fgtsInCents, input.subsidyInCents, input.monthlyChargesInCents, input.acquisitionCostsInCents]) money(amount);
  if (input.municipalLimitInCents !== null) money(input.municipalLimitInCents);
  if (input.sustainablePaymentInCents !== null) money(input.sustainablePaymentInCents);
  if (input.propertyKind !== 'new' && input.propertyKind !== 'used' && input.propertyKind !== 'unknown') throw new Error('Tipo de imóvel inválido.');
  validateTerms({ principalInCents: 0, annualNominalRateBps: 0, termMonths: input.termMonths, system: input.system, monthlyChargesInCents: input.monthlyChargesInCents });
  const match = classifyMcmvIncome(rules, input.grossIncomeInCents, input.referenceDate);
  if (match.status !== 'matched') return { status: match.status };
  integer(input.termMonths, 1, rules.maxTermMonths);
  const rateRange = mcmvInterestRange(rules, input.grossIncomeInCents, input.referenceDate, input.region, input.fgtsStatus);
  if (!rateRange) throw new Error('Taxa habitacional indisponível.');
  const subsidyCeilingInCents = input.grossIncomeInCents > rules.subsidy.maxIncomeInCents ? 0 : input.region === 'north' ? rules.subsidy.northMaxInCents : input.region === null ? Math.min(rules.subsidy.northMaxInCents, rules.subsidy.otherRegionsMaxInCents) : rules.subsidy.otherRegionsMaxInCents;
  if (input.subsidyInCents > subsidyCeilingInCents) throw new Error('Subsídio informado acima do teto de referência.');
  const principalInCents = input.propertyValueInCents - input.cashDownPaymentInCents - input.fgtsInCents - input.subsidyInCents;
  if (principalInCents < 0) throw new Error('Recursos informados excedem o valor do imóvel.');
  const property = propertyCheck(input, match.band.propertyLimit);
  const range = ltvRange(rules, input, match.band.id);
  const ltvMin = range ? fractionFloor(input.propertyValueInCents, range.minBps) : input.propertyValueInCents;
  const ltvMax = range ? fractionFloor(input.propertyValueInCents, range.maxBps) : input.propertyValueInCents;
  const ltvStatus: MortgageLimitStatus = !range ? 'unavailable' : principalInCents > ltvMax ? 'outsideKnownLimit' : principalInCents > ltvMin ? 'confirmationRequired' : 'withinKnownLimit';
  const incomeReferenceInCents = fractionFloor(input.grossIncomeInCents, rules.incomeCommitmentReferenceBps);
  const paymentCapInCents = Math.min(incomeReferenceInCents, input.sustainablePaymentInCents ?? incomeReferenceInCents);
  const terms = { annualNominalRateBps: rateRange.maxBps, termMonths: input.termMonths, system: input.system, monthlyChargesInCents: input.monthlyChargesInCents };
  const schedule = buildMortgageSchedule({ ...terms, principalInCents });
  const maxPrincipalByPaymentInCents = maxMortgagePrincipal(terms, paymentCapInCents, MAX_MONEY);
  // An unresolved property ceiling cannot be fixed merely by increasing the down payment.
  const maxPrincipalForPropertyInCents = input.propertyValueInCents > property.ceiling ? null : Math.min(maxPrincipalByPaymentInCents, ltvMin, input.propertyValueInCents - input.subsidyInCents);
  return {
    status: 'estimated', rulesRevision: rules.revision, bandId: match.band.id, rateRange,
    propertyLimitStatus: property.status, propertyCeilingInCents: property.ceiling,
    ltvStatus, ltvRangeBps: range, subsidyCeilingInCents, incomeReferenceInCents, paymentCapInCents,
    sustainableCapacityKnown: input.sustainablePaymentInCents !== null,
    fitsPaymentCap: schedule.peakPaymentInCents <= paymentCapInCents, schedule,
    maxPrincipalByPaymentInCents, maxPrincipalForPropertyInCents,
    extraFundingNeededInCents: maxPrincipalForPropertyInCents === null ? null : Math.max(0, principalInCents - maxPrincipalForPropertyInCents),
    cashRequiredUpfrontInCents: input.cashDownPaymentInCents + input.acquisitionCostsInCents,
    totalPersonalOutlayInCents: input.cashDownPaymentInCents + input.fgtsInCents + input.acquisitionCostsInCents + schedule.totalPaymentsInCents,
  };
}
/** Comparisons preserve the original scenario and apply only the explicitly selected terms. */
export function compareMcmvMortgages(rules: McmvRules, input: McmvMortgageInput, alternatives: readonly { system: MortgageSystem; termMonths: number }[]): McmvMortgageResult[] {
  if (alternatives.length > 12) throw new Error('Quantidade de cenários excedida.');
  return alternatives.map(({ system, termMonths }) => simulateMcmvMortgage(rules, { ...input, system, termMonths }));
}
