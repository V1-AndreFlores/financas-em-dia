/** Public parameters only. Monetary amounts in cents; rates in basis points (766 = 7.66%). */
export type McmvBandId = 1 | 2 | 3 | 4;
export type McmvRegion = 'north' | 'northeast' | 'centralWest' | 'southeast' | 'south';
export type McmvFgtsStatus = 'holder' | 'nonHolder' | 'unknown';
type PropertyLimit = { kind: 'municipal' | 'national'; minInCents: number; maxInCents: number };
export type McmvBand = { id: McmvBandId; minIncomeInCents: number; maxIncomeInCents: number; propertyLimit: PropertyLimit };
const rateKeys = ['northNortheastFgtsHolder', 'otherRegionsFgtsHolder', 'northNortheastNonHolder', 'otherRegionsNonHolder'] as const;
type RateKey = typeof rateKeys[number];
type InterestTier = { bandId: McmvBandId; minIncomeInCents: number; maxIncomeInCents: number; annualNominalRateBps: Record<RateKey, number> };
const sourceKeys = ['financedLine', 'classMedia', 'incomeOrdinance', 'municipalLimits', 'commitmentReference', 'officialSimulator'] as const;
export type McmvRules = {
  schemaVersion: 1;
  revision: number;
  scope: 'urban-residential-purchase';
  currency: 'BRL';
  reviewedAt: string;
  validFrom: string;
  reviewBy: string;
  maxTermMonths: number;
  incomeCommitmentReferenceBps: number;
  bands: McmvBand[];
  interestTiers: InterestTier[];
  subsidy: { maxIncomeInCents: number; northMaxInCents: number; otherRegionsMaxInCents: number };
  classMediaProgramLtv: { usedSouthSoutheastBps: number; otherPriceBps: number; otherSacBps: number };
  sources: Record<typeof sourceKeys[number], string>;
};
export const MCMV_MAX_JSON_BYTES = 64 * 1024;
export const MCMV_RULES_URL = 'https://v1-andreflores.github.io/financas-em-dia/configuracoes/mcmv.json';
const rootKeys = ['schemaVersion', 'revision', 'scope', 'currency', 'reviewedAt', 'validFrom', 'reviewBy', 'maxTermMonths', 'incomeCommitmentReferenceBps', 'bands', 'interestTiers', 'subsidy', 'classMediaProgramLtv', 'sources'] as const;
const regions: readonly McmvRegion[] = ['north', 'northeast', 'centralWest', 'southeast', 'south'];
const MAX_MONEY = 100_000_000_000;
function fail(): never { throw new Error('Parâmetros habitacionais inválidos ou incompatíveis.'); }
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return fail();
  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).length !== keys.length || !keys.every(key => Object.prototype.hasOwnProperty.call(obj, key))) return fail();
  return obj;
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) return fail();
  return value;
}
function date(value: unknown, ruleDate = true): string {
  if (typeof value !== 'string' || !(ruleDate ? /^20\d{2}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(value)) return fail();
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return fail();
  return value;
}
function sourceUrl(value: unknown): string {
  // Only links to the official domains; no credentials, ports, queries or fragments.
  if (typeof value !== 'string' || value.length > 1024 || !/^https:\/\/(?:www\.gov\.br|www\.caixa\.gov\.br|www\.simuladorhabitacao\.caixa\.gov\.br)\/[A-Za-z0-9._/%-]*$/.test(value)) return fail();
  return value;
}
/** Accept JSON text from a bounded local or remote source. Reconstruct the allowlisted data. */
export function parseMcmvRules(text: string): McmvRules {
  if (typeof text !== 'string' || text.length === 0 || text.length > MCMV_MAX_JSON_BYTES) return fail();
  // V1 contains only ASCII keys, values and URLs. Reject non-ASCII to bound UTF-8 bytes as well.
  if (/[^\x09\x0a\x0d\x20-\x7e]/.test(text)) return fail();
  const obj = record(JSON.parse(text) as unknown, rootKeys);
  if (obj.schemaVersion !== 1 || obj.scope !== 'urban-residential-purchase' || obj.currency !== 'BRL') return fail();
  const reviewedAt = date(obj.reviewedAt), validFrom = date(obj.validFrom), reviewBy = date(obj.reviewBy);
  if (reviewedAt > validFrom || validFrom > reviewBy || Date.parse(reviewBy) - Date.parse(reviewedAt) > 366 * 86400000) return fail();
  if (!Array.isArray(obj.bands) || obj.bands.length !== 4 || !Array.isArray(obj.interestTiers) || obj.interestTiers.length < 4 || obj.interestTiers.length > 32) return fail();
  let nextIncome = 1;
  const bands: McmvBand[] = obj.bands.map((raw: unknown, index: number) => {
    const b = record(raw, ['id', 'minIncomeInCents', 'maxIncomeInCents', 'propertyLimit']);
    const id = integer(b.id, 1, 4) as McmvBandId;
    if (id !== index + 1 || b.minIncomeInCents !== nextIncome) return fail();
    const maxIncomeInCents = integer(b.maxIncomeInCents, nextIncome, MAX_MONEY);
    const p = record(b.propertyLimit, ['kind', 'minInCents', 'maxInCents']);
    if (p.kind !== 'municipal' && p.kind !== 'national') return fail();
    const minInCents = integer(p.minInCents, 1, MAX_MONEY), maxInCents = integer(p.maxInCents, minInCents, MAX_MONEY);
    if (p.kind === 'national' && minInCents !== maxInCents) return fail();
    const band: McmvBand = { id, minIncomeInCents: nextIncome, maxIncomeInCents, propertyLimit: { kind: p.kind, minInCents, maxInCents } };
    nextIncome = maxIncomeInCents + 1;
    return band;
  });
  nextIncome = 1;
  const interestTiers: InterestTier[] = obj.interestTiers.map((raw: unknown) => {
    const t = record(raw, ['bandId', 'minIncomeInCents', 'maxIncomeInCents', 'annualNominalRateBps']);
    const bandId = integer(t.bandId, 1, 4) as McmvBandId;
    const band = bands[bandId - 1];
    if (!band || t.minIncomeInCents !== nextIncome || nextIncome < band.minIncomeInCents) return fail();
    const maxIncomeInCents = integer(t.maxIncomeInCents, nextIncome, band.maxIncomeInCents);
    const r = record(t.annualNominalRateBps, rateKeys);
    const annualNominalRateBps = {
      northNortheastFgtsHolder: integer(r.northNortheastFgtsHolder, 0, 10000),
      otherRegionsFgtsHolder: integer(r.otherRegionsFgtsHolder, 0, 10000),
      northNortheastNonHolder: integer(r.northNortheastNonHolder, 0, 10000),
      otherRegionsNonHolder: integer(r.otherRegionsNonHolder, 0, 10000),
    };
    const tier = { bandId, minIncomeInCents: nextIncome, maxIncomeInCents, annualNominalRateBps };
    nextIncome = maxIncomeInCents + 1;
    return tier;
  });
  if (nextIncome !== (bands[3]?.maxIncomeInCents ?? 0) + 1) return fail();
  const sub = record(obj.subsidy, ['maxIncomeInCents', 'northMaxInCents', 'otherRegionsMaxInCents']);
  const subsidy = { maxIncomeInCents: integer(sub.maxIncomeInCents, 0, nextIncome - 1), northMaxInCents: integer(sub.northMaxInCents, 0, MAX_MONEY), otherRegionsMaxInCents: integer(sub.otherRegionsMaxInCents, 0, MAX_MONEY) };
  const ltv = record(obj.classMediaProgramLtv, ['usedSouthSoutheastBps', 'otherPriceBps', 'otherSacBps']);
  const classMediaProgramLtv = { usedSouthSoutheastBps: integer(ltv.usedSouthSoutheastBps, 1, 10000), otherPriceBps: integer(ltv.otherPriceBps, 1, 10000), otherSacBps: integer(ltv.otherSacBps, 1, 10000) };
  const links = record(obj.sources, sourceKeys);
  const sources = { financedLine: sourceUrl(links.financedLine), classMedia: sourceUrl(links.classMedia), incomeOrdinance: sourceUrl(links.incomeOrdinance), municipalLimits: sourceUrl(links.municipalLimits), commitmentReference: sourceUrl(links.commitmentReference), officialSimulator: sourceUrl(links.officialSimulator) };
  return { schemaVersion: 1, revision: integer(obj.revision, 1, Number.MAX_SAFE_INTEGER), scope: 'urban-residential-purchase', currency: 'BRL', reviewedAt, validFrom, reviewBy, maxTermMonths: integer(obj.maxTermMonths, 1, 600), incomeCommitmentReferenceBps: integer(obj.incomeCommitmentReferenceBps, 1, 10000), bands, interestTiers, subsidy, classMediaProgramLtv, sources };
}
export function mcmvRulesStatus(rules: McmvRules, referenceDate: string): 'current' | 'reviewRequired' | 'notYetEffective' {
  // The device clock is not a trusted rules source. A malformed date must never
  // enable classification or crash the simulator; keep the public schema strict.
  let day: string;
  try { day = date(referenceDate, false); }
  catch { return 'reviewRequired'; }
  if (day < rules.validFrom) return 'notYetEffective';
  return day > rules.reviewBy ? 'reviewRequired' : 'current';
}
/** Income-only match: never an eligibility or credit approval decision. Zero means unavailable income. */
export function classifyMcmvIncome(rules: McmvRules, incomeInCents: number, referenceDate: string):
  { status: 'rulesUnavailable' | 'incomeUnavailable' | 'aboveLimit' } | { status: 'matched'; band: McmvBand } {
  integer(incomeInCents, 0, Number.MAX_SAFE_INTEGER);
  if (mcmvRulesStatus(rules, referenceDate) !== 'current') return { status: 'rulesUnavailable' };
  if (incomeInCents === 0) return { status: 'incomeUnavailable' };
  const band = rules.bands.find(b => incomeInCents >= b.minIncomeInCents && incomeInCents <= b.maxIncomeInCents);
  return band ? { status: 'matched', band: { ...band, propertyLimit: { ...band.propertyLimit } } } : { status: 'aboveLimit' };
}
/** Unknown region/cotista returns an interval instead of selecting the cheapest rate. */
export function mcmvInterestRange(rules: McmvRules, incomeInCents: number, referenceDate: string, region: McmvRegion | null, fgtsStatus: McmvFgtsStatus): { minBps: number; maxBps: number } | null {
  if (region !== null && !regions.includes(region)) return fail();
  if (fgtsStatus !== 'holder' && fgtsStatus !== 'nonHolder' && fgtsStatus !== 'unknown') return fail();
  if (classifyMcmvIncome(rules, incomeInCents, referenceDate).status !== 'matched') return null;
  const tier = rules.interestTiers.find(t => incomeInCents >= t.minIncomeInCents && incomeInCents <= t.maxIncomeInCents);
  if (!tier) return fail();
  const north = region === 'north' || region === 'northeast';
  const keys = rateKeys.filter(k => (region === null || k.startsWith(north ? 'northNortheast' : 'otherRegions')) && (fgtsStatus === 'unknown' || k.endsWith(fgtsStatus === 'holder' ? 'FgtsHolder' : 'NonHolder')));
  const rates = keys.map(k => tier.annualNominalRateBps[k]);
  return { minBps: Math.min(...rates), maxBps: Math.max(...rates) };
}
