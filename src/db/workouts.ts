import { fromDay, toDay, type Day } from '../domain/dates';
import { best1Rm, estimate1Rm, nameForMuscles, volumeKg, type Equipment, type ExerciseKind, type Muscle, type SetValues } from '../domain/training';
import type { Program } from './exercises';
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

/** Rotation: the routine done longest ago, or never, in list order. */
export function nextRoutine(routines: Routine[]): Routine | null {
  return routines.reduce<Routine | null>((best, r) => (!best || (r.lastDay ?? '') < (best.lastDay ?? '') ? r : best), null);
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

async function insertWorkoutExercise(db: Db, workoutId: number, s: Slot, position: number) {
  const r = await db.runAsync(
    'INSERT INTO workout_exercises(workout_id, exercise_id, position, target_sets, rep_min, rep_max, rest_seconds) VALUES(?,?,?,?,?,?,?)',
    [workoutId, s.exerciseId, position, s.sets, s.repMin, s.repMax, s.restSeconds]);
  for (let i = 0; i < s.sets; i++) await db.runAsync('INSERT INTO sets(workout_exercise_id, position) VALUES(?,?)', [r.lastInsertRowId, i]);
}

/** What to start: a saved workout, a past one, or a hand-picked list. Without a name it is named after its muscles when finished. */
export type Plan = { id: number | null; name: string | null; slots: Slot[] };
const UNNAMED = 'Workout';

/** Saved from the first tap, so a killed app never loses a session. */
export async function startWorkout(db: Db, plan: Plan | null, now = Date.now()): Promise<number> {
  const open = await activeWorkoutId(db);
  if (open != null) return open;
  let id = 0;
  await db.withTransactionAsync(async () => {
    const r = await db.runAsync('INSERT INTO workouts(routine_id, name, day, started_at) VALUES(?,?,?,?)',
      [plan?.id ?? null, plan?.name ?? UNNAMED, toDay(new Date(now)), now]);
    id = r.lastInsertRowId;
    for (const [i, s] of (plan?.slots ?? []).entries()) await insertWorkoutExercise(db, id, s, i);
  });
  return id;
}

export async function activeWorkoutId(db: Db): Promise<number | null> {
  return (await db.getFirstAsync<{ id: number }>('SELECT id FROM workouts WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1', []))?.id ?? null;
}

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

export async function updateSet(db: Db, s: WorkoutSet) {
  await db.runAsync('UPDATE sets SET warmup=?, weight_kg=?, reps=?, seconds=?, meters=?, done=? WHERE id=?',
    [s.warmup ? 1 : 0, s.weightKg, s.reps, s.seconds, s.meters, s.done ? 1 : 0, s.id]);
}

/** Records a set in the next open slot, or as an extra one when every planned set is done. */
export async function logSet(db: Db, workoutExerciseId: number, v: SetValues & { warmup: boolean }) {
  await db.withTransactionAsync(async () => {
    // A warm-up is on top of the plan, so it must not use up one of the planned sets.
    const open = v.warmup ? null : await db.getFirstAsync<{ id: number }>('SELECT id FROM sets WHERE workout_exercise_id = ? AND done = 0 ORDER BY position, id LIMIT 1', [workoutExerciseId]);
    const values = [v.warmup ? 1 : 0, v.weightKg, v.reps, v.seconds, v.meters];
    if (open) {
      await db.runAsync('UPDATE sets SET warmup=?, weight_kg=?, reps=?, seconds=?, meters=?, done=1 WHERE id=?', [...values, open.id]);
      return;
    }
    const last = await db.getFirstAsync<{ position: number }>('SELECT coalesce(max(position), -1) AS position FROM sets WHERE workout_exercise_id = ? AND done = 1', [workoutExerciseId]);
    const at = (last?.position ?? -1) + 1;
    await db.runAsync('UPDATE sets SET position = position + 1 WHERE workout_exercise_id = ? AND position >= ?', [workoutExerciseId, at]);
    await db.runAsync('INSERT INTO sets(workout_exercise_id, position, warmup, weight_kg, reps, seconds, meters, done) VALUES(?,?,?,?,?,?,?,1)', [workoutExerciseId, at, ...values]);
  });
}

export type Targets = Pick<Slot, 'sets' | 'repMin' | 'repMax' | 'restSeconds'>;

/** Changes the plan for one exercise. Sets already done always stay. */
export async function setTargets(db: Db, workoutExerciseId: number, t: Targets) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE workout_exercises SET target_sets=?, rep_min=?, rep_max=?, rest_seconds=? WHERE id=?', [t.sets, t.repMin, t.repMax, t.restSeconds, workoutExerciseId]);
    await fillOpenSets(db, workoutExerciseId, t.sets);
  });
}

async function fillOpenSets(db: Db, workoutExerciseId: number, sets: number) {
  await db.runAsync('DELETE FROM sets WHERE workout_exercise_id = ? AND done = 0', [workoutExerciseId]);
  const row = await db.getFirstAsync<{ working: number; next: number }>(
    'SELECT coalesce(sum(warmup = 0), 0) AS working, coalesce(max(position), -1) + 1 AS next FROM sets WHERE workout_exercise_id = ?', [workoutExerciseId]);
  for (let i = 0; i < sets - (row?.working ?? 0); i++) await db.runAsync('INSERT INTO sets(workout_exercise_id, position) VALUES(?,?)', [workoutExerciseId, (row?.next ?? 0) + i]);
}

export async function removeSet(db: Db, id: number) {
  await db.runAsync('DELETE FROM sets WHERE id = ?', [id]);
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

export async function addToWorkout(db: Db, workoutId: number, exercises: Exercise[]) {
  const slots = await slotsFor(db, exercises);
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ n: number }>('SELECT coalesce(max(position), -1) + 1 AS n FROM workout_exercises WHERE workout_id = ?', [workoutId]);
    for (const [i, s] of slots.entries()) await insertWorkoutExercise(db, workoutId, s, (row?.n ?? 0) + i);
  });
}

/** Replaces an exercise in place. If some sets are done they stay under the old one, and the new one follows it. */
export async function swapExercise(db: Db, workoutExerciseId: number, e: Exercise) {
  const [slot] = await slotsFor(db, [e]);
  await db.withTransactionAsync(async () => {
    const old = await db.getFirstAsync<{ workout_id: number; position: number; done: number }>(
      'SELECT workout_id, position, (SELECT count(*) FROM sets WHERE workout_exercise_id = we.id AND done = 1 AND warmup = 0) AS done FROM workout_exercises we WHERE id = ?', [workoutExerciseId]);
    if (!old || !slot) return;
    const any = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM sets WHERE workout_exercise_id = ? AND done = 1', [workoutExerciseId]);
    if (any?.n) {
      await db.runAsync('UPDATE workout_exercises SET target_sets = ? WHERE id = ?', [old.done, workoutExerciseId]);
      await db.runAsync('DELETE FROM sets WHERE workout_exercise_id = ? AND done = 0', [workoutExerciseId]);
      await db.runAsync('UPDATE workout_exercises SET position = position + 1 WHERE workout_id = ? AND position > ?', [old.workout_id, old.position]);
      await insertWorkoutExercise(db, old.workout_id, slot, old.position + 1);
    } else {
      await db.runAsync('DELETE FROM workout_exercises WHERE id = ?', [workoutExerciseId]);
      await insertWorkoutExercise(db, old.workout_id, slot, old.position);
    }
  });
}

/** Puts a workout's exercises in this order. */
export async function reorderExercises(db: Db, workoutExerciseIds: number[]) {
  await db.withTransactionAsync(async () => {
    for (const [i, id] of workoutExerciseIds.entries()) await db.runAsync('UPDATE workout_exercises SET position = ? WHERE id = ?', [i, id]);
  });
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

export async function removeExerciseFromWorkout(db: Db, workoutExerciseId: number) {
  await db.runAsync('DELETE FROM workout_exercises WHERE id = ?', [workoutExerciseId]);
}

/** Moves a workout to another day, keeping its time of day, for logging something after the fact. */
export async function setWorkoutDay(db: Db, id: number, day: Day) {
  const w = await db.getFirstAsync<{ started_at: number }>('SELECT started_at FROM workouts WHERE id = ?', [id]);
  if (!w) return;
  const was = new Date(w.started_at), at = fromDay(day);
  at.setHours(was.getHours(), was.getMinutes(), was.getSeconds(), was.getMilliseconds());
  await db.runAsync('UPDATE workouts SET day = ?, started_at = ? WHERE id = ?', [day, at.getTime(), id]);
}

/**
 * Keeps completed sets only. Returns false, and discards the workout, if there were none.
 * An untimed workout ends when it started, so its length reads as unknown, not as the time spent typing.
 */
export async function finishWorkout(db: Db, id: number, now = Date.now(), timed = true): Promise<boolean> {
  let kept = false;
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM sets WHERE done = 0 AND workout_exercise_id IN (SELECT id FROM workout_exercises WHERE workout_id = ?)', [id]);
    await db.runAsync('DELETE FROM workout_exercises WHERE workout_id = ? AND id NOT IN (SELECT workout_exercise_id FROM sets)', [id]);
    const left = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM workout_exercises WHERE workout_id = ?', [id]);
    kept = (left?.n ?? 0) > 0;
    if (kept) {
      const muscles = await db.getAllAsync<{ muscle: Muscle }>(
        `SELECT e.muscle FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN exercises e ON e.id = we.exercise_id
         WHERE we.workout_id = ? ORDER BY we.position, s.position`, [id]);
      await db.runAsync('UPDATE workouts SET ended_at = CASE WHEN ? THEN ? ELSE started_at END, name = CASE WHEN name = ? THEN ? ELSE name END WHERE id = ?', [timed ? 1 : 0, now, UNNAMED, nameForMuscles(muscles.map((m) => m.muscle)), id]);
    }
    else await db.runAsync('DELETE FROM workouts WHERE id = ?', [id]);
  });
  return kept;
}

export async function deleteWorkout(db: Db, id: number) {
  await db.runAsync('DELETE FROM workouts WHERE id = ?', [id]);
}

export type Session = { workoutId: number; day: Day; sets: SetValues[] };

/** Finished sessions of one exercise, newest first, warm-ups left out. */
export async function exerciseSessions(db: Db, exerciseId: number, opts: { limit?: number; before?: number } = {}): Promise<Session[]> {
  const workouts = await db.getAllAsync<{ id: number; day: string }>(
    `SELECT DISTINCT w.id, w.day, w.started_at FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN sets s ON s.workout_exercise_id = we.id
     WHERE we.exercise_id = ? AND w.ended_at IS NOT NULL AND s.done = 1 AND s.warmup = 0 AND w.started_at < ?
     ORDER BY w.started_at DESC LIMIT ?`, [exerciseId, opts.before ?? Number.MAX_SAFE_INTEGER, opts.limit ?? 1000]);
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

export type WorkoutSummary = { id: number; name: string; day: Day; startedAt: number; endedAt: number; sets: number; volumeKg: number };

export const workoutsBetween = (db: Db, from: Day, to: Day) =>
  db.getAllAsync<WorkoutSummary>(
    `SELECT w.id, w.name, w.day, w.started_at AS startedAt, w.ended_at AS endedAt,
       count(s.id) AS sets, coalesce(sum(s.weight_kg * s.reps), 0) AS volumeKg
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

export type Records = { best1RmKg: number | null; heaviestKg: number | null; mostReps: number | null; longestSeconds: number | null; farthestMeters: number | null; bestVolumeKg: number | null };

export function recordsFrom(sessions: Session[]): Records {
  const all = sessions.flatMap((s) => s.sets);
  const max = (xs: (number | null)[]) => xs.reduce<number | null>((m, x) => (x != null && x > 0 && (m == null || x > m) ? x : m), null);
  return {
    best1RmKg: best1Rm(all), heaviestKg: max(all.filter((s) => s.reps).map((s) => s.weightKg)), mostReps: max(all.map((s) => s.reps)),
    longestSeconds: max(all.map((s) => s.seconds)), farthestMeters: max(all.map((s) => s.meters)), bestVolumeKg: max(sessions.map((s) => volumeKg(s.sets))),
  };
}

/** What this set beats, or null. The first session of an exercise sets the baseline, not records. */
export function newRecord(kind: ExerciseKind, set: SetValues, before: Records): string | null {
  const beats = (v: number | null, old: number | null) => v != null && old != null && v > old + 1e-6;
  if (kind === 'time') return beats(set.seconds, before.longestSeconds) ? 'Longest hold' : null;
  if (kind === 'cardio') return beats(set.meters, before.farthestMeters) ? 'Farthest distance' : null;
  if (set.reps && beats(set.weightKg, before.heaviestKg)) return 'Heaviest weight';
  if (beats(estimate1Rm(set.weightKg, set.reps), before.best1RmKg)) return 'Best estimated max';
  if (kind === 'bodyweight' && !set.weightKg && beats(set.reps, before.mostReps)) return 'Most reps';
  return null;
}

/** 0 to 1 progress to a weight-for-reps goal, compared by estimated max so any rep count counts. */
export function goalProgress(e: Exercise, sessions: Session[]): { fraction: number; reached: boolean } | null {
  if (e.goal_reps == null) return null;
  const sets = sessions.flatMap((s) => s.sets);
  if (e.goal_weight_kg == null) {
    const best = Math.max(0, ...sets.map((s) => (e.kind === 'time' ? s.seconds : s.reps) ?? 0));
    return { fraction: Math.min(1, best / e.goal_reps), reached: best >= e.goal_reps };
  }
  const goalWeight = e.goal_weight_kg, goalReps = e.goal_reps;
  const reached = sets.some((s) => (s.weightKg ?? 0) >= goalWeight - 1e-6 && (s.reps ?? 0) >= goalReps);
  const goalMax = goalReps === 1 ? goalWeight : goalWeight * (1 + goalReps / 30);
  return { fraction: reached ? 1 : Math.min(0.99, (best1Rm(sets) ?? 0) / goalMax), reached };
}
