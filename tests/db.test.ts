import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '../src/db/backup';
import { PROGRAMS } from '../src/db/exercises';
import * as foods from '../src/db/foods';
import { loadSettings, saveSettings, setBodyWeight, bodyWeights, loadClock, saveClock } from '../src/db/settings';
import * as w from '../src/db/workouts';
import type { Db } from '../src/db/types';
import { freshDb, usdaDb } from './nodeDb';

let db: Db;
beforeEach(async () => { db = await freshDb(); });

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
    const egg = (await foods.getUsdaFood(usda, '1123'))!;
    expect(egg.nutrients).toMatchObject({ kcal: 143, choline: 293.8, vitD: 2 });
    expect('transFat' in egg.nutrients).toBe(false);
  });
});

describe('food log', () => {
  const day = '2026-12-31';
  const log = async (q = 2) => {
    const egg = (await foods.getUsdaFood(usdaDb(), '1123'))!;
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
    expect((await foods.getEntry(db, id))!.foodId).toBeNull();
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

describe('workouts', () => {
  const T0 = new Date(2026, 11, 1, 18).getTime();
  const DAY = 86_400_000;
  async function train(routine: w.Routine, at: number, weightKg: number, reps: number) {
    const id = await w.startWorkout(db, routine, at);
    const workout = (await w.getWorkout(db, id))!;
    for (const s of workout.exercises[0]!.sets) await w.updateSet(db, { ...s, weightKg, reps, done: true });
    await w.finishWorkout(db, id, at + 3_600_000);
    return id;
  }
  it('installs every program', async () => {
    for (const p of PROGRAMS) await w.addProgram(db, p);
    expect(await w.listRoutines(db)).toHaveLength(9);
  });
  it('rotates to the routine done longest ago', async () => {
    await w.addProgram(db, PROGRAMS[0]!);
    let routines = await w.listRoutines(db);
    expect(w.nextRoutine(routines)!.name).toBe('Full body A');
    await train(routines[0]!, T0, 100, 5);
    routines = await w.listRoutines(db);
    expect(w.nextRoutine(routines)!.name).toBe('Full body B');
    await train(routines[1]!, T0 + 2 * DAY, 100, 5);
    expect(w.nextRoutine(await w.listRoutines(db))!.name).toBe('Full body A');
  });
  it('resumes an open workout rather than starting a second', async () => {
    const a = await w.startWorkout(db, null);
    expect(await w.startWorkout(db, null)).toBe(a);
  });
  it('drops unfinished sets on finish, and empty workouts entirely', async () => {
    await w.addProgram(db, PROGRAMS[0]!);
    const [r] = await w.listRoutines(db);
    const id = await train(r!, T0, 100, 5);
    const done = (await w.getWorkout(db, id))!;
    expect(done.exercises).toHaveLength(1);
    expect(done.exercises[0]!.sets).toHaveLength(3);
    const empty = await w.startWorkout(db, r!);
    expect(await w.finishWorkout(db, empty)).toBe(false);
    expect(await w.getWorkout(db, empty)).toBeNull();
    expect(await db.getAllAsync('SELECT id FROM sets', [])).toHaveLength(3);
  });
  it('reads history, leaves warm-ups out, and spots records', async () => {
    await w.addProgram(db, PROGRAMS[0]!);
    const [r] = await w.listRoutines(db);
    const squat = r!.slots[0]!.exerciseId;
    await train(r!, T0, 100, 5);
    const id = await train(r!, T0 + 7 * DAY, 105, 5);
    const first = (await w.getWorkout(db, id))!.exercises[0]!.sets[0]!;
    await w.updateSet(db, { ...first, warmup: true });
    const sessions = await w.exerciseSessions(db, squat);
    expect(sessions.map((s) => [s.sets.length, s.sets[0]!.weightKg])).toEqual([[2, 105], [3, 100]]);
    const before = w.recordsFrom(sessions.slice(1));
    const set = { weightKg: 105, reps: 5, seconds: null, meters: null };
    expect(w.newRecord('weight', set, before)).toBe('Heaviest weight');
    expect(w.newRecord('weight', { ...set, weightKg: 100, reps: 6 }, before)).toBe('Best estimated max');
    expect(w.newRecord('weight', { ...set, weightKg: 100 }, before)).toBeNull();
    expect(w.newRecord('weight', set, w.recordsFrom([]))).toBeNull();
    const [last] = await w.workoutsBetween(db, '2026-12-08', '2026-12-08');
    expect(last).toMatchObject({ sets: 2, volumeKg: 1050 });
    expect(await w.setsPerMuscle(db, '2026-12-01', '2026-12-31')).toEqual([{ muscle: 'Quads', sets: 5 }]);
  });
  it('tracks an exercise goal', async () => {
    await w.addProgram(db, PROGRAMS[0]!);
    const [r] = await w.listRoutines(db);
    const squat = r!.slots[0]!.exerciseId;
    await train(r!, T0, 100, 5);
    await w.setExerciseGoal(db, squat, { weightKg: 140, reps: 1 });
    const e = (await w.getExercise(db, squat))!;
    const g = w.goalProgress(e, await w.exerciseSessions(db, squat))!;
    expect(g.reached).toBe(false);
    expect(g.fraction).toBeCloseTo(116.67 / 140, 3);
    await train(r!, T0 + DAY, 140, 1);
    expect(w.goalProgress(e, await w.exerciseSessions(db, squat))).toEqual({ fraction: 1, reached: true });
  });
  it('keeps workout history when its routine is deleted', async () => {
    await w.addProgram(db, PROGRAMS[0]!);
    const [r] = await w.listRoutines(db);
    const id = await train(r!, T0, 100, 5);
    await w.deleteRoutine(db, r!.id);
    expect((await w.getWorkout(db, id))!.routineId).toBeNull();
  });
});

describe('workouts you build yourself', () => {
  const T0 = new Date(2026, 11, 1, 18).getTime();
  const DAY = 86_400_000;
  const find = async (...names: string[]) => { const all = await w.listExercises(db); return names.map((n) => all.find((e) => e.name === n)!); };
  const v = (weightKg: number, reps: number, warmup = false) => ({ weightKg, reps, seconds: null, meters: null, warmup });
  const active = async () => (await w.getWorkout(db, (await w.activeWorkoutId(db))!))!;
  const names = async () => (await active()).exercises.map((x) => x.exercise.name);

  it('starts from hand-picked exercises and names itself after the muscles', async () => {
    const picks = await find('Bench press', 'Lat pulldown');
    const id = await w.startWorkout(db, { id: null, name: null, slots: await w.slotsFor(db, picks) }, T0);
    const [bench, lat] = (await active()).exercises;
    for (let i = 0; i < 3; i++) await w.logSet(db, bench!.id, v(60, 8));
    await w.logSet(db, lat!.id, v(50, 10));
    await w.finishWorkout(db, id, T0 + 1);
    expect((await w.getWorkout(db, id))!.name).toBe('Chest and back');
  });
  it('starts empty and grows as you go', async () => {
    const id = await w.startWorkout(db, null);
    await w.addToWorkout(db, id, await find('Hip thrust', 'Plank'));
    await w.addToWorkout(db, id, await find('Run'));
    expect(await names()).toEqual(['Hip thrust', 'Plank', 'Run']);
  });
  it('fills planned sets, then adds extras, and keeps warm-ups on top of the plan', async () => {
    const id = await w.startWorkout(db, null);
    await w.addToWorkout(db, id, await find('Bench press'));
    const we = (await active()).exercises[0]!.id;
    await w.logSet(db, we, v(40, 10, true));
    for (let i = 0; i < 4; i++) await w.logSet(db, we, v(60, 8 - i));
    const sets = (await active()).exercises[0]!.sets;
    expect(sets.map((s) => [s.warmup, s.reps, s.done])).toEqual([[true, 10, true], [false, 8, true], [false, 7, true], [false, 6, true], [false, 5, true]]);
  });
  it('changes the number of sets without losing finished ones', async () => {
    const id = await w.startWorkout(db, null);
    await w.addToWorkout(db, id, await find('Bench press'));
    const we = (await active()).exercises[0]!.id;
    const t = { repMin: 5, repMax: 5, restSeconds: 60 };
    await w.logSet(db, we, v(60, 8));
    await w.logSet(db, we, v(60, 8));
    await w.setTargets(db, we, { sets: 5, ...t });
    expect((await active()).exercises[0]!.sets.map((s) => s.done)).toEqual([true, true, false, false, false]);
    await w.setTargets(db, we, { sets: 1, ...t });
    expect((await active()).exercises[0]!.sets.map((s) => s.done)).toEqual([true, true]);
  });
  it('swaps in place, or after the old one once sets are done', async () => {
    const id = await w.startWorkout(db, null);
    await w.addToWorkout(db, id, await find('Bench press', 'Lat pulldown', 'Plank'));
    const [dip, curl] = await find('Dip', 'Hammer curl');
    await w.swapExercise(db, (await active()).exercises[1]!.id, dip!);
    expect(await names()).toEqual(['Bench press', 'Dip', 'Plank']);
    const bench = (await active()).exercises[0]!.id;
    await w.logSet(db, bench, v(60, 8));
    await w.swapExercise(db, bench, curl!);
    expect(await names()).toEqual(['Bench press', 'Hammer curl', 'Dip', 'Plank']);
    expect((await active()).exercises[0]!).toMatchObject({ targetSets: 1, sets: [{ done: true }] });
  });
  it('reorders', async () => {
    const id = await w.startWorkout(db, null);
    await w.addToWorkout(db, id, await find('Bench press', 'Dip', 'Plank'));
    const ids = (await active()).exercises.map((x) => x.id);
    await w.reorderExercises(db, [ids[2]!, ids[0]!, ids[1]!]);
    expect(await names()).toEqual(['Plank', 'Bench press', 'Dip']);
  });
  it('repeats a past workout and remembers its sets and rest', async () => {
    const id = await w.startWorkout(db, null, T0);
    await w.addToWorkout(db, id, await find('Bench press', 'Dip'));
    const [bench, dip] = (await active()).exercises;
    await w.setTargets(db, bench!.id, { sets: 2, repMin: 3, repMax: 5, restSeconds: 200 });
    for (let i = 0; i < 2; i++) await w.logSet(db, bench!.id, v(80, 5));
    await w.logSet(db, dip!.id, v(0, 9));
    await w.finishWorkout(db, id, T0 + 1);
    const plan = w.planFrom((await w.getWorkout(db, id))!);
    expect(plan).toMatchObject({ id: null, name: null, slots: [{ name: 'Bench press', sets: 2, repMin: 3, repMax: 5, restSeconds: 200 }, { name: 'Dip', sets: 1 }] });
    await w.startWorkout(db, plan, T0 + DAY);
    expect(await names()).toEqual(['Bench press', 'Dip']);
    expect((await w.slotsFor(db, await find('Bench press')))[0]).toMatchObject({ sets: 2, restSeconds: 200 });
    const last = await w.lastTimes(db);
    expect([...last.values()].map((l) => l.sets.length)).toEqual([2, 1]);
  });
});

describe('logging styles', () => {
  const T0 = new Date(2026, 11, 20, 18, 30).getTime();
  async function log(at: number, v: { weightKg: number; reps: number; seconds: number | null }, timed: boolean) {
    const bench = (await w.listExercises(db)).find((e) => e.name === 'Bench press')!;
    const id = await w.startWorkout(db, { id: null, name: null, slots: await w.slotsFor(db, [bench]) }, at);
    await w.logSet(db, (await w.getWorkout(db, id))!.exercises[0]!.id, { ...v, meters: null, warmup: false });
    return { id, bench, finish: () => w.finishWorkout(db, id, at + 3_000_000, timed) };
  }
  it('asks for a style until one is picked', async () => {
    expect((await loadSettings(db)).logStyle).toBeNull();
    await saveSettings(db, { logStyle: 'timer' });
    expect((await loadSettings(db)).logStyle).toBe('timer');
  });
  it('keeps how long a set took without mistaking it for a hold', async () => {
    const { id, bench, finish } = await log(T0, { weightKg: 60, reps: 9, seconds: 42 }, true);
    await finish();
    const workout = (await w.getWorkout(db, id))!;
    expect(workout.exercises[0]!.sets).toHaveLength(1);
    expect(workout.exercises[0]!.sets[0]).toMatchObject({ reps: 9, seconds: 42 });
    expect(workout.endedAt! - workout.startedAt).toBe(3_000_000);
    const before = w.recordsFrom(await w.exerciseSessions(db, bench.id));
    expect(w.newRecord('weight', { weightKg: 60, reps: 9, seconds: 90, meters: null }, before)).toBeNull();
  });
  it('logs a past day, with no length when nothing was timed', async () => {
    const { id, finish } = await log(T0, { weightKg: 60, reps: 9, seconds: null }, false);
    await w.setWorkoutDay(db, id, '2026-12-15');
    await finish();
    const workout = (await w.getWorkout(db, id))!;
    expect(workout.day).toBe('2026-12-15');
    expect(workout.startedAt).toBe(new Date(2026, 11, 15, 18, 30).getTime());
    expect(workout.endedAt).toBe(workout.startedAt);
  });
  it('remembers a running set, for its own workout only, and out of backups', async () => {
    const set = { exercise: 3, startedAt: T0, stoppedAt: null, warmup: false, weightKg: 60 };
    await saveClock(db, { workoutId: 7, set, rest: null });
    expect((await loadClock(db, 7)).set).toEqual(set);
    expect((await loadClock(db, 8)).set).toBeNull();
    expect(await loadSettings(db)).not.toHaveProperty('clock');
    expect(await exportBackup(db)).not.toContain('startedAt');
    await saveClock(db, { workoutId: 7, set: null, rest: null });
    expect((await loadClock(db, 7)).set).toBeNull();
  });
});

describe('backup', () => {
  it('round-trips everything except the USDA key', async () => {
    await w.addProgram(db, PROGRAMS[1]!);
    await saveSettings(db, { unit: 'kg', usdaKey: 'secret' });
    await setBodyWeight(db, '2026-12-31', 80);
    const json = await exportBackup(db);
    expect(json).not.toContain('secret');
    const other = await freshDb();
    await saveSettings(other, { usdaKey: 'other-key' });
    await importBackup(other, json);
    expect(await w.listRoutines(other)).toHaveLength(4);
    expect(await bodyWeights(other, '2026-01-01')).toEqual([{ day: '2026-12-31', kg: 80 }]);
    expect(await loadSettings(other)).toMatchObject({ unit: 'kg', usdaKey: 'other-key' });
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
