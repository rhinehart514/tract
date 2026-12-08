// The workspace store on Postgres through PGlite (docs/adr/0011). One process owns a PGlite
// folder at a time; every other process reaches it through that owner (src/shared/storehost.ts).
// Tests use a PGlite in memory, cloned from one migrated template so each starts empty and fast.

import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { PGlite, types, type Transaction } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import type { Row, Value, WorkspaceStore } from "../core/store.ts";
import { MIGRATIONS } from "./schema.ts";

const DATA = (): string => process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");

// The SQLite file people data lived in before Postgres. TRACT_DB wins; GTM_DB is the name from
// before the rename. Read once, to move its rows into Postgres; never written again.
export const defaultSqlitePath = (): string => process.env.TRACT_DB ?? process.env.GTM_DB ?? join(DATA(), "tract", "tract.db");

// The Postgres folder: TRACT_STORE, else beside the SQLite file (tract.db -> tract.pg).
export const defaultStorePath = (): string => {
  if (process.env.TRACT_STORE) return process.env.TRACT_STORE;
  const db = defaultSqlitePath();
  return join(dirname(db), `${db.split("/").pop()?.replace(/\.db$/, "") || "tract"}.pg`);
};

// `?` placeholders become $1, $2... Quoted text, quoted names, $$ bodies and comments are left alone.
const converted = new Map<string, string>();
export const toPg = (sql: string): string => {
  const hit = converted.get(sql);
  if (hit !== undefined) return hit;
  let out = "";
  let n = 0;
  let i = 0;
  while (i < sql.length) {
    const c = sql[i] as string;
    const close = c === "'" ? "'" : c === '"' ? '"' : c === "-" && sql[i + 1] === "-" ? "\n" : c === "/" && sql[i + 1] === "*" ? "*/" : c === "$" && sql[i + 1] === "$" ? "$$" : null;
    if (close) {
      const from = c === "'" || c === '"' ? i + 1 : i + 2;
      const end = sql.indexOf(close, from);
      const stop = end === -1 ? sql.length : end + close.length;
      out += sql.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === "?") {
      n += 1;
      out += `$${n}`;
    } else out += c;
    i += 1;
  }
  converted.set(sql, out);
  return out;
};

// Numbers come back as numbers: counts and ids (bigint) and sums (numeric) included.
export const PARSERS = { [types.INT8]: (v: string) => Number(v), [types.NUMERIC]: (v: string) => Number(v) };

export const createPGlite = async (dir?: string): Promise<PGlite> => PGlite.create({ ...(dir ? { dataDir: dir } : {}), extensions: { vector }, parsers: PARSERS });

// Bring a database up to the newest schema: each missing migration runs in its own transaction.
export const migrate = async (pg: PGlite): Promise<number[]> => {
  await pg.exec("create table if not exists schema_migrations (version integer primary key, name text not null, at text not null)");
  const done = new Map((await pg.query<{ version: number; name: string }>("select version, name from schema_migrations")).rows.map((r) => [r.version, r.name]));
  const ran: number[] = [];
  for (const m of MIGRATIONS) {
    if (done.get(m.version) === m.name) continue;
    // Recorded under another name: a store that ran a branch's migration with the same number
    // (schema.ts, 11–16). Those are safe to run again, and the row takes this one's name.
    const other = done.has(m.version);
    await pg.transaction(async (tx) => {
      await tx.exec(m.sql);
      if (other) await tx.query("update schema_migrations set name = $2, at = $3 where version = $1", [m.version, m.name, new Date().toISOString()]);
      else await tx.query("insert into schema_migrations (version, name, at) values ($1, $2, $3)", [m.version, m.name, new Date().toISOString()]);
    });
    ran.push(m.version);
  }
  return ran;
};

const params = (p: Value[]): Value[] =>
  p.map((v) => {
    if (v === undefined) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    return v;
  });

// A Postgres error keeps its message (what the person or agent reads) and its code.
export class StoreError extends Error {
  code: string;
  constructor(message: string, code = "") {
    super(message);
    this.name = "StoreError";
    this.code = code;
  }
}
const storeError = (e: unknown): StoreError => {
  if (e instanceof StoreError) return e;
  const err = e as { message?: string; code?: string };
  return new StoreError(err.message ?? String(e), err.code ?? "");
};

type Querier = Pick<PGlite | Transaction, "query">;

// A store over one PGlite this process owns. Statements inside tx() go to that transaction,
// found through the async context, so the contexts' code reads the same inside and out.
export const pgliteStore = (pg: PGlite, where: string, onClose: () => Promise<void> = () => pg.close()): WorkspaceStore => {
  const current = new AsyncLocalStorage<{ q: Querier; done: boolean }>();
  const querier = (): Querier => {
    const t = current.getStore();
    return t && !t.done ? t.q : pg;
  };
  const query = async (sql: string, p: Value[]) => {
    try {
      // Parsers on every query: a clone doesn't carry its template's.
      return await querier().query<Row>(toPg(sql), params(p), { parsers: PARSERS });
    } catch (e) {
      throw storeError(e);
    }
  };
  return {
    where,
    all: async (sql, ...p) => (await query(sql, p)).rows,
    one: async (sql, ...p) => (await query(sql, p)).rows[0],
    run: async (sql, ...p) => ({ changes: (await query(sql, p)).affectedRows ?? 0 }),
    async tx(fn) {
      const t = current.getStore();
      if (t && !t.done) return fn();
      return pg.transaction(async (q) => {
        const ctx = { q, done: false };
        try {
          return await current.run(ctx, fn);
        } finally {
          ctx.done = true;
        }
      });
    },
    async changes(listener) {
      const off = await pg.listen("tract_changes", listener);
      return off;
    },
    close: onClose,
  };
};

// One migrated database per process; each memory store is a copy of it (a clone takes ~60ms,
// a fresh PGlite ~500ms).
let template: Promise<PGlite> | null = null;
export const memoryStore = async (): Promise<WorkspaceStore> => {
  template ??= (async () => {
    const pg = await createPGlite();
    await migrate(pg);
    return pg;
  })();
  const pg = (await (await template).clone()) as PGlite;
  return pgliteStore(pg, "memory");
};

// The store for a folder this process will own: opened, migrated, ready.
export const ownStore = async (dir: string): Promise<{ pg: PGlite; store: WorkspaceStore }> => {
  const pg = await createPGlite(dir);
  await migrate(pg);
  return { pg, store: pgliteStore(pg, dir) };
};

export const storeExists = (dir: string): boolean => existsSync(join(dir, "PG_VERSION"));
