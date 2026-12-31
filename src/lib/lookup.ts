import { LookupError } from '../api/http';
import { lookupOpenFoodFacts } from '../api/openFoodFacts';
import { lookupUsdaBarcode } from '../api/usda';
import { USDA_DEMO_KEY } from '../config';
import { getFoodByBarcode } from '../db/foods';
import type { Db } from '../db/types';
import type { Food } from '../domain/food';

const hasMacros = (f: Food) => f.nutrients.protein != null && f.nutrients.carbs != null && f.nutrients.fat != null;

/**
 * Saved foods first, so repeat scans are instant and work offline. Then Open Food Facts, then USDA's
 * branded foods when the first has no match or no macros. Null means neither knows the code.
 */
export async function lookupBarcode(db: Db, code: string, usdaKey: string): Promise<Food | null> {
  const saved = await getFoodByBarcode(db, code);
  if (saved) return saved;

  let failure: unknown = null;
  let partial: Food | null = null;
  try {
    const f = await lookupOpenFoodFacts(code);
    if (f && hasMacros(f)) return f;
    partial = f;
  } catch (e) { failure = e; }
  try {
    const f = await lookupUsdaBarcode(code, usdaKey || USDA_DEMO_KEY);
    if (f) return f;
  } catch (e) { failure = failure ?? e; }

  if (partial) return partial;
  if (failure) throw failure;
  return null;
}

export function explainLookupError(e: unknown): string {
  if (!(e instanceof LookupError)) return 'The lookup failed. Try again.';
  switch (e.kind) {
    case 'offline': return 'No connection. Foods you logged before still scan offline.';
    case 'limit': return 'The free lookup limit is used up for now. Add your own free USDA key in Settings to raise it.';
    case 'bad-key': return 'USDA rejected the key. Check it in Settings.';
    case 'busy': return 'The food database is not responding. Try again in a minute.';
    default: return 'The lookup failed. Try again.';
  }
}
