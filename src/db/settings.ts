import type { NutritionTargets } from '../domain/goals';
import type { WeightUnit } from '../domain/units';
import type { Day } from '../domain/dates';
import type { Db } from './types';

export type Settings = {
  unit: WeightUnit;
  targets: NutritionTargets;
  workoutsPerWeek: number;
  goalWeightKg: number | null;
  usdaKey: string;
  theme: 'system' | 'light' | 'dark';
  /** False until the user saves goals, so starter values are never passed off as theirs. */
  goalsSet: boolean;
};

const usesPounds = () => {
  try { return /-(US|LR|MM)\b/.test(Intl.DateTimeFormat().resolvedOptions().locale); } catch { return true; }
};

export const defaultSettings = (): Settings => ({
  unit: usesPounds() ? 'lb' : 'kg',
  targets: { kcal: 2000, protein: 120, carbs: 215, fat: 73 },
  workoutsPerWeek: 3, goalWeightKg: null, usdaKey: '', theme: 'system', goalsSet: false,
});

export async function loadSettings(db: Db): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings', []);
  return { ...defaultSettings(), ...Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)])) } as Settings;
}

export async function saveSettings(db: Db, patch: Partial<Settings>) {
  await db.withTransactionAsync(async () => {
    for (const [key, value] of Object.entries(patch)) {
      await db.runAsync('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
    }
  });
}

export type BodyWeight = { day: Day; kg: number };

export const bodyWeights = (db: Db, from: Day) =>
  db.getAllAsync<BodyWeight>('SELECT day, kg FROM body_weights WHERE day >= ? ORDER BY day', [from]);
export const latestBodyWeight = (db: Db) =>
  db.getFirstAsync<BodyWeight>('SELECT day, kg FROM body_weights ORDER BY day DESC LIMIT 1', []);
export async function setBodyWeight(db: Db, day: Day, kg: number) {
  await db.runAsync('INSERT INTO body_weights(day, kg) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET kg = excluded.kg', [day, kg]);
}
export async function deleteBodyWeight(db: Db, day: Day) {
  await db.runAsync('DELETE FROM body_weights WHERE day = ?', [day]);
}
