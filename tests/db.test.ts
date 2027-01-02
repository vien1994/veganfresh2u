import { beforeEach, describe, expect, it } from 'vitest';
import { eraseEverything, exportBackup, importBackup } from '../src/db/backup';
import * as foods from '../src/db/foods';
import { loadSettings, saveSettings, setBodyWeight, bodyWeights, IDLE, loadImported, loadPending, loadTimer, saveImported, savePending, saveTimer } from '../src/db/settings';
import { migrate } from '../src/db/schema';
import * as w from '../src/db/workouts';
import type { Db } from '../src/db/types';
import { freshDb, usdaDb } from './nodeDb';

let db: Db;
beforeEach(async () => { db = await freshDb(); });

/** Egg, whole. */
const getEgg = async () => (await foods.searchUsda(usdaDb(), 'egg')).find((f) => f.sourceId === '1123')!;

describe('food search', () => {
  const usda = usdaDb();
  it.each([
    ['egg', 'Egg, whole'], ['eggs', 'Egg, whole'], ['chicken breast', 'Chicken breast, raw'], ['banana', 'Banana'], ['white rice', 'White rice, dry'],
    ['strawberries', 'Strawberries'], ['2% milk', '2% milk'], ['olive oil', 'Olive oil'], ['greek yogurt', 'Greek yogurt, nonfat'],
  ])('%s shows everyday foods first', async (q, expected) => {
    const names = (await foods.searchUsda(usda, q)).slice(0, 3).map((f) => f.name);
    expect(names).toContain(expected);
  });
  it('carries micronutrients and leaves unmeasured ones out', async () => {
    const egg = await getEgg();
    expect(egg.nutrients).toMatchObject({ kcal: 143, choline: 293.8, vitD: 2 });
    expect('transFat' in egg.nutrients).toBe(false);
  });
});

describe('food log', () => {
  const day = '2026-12-31';
  const log = async (q = 2) => {
    const egg = await getEgg();
    return foods.logFood(db, egg, { day, meal: 'breakfast' }, { portion: '1 large', quantity: q, amount: q * 50 });
  };
  it('logs, edits and remembers the amount', async () => {
    const id = await log();
    let e = (await foods.getEntry(db, id))!;
    expect(e.nutrients.kcal).toBeCloseTo(143);
    await foods.updateEntry(db, e, { meal: 'lunch', portion: '1 large', quantity: 3, amount: 150 });
    e = (await foods.getEntry(db, id))!;
    expect(e.nutrients.kcal).toBeCloseTo(214.5);
    expect(e.meal).toBe('lunch');
    const mine = await foods.myFoods(db, 'eggs');
    expect(mine).toHaveLength(1);
    expect(mine[0]!.last).toEqual({ portion: '1 large', quantity: 2 });
  });
  it('stores a repeated food once', async () => {
    await log(); await log(1);
    expect(await foods.myFoods(db, '')).toHaveLength(1);
    expect(await foods.entriesBetween(db, day, day)).toHaveLength(2);
  });
  it('keeps history when a food is corrected or deleted', async () => {
    const id = await log();
    const food = (await foods.myFoods(db, ''))[0]!;
    await foods.saveFood(db, { ...food, nutrients: { kcal: 1 } });
    expect((await foods.getEntry(db, id))!.nutrients.kcal).toBeCloseTo(143);
    await foods.deleteFood(db, food.id!);
    expect(await foods.getEntry(db, id)).toMatchObject({ foodId: null, name: 'Egg, whole' });
    expect((await foods.getEntry(db, id))!.nutrients.kcal).toBeCloseTo(143);
    expect(await foods.myFoods(db, '')).toEqual([]);
  });
  it('copies the last matching meal and restores deletes', async () => {
    await log();
    const prev = await foods.lastMeal(db, '2027-01-02', 'breakfast', '2026-12-20');
    await foods.copyEntries(db, prev, '2027-01-02', 'breakfast');
    const [e] = await foods.entriesBetween(db, '2027-01-02', '2027-01-02');
    await foods.deleteEntry(db, e!.id);
    await foods.restoreEntry(db, e!);
    expect(await foods.entriesBetween(db, '2027-01-02', '2027-01-02')).toHaveLength(1);
  });
  it("prefers the user's own entry for a barcode", async () => {
    const f = { id: null, sourceId: '0036000291452', barcode: '0036000291452', name: 'Downloaded', detail: null, brand: null, basisAmount: 100, basisUnit: 'g' as const, nutrients: { kcal: 1 }, portions: [], last: null };
    await foods.saveFood(db, { ...f, source: 'custom', sourceId: null, name: 'Mine' });
    await foods.saveFood(db, { ...f, source: 'off' });
    expect((await foods.getFoodByBarcode(db, '0036000291452'))!.name).toBe('Mine');
  });
});

const at = (day: string, hour = 18) => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d, hour).getTime(); };
const find = async (...names: string[]) => { const all = await w.listExercises(db); return names.map((n) => all.find((e) => e.name === n)!); };
const v = (weightKg: number | null, reps: number) => ({ weightKg, reps, seconds: null, meters: null });
async function log(day: string, name: string, sets: [number, number][], more: Partial<Parameters<typeof w.logSet>[1]> = {}) {
  const [slot] = await w.slotsFor(db, await find(name));
  for (const [kg, reps] of sets) await w.logSet(db, { day, slot: slot!, values: v(kg, reps), warmup: false, now: at(day), ...more });
}
const saveWorkout = async (name: string, ...exercises: string[]) => w.saveRoutine(db, { id: null, name, slots: await w.slotsFor(db, await find(...exercises)) });
const counted = (day: string) => w.workoutsBetween(db, day, day);

describe('the training log', () => {
  const D = '2026-12-01';
  const names = async (day: string) => (await w.dayLog(db, day)).exercises.map((x) => x.exercise.name);

  it('saves a set at once, with nothing to start or finish', async () => {
    await log(D, 'Bench press', [[60, 9]]);
    expect(await counted(D)).toMatchObject([{ name: 'Chest', sets: 1 }]);
    await log(D, 'Lat pulldown', [[50, 10]]);
    await log(D, 'Bench press', [[60, 8]]);
    expect(await counted(D)).toMatchObject([{ name: 'Chest and back', sets: 3 }]);
    const day = await w.dayLog(db, D);
    expect(day.exercises.map((x) => x.sets.map((s) => s.reps))).toEqual([[9, 8], [10]]);
    expect((await w.dayLog(db, '2026-12-02')).exercises).toEqual([]);
  });
  it('keeps every set when they come in faster than they save', async () => {
    const [slot] = await w.slotsFor(db, await find('Bench press'));
    await Promise.all([12, 10, 8, 7].map((reps) => w.logSet(db, { day: D, slot: slot!, values: v(60, reps), warmup: false })));
    expect((await w.dayLog(db, D)).exercises[0]!.sets.map((s) => s.reps)).toEqual([12, 10, 8, 7]);
  });
  it('knows how long timed training took, and never makes a length up', async () => {
    const t = at(D);
    await log(D, 'Bench press', [[60, 9]], { timed: { startedAt: t, endedAt: t + 40_000 } });
    await log(D, 'Bench press', [[60, 8]], { timed: { startedAt: t + 300_000, endedAt: t + 340_000 } });
    await log(D, 'Dip', [[0, 8]]);
    expect((await counted(D)).map((x) => x.endedAt - x.startedAt)).toEqual([340_000]);
    // Coming back in the evening is not one nine hour workout.
    await log(D, 'Bench press', [[60, 8]], { timed: { startedAt: t + 9 * 3_600_000, endedAt: t + 9 * 3_600_000 + 1000 } });
    expect((await counted(D)).map((x) => x.endedAt - x.startedAt)).toEqual([340_000]);
    await log('2026-11-20', 'Dip', [[0, 8]], { now: t });
    expect(await counted('2026-11-20')).toMatchObject([{ startedAt: at('2026-11-20'), endedAt: at('2026-11-20') }]);
  });
  it('tidies up after deleting sets and exercises', async () => {
    await log(D, 'Bench press', [[60, 9], [60, 8]]);
    await log(D, 'Plank', [[0, 1]]);
    const plank = (await w.dayLog(db, D)).exercises[1]!;
    await w.removeSet(db, D, plank.sets[0]!.id);
    expect(await names(D)).toEqual(['Bench press']);
    expect((await counted(D))[0]!.name).toBe('Chest');
    await w.removeFromDay(db, D, (await find('Bench press'))[0]!.id);
    expect(await counted(D)).toEqual([]);
    expect(await db.getAllAsync('SELECT id FROM sets', [])).toEqual([]);
  });
  it('keeps the name of a saved workout, and of one whose saved copy is gone', async () => {
    await saveWorkout('Push day', 'Back squat', 'Bench press');
    const [r] = await w.listRoutines(db);
    await w.logSet(db, { day: D, slot: r!.slots[0]!, values: v(100, 5), warmup: false, routine: r!, now: at(D) });
    await w.deleteRoutine(db, r!.id);
    await log(D, 'Bench press', [[60, 8]]);
    expect((await counted(D))[0]!.name).toBe(r!.name);
  });
  it('shows an exercise done twice in a day once, and can change or clear it all', async () => {
    await log(D, 'Bench press', [[60, 9]]);
    await db.runAsync('INSERT INTO workouts(name, day, started_at, ended_at) VALUES(?,?,?,?)', ['Evening', D, at(D, 21), at(D, 22)]);
    const evening = (await db.getFirstAsync<{ id: number }>("SELECT id FROM workouts WHERE name = 'Evening'", []))!.id;
    const [bench] = await find('Bench press');
    await db.runAsync('INSERT INTO workout_exercises(workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_seconds) VALUES(?,?,0,3,8,12,60)', [evening, bench!.id]);
    await db.runAsync('INSERT INTO sets(workout_exercise_id, position, weight_kg, reps, done) SELECT max(id), 0, 70, 5, 1 FROM workout_exercises', []);
    const day = await w.dayLog(db, D);
    expect(day.name).toBe('Chest, Evening');
    expect(day.exercises).toHaveLength(1);
    expect(day.exercises[0]!.sets.map((s) => s.reps)).toEqual([9, 5]);
    await w.setRest(db, D, bench!.id, 200);
    expect((await w.slotsFor(db, [bench!]))[0]).toMatchObject({ name: 'Bench press', restSeconds: 200 });
    await w.clearDay(db, D);
    expect(await counted(D)).toEqual([]);
  });
  it('repeats the exercises of a past workout', async () => {
    await log(D, 'Bench press', [[80, 5], [80, 5]]);
    await log(D, 'Dip', [[0, 9]]);
    const [past] = await counted(D);
    expect(w.planFrom((await w.getWorkout(db, past!.id))!)).toMatchObject({ id: null, name: null, slots: [{ name: 'Bench press', restSeconds: 120 }, { name: 'Dip', restSeconds: 120 }] });
    expect([...(await w.lastTimes(db)).values()].map((l) => l.sets.length)).toEqual([2, 1]);
  });
  it('saves and changes a workout', async () => {
    const id = await saveWorkout('Push day', 'Bench press', 'Dip');
    const slots = await w.slotsFor(db, await find('Plank', 'Run'));
    await w.saveRoutine(db, { id, name: 'Core', slots });
    expect(await w.listRoutines(db)).toMatchObject([{ id, name: 'Core', slots: [{ name: 'Plank', restSeconds: 60 }, { name: 'Run', restSeconds: 0 }] }]);
  });
});

describe('history and goals', () => {
  it('reads history, leaves warm-ups out, and spots records', async () => {
    const [squat] = await find('Back squat');
    await log('2026-12-01', 'Back squat', [[100, 5], [100, 5], [100, 5]]);
    await log('2026-12-08', 'Back squat', [[105, 5], [105, 5], [105, 5]]);
    const first = (await w.dayLog(db, '2026-12-08')).exercises[0]!.sets[0]!;
    await w.updateSet(db, '2026-12-08', { ...first, warmup: true });
    const sessions = await w.exerciseSessions(db, squat!.id);
    expect(sessions.map((s) => [s.sets.length, s.sets[0]!.weightKg])).toEqual([[2, 105], [3, 100]]);
    expect(await w.exerciseSessions(db, squat!.id, { before: '2026-12-08' })).toHaveLength(1);
    const before = w.recordsFrom(sessions.slice(1));
    expect(w.newRecord('weight', v(105, 5), before)).toBe('Heaviest weight');
    expect(w.newRecord('weight', v(100, 6), before)).toBe('Most reps at this weight');
    expect(w.newRecord('weight', v(80, 15), before)).toBeNull();
    expect(w.newRecord('weight', v(100, 6), w.recordsFrom(sessions))).toBe('Most reps at this weight');
    expect(w.newRecord('bodyweight', v(null, 9), w.recordsFrom([{ workoutId: 0, day: '', sets: [v(null, 8)] }]))).toBe('Most reps');
    expect(w.newRecord('weight', v(100, 5), before)).toBeNull();
    expect(w.newRecord('weight', { ...v(100, 5), seconds: 90 }, before)).toBeNull();
    expect(w.newRecord('weight', v(105, 5), w.recordsFrom([]))).toBeNull();
    expect((await counted('2026-12-08'))[0]).toMatchObject({ sets: 2, exercises: 1 });
    await log('2026-12-08', 'Dip', [[0, 9]]);
    expect(await w.newBests(db, '2026-12-08')).toBe(1);
    expect(await w.newBests(db, '2026-12-09')).toBe(0);
    await w.removeFromDay(db, '2026-12-08', (await find('Dip'))[0]!.id);
    expect(await w.setsPerMuscle(db, '2026-12-01', '2026-12-31')).toEqual([{ muscle: 'Quads', sets: 5 }]);
  });
});

describe('updating from a version with open workouts', () => {
  async function leaveOpen(name: string, done: number) {
    const r = await db.runAsync('INSERT INTO workouts(name, day, started_at) VALUES(?,?,?)', [name, '2026-12-31', at('2026-12-31')]);
    const [bench, dip] = await find('Bench press', 'Dip');
    for (const [i, e] of [bench!, dip!].entries()) {
      const x = await db.runAsync('INSERT INTO workout_exercises(workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_seconds) VALUES(?,?,?,3,8,12,120)', [r.lastInsertRowId, e.id, i]);
      for (let n = 0; n < 3; n++) await db.runAsync('INSERT INTO sets(workout_exercise_id, position, weight_kg, reps, done) VALUES(?,?,60,8,?)', [x.lastInsertRowId, n, i === 0 && n < done ? 1 : 0]);
    }
  }
  it('keeps the sets that were done and drops the rest', async () => {
    await leaveOpen('Workout', 2);
    await migrate(db);
    expect(await counted('2026-12-31')).toMatchObject([{ name: 'Chest', sets: 2 }]);
    expect((await w.dayLog(db, '2026-12-31')).exercises).toHaveLength(1);
  });
  it('drops one where nothing was logged', async () => {
    await leaveOpen('Upper A', 0);
    await migrate(db);
    expect(await db.getAllAsync('SELECT id FROM workouts', [])).toEqual([]);
  });
});

describe('workout schedule', () => {
  it('saves quick taps in order', async () => {
    await Promise.all([[0], [0, 2], [0, 2, 4]].map((days) => saveSettings(db, { schedule: { days } })));
    expect((await loadSettings(db)).schedule).toEqual({ days: [0, 2, 4] });
  });
  const old = (n: number) => db.runAsync("INSERT INTO settings(key, value) VALUES('workoutsPerWeek', ?)", [String(n)]);
  it('drops the goal nobody chose, and keeps one somebody did', async () => {
    await old(3);
    expect((await loadSettings(db)).schedule).toBeNull();
    await db.runAsync("UPDATE settings SET value = '5' WHERE key = 'workoutsPerWeek'", []);
    expect((await loadSettings(db)).schedule).toEqual({ perWeek: 5 });
    await saveSettings(db, { schedule: null });
    expect((await loadSettings(db)).schedule).toBeNull();
    expect(await loadSettings(db)).not.toHaveProperty('workoutsPerWeek');
  });
});

describe('food goals', () => {
  const store = (rows: Record<string, unknown>) => Promise.all(Object.entries(rows).map(([k, v]) => db.runAsync('INSERT INTO settings(key, value) VALUES(?,?)', [k, JSON.stringify(v)])));
  const starter = { kcal: 2000, protein: 120, carbs: 215, fat: 73 };
  it('has none until someone sets them', async () => expect((await loadSettings(db)).targets).toEqual({}));
  it('drops the starter numbers an older version saved, and keeps the rest', async () => {
    await store({ targets: { ...starter, iron: 20 }, goalsSet: true, suggest: true });
    const old = await loadSettings(db);
    expect(old.targets).toEqual({ iron: 20 });
    expect(old).not.toHaveProperty('suggest');
    // The same numbers typed from now on are somebody's choice.
    await saveSettings(db, { targets: starter });
    expect((await loadSettings(db)).targets).toEqual(starter);
  });
  it('keeps goals an older version saved after they were changed', async () => {
    await store({ targets: { ...starter, kcal: 2400 }, goalsSet: true });
    expect((await loadSettings(db)).targets).toEqual({ ...starter, kcal: 2400 });
  });
});

describe('erasing everything', () => {
  it('leaves what a new install has, and nothing else', async () => {
    const dump = async (x: Db) => Promise.all(['settings', 'foods', 'log_entries', 'routines', 'routine_exercises', 'workouts', 'workout_exercises', 'sets', 'body_weights'].map(async (t) => [t, (await x.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`, []))!.n]));
    const names = async (x: Db) => (await x.getAllAsync<{ name: string }>('SELECT name FROM exercises ORDER BY name', [])).map((e) => e.name);
    await foods.logFood(db, await getEgg(), { day: '2026-12-31', meal: 'lunch' }, { portion: '1 large', quantity: 1, amount: 50 });
    await saveWorkout('Push day', 'Bench press');
    await db.runAsync("INSERT INTO exercises(name, muscle, equipment, kind, custom) VALUES('My own', 'Chest', 'Other', 'weight', 1)", []);
    await setBodyWeight(db, '2026-12-31', 80);
    await saveSettings(db, { usdaKey: 'secret', devices: { weight: true }, setupDone: true, theme: 'dark' });
    await saveImported(db, { '2026-12-31': 80 }, '2026-12-01');
    expect((await dump(db)).filter(([, n]) => n).length).toBeGreaterThan(4);
    await eraseEverything(db);
    const fresh = await freshDb();
    expect(await dump(db)).toEqual(await dump(fresh));
    expect(await names(db)).toEqual(await names(fresh));
    expect(await loadSettings(db)).toEqual(await loadSettings(fresh));
    expect((await loadSettings(db)).setupDone).toBe(false);
  });
});

describe('devices', () => {
  it('are all off until turned on, and forget old imports', async () => {
    expect((await loadSettings(db)).devices).toEqual({});
    await saveImported(db, { '2026-11-01': 80, '2026-12-20': 81 }, '2026-12-01');
    expect(await loadImported(db)).toEqual({ '2026-12-20': 81 });
    expect(await loadSettings(db)).not.toHaveProperty('imported');
  });
});

describe('setup', () => {
  it('is only for a new install', async () => {
    expect((await loadSettings(db)).setupDone).toBe(false);
    await saveSettings(db, { setupDone: true });
    expect((await loadSettings(db)).setupDone).toBe(true);
  });
  it('leaves people who already use the app alone', async () => {
    await setBodyWeight(db, '2026-12-31', 80);
    expect((await loadSettings(db)).setupDone).toBe(true);
    const other = await freshDb();
    await saveSettings(other, { theme: 'dark' });
    expect((await loadSettings(other)).setupDone).toBe(true);
  });
  it('reads activity saved by an older version', async () => {
    const body = { sex: 'male', age: 30, ageOn: '2026-12-31', heightCm: 180, activity: 'moderate', kgPerWeek: -0.45 };
    await db.runAsync("INSERT INTO settings(key, value) VALUES('body', ?)", [JSON.stringify(body)]);
    expect((await loadSettings(db)).body).toEqual({ ...body, activity: 'low' });
    await saveSettings(db, { body: { ...body, sex: 'male', activity: 'very' } });
    expect((await loadSettings(db)).body?.activity).toBe('very');
  });
});

describe('what is going on right now', () => {
  it('remembers a running set and lined-up exercises, out of settings and backups', async () => {
    const set = { exerciseId: 3, startedAt: 1, stoppedAt: null, warmup: false, weightKg: 60 };
    await saveTimer(db, { ...IDLE, set });
    await savePending(db, { day: '2026-12-31', slots: await w.slotsFor(db, await find('Dip')), routine: null }, '2026-12-31');
    expect((await loadTimer(db)).set).toEqual(set);
    expect((await loadPending(db, '2026-12-31')).slots).toMatchObject([{ name: 'Dip' }]);
    expect((await loadPending(db, '2026-12-30')).slots).toEqual([]);
    await savePending(db, { day: '2026-12-10', slots: await w.slotsFor(db, await find('Plank')), routine: null }, '2026-12-31');
    expect((await loadPending(db, '2026-12-31')).slots).toMatchObject([{ name: 'Dip' }]);
    await savePending(db, { day: '2026-12-31', slots: [], routine: null }, '2026-12-31');
    expect((await loadPending(db, '2026-12-10')).slots).toEqual([]);
    const settings = await loadSettings(db);
    expect(settings).not.toHaveProperty('timer');
    expect(settings.schedule).toBeNull();
    expect(await exportBackup(db)).not.toMatch(/startedAt|pending/);
    await saveTimer(db, IDLE);
    expect((await loadTimer(db)).set).toBeNull();
  });
});

describe('backup', () => {
  it('round-trips everything except the USDA key', async () => {
    await saveWorkout('Push day', 'Bench press', 'Dip');
    await saveSettings(db, { unit: 'kg', usdaKey: 'secret', devices: { weight: true } });
    await saveImported(db, { '2026-12-31': 80 }, '2026-12-01');
    await setBodyWeight(db, '2026-12-31', 80);
    const json = await exportBackup(db);
    expect(json).not.toMatch(/secret|devices|imported/);
    const other = await freshDb();
    await saveSettings(other, { usdaKey: 'other-key', devices: { steps: true } });
    await importBackup(other, json);
    expect(await w.listRoutines(other)).toMatchObject([{ name: 'Push day', slots: [{ name: 'Bench press' }, { name: 'Dip' }] }]);
    expect(await bodyWeights(other, '2026-01-01')).toEqual([{ day: '2026-12-31', kg: 80 }]);
    expect(await loadSettings(other)).toMatchObject({ unit: 'kg', usdaKey: 'other-key', devices: { steps: true } });
  });
  it('changes nothing when the file is bad', async () => {
    await setBodyWeight(db, '2026-12-31', 80);
    await expect(importBackup(db, '{"app":"other"}')).rejects.toThrow('not a Tare backup');
    const broken = JSON.parse(await exportBackup(db));
    broken.tables.log_entries = [{ id: 1 }];
    await expect(importBackup(db, JSON.stringify(broken))).rejects.toThrow();
    expect(await bodyWeights(db, '2026-01-01')).toHaveLength(1);
  });
});
