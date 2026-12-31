import type { Food, Meal } from '../domain/food';
import { nutrientsFor } from '../domain/food';
import { NUTRIENT_KEYS, scaleNutrients, type Nutrients } from '../domain/nutrients';
import type { Day } from '../domain/dates';
import type { Db, SqlValue } from './types';

type FoodRow = {
  id: number; source: Food['source']; source_id: string | null; barcode: string | null; name: string; detail: string | null;
  brand: string | null; basis_amount: number; basis_unit: Food['basisUnit']; nutrients: string; portions: string;
  last_portion: string | null; last_quantity: number | null;
};

const toFood = (r: FoodRow): Food => ({
  id: r.id, source: r.source, sourceId: r.source_id, barcode: r.barcode, name: r.name, detail: r.detail, brand: r.brand,
  basisAmount: r.basis_amount, basisUnit: r.basis_unit, nutrients: JSON.parse(r.nutrients), portions: JSON.parse(r.portions),
  last: r.last_portion != null && r.last_quantity != null ? { portion: r.last_portion, quantity: r.last_quantity } : null,
});

/** Search words. Plurals match the singular, so "eggs" finds "egg". */
export function searchTokens(query: string): string[] {
  const words = query.toLowerCase().match(/[a-z0-9%/]+/g) ?? [];
  return words.map((w) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

type UsdaRow = { id: number; name: string; detail: string | null; nutrients: string; portions: string };

function fromUsda(r: UsdaRow): Food {
  const values = JSON.parse(r.nutrients) as (number | null)[];
  const nutrients: Nutrients = {};
  NUTRIENT_KEYS.forEach((k, i) => { const v = values[i]; if (v != null) nutrients[k] = v; });
  return {
    id: null, source: 'usda', sourceId: String(r.id), barcode: null, name: r.name, detail: r.detail, brand: null,
    basisAmount: 100, basisUnit: 'g', nutrients, portions: JSON.parse(r.portions), last: null,
  };
}

/** Everyday foods first, then names starting with the first word, then shorter (plainer) names. */
export async function searchUsda(usda: Db, query: string, limit = 40): Promise<Food[]> {
  const tokens = searchTokens(query);
  if (!tokens.length) return [];
  const where = tokens.map(() => `search LIKE ?`).join(' AND ');
  const rows = await usda.getAllAsync<UsdaRow>(
    `SELECT id, name, detail, nutrients, portions FROM usda_foods WHERE ${where}
     ORDER BY common DESC, CASE WHEN name LIKE ? THEN 0 ELSE 1 END, length(name) LIMIT ?`,
    [...tokens.map((t) => `% ${t}%`), `${tokens[0]}%`, limit]);
  return rows.map(fromUsda);
}

export async function getUsdaFood(usda: Db, id: string): Promise<Food | null> {
  const r = await usda.getFirstAsync<UsdaRow>('SELECT id, name, detail, nutrients, portions FROM usda_foods WHERE id = ?', [Number(id)]);
  return r && fromUsda(r);
}

/** Stores a food, or refreshes the stored copy of the same source record. Returns its id. */
export async function saveFood(db: Db, f: Food): Promise<number> {
  const values: SqlValue[] = [f.barcode, f.name, f.detail, f.brand, f.basisAmount, f.basisUnit, JSON.stringify(f.nutrients), JSON.stringify(f.portions)];
  const existing = f.id ?? (f.sourceId == null ? null
    : (await db.getFirstAsync<{ id: number }>('SELECT id FROM foods WHERE source = ? AND source_id = ?', [f.source, f.sourceId]))?.id ?? null);
  if (existing != null) {
    await db.runAsync('UPDATE foods SET barcode=?, name=?, detail=?, brand=?, basis_amount=?, basis_unit=?, nutrients=?, portions=? WHERE id=?', [...values, existing]);
    return existing;
  }
  const r = await db.runAsync(
    'INSERT INTO foods(barcode, name, detail, brand, basis_amount, basis_unit, nutrients, portions, source, source_id) VALUES(?,?,?,?,?,?,?,?,?,?)',
    [...values, f.source, f.sourceId]);
  return r.lastInsertRowId;
}

export async function getFood(db: Db, id: number): Promise<Food | null> {
  const r = await db.getFirstAsync<FoodRow>('SELECT * FROM foods WHERE id = ?', [id]);
  return r && toFood(r);
}

export async function getFoodBySource(db: Db, source: string, sourceId: string): Promise<Food | null> {
  const r = await db.getFirstAsync<FoodRow>('SELECT * FROM foods WHERE source = ? AND source_id = ?', [source, sourceId]);
  return r && toFood(r);
}

/** The user's own entry for a code wins over a downloaded one. */
export async function getFoodByBarcode(db: Db, barcode: string): Promise<Food | null> {
  const r = await db.getFirstAsync<FoodRow>("SELECT * FROM foods WHERE barcode = ? ORDER BY source = 'custom' DESC, id DESC", [barcode]);
  return r && toFood(r);
}

/** Foods logged before, most recent first. Custom foods appear even before their first use. */
export async function myFoods(db: Db, query: string, limit = 30): Promise<Food[]> {
  const tokens = searchTokens(query);
  const where = tokens.map(() => `(' ' || lower(name || ' ' || coalesce(brand, '') || ' ' || coalesce(detail, ''))) LIKE ?`);
  const rows = await db.getAllAsync<FoodRow>(
    `SELECT * FROM foods WHERE ${["(last_used IS NOT NULL OR source = 'custom')", ...where].join(' AND ')}
     ORDER BY coalesce(last_used, 0) DESC, id DESC LIMIT ?`, [...tokens.map((t) => `% ${t}%`), limit]);
  return rows.map(toFood);
}

export async function deleteFood(db: Db, id: number) {
  await db.runAsync('DELETE FROM foods WHERE id = ?', [id]);
}

export type LogEntry = {
  id: number; day: Day; meal: Meal; foodId: number | null; name: string; brand: string | null;
  amount: number; portion: string; quantity: number; nutrients: Nutrients; createdAt: number;
};
type EntryRow = {
  id: number; day: string; meal: Meal; food_id: number | null; name: string; brand: string | null;
  amount: number; portion: string; quantity: number; nutrients: string; created_at: number;
};
const toEntry = (r: EntryRow): LogEntry => ({
  id: r.id, day: r.day, meal: r.meal, foodId: r.food_id, name: r.name, brand: r.brand,
  amount: r.amount, portion: r.portion, quantity: r.quantity, nutrients: JSON.parse(r.nutrients), createdAt: r.created_at,
});

async function insertEntry(db: Db, e: Omit<LogEntry, 'id'>): Promise<number> {
  const r = await db.runAsync(
    'INSERT INTO log_entries(day, meal, food_id, name, brand, amount, portion, quantity, nutrients, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
    [e.day, e.meal, e.foodId, e.name, e.brand, e.amount, e.portion, e.quantity, JSON.stringify(e.nutrients), e.createdAt]);
  return r.lastInsertRowId;
}

/** `amount` is the total in the food's basis unit: quantity times the size of the portion. */
export async function logFood(db: Db, food: Food, at: { day: Day; meal: Meal }, choice: { portion: string; quantity: number; amount: number }): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const foodId = await saveFood(db, food);
    await db.runAsync('UPDATE foods SET last_portion = ?, last_quantity = ?, last_used = ?, use_count = use_count + 1 WHERE id = ?',
      [choice.portion, choice.quantity, Date.now(), foodId]);
    id = await insertEntry(db, {
      ...at, foodId, name: food.name, brand: food.brand, ...choice, nutrients: nutrientsFor(food, choice.amount), createdAt: Date.now(),
    });
  });
  return id;
}

export async function getEntry(db: Db, id: number): Promise<LogEntry | null> {
  const r = await db.getFirstAsync<EntryRow>('SELECT * FROM log_entries WHERE id = ?', [id]);
  return r && toEntry(r);
}

/** Rescales the nutrients recorded with the entry, not the food's current ones. */
export async function updateEntry(db: Db, e: LogEntry, change: { meal: Meal; portion: string; quantity: number; amount: number }) {
  await db.runAsync('UPDATE log_entries SET meal = ?, portion = ?, quantity = ?, amount = ?, nutrients = ? WHERE id = ?',
    [change.meal, change.portion, change.quantity, change.amount, JSON.stringify(scaleNutrients(e.nutrients, change.amount / e.amount)), e.id]);
}

export async function deleteEntry(db: Db, id: number) {
  await db.runAsync('DELETE FROM log_entries WHERE id = ?', [id]);
}

/** Undo for a delete. */
export async function restoreEntry(db: Db, e: LogEntry) {
  const { id: _old, ...rest } = e;
  await insertEntry(db, rest);
}

export async function entriesBetween(db: Db, from: Day, to: Day): Promise<LogEntry[]> {
  const rows = await db.getAllAsync<EntryRow>('SELECT * FROM log_entries WHERE day >= ? AND day <= ? ORDER BY day, created_at, id', [from, to]);
  return rows.map(toEntry);
}

/** The latest earlier day with something logged for this meal, looking back two weeks. */
export async function lastMeal(db: Db, before: Day, meal: Meal, notBefore: Day): Promise<LogEntry[]> {
  const row = await db.getFirstAsync<{ day: string | null }>('SELECT max(day) AS day FROM log_entries WHERE meal = ? AND day < ? AND day >= ?', [meal, before, notBefore]);
  if (!row?.day) return [];
  const rows = await db.getAllAsync<EntryRow>('SELECT * FROM log_entries WHERE day = ? AND meal = ? ORDER BY created_at, id', [row.day, meal]);
  return rows.map(toEntry);
}

export async function copyEntries(db: Db, entries: LogEntry[], day: Day, meal: Meal): Promise<number[]> {
  const ids: number[] = [];
  await db.withTransactionAsync(async () => {
    for (const { id: _old, ...e } of entries) ids.push(await insertEntry(db, { ...e, day, meal, createdAt: Date.now() }));
  });
  return ids;
}
