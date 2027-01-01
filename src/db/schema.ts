import { EXERCISES } from './exercises';
import type { Db } from './types';
import { closeOpenWorkouts } from './workouts';

/** Append only. Each entry upgrades the database by one version. */
const MIGRATIONS = [
  `
  CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE foods(
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, source_id TEXT, barcode TEXT,
    name TEXT NOT NULL, detail TEXT, brand TEXT, basis_amount REAL NOT NULL, basis_unit TEXT NOT NULL,
    nutrients TEXT NOT NULL, portions TEXT NOT NULL,
    last_portion TEXT, last_quantity REAL, last_used INTEGER, use_count INTEGER NOT NULL DEFAULT 0);
  CREATE UNIQUE INDEX foods_source ON foods(source, source_id) WHERE source_id IS NOT NULL;
  CREATE INDEX foods_barcode ON foods(barcode);
  CREATE INDEX foods_recent ON foods(last_used);

  -- Nutrients are copied into each entry, so correcting a food later never rewrites history.
  CREATE TABLE log_entries(
    id INTEGER PRIMARY KEY, day TEXT NOT NULL, meal TEXT NOT NULL,
    food_id INTEGER REFERENCES foods(id) ON DELETE SET NULL,
    name TEXT NOT NULL, brand TEXT, amount REAL NOT NULL, portion TEXT NOT NULL, quantity REAL NOT NULL,
    nutrients TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE INDEX log_entries_day ON log_entries(day);

  CREATE TABLE exercises(
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, muscle TEXT NOT NULL,
    equipment TEXT NOT NULL, kind TEXT NOT NULL, custom INTEGER NOT NULL DEFAULT 0,
    goal_weight_kg REAL, goal_reps INTEGER);

  CREATE TABLE routines(id INTEGER PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL);
  CREATE TABLE routine_exercises(
    id INTEGER PRIMARY KEY, routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    exercise_id INTEGER NOT NULL REFERENCES exercises(id), position INTEGER NOT NULL,
    sets INTEGER NOT NULL, rep_min INTEGER NOT NULL, rep_max INTEGER NOT NULL, rest_seconds INTEGER NOT NULL);
  CREATE INDEX routine_exercises_routine ON routine_exercises(routine_id);

  CREATE TABLE workouts(
    id INTEGER PRIMARY KEY, routine_id INTEGER REFERENCES routines(id) ON DELETE SET NULL,
    name TEXT NOT NULL, day TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER);
  CREATE INDEX workouts_day ON workouts(day);
  CREATE TABLE workout_exercises(
    id INTEGER PRIMARY KEY, workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    exercise_id INTEGER NOT NULL REFERENCES exercises(id), position INTEGER NOT NULL,
    target_sets INTEGER NOT NULL, rep_min INTEGER NOT NULL, rep_max INTEGER NOT NULL, rest_seconds INTEGER NOT NULL);
  CREATE INDEX workout_exercises_workout ON workout_exercises(workout_id);
  CREATE INDEX workout_exercises_exercise ON workout_exercises(exercise_id);
  CREATE TABLE sets(
    id INTEGER PRIMARY KEY, workout_exercise_id INTEGER NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
    position INTEGER NOT NULL, warmup INTEGER NOT NULL DEFAULT 0,
    weight_kg REAL, reps INTEGER, seconds INTEGER, meters REAL, done INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX sets_workout_exercise ON sets(workout_exercise_id);

  CREATE TABLE body_weights(day TEXT PRIMARY KEY, kg REAL NOT NULL);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const from = row?.user_version ?? 0;
  if (from > SCHEMA_VERSION) throw new Error('This data was saved by a newer version of the app. Update the app to open it.');
  for (let v = from; v < SCHEMA_VERSION; v++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[v]!);
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
  // Runs every launch, so exercises added in an update reach existing installs.
  await db.withTransactionAsync(async () => {
    for (const [name, muscle, equipment, kind] of EXERCISES) {
      await db.runAsync('INSERT OR IGNORE INTO exercises(name, muscle, equipment, kind) VALUES(?,?,?,?)', [name, muscle, equipment, kind]);
    }
  });
  await closeOpenWorkouts(db);
}
