// A thin, typed wrapper over node:sqlite so modules read rows the same way, and the one
// error the shell throws: `status` maps to HTTP; `code` lets agents branch without parsing text.

import type { DatabaseSync, SQLInputValue } from "node:sqlite";

export class GtmError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "invalid") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// A .tract file that can't be read or isn't valid.
export const truthError = (message: string): GtmError => new GtmError(message, 422, "truth_invalid");

export type Row = Record<string, SQLInputValue>;

export interface Sql {
  all(sql: string, ...p: SQLInputValue[]): Row[];
  one(sql: string, ...p: SQLInputValue[]): Row | undefined;
  run(sql: string, ...p: SQLInputValue[]): { id: number; changes: number };
  // All or nothing; a nested call joins the outer one.
  tx<T>(fn: () => T): T;
}

export const sql = (db: DatabaseSync): Sql => {
  let depth = 0;
  const tx = <T>(fn: () => T): T => {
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
  };
  return {
    all: (q, ...p) => db.prepare(q).all(...p),
    one: (q, ...p) => db.prepare(q).get(...p),
    run: (q, ...p) => {
      const r = db.prepare(q).run(...p);
      return { id: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    tx,
  };
};

// A column as text: bytes as UTF-8, anything else as JavaScript writes it.
const text = (v: SQLInputValue): string => (ArrayBuffer.isView(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString() : String(v));
export const str = (v: SQLInputValue | undefined): string => (v === null || v === undefined ? "" : text(v));
export const strOrNull = (v: SQLInputValue | undefined): string | null => (v === null || v === undefined ? null : text(v));
export const num = (v: SQLInputValue | undefined): number => Number(v ?? 0);
export const numOrNull = (v: SQLInputValue | undefined): number | null => (v === null || v === undefined ? null : Number(v));
export const json = <T>(v: SQLInputValue | undefined, fallback: T): T => {
  try {
    return v === null || v === undefined ? fallback : (JSON.parse(text(v)) as T);
  } catch {
    // A corrupt JSON column falls back rather than breaking every read of the row.
    return fallback;
  }
};
