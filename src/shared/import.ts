// Moving people data from the old SQLite file into Postgres, once, and back out again.
//
// The import reads a copy of the SQLite file (with its -wal and -shm, so recent commits come too)
// and never opens the original: the original stays byte for byte as it was, as the backup. Every
// row of every table goes in one transaction; the counts are checked before it commits. A column
// Postgres has no place for stops the import rather than drop what it holds.
//
// The export writes every row back into a new SQLite file in the old schema: the way back to an
// older Cofork, and a plain backup anyone can open.

import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import type { Value, WorkspaceStore } from "../core/store.ts";
import { IDENTITY, TABLES } from "./schema.ts";
import { openSqlite } from "./sqlite.ts";

export interface ImportReport {
  from: string;
  at: string;
  // Rows copied, per table.
  tables: Record<string, number>;
  // Tables in the SQLite file Cofork doesn't use any more, with how many rows each had. Not copied
  // into Postgres; any rows they had are kept as JSON beside the store (leftovers), and in the file.
  skipped: { table: string; rows: number }[];
  // References to rows that aren't there (SQLite let them in while its checks were off): copied as they were.
  dangling: string[];
}

const sqliteValue = (v: unknown, where: string): Value => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "bigint") return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  throw new Error(`${where} holds binary data, which Cofork never wrote. Stopped before moving anything.`);
};

// Read a SQLite file through a private copy. The copy is migrated to the last SQLite schema (as
// the old app would on start), so every older file reads the same way.
export const readSqlite = (path: string): { tables: Map<string, { columns: string[]; rows: Record<string, Value>[] }>; skipped: string[]; leftovers: Record<string, Record<string, Value>[]> } => {
  const dir = mkdtempSync(join(tmpdir(), "tract-import-"));
  try {
    const copy = join(dir, basename(path));
    copyFileSync(path, copy);
    for (const side of ["-wal", "-shm"]) if (existsSync(`${path}${side}`)) copyFileSync(`${path}${side}`, `${copy}${side}`);
    const db = openSqlite(copy);
    try {
      const names = new Set((db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as { name: string }[]).map((r) => r.name));
      const tables = new Map<string, { columns: string[]; rows: Record<string, Value>[] }>();
      for (const t of TABLES) {
        if (!names.has(t)) continue;
        const columns = (db.prepare(`select name from pragma_table_info('${t}')`).all() as { name: string }[]).map((r) => r.name);
        const rows = (db.prepare(`select * from ${t} order by rowid`).all() as Record<string, unknown>[]).map((r) => Object.fromEntries(columns.map((c) => [c, sqliteValue(r[c], `${t}.${c}`)])));
        tables.set(t, { columns, rows });
      }
      const skipped = [...names].filter((n) => !(TABLES as readonly string[]).includes(n)).sort();
      const leftovers = Object.fromEntries(
        skipped.map((t) => [t, (db.prepare(`select * from "${t}"`).all() as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString("base64") : (v as Value)])))]),
      );
      return { tables, skipped, leftovers };
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const REFS = [
  { from: "signals", col: "entity_id", to: "entities" },
  { from: "signals", col: "evidence_id", to: "evidence" },
  { from: "evidence_seen", col: "evidence_id", to: "evidence" },
];

// Copy every row into a freshly migrated, empty Postgres, in one transaction.
export const importSqlite = async (pg: PGlite, path: string): Promise<ImportReport & { leftovers: Record<string, Record<string, Value>[]> }> => {
  const { tables, skipped, leftovers } = readSqlite(path);
  const counts: Record<string, number> = {};
  let dangling: string[] = [];
  await pg.transaction(async (tx) => {
    // Rows go in as they were: no triggers (evidence's guards, change notices) and no reference
    // checks while they land. Dangling references are counted and reported below.
    await tx.exec("set local session_replication_role = replica");
    for (const t of TABLES) {
      const pgColumns = new Set((await tx.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [t])).rows.map((r) => r.column_name));
      const src = tables.get(t);
      counts[t] = 0;
      if (!src) continue;
      const lost = src.columns.filter((c) => !pgColumns.has(c));
      if (lost.length) throw new Error(`The SQLite table ${t} has columns Postgres has no place for (${lost.join(", ")}). Stopped before moving anything.`);
      const cols = src.columns.map((c) => `"${c}"`).join(", ");
      const marks = src.columns.map((_, i) => `$${i + 1}`).join(", ");
      const insert = `insert into ${t} (${cols}) values (${marks})`;
      for (const row of src.rows) await tx.query(insert, src.columns.map((c) => row[c] ?? null));
      const n = (await tx.query<{ n: number }>(`select count(*)::int n from ${t}`)).rows[0]?.n ?? -1;
      if (n !== src.rows.length) throw new Error(`${t}: copied ${n} rows of ${src.rows.length}. Stopped before moving anything.`);
      counts[t] = n;
    }
    for (const t of IDENTITY) await tx.query(`select setval(pg_get_serial_sequence('${t}', 'id'), coalesce((select max(id) from ${t}), 0) + 1, false)`);
    dangling = [];
    for (const r of REFS) {
      const n = (await tx.query<{ n: number }>(`select count(*)::int n from ${r.from} f where f.${r.col} is not null and not exists (select 1 from ${r.to} t where t.id = f.${r.col})`)).rows[0]?.n ?? 0;
      if (n) dangling.push(`${n} ${r.from}.${r.col} pointing at missing ${r.to}`);
    }
  });
  return { from: path, at: new Date().toISOString(), tables: counts, skipped: skipped.map((t) => ({ table: t, rows: leftovers[t]?.length ?? 0 })), dangling, leftovers };
};

// Write every row into a new SQLite file in the old schema. Returns rows written per table.
export const exportSqlite = async (store: WorkspaceStore, path: string): Promise<Record<string, number>> => {
  if (existsSync(path)) throw new Error(`${path} already exists. Pick a new file name.`);
  const db = openSqlite(path);
  const counts: Record<string, number> = {};
  try {
    const rowsOf = await store.tx(async () => {
      const out = new Map<string, Record<string, Value>[]>();
      for (const t of TABLES) out.set(t, await store.all(`select * from ${t} ${t === "meta" ? "" : "order by 1"}`));
      return out;
    });
    db.exec("begin");
    // The new file starts with the schema row; the rows below bring their own.
    db.exec("delete from meta");
    for (const t of TABLES) {
      const cols = new Set((db.prepare(`select name from pragma_table_info('${t}')`).all() as { name: string }[]).map((r) => r.name));
      const rows = rowsOf.get(t) ?? [];
      for (const row of rows) {
        const keys = Object.keys(row).filter((k) => cols.has(k));
        db.prepare(`insert into ${t} (${keys.map((k) => `"${k}"`).join(", ")}) values (${keys.map(() => "?").join(", ")})`).run(...keys.map((k) => row[k] ?? null));
      }
      const n = Number((db.prepare(`select count(*) n from ${t}`).get() as { n: number | bigint }).n);
      if (n !== rows.length) throw new Error(`${t}: wrote ${n} rows of ${rows.length}.`);
      counts[t] = n;
    }
    db.exec("commit");
  } catch (e) {
    if (db.isTransaction) db.exec("rollback");
    db.close();
    rmSync(path, { force: true });
    for (const side of ["-wal", "-shm"]) rmSync(`${path}${side}`, { force: true });
    throw e;
  }
  db.close();
  return counts;
};
