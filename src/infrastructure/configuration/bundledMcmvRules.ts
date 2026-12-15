import bundled from './mcmv.json';
import { parseMcmvRules, type McmvRules } from '../../domain/services/mcmvRules';

const serialized = JSON.stringify(bundled);
/** A fresh validated copy, independent of any user snapshot or network state. */
export function loadBundledMcmvRules(): McmvRules {
  return parseMcmvRules(serialized);
}
