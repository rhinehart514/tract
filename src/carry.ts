// A whole workspace as one file, out and back in (docs/adr/0048): every row, and each business's own
// files. Plain JSON, so it can be read without Cofork. This is how a business leaves, moves from a
// computer to the hosted app, or comes back.
//
// Two things stay behind, and the file says so: the keys that let agents in (they're listed as ended, so
// who said what still has a name), and the passwords a person typed for tools they connected.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import type { WorkspaceStore } from "./core/store.ts";
import { GtmError } from "./shared/errors.ts";
import { MIGRATIONS } from "./shared/schema.ts";
import { migrate } from "./shared/store.ts";
import { num, str } from "./shared/sql.ts";
import { readPath } from "./truth/files.ts";

const FORMAT = "cofork-business/1";
// Where businesses' files go under the folder a workspace is unpacked in.
export const BUSINESSES = "businesses";
const LEFT = ["Keys that let agents in. Make new ones where this goes.", "Passwords and tokens typed for connected tools. Type them again where this goes."];
// Worked out again from the rest.
const DERIVED = new Set(["schema_migrations", "embeddings"]);

const Name = z.string().regex(/^[a-z_][a-z0-9_]*$/);
const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(100);
const CarriedIn = z.object({
  format: z.literal(FORMAT, { error: "This isn't a business Cofork packed." }),
  packedAt: z.string(),
  schema: z.number().int().positive(),
  leftBehind: z.array(z.string()),
  files: z.array(z.object({ product: Slug, name: z.string().regex(/^[^/\\\0]+\.(tract|canvas)$/), text: z.string() })),
  you: z.string().nullable(),
  tables: z.record(Name, z.array(z.record(z.string(), z.unknown()))),
});
export type Carried = z.infer<typeof CarriedIn>;

const quoted = (s: string): string => `"${s.replaceAll('"', '""')}"`;
const read = (path: string): string | null => (existsSync(path) ? readFileSync(path, "utf8") : null);

export const pack = async (store: WorkspaceStore, o: { fileOf(product: string): Promise<string>; you: string }): Promise<Carried> => {
  // One moment of everything: nothing written meanwhile is half in it.
  const { schema, tables } = await store.tx(async () => {
    const names = (await store.all("select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name")).map((r) => str(r.table_name)).filter((t) => !DERIVED.has(t));
    const out: Carried["tables"] = {};
    for (const t of names) out[t] = (await store.all(`select row_to_json(t)::text as j from ${quoted(t)} t`)).map((r) => JSON.parse(str(r.j)) as Record<string, unknown>);
    return { schema: num((await store.one("select max(version) as v from schema_migrations"))?.v), tables: out };
  });
  const now = new Date().toISOString();
  tables.env_keys = (tables.env_keys ?? []).map((k) => ({ ...k, token_hash: `left:${String(k.id)}`, ended_at: k.ended_at ?? now.slice(0, 19).replace("T", " ") }));
  const files: Carried["files"] = [];
  for (const p of tables.products ?? []) {
    const product = str(p.id as string);
    const path = await o.fileOf(product);
    for (const at of [path, path.replace(/\.tract$/, ".canvas")]) {
      // The one in use: a dev build's own copy, when it made one (src/truth/files.ts).
      const text = read(readPath(at));
      if (text !== null) files.push({ product, name: basename(at), text });
    }
  }
  return { format: FORMAT, packedAt: now, schema, leftBehind: LEFT, files, you: read(o.you), tables };
};

// Into a database nobody has used and a folder of its own. All of it goes in, or none of the rows do.
export const unpack = async (raw: unknown, pg: PGlite, to: { folder: string; you: string }): Promise<{ businesses: string[]; rows: number }> => {
  const r = CarriedIn.safeParse(raw);
  if (!r.success) throw new GtmError(`This file can't be brought in. ${r.error.issues.slice(0, 3).map((i) => i.message).join(" ")}`, 400, "invalid");
  const c = r.data;
  const newest = MIGRATIONS.at(-1)?.version ?? 0;
  if (c.schema > newest) throw new GtmError("This was packed by a newer Cofork than this one. Update this one first.", 409, "newer");
  // As the database was when it was packed, then brought up to now by the same steps any store takes.
  await migrate(pg, c.schema);
  let rows = 0;
  await pg.transaction(async (tx) => {
    // No triggers and no reference checks while rows land: they go in as they were.
    await tx.exec("set local session_replication_role = replica");
    const columns = new Map<string, string[]>();
    for (const x of (await tx.query<{ t: string; c: string }>("select table_name as t, column_name as c from information_schema.columns where table_schema = 'public' order by ordinal_position")).rows) columns.set(x.t, [...(columns.get(x.t) ?? []), x.c]);
    for (const [t, given] of Object.entries(c.tables)) {
      const cols = columns.get(t);
      if (!cols || DERIVED.has(t)) throw new GtmError(`This file can't be brought in: it has “${t}”, which isn't something Cofork keeps.`, 400, "invalid");
      const lost = [...new Set(given.flatMap((row) => Object.keys(row)))].filter((k) => !cols.includes(k));
      if (lost.length) throw new GtmError(`This file can't be brought in: “${t}” has ${lost.join(", ")}, which there's no place for.`, 400, "invalid");
      // What a fresh database starts with gives way to what was packed.
      await tx.query(`delete from ${quoted(t)}`);
      const list = cols.map(quoted).join(", ");
      const put = t === "products" ? given.map((row) => ({ ...row, dir: join(to.folder, BUSINESSES, Slug.parse(row.id)) })) : given;
      for (let i = 0; i < put.length; i += 500) await tx.query(`insert into ${quoted(t)} (${list}) overriding system value select ${list} from json_populate_recordset(null::${quoted(t)}, $1::json)`, [JSON.stringify(put.slice(i, i + 500))]);
      rows += put.length;
    }
    // The next number follows the largest that came in.
    for (const s of (await tx.query<{ t: string; c: string; s: string }>(`select c.table_name as t, c.column_name as c, coalesce(pg_get_serial_sequence(quote_ident(c.table_name), c.column_name), substring(c.column_default from 'nextval\\(''([^'']+)''')) as s
        from information_schema.columns c where c.table_schema = 'public' and (c.is_identity = 'YES' or c.column_default like 'nextval(%')`)).rows)
      await tx.query(`select setval($1::regclass, coalesce((select max(${quoted(s.c)}) from ${quoted(s.t)}), 0) + 1, false)`, [s.s]);
  });
  await migrate(pg);
  const businesses = (c.tables.products ?? []).map((p) => str(p.id as string));
  for (const id of businesses) mkdirSync(join(to.folder, BUSINESSES, id), { recursive: true });
  for (const f of c.files) if (businesses.includes(f.product)) writeFileSync(join(to.folder, BUSINESSES, f.product, f.name), f.text);
  if (c.you !== null) {
    mkdirSync(join(to.you, ".."), { recursive: true });
    writeFileSync(to.you, c.you);
  }
  return { businesses, rows };
};
