/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import type { Db, SqlValue } from '../src/db/types';
import { migrate } from '../src/db/schema';

export function nodeDb(path = ':memory:', readOnly = false): Db {
  const db = new DatabaseSync(path, { readOnly });
  return {
    async execAsync(sql) { db.exec(sql); },
    async runAsync(sql, params) {
      const r = db.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async getAllAsync<T>(sql: string, params: SqlValue[]) { return db.prepare(sql).all(...params).map((r) => ({ ...r })) as T[]; },
    async getFirstAsync<T>(sql: string, params: SqlValue[]) { const r = db.prepare(sql).get(...params); return r ? ({ ...r } as T) : null; },
    async withTransactionAsync(task) {
      db.exec('BEGIN');
      try { await task(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

export async function freshDb() { const db = nodeDb(); await migrate(db); return db; }
export const usdaDb = () => nodeDb('assets/db/foods.db', true);
