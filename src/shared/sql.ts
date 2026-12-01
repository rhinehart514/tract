// A thin, typed wrapper over node:sqlite so modules read rows the same way.

import type { DatabaseSync, SQLInputValue } from "node:sqlite";

export type Row = Record<string, SQLInputValue>;

export interface Sql {
  all(sql: string, ...p: SQLInputValue[]): Row[];
  one(sql: string, ...p: SQLInputValue[]): Row | undefined;
  run(sql: string, ...p: SQLInputValue[]): { id: number; changes: number };
  tx<T>(fn: () => T): T;
}

export const sql = (db: DatabaseSync): Sql => {
  let depth = 0;
  return {
    all: (q, ...p) => db.prepare(q).all(...p) as Row[],
    one: (q, ...p) => db.prepare(q).get(...p) as Row | undefined,
    run: (q, ...p) => {
      const r = db.prepare(q).run(...p);
      return { id: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    tx: (fn) => {
      if (depth > 0) return fn();
      depth += 1;
      db.exec("begin immediate");
      try {
        const out = fn();
        db.exec("commit");
        return out;
      } catch (e) {
        db.exec("rollback");
        throw e;
      } finally {
        depth -= 1;
      }
    },
  };
};

export const str = (v: SQLInputValue | undefined): string => (v === null || v === undefined ? "" : String(v));
export const strOrNull = (v: SQLInputValue | undefined): string | null => (v === null || v === undefined ? null : String(v));
export const num = (v: SQLInputValue | undefined): number => Number(v ?? 0);
export const numOrNull = (v: SQLInputValue | undefined): number | null => (v === null || v === undefined ? null : Number(v));
export const json = <T>(v: SQLInputValue | undefined, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(String(v)) as T);
  } catch {
    // A corrupt JSON column falls back rather than breaking every read of the row.
    return fallback;
  }
};
