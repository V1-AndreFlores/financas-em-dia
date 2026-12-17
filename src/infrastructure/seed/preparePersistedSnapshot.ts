import type { AppSnapshot } from '../../domain/entities/AppSnapshot';
import type { IAppDataRepository } from '../../domain/repositories/IAppDataRepository';
import { upgradeCategoryCatalog } from '../../domain/services/categoryCatalog';
import { upgradeSubcategoryCatalog } from '../../domain/services/subcategoryCatalog';
import { normalizeAppSnapshot } from './normalizeAppSnapshot';
import { assertSnapshotIntegrity, canonicalSnapshotValue } from './validateRecoveryBackup';

type RecordValue = Record<string, unknown>;
const isRecord = (value: unknown): value is RecordValue => !!value && typeof value === 'object' && !Array.isArray(value);
const incompatible = () => new Error('Os dados locais são incompatíveis. Nenhum cadastro foi substituído.');
const incomplete = () => new Error('Não foi possível validar os dados locais. Nenhum cadastro foi substituído.');

/** Uma linha/chave existente não equivale a uma instalação nova, nem mesmo se contiver JSON null. */
export function parsePersistedSnapshot(value: string): AppSnapshot {
  const parsed: unknown = JSON.parse(value);
  if (!isRecord(parsed)) throw incomplete();
  return parsed as unknown as AppSnapshot;
}

/**
 * A normalização legada pode preencher campos ausentes, mas não pode descartar dados
 * já cadastrados. As poucas equivalências abaixo correspondem a migrações existentes.
 */
function assertPreserved(before: unknown, after: unknown, path: string[] = []): void {
  if (before === undefined || before === after) return;
  const field = path.at(-1);
  const parent = path.at(-2);
  if (path.length === 1 && field === 'version' && after === 3) return;
  if (path.length === 2 && parent === 'settings' && field === 'theme' && before === 'system' && after === 'light') return;
  if (parent === 'recurring' && field === 'excludedOccurrences' && Array.isArray(before) &&
      before.every(n=>Number.isSafeInteger(n) && n>0) &&
      canonicalSnapshotValue([...new Set(before)].sort((a,b)=>a-b)) === canonicalSnapshotValue(after ?? [])) return;
  // UX10M26: somente a preferência booleana pode mudar para garantir seleção exclusiva.
  if (path.length === 3 && path[0] === 'accounts' && field === 'isDefault' && typeof before === 'boolean' && typeof after === 'boolean') return;
  if (path.length === 3 && path[0] === 'accounts' && field === 'overdraftLimitInCents' && before === 0 && after === undefined) return;
  if (path.length === 3 && path[0] === 'creditCards' && field === 'plannedPayments' && Array.isArray(before) && before.length === 0 && after === undefined) return;
  if (Array.isArray(before)) {
    const catalog = path.length === 1 && field === 'categories';
    if (!Array.isArray(after) || (catalog ? after.length < before.length : after.length !== before.length)) throw incomplete();
    before.forEach((item,index)=>assertPreserved(item,after[index],[...path,String(index)]));
    return;
  }
  if (isRecord(before) && isRecord(after)) {
    for (const [key,value] of Object.entries(before)) {
      // Categoria reservada: legado já era migrado para ambos os tipos e sempre ativo.
      if (path.length === 2 && path[0] === 'categories' && before.id === 'category-other' &&
          ((key === 'type' && ['income','expense','both'].includes(String(value)) && after[key] === 'both') ||
          (key === 'isActive' && typeof value === 'boolean' && after[key] === true))) continue;
      assertPreserved(value,after[key],[...path,key]);
    }
    return;
  }
  throw incomplete();
}

/** Inicializa somente uma base realmente ausente. Versões desconhecidas ficam intactas. */
export function preparePersistedSnapshot(raw: unknown): AppSnapshot {
  if (raw !== null) {
    if (!isRecord(raw)) throw incomplete();
    if (raw.version !== undefined && raw.version !== 1 && raw.version !== 2 && raw.version !== 3) throw incompatible();
    if (!Array.isArray(raw.accounts) || !Array.isArray(raw.categories) || !Array.isArray(raw.transactions) || !isRecord(raw.settings)) throw incomplete();
    if (raw.accounts.some(item=>!isRecord(item) || !Number.isSafeInteger(item.initialBalanceInCents))) throw incomplete();
    // Identificadores não podem ser inventados durante a atualização.
    for (const collection of [raw.accounts,raw.categories,raw.transactions]) {
      if (collection.some(item=>!isRecord(item) || typeof item.id !== 'string' || !item.id.trim())) throw incomplete();
    }
  }
  const normalized = normalizeAppSnapshot(raw);
  if (raw !== null) assertPreserved(raw,normalized);
  assertSnapshotIntegrity(normalized);
  const next = upgradeSubcategoryCatalog(upgradeCategoryCatalog(normalized));
  assertSnapshotIntegrity(next);
  return next;
}

/** Sem escrita antes de toda a validação; evita regravar uma base que já está atualizada. */
export async function loadAndPrepareSnapshot(repository: Pick<IAppDataRepository,'load'|'save'>): Promise<AppSnapshot> {
  const raw = await repository.load();
  const next = preparePersistedSnapshot(raw);
  if (raw === null || canonicalSnapshotValue(raw) !== canonicalSnapshotValue(next)) await repository.save(next);
  return next;
}
