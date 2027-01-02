import { inOrder } from './inOrder';
import { migrate, SCHEMA_VERSION } from './schema';
import { PHONE_KEYS, STATE_KEYS } from './settings';
import type { Db, SqlValue } from './types';

// Parents before children, so foreign keys hold while restoring.
const TABLES = [
  'settings', 'foods', 'log_entries', 'exercises', 'routines', 'routine_exercises', 'workouts', 'workout_exercises', 'sets', 'body_weights',
] as const;

type Row = Record<string, SqlValue>;
type Backup = { app: 'tare'; version: number; exportedAt: string; tables: Record<string, Row[]> };

export async function exportBackup(db: Db): Promise<string> {
  const tables: Backup['tables'] = {};
  for (const t of TABLES) tables[t] = await db.getAllAsync<Row>(`SELECT * FROM ${t}`, []);
  // What belongs to this phone, and what is going on right now, mean nothing anywhere else.
  const skip: SqlValue[] = [...PHONE_KEYS, ...STATE_KEYS];
  tables.settings = tables.settings!.filter((r) => !skip.includes(r.key!));
  return JSON.stringify({ app: 'tare', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables } satisfies Backup);
}

/** Replaces everything. If any row fails, nothing changes. */
export async function importBackup(db: Db, json: string): Promise<void> {
  let data: Backup;
  try { data = JSON.parse(json); } catch { throw new Error('That file is not a Tare backup.'); }
  if (data?.app !== 'tare' || typeof data.tables !== 'object' || data.tables == null) throw new Error('That file is not a Tare backup.');
  if (data.version !== SCHEMA_VERSION) throw new Error('That backup comes from a different version of the app.');
  await db.withTransactionAsync(async () => {
    const keep = await db.getAllAsync<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key IN (${PHONE_KEYS.map(() => '?').join(',')})`, [...PHONE_KEYS]);
    for (const t of [...TABLES].reverse()) await db.runAsync(`DELETE FROM ${t}`, []);
    for (const t of TABLES) {
      // Column names come from this database, never from the file.
      const columns = (await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${t})`, [])).map((c) => c.name);
      const sql = `INSERT INTO ${t}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`;
      for (const row of data.tables[t] ?? []) await db.runAsync(sql, columns.map((c) => row[c] ?? null));
    }
    for (const k of keep) await db.runAsync('INSERT OR REPLACE INTO settings(key, value) VALUES(?,?)', [k.key, k.value]);
  });
  await migrate(db); // re-adds built-in exercises an older backup lacks
}

/** Back to a new install: every log, food, weight, goal and setting. All of it goes or none of it does. */
export async function eraseEverything(db: Db): Promise<void> {
  await inOrder(db, async () => { for (const t of [...TABLES].reverse()) await db.runAsync(`DELETE FROM ${t}`, []); });
  await migrate(db); // the built-in exercises
}
