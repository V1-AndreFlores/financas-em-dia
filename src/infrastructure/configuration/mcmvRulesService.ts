import { MCMV_MAX_JSON_BYTES, mcmvRulesStatus, parseMcmvRules, type McmvRules } from '../../domain/services/mcmvRules';
import { toIsoDate } from '../../shared/utils/date';
import { loadBundledMcmvRules } from './bundledMcmvRules';

export const MCMV_CACHE_KEY = '@financas-em-dia/mcmv-public-rules-v1';
export const MCMV_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
type RulesOrigin = 'bundled' | 'cache';
export type McmvRefreshOutcome = 'local' | 'updated' | 'unchanged' | 'throttled' | 'unavailable' | 'rejected' | 'storageUnavailable';
export type McmvRulesView = {
  rules: McmvRules;
  origin: RulesOrigin;
  status: ReturnType<typeof mcmvRulesStatus>;
  lastVerifiedAt: number | null;
  outcome: McmvRefreshOutcome;
};
type CacheEntry = { cacheVersion: 1; checkedAt: number; rules: McmvRules };
type Dependencies = {
  readCache: () => Promise<string | null>;
  writeCache: (text: string) => Promise<void>;
  download: () => Promise<McmvRules>;
  now?: () => number;
};
function canonical(rules: McmvRules): string { return JSON.stringify(rules); }
function parseCache(text: string): CacheEntry {
  if (text.length > MCMV_MAX_JSON_BYTES + 1024) throw new Error('Cache habitacional inválido.');
  const entry = JSON.parse(text) as Partial<CacheEntry> | null;
  if (!entry || Object.keys(entry).length !== 3 || entry.cacheVersion !== 1 || typeof entry.checkedAt !== 'number' || !Number.isSafeInteger(entry.checkedAt) || entry.checkedAt < 0) throw new Error('Cache habitacional inválido.');
  const rules = parseMcmvRules(JSON.stringify(entry.rules));
  if (mcmvRulesStatus(rules, toIsoDate(new Date(entry.checkedAt))) !== 'current') throw new Error('Data de cache habitacional inválida.');
  return { cacheVersion: 1, checkedAt: entry.checkedAt, rules };
}

/** Dedicated public cache, independent of user records and backups. One instance per application runtime. */
export function createMcmvRulesService(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  let current = loadBundledMcmvRules();
  let origin: RulesOrigin = 'bundled';
  let lastVerifiedAt: number | null = null;
  let lastAttemptAt: number | null = null;
  let initialized: Promise<boolean> | undefined;
  let inFlight: Promise<McmvRulesView> | undefined;

  function snapshot(outcome: McmvRefreshOutcome): McmvRulesView {
    return { rules: parseMcmvRules(canonical(current)), origin, status: mcmvRulesStatus(current, toIsoDate(new Date(now()))), lastVerifiedAt, outcome };
  }
  function initialize(): Promise<boolean> {
    if (!initialized) initialized = (async () => {
      let raw: string | null;
      try { raw = await deps.readCache(); }
      catch { return false; }
      if (raw !== null) {
        try {
          const cached = parseCache(raw);
          if (cached.rules.reviewedAt >= current.reviewedAt && (cached.rules.revision > current.revision || (cached.rules.revision === current.revision && canonical(cached.rules) === canonical(current)))) {
            current = cached.rules;
            origin = 'cache';
            lastVerifiedAt = cached.checkedAt;
          }
        } catch { /* Invalid cache cannot replace the bundled configuration. */ }
      }
      return true;
    })();
    return initialized;
  }
  async function getLocal(): Promise<McmvRulesView> {
    const ready = await initialize();
    if (!ready) initialized = undefined;
    return snapshot(ready ? 'local' : 'storageUnavailable');
  }
  async function runRefresh(force: boolean): Promise<McmvRulesView> {
    if (!await initialize()) {
      initialized = undefined;
      return snapshot('storageUnavailable');
    }
    const startedAt = now();
    const recent = (value: number | null) => value !== null && startedAt >= value && startedAt - value < MCMV_REFRESH_INTERVAL_MS;
    if (!force && (recent(lastAttemptAt) || recent(lastVerifiedAt))) return snapshot('throttled');
    lastAttemptAt = startedAt;
    let incoming: McmvRules;
    try { incoming = parseMcmvRules(canonical(await deps.download())); }
    catch { return snapshot('unavailable'); }
    const checkedAt = now();
    if (mcmvRulesStatus(incoming, toIsoDate(new Date(checkedAt))) !== 'current' || incoming.revision < current.revision || incoming.reviewedAt < current.reviewedAt || (incoming.revision === current.revision && canonical(incoming) !== canonical(current))) return snapshot('rejected');
    const changed = incoming.revision > current.revision;
    try { await deps.writeCache(JSON.stringify({ cacheVersion: 1, checkedAt, rules: incoming } satisfies CacheEntry)); }
    catch { return snapshot('storageUnavailable'); }
    current = incoming;
    origin = 'cache';
    lastVerifiedAt = checkedAt;
    return snapshot(changed ? 'updated' : 'unchanged');
  }
  function refresh(options: { force?: boolean } = {}): Promise<McmvRulesView> {
    if (!inFlight) inFlight = runRefresh(options.force === true).finally(() => { inFlight = undefined; });
    // Do not expose one caller's mutable copy to another concurrent caller.
    return inFlight.then(view => ({ ...view, rules: parseMcmvRules(canonical(view.rules)) }));
  }
  return { getLocal, refresh };
}
