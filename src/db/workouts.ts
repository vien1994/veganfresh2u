import { fromDay, type Day } from '../domain/dates';
import { nameForMuscles, type Equipment, type ExerciseKind, type Muscle, type SetValues } from '../domain/training';
import type { Program } from './exercises';
import { inOrder } from './inOrder';
import type { Db } from './types';

export type Exercise = {
  id: number; name: string; muscle: Muscle; equipment: Equipment; kind: ExerciseKind; custom: number;
  goal_weight_kg: number | null; goal_reps: number | null;
};

export const listExercises = (db: Db) => db.getAllAsync<Exercise>('SELECT * FROM exercises ORDER BY name COLLATE NOCASE', []);
export const getExercise = (db: Db, id: number) => db.getFirstAsync<Exercise>('SELECT * FROM exercises WHERE id = ?', [id]);

/** Null when the name is already taken. */
export async function addExercise(db: Db, e: { name: string; muscle: Muscle; equipment: Equipment; kind: ExerciseKind }): Promise<number | null> {
  const r = await db.runAsync('INSERT OR IGNORE INTO exercises(name, muscle, equipment, kind, custom) VALUES(?,?,?,?,1)', [e.name.trim(), e.muscle, e.equipment, e.kind]);
  return r.changes ? r.lastInsertRowId : null;
}

export async function setExerciseGoal(db: Db, id: number, goal: { weightKg: number | null; reps: number } | null) {
  await db.runAsync('UPDATE exercises SET goal_weight_kg = ?, goal_reps = ? WHERE id = ?', [goal?.weightKg ?? null, goal?.reps ?? null, id]);
}

export type Slot = { exerciseId: number; name: string; kind: ExerciseKind; sets: number; repMin: number; repMax: number; restSeconds: number };
export type Routine = { id: number; name: string; slots: Slot[]; lastDay: Day | null };

/**
 * New slots by kind. The rep range counts reps, seconds for holds, and minutes for cardio.
 */
export const defaultSlot = (kind: ExerciseKind): Pick<Slot, 'sets' | 'repMin' | 'repMax' | 'restSeconds'> =>
  kind === 'time' ? { sets: 3, repMin: 30, repMax: 60, restSeconds: 60 }
  : kind === 'cardio' ? { sets: 1, repMin: 20, repMax: 30, restSeconds: 0 }
  : { sets: 3, repMin: 8, repMax: 12, restSeconds: 120 };

export async function listRoutines(db: Db): Promise<Routine[]> {
  const routines = await db.getAllAsync<{ id: number; name: string; last_day: string | null }>(
    `SELECT r.id, r.name, (SELECT max(day) FROM workouts w WHERE w.routine_id = r.id AND w.ended_at IS NOT NULL) AS last_day
     FROM routines r ORDER BY r.position, r.id`, []);
  const slots = await db.getAllAsync<Slot & { routineId: number }>(
    `SELECT re.routine_id AS routineId, re.exercise_id AS exerciseId, e.name, e.kind, re.sets, re.rep_min AS repMin, re.rep_max AS repMax, re.rest_seconds AS restSeconds
     FROM routine_exercises re JOIN exercises e ON e.id = re.exercise_id ORDER BY re.position`, []);
  return routines.map((r) => ({ id: r.id, name: r.name, lastDay: r.last_day, slots: slots.filter((s) => s.routineId === r.id) }));
}

export async function saveRoutine(db: Db, r: { id: number | null; name: string; slots: Slot[] }): Promise<number> {
  let id = r.id ?? 0;
  await db.withTransactionAsync(async () => {
    if (r.id == null) {
      const res = await db.runAsync('INSERT INTO routines(name, position) VALUES(?, (SELECT coalesce(max(position), 0) + 1 FROM routines))', [r.name]);
      id = res.lastInsertRowId;
    } else {
      await db.runAsync('UPDATE routines SET name = ? WHERE id = ?', [r.name, r.id]);
      await db.runAsync('DELETE FROM routine_exercises WHERE routine_id = ?', [r.id]);
    }
    for (const [i, s] of r.slots.entries()) {
      await db.runAsync('INSERT INTO routine_exercises(routine_id, exercise_id, position, sets, rep_min, rep_max, rest_seconds) VALUES(?,?,?,?,?,?,?)',
        [id, s.exerciseId, i, s.sets, s.repMin, s.repMax, s.restSeconds]);
    }
  });
  return id;
}

export async function deleteRoutine(db: Db, id: number) {
  await db.runAsync('DELETE FROM routines WHERE id = ?', [id]);
}

export async function addProgram(db: Db, program: Program) {
  const byName = new Map((await listExercises(db)).map((e) => [e.name, e]));
  for (const r of program.routines) {
    const slots = r.slots.map(([name, sets, repMin, repMax, restSeconds]) => {
      const e = byName.get(name);
      if (!e) throw new Error(`Program uses an unknown exercise: ${name}`);
      return { exerciseId: e.id, name, kind: e.kind, sets, repMin, repMax, restSeconds };
    });
    await saveRoutine(db, { id: null, name: r.name, slots });
  }
}

export type WorkoutSet = SetValues & { id: number; warmup: boolean; done: boolean };
export type WorkoutExercise = {
  id: number; exercise: Exercise; targetSets: number; repMin: number; repMax: number; restSeconds: number; sets: WorkoutSet[];
};
export type Workout = { id: number; name: string; routineId: number | null; day: Day; startedAt: number; endedAt: number | null; exercises: WorkoutExercise[] };

type WorkoutRow = { id: number; name: string; routine_id: number | null; day: string; started_at: number; ended_at: number | null };

/** A list of exercises to add at once: a saved workout, or a past one. */
export type Plan = { id: number | null; name: string | null; slots: Slot[] };
const UNNAMED = 'Workout';

export async function getWorkout(db: Db, id: number): Promise<Workout | null> {
  const w = await db.getFirstAsync<WorkoutRow>('SELECT * FROM workouts WHERE id = ?', [id]);
  if (!w) return null;
  const rows = await db.getAllAsync<{ we_id: number; target_sets: number; rep_min: number; rep_max: number; rest_seconds: number } & Exercise>(
    `SELECT we.id AS we_id, we.target_sets, we.rep_min, we.rep_max, we.rest_seconds, e.*
     FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id WHERE we.workout_id = ? ORDER BY we.position, we.id`, [id]);
  const sets = await db.getAllAsync<{ id: number; we_id: number; warmup: number; weight_kg: number | null; reps: number | null; seconds: number | null; meters: number | null; done: number }>(
    `SELECT s.*, s.workout_exercise_id AS we_id FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = ? ORDER BY s.position, s.id`, [id]);
  return {
    id: w.id, name: w.name, routineId: w.routine_id, day: w.day, startedAt: w.started_at, endedAt: w.ended_at,
    exercises: rows.map(({ we_id, target_sets, rep_min, rep_max, rest_seconds, ...exercise }) => ({
      id: we_id, exercise, targetSets: target_sets, repMin: rep_min, repMax: rep_max, restSeconds: rest_seconds,
      sets: sets.filter((s) => s.we_id === we_id).map((s) => ({
        id: s.id, warmup: !!s.warmup, done: !!s.done, weightKg: s.weight_kg, reps: s.reps, seconds: s.seconds, meters: s.meters,
      })),
    })),
  };
}

/** Sets, reps and rest as last used for each exercise, or sensible defaults the first time. */
export async function slotsFor(db: Db, exercises: Exercise[]): Promise<Slot[]> {
  return Promise.all(exercises.map(async (e) => {
    const last = await db.getFirstAsync<Targets>(
      `SELECT we.target_sets AS sets, we.rep_min AS repMin, we.rep_max AS repMax, we.rest_seconds AS restSeconds FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
       WHERE we.exercise_id = ? AND w.ended_at IS NOT NULL ORDER BY w.started_at DESC LIMIT 1`, [e.id]);
    return { exerciseId: e.id, name: e.name, kind: e.kind, ...(last ?? defaultSlot(e.kind)) };
  }));
}

/** A past workout as a plan: same exercises in the same order, with as many sets as were done. */
export function planFrom(w: Workout): Plan {
  return {
    id: w.routineId, name: w.routineId != null ? w.name : null,
    slots: w.exercises.map((x) => ({
      exerciseId: x.exercise.id, name: x.exercise.name, kind: x.exercise.kind, sets: Math.max(1, x.sets.filter((s) => !s.warmup).length),
      repMin: x.repMin, repMax: x.repMax, restSeconds: x.restSeconds,
    })),
  };
}

export type LastTime = { day: Day; sets: SetValues[] };

/** The latest finished session of every exercise that has one. */
export async function lastTimes(db: Db): Promise<Map<number, LastTime>> {
  const rows = await db.getAllAsync<SetValues & { exerciseId: number; day: string }>(
    `WITH finished AS (
       SELECT we.exercise_id, we.id AS we_id, we.position AS we_position, w.day, w.started_at, s.position, s.weight_kg, s.reps, s.seconds, s.meters
       FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
       WHERE w.ended_at IS NOT NULL AND s.done = 1 AND s.warmup = 0),
     latest AS (SELECT exercise_id, max(started_at) AS at FROM finished GROUP BY exercise_id)
     SELECT f.exercise_id AS exerciseId, f.day, f.weight_kg AS weightKg, f.reps, f.seconds, f.meters
     FROM finished f JOIN latest l ON l.exercise_id = f.exercise_id AND l.at = f.started_at ORDER BY f.we_position, f.position`, []);
  const out = new Map<number, LastTime>();
  for (const { exerciseId, day, ...set } of rows) {
    const seen = out.get(exerciseId);
    if (seen) seen.sets.push(set); else out.set(exerciseId, { day, sets: [set] });
  }
  return out;
}

async function workoutName(db: Db, id: number): Promise<string> {
  const muscles = await db.getAllAsync<{ muscle: Muscle }>(
    `SELECT e.muscle FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN exercises e ON e.id = we.exercise_id
     WHERE we.workout_id = ? ORDER BY we.position, s.position`, [id]);
  return nameForMuscles(muscles.map((m) => m.muscle));
}

const workoutsOn = (db: Db, day: Day) =>
  db.getAllAsync<WorkoutRow>('SELECT * FROM workouts WHERE day = ? AND ended_at IS NOT NULL ORDER BY started_at, id', [day]);

/**
 * Runs a change to one day's log, then tidies up after it: exercises and workouts left without sets go,
 * and a name that came from the muscles trained is worked out again. Names someone chose stay.
 */
function changeDay(db: Db, day: Day, change: () => Promise<void>): Promise<void> {
  return inOrder(db, async () => {
    const auto = new Set<number>();
    for (const w of await workoutsOn(db, day)) if (w.routine_id == null && (w.name === UNNAMED || w.name === await workoutName(db, w.id))) auto.add(w.id);
    await change();
    for (const w of await workoutsOn(db, day)) {
      await db.runAsync('DELETE FROM workout_exercises WHERE workout_id = ? AND id NOT IN (SELECT workout_exercise_id FROM sets)', [w.id]);
      const left = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM workout_exercises WHERE workout_id = ?', [w.id]);
      if (!left?.n) await db.runAsync('DELETE FROM workouts WHERE id = ?', [w.id]);
      else if (auto.has(w.id) || w.name === UNNAMED) await db.runAsync('UPDATE workouts SET name = ? WHERE id = ?', [await workoutName(db, w.id), w.id]);
    }
  });
}

export type DayLog = { day: Day; name: string; exercises: WorkoutExercise[] };

/** Everything trained on a day. An exercise done twice that day shows once, with all its sets. */
export async function dayLog(db: Db, day: Day): Promise<DayLog> {
  const workouts = (await Promise.all((await workoutsOn(db, day)).map((w) => getWorkout(db, w.id)))).filter((w) => w != null);
  const byExercise = new Map<number, WorkoutExercise>();
  for (const x of workouts.flatMap((w) => w.exercises)) {
    const seen = byExercise.get(x.exercise.id);
    byExercise.set(x.exercise.id, seen ? { ...x, sets: [...seen.sets, ...x.sets] } : x);
  }
  return { day, name: [...new Set(workouts.map((w) => w.name))].join(', '), exercises: [...byExercise.values()] };
}

/** Two timed sets further apart than this are two visits to the gym, not one long one. */
const SAME_VISIT = 3 * 3_600_000;

/**
 * Adds a set to a day's log and saves it at once. There is no workout to start or finish: the first set of a day creates one.
 * `timed` stretches the workout's length. Without it the length stays unknown, never the time spent typing.
 */
export async function logSet(db: Db, entry: {
  day: Day; slot: Slot; values: SetValues; warmup: boolean; timed?: { startedAt: number; endedAt: number }; routine?: { id: number; name: string } | null; now?: number;
}) {
  const { day, slot, values: v, warmup, timed, routine, now = Date.now() } = entry;
  await changeDay(db, day, async () => {
    const workouts = await workoutsOn(db, day);
    let workout = workouts[workouts.length - 1];
    let row = await db.getFirstAsync<{ id: number; workout_id: number }>(
      `SELECT we.id, we.workout_id FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
       WHERE w.day = ? AND w.ended_at IS NOT NULL AND we.exercise_id = ? ORDER BY w.started_at DESC, we.position DESC LIMIT 1`, [day, slot.exerciseId]);
    if (row) workout = workouts.find((w) => w.id === row!.workout_id);
    if (!workout) {
      // A past day gets the current time of day, which only decides the order of things.
      const at = fromDay(day), clock = new Date(timed?.startedAt ?? now);
      at.setHours(clock.getHours(), clock.getMinutes(), clock.getSeconds(), clock.getMilliseconds());
      const start = at.getTime();
      const created = await db.runAsync('INSERT INTO workouts(routine_id, name, day, started_at, ended_at) VALUES(?,?,?,?,?)',
        [routine?.id ?? null, routine?.name ?? UNNAMED, day, start, timed ? start + timed.endedAt - timed.startedAt : start]);
      workout = (await workoutsOn(db, day)).find((w) => w.id === created.lastInsertRowId)!;
    } else if (timed && workout.ended_at! > workout.started_at && timed.startedAt - workout.ended_at! < SAME_VISIT) {
      await db.runAsync('UPDATE workouts SET ended_at = max(ended_at, ?) WHERE id = ?', [timed.endedAt, workout.id]);
    }
    if (!row) {
      const next = await db.getFirstAsync<{ n: number }>('SELECT coalesce(max(position), -1) + 1 AS n FROM workout_exercises WHERE workout_id = ?', [workout.id]);
      const created = await db.runAsync('INSERT INTO workout_exercises(workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_seconds) VALUES(?,?,?,?,?,?,?)',
        [workout.id, slot.exerciseId, next?.n ?? 0, slot.sets, slot.repMin, slot.repMax, slot.restSeconds]);
      row = { id: created.lastInsertRowId, workout_id: workout.id };
    }
    await db.runAsync(
      `INSERT INTO sets(workout_exercise_id, position, warmup, weight_kg, reps, seconds, meters, done)
       VALUES(?, (SELECT coalesce(max(position), -1) + 1 FROM sets WHERE workout_exercise_id = ?), ?,?,?,?,?,1)`,
      [row.id, row.id, warmup ? 1 : 0, v.weightKg, v.reps, v.seconds, v.meters]);
  });
}

export const updateSet = (db: Db, day: Day, s: WorkoutSet) => changeDay(db, day, async () => {
  await db.runAsync('UPDATE sets SET warmup=?, weight_kg=?, reps=?, seconds=?, meters=? WHERE id=?', [s.warmup ? 1 : 0, s.weightKg, s.reps, s.seconds, s.meters, s.id]);
});

export const removeSet = (db: Db, day: Day, id: number) => changeDay(db, day, async () => { await db.runAsync('DELETE FROM sets WHERE id = ?', [id]); });

/** Takes an exercise and its sets out of a day. */
export const removeFromDay = (db: Db, day: Day, exerciseId: number) => changeDay(db, day, async () => {
  await db.runAsync('DELETE FROM workout_exercises WHERE exercise_id = ? AND workout_id IN (SELECT id FROM workouts WHERE day = ?)', [exerciseId, day]);
});

export const clearDay = (db: Db, day: Day) => changeDay(db, day, async () => { await db.runAsync('DELETE FROM workouts WHERE day = ?', [day]); });

export type Targets = Pick<Slot, 'sets' | 'repMin' | 'repMax' | 'restSeconds'>;

export const setTargets = (db: Db, day: Day, exerciseId: number, t: Targets) => changeDay(db, day, async () => {
  await db.runAsync('UPDATE workout_exercises SET target_sets=?, rep_min=?, rep_max=?, rest_seconds=? WHERE exercise_id = ? AND workout_id IN (SELECT id FROM workouts WHERE day = ?)',
    [t.sets, t.repMin, t.repMax, t.restSeconds, exerciseId, day]);
});

/** Up to version 1.2 a workout stayed open until finished. Turns one left open into an ordinary log, keeping every set that was done. */
export async function closeOpenWorkouts(db: Db) {
  const open = await db.getAllAsync<WorkoutRow>('SELECT * FROM workouts WHERE ended_at IS NULL', []);
  if (!open.length) return;
  await db.withTransactionAsync(async () => {
    for (const w of open) {
      await db.runAsync('DELETE FROM sets WHERE done = 0 AND workout_exercise_id IN (SELECT id FROM workout_exercises WHERE workout_id = ?)', [w.id]);
      await db.runAsync('DELETE FROM workout_exercises WHERE workout_id = ? AND id NOT IN (SELECT workout_exercise_id FROM sets)', [w.id]);
      const left = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM workout_exercises WHERE workout_id = ?', [w.id]);
      if (left?.n) await db.runAsync('UPDATE workouts SET ended_at = started_at, name = ? WHERE id = ?', [w.name === UNNAMED ? await workoutName(db, w.id) : w.name, w.id]);
      else await db.runAsync('DELETE FROM workouts WHERE id = ?', [w.id]);
    }
  });
}

export type Session = { workoutId: number; day: Day; sets: SetValues[] };

/** Finished sessions of one exercise, newest first, warm-ups left out. */
export async function exerciseSessions(db: Db, exerciseId: number, opts: { limit?: number; before?: Day } = {}): Promise<Session[]> {
  const workouts = await db.getAllAsync<{ id: number; day: string }>(
    `SELECT DISTINCT w.id, w.day, w.started_at FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN sets s ON s.workout_exercise_id = we.id
     WHERE we.exercise_id = ? AND w.ended_at IS NOT NULL AND s.done = 1 AND s.warmup = 0 AND w.day < ?
     ORDER BY w.started_at DESC LIMIT ?`, [exerciseId, opts.before ?? '9999-12-31', opts.limit ?? 1000]);
  if (!workouts.length) return [];
  const sets = await db.getAllAsync<SetValues & { workoutId: number }>(
    `SELECT we.workout_id AS workoutId, s.weight_kg AS weightKg, s.reps, s.seconds, s.meters
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.exercise_id = ? AND s.done = 1 AND s.warmup = 0 AND we.workout_id IN (${workouts.map(() => '?').join(',')})
     ORDER BY we.position, s.position, s.id`, [exerciseId, ...workouts.map((w) => w.id)]);
  return workouts.map((w) => ({
    workoutId: w.id, day: w.day,
    sets: sets.filter((s) => s.workoutId === w.id).map(({ workoutId: _w, ...v }) => v),
  }));
}

export type WorkoutSummary = { id: number; name: string; day: Day; startedAt: number; endedAt: number; sets: number; exercises: number };

export const workoutsBetween = (db: Db, from: Day, to: Day) =>
  db.getAllAsync<WorkoutSummary>(
    `SELECT w.id, w.name, w.day, w.started_at AS startedAt, w.ended_at AS endedAt,
       count(s.id) AS sets, count(DISTINCT CASE WHEN s.id IS NOT NULL THEN we.exercise_id END) AS exercises
     FROM workouts w LEFT JOIN workout_exercises we ON we.workout_id = w.id LEFT JOIN sets s ON s.workout_exercise_id = we.id AND s.warmup = 0
     WHERE w.ended_at IS NOT NULL AND w.day >= ? AND w.day <= ? GROUP BY w.id ORDER BY w.started_at DESC`, [from, to]);

export const setsPerMuscle = (db: Db, from: Day, to: Day) =>
  db.getAllAsync<{ muscle: Muscle; sets: number }>(
    `SELECT e.muscle, count(*) AS sets FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
     WHERE w.ended_at IS NOT NULL AND s.done = 1 AND s.warmup = 0 AND e.muscle != 'Cardio' AND w.day >= ? AND w.day <= ?
     GROUP BY e.muscle ORDER BY sets DESC`, [from, to]);

/** Exercises with history, most recently trained first. */
export const trainedExercises = (db: Db) =>
  db.getAllAsync<Exercise & { sessions: number; last_day: string }>(
    `SELECT e.*, count(DISTINCT w.id) AS sessions, max(w.day) AS last_day FROM exercises e
     JOIN workout_exercises we ON we.exercise_id = e.id JOIN workouts w ON w.id = we.workout_id
     WHERE w.ended_at IS NOT NULL GROUP BY e.id ORDER BY max(w.started_at) DESC, sessions DESC`, []);

export type Records = { /** Every set with a weight, to compare reps at the same one. */ loaded: { weightKg: number; reps: number }[]; heaviestKg: number | null; mostReps: number | null; longestSeconds: number | null; farthestMeters: number | null };

export function recordsFrom(sessions: Session[]): Records {
  const all = sessions.flatMap((s) => s.sets);
  const max = (xs: (number | null)[]) => xs.reduce<number | null>((m, x) => (x != null && x > 0 && (m == null || x > m) ? x : m), null);
  return {
    loaded: all.flatMap((s) => (s.weightKg && s.reps ? [{ weightKg: s.weightKg, reps: s.reps }] : [])),
    heaviestKg: max(all.filter((s) => s.reps).map((s) => s.weightKg)), mostReps: max(all.map((s) => s.reps)),
    longestSeconds: max(all.map((s) => s.seconds)), farthestMeters: max(all.map((s) => s.meters)),
  };
}

/** What this set beats, or null. The first session of an exercise sets the baseline, not records. */
export function newRecord(kind: ExerciseKind, set: SetValues, before: Records): string | null {
  const beats = (v: number | null, old: number | null) => v != null && old != null && v > old + 1e-6;
  if (kind === 'time') return beats(set.seconds, before.longestSeconds) ? 'Longest hold' : null;
  if (kind === 'cardio') return beats(set.meters, before.farthestMeters) ? 'Farthest distance' : null;
  if (set.reps && beats(set.weightKg, before.heaviestKg)) return 'Heaviest weight';
  if (set.weightKg && set.reps) {
    const { weightKg, reps } = set;
    // Only for a weight used before: fifteen reps with a weight never tried is a lighter set, not a feat.
    const tried = before.loaded.some((s) => Math.abs(s.weightKg - weightKg) < 0.01);
    return tried && before.loaded.every((s) => s.weightKg < weightKg - 0.01 || s.reps < reps) ? 'Most reps at this weight' : null;
  }
  if (kind === 'bodyweight' && beats(set.reps, before.mostReps)) return 'Most reps';
  return null;
}

/** How many exercises got a new best since a day, each counted once. */
export async function newBests(db: Db, since: Day): Promise<number> {
  const recent = (await trainedExercises(db)).filter((e) => e.last_day >= since);
  const beaten = await Promise.all(recent.map(async (e) => {
    const sessions = await exerciseSessions(db, e.id);
    const before = recordsFrom(sessions.filter((s) => s.day < since));
    return sessions.some((s) => s.day >= since && s.sets.some((x) => newRecord(e.kind, x, before)));
  }));
  return beaten.filter(Boolean).length;
}

/** Every exercise with a goal, and how far along it is. */
export async function liftGoals(db: Db) {
  const withGoals = (await listExercises(db)).filter((e) => e.goal_reps != null);
  return Promise.all(withGoals.map(async (e) => ({ e, ...goalProgress(e, await exerciseSessions(db, e.id))! })));
}

/** 0 to 1 progress to a goal. For a weight, by the heaviest already lifted for at least that many reps. */
export function goalProgress(e: Exercise, sessions: Session[]): { fraction: number; reached: boolean; /** Kilograms for a weight goal, else reps or seconds. */ best: number } | null {
  if (e.goal_reps == null) return null;
  const sets = sessions.flatMap((s) => s.sets);
  if (e.goal_weight_kg == null) {
    const best = Math.max(0, ...sets.map((s) => (e.kind === 'time' ? s.seconds : s.reps) ?? 0));
    return { fraction: Math.min(1, best / e.goal_reps), reached: best >= e.goal_reps, best };
  }
  const bestKg = Math.max(0, ...sets.filter((s) => (s.reps ?? 0) >= e.goal_reps!).map((s) => s.weightKg ?? 0));
  const reached = bestKg >= e.goal_weight_kg - 1e-6;
  return { fraction: reached ? 1 : Math.min(0.99, bestKg / e.goal_weight_kg), reached, best: bestKg };
}
