import type { Activity, Body, NutritionTargets } from '../domain/goals';
import type { WeightUnit } from '../domain/units';
import { addDays, toDay, type Day } from '../domain/dates';
import type { HealthKind } from '../domain/health';
import type { Schedule } from '../domain/schedule';
import { inOrder } from './inOrder';
import type { Db } from './types';
import type { Slot } from './workouts';

export type Settings = {
  unit: WeightUnit;
  /** Only what the user set, typed or worked out from their body info. Screens use `goals` from useData. */
  targets: NutritionTargets;
  body: Body | null;
  /** Home shows every vitamin and mineral, not just the main ones. */
  allMicros: boolean;
  /** Calories and macros came from the body info and were not changed by hand since. */
  fromBody: boolean;
  /** Null until chosen. Nothing may show a workout goal before that. */
  schedule: Schedule | null;
  /** False only on a new install, which then starts with the setup questions. */
  setupDone: boolean;
  /** Home still offers to set up a schedule. */
  planPrompt: boolean;
  goalWeightKg: number | null;
  usdaKey: string;
  /** What to read from the phone, watch or scale. Empty until someone turns one on. */
  devices: Partial<Record<HealthKind, boolean>>;
  theme: 'system' | 'light' | 'dark';
};

const usesPounds = () => {
  try { return /-(US|LR|MM)\b/.test(Intl.DateTimeFormat().resolvedOptions().locale); } catch { return true; }
};

export const defaultSettings = (): Settings => ({
  unit: usesPounds() ? 'lb' : 'kg',
  targets: {}, body: null, fromBody: false, allMicros: false,
  setupDone: false, schedule: null, planPrompt: true, goalWeightKg: null, usdaKey: '', devices: {}, theme: 'system',
});

/** Activity levels up to 1.6 counted training days. These are the levels whose examples match them. */
const OLD_ACTIVITY: Record<string, Activity> = { sedentary: 'inactive', light: 'inactive', moderate: 'low', high: 'low' };
const STARTER = { kcal: 2000, protein: 120, carbs: 215, fat: 73 };

export async function loadSettings(db: Db): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key NOT IN (${STATE_KEYS.map(() => '?').join(',')})`, [...STATE_KEYS]);
  const { workoutsPerWeek, goalsSet, suggest: _gone, ...saved } = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value) as unknown]));
  // Up to 1.4 a goal of 3 a week was filled in for everyone and saved along with the food goals. Only another number shows somebody chose it.
  const chosen = typeof workoutsPerWeek === 'number' && workoutsPerWeek !== 3 ? { schedule: { perWeek: workoutsPerWeek } } : {};
  const settings = { ...defaultSettings(), ...chosen, ...saved } as Settings;
  // Up to 1.5 starter calories and macros were filled in too. `goalsSet` only exists while that version's numbers are still in place.
  if (goalsSet != null && Object.entries(STARTER).every(([k, v]) => settings.targets[k as keyof typeof STARTER] === v)) {
    settings.targets = Object.fromEntries(Object.entries(settings.targets).filter(([k]) => !(k in STARTER)));
  }
  if (settings.body) settings.body = { ...settings.body, activity: OLD_ACTIVITY[settings.body.activity] ?? settings.body.activity };
  // Anyone who used the app before setup existed is past it, and so is a restored backup.
  if (saved.setupDone == null) {
    const used = rows.length > 0 || await db.getFirstAsync('SELECT 1 FROM log_entries UNION ALL SELECT 1 FROM workouts UNION ALL SELECT 1 FROM body_weights LIMIT 1', []);
    settings.setupDone = !!used;
  }
  return settings;
}

export async function saveSettings(db: Db, patch: Partial<Settings>) {
  await inOrder(db, async () => {
    if (patch.targets) await db.runAsync("DELETE FROM settings WHERE key = 'goalsSet'", []);
    for (const [key, value] of Object.entries(patch)) {
      await db.runAsync('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
    }
  });
}

/** Keys in the settings table that hold what is going on right now, not preferences. Never loaded as settings or backed up. */
export const STATE_KEYS = ['timer', 'pending', 'clock', 'imported'] as const;
/** Settings that belong to this phone: a credential, and access granted here. Not backed up, and a restore leaves them alone. */
export const PHONE_KEYS = ['usdaKey', 'devices'] as const;

/** A set being timed. `stoppedAt` is set once it is over and waiting for its reps. */
export type SetClock = { exerciseId: number; startedAt: number; stoppedAt: number | null; warmup: boolean; weightKg: number | null };
export type Rest = { endsAt: number; next: string };
/**
 * Saved, so leaving the screen or a killed app does not lose a 40 minute run.
 * `last` is what was trained most recently: its day, so training past midnight stays one day, and its exercise, to come back to.
 * `hidden` holds the exercises put away with Finish, so the timer starts clean while the log keeps them.
 */
export type Timer = { set: SetClock | null; rest: Rest | null; last: { day: Day; at: number; exerciseId: number } | null; hidden: { day: Day; ids: number[] } | null };
export const IDLE: Timer = { set: null, rest: null, last: null, hidden: null };
/** Exercises lined up for a day with nothing logged yet. They join the log with their first set. */
export type Pending = { day: Day; slots: Slot[]; routine: { id: number; name: string } | null };

async function readState<T>(db: Db, key: (typeof STATE_KEYS)[number]): Promise<T | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? (JSON.parse(row.value) as T) : null;
}
async function writeState(db: Db, key: (typeof STATE_KEYS)[number], value: unknown) {
  if (value == null) await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
  else await db.runAsync('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
}
export const loadTimer = async (db: Db): Promise<Timer> => ({ ...IDLE, ...(await readState<Timer>(db, 'timer')) });
export const saveTimer = (db: Db, t: Timer) => writeState(db, 'timer', t.set || t.rest || t.last || t.hidden ? t : null);
const noneYet = (day: Day): Pending => ({ day, slots: [], routine: null });
export const loadPending = async (db: Db, day: Day): Promise<Pending> => (await readState<Pending[]>(db, 'pending'))?.find((p) => p.day === day) ?? noneYet(day);
/** Each day keeps its own list. Lists left over from days that are neither this one nor current are dropped, or old blanks would pile up. */
export async function savePending(db: Db, p: Pending, today = toDay(new Date())) {
  const others = ((await readState<Pending[]>(db, 'pending')) ?? []).filter((o) => o.day !== p.day && o.day >= addDays(today, -1));
  const all = [...others, ...(p.slots.length ? [p] : [])];
  await writeState(db, 'pending', all.length ? all : null);
}

/** Weigh-ins written from a scale, by day, to tell them from typed ones. */
export const loadImported = async (db: Db): Promise<Record<Day, number>> => (await readState<Record<Day, number>>(db, 'imported')) ?? {};
/** Days before `from` are never read again, so they are dropped. */
export const saveImported = (db: Db, days: Record<Day, number>, from: Day) => writeState(db, 'imported', Object.fromEntries(Object.entries(days).filter(([d]) => d >= from)));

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
