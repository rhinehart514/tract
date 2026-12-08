// The workspace store on PGlite: the dialect the contexts write, transactions, evidence that can't
// change, change notices, and pgvector.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WorkspaceStore } from "../src/core/store.ts";
import { MIGRATIONS } from "../src/shared/schema.ts";
import { createPGlite, memoryStore, migrate, toPg } from "../src/shared/store.ts";

let store: WorkspaceStore;
beforeEach(async () => {
  store = await memoryStore();
});
afterEach(async () => {
  await store.close();
});

describe("the store", () => {
  it("binds ? in order and leaves quoted text, names, $$ bodies and comments alone", () => {
    expect(toPg("select * from t where a = ? and b = ?")).toBe("select * from t where a = $1 and b = $2");
    expect(toPg("select '?' x, \"a?\" from t where c = ? -- why?\n and d = ? /* ? */")).toBe("select '?' x, \"a?\" from t where c = $1 -- why?\n and d = $2 /* ? */");
    expect(toPg("select $$ ? $$, ?")).toBe("select $$ ? $$, $1");
    expect(toPg("update truth_proposals set x = 1 where payload::jsonb ->> 'claim' = ?")).toBe("update truth_proposals set x = 1 where payload::jsonb ->> 'claim' = $1");
  });

  it("starts at the newest schema, each migration recorded once", async () => {
    const done = await store.all("select version from schema_migrations order by version");
    expect(done.map((r) => r.version)).toEqual(MIGRATIONS.map((m) => m.version));
  });

  it("brings a store from before the canvas up to date, and one that ran a canvas branch's own 11", async () => {
    const tables = async (pg: Awaited<ReturnType<typeof createPGlite>>) => (await pg.query<{ t: string }>("select table_name t from information_schema.tables where table_schema = 'public'")).rows.map((r) => r.t);
    const upTo = async (pg: Awaited<ReturnType<typeof createPGlite>>, last: number) => {
      await pg.exec("create table if not exists schema_migrations (version integer primary key, name text not null, at text not null)");
      for (const m of MIGRATIONS.filter((x) => x.version <= last)) {
        await pg.exec(m.sql);
        await pg.query("insert into schema_migrations (version, name, at) values ($1, $2, $3)", [m.version, m.name, "2026-12-01"]);
      }
    };
    const canvas = ["board_history", "stripe_prices", "canvas_flags", "race_steps", "board_views"];
    // main before the canvas: 1–10.
    const old = await createPGlite();
    await upTo(old, 10);
    expect(await migrate(old)).toEqual(MIGRATIONS.filter((m) => m.version > 10).map((m) => m.version));
    expect(await tables(old)).toEqual(expect.arrayContaining(canvas));
    await old.close();
    // A store that ran the facts branch, whose stripe prices were 11.
    const branch = await createPGlite();
    await upTo(branch, 10);
    await branch.exec(MIGRATIONS.find((m) => m.name === "stripe prices")?.sql ?? "");
    await branch.query("insert into schema_migrations (version, name, at) values (11, 'stripe prices', '2026-12-07')");
    await migrate(branch);
    expect(await tables(branch)).toEqual(expect.arrayContaining(canvas));
    expect((await branch.query<{ name: string }>("select name from schema_migrations where version = 11")).rows[0]?.name).toBe("board history");
    expect((await branch.query<{ c: string }>("select column_name c from information_schema.columns where table_name = 'code_changes' and column_name = 'run'")).rows).toHaveLength(1);
    await branch.close();
  });

  it("reads numbers as numbers and times in SQLite's old shape", async () => {
    const r = await store.one("insert into signal_readings (product, node_id, label, value, source) values (?, ?, ?, ?, ?) returning *", "alpha", "n1", "Visits", 12.5, "posthog");
    expect(r?.id).toBe(1);
    expect(r?.value).toBe(12.5);
    expect(String(r?.at)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    const agg = await store.one("select count(*) n, sum(id) s, max(value) m from signal_readings");
    expect(agg).toEqual({ n: 1, s: 1, m: 12.5 });
  });

  it("commits a transaction together or not at all, and a tx inside a tx joins it", async () => {
    await expect(
      store.tx(async () => {
        await store.run("insert into clicks (product, target, action) values ('a', 't', 'x')");
        await store.tx(async () => store.run("insert into clicks (product, target, action) values ('a', 't', 'y')"));
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect((await store.one("select count(*) n from clicks"))?.n).toBe(0);
    await store.tx(async () => {
      await store.run("insert into clicks (product, target, action) values ('a', 't', 'x')");
      await store.tx(async () => store.run("insert into clicks (product, target, action) values ('a', 't', 'y')"));
    });
    expect((await store.one("select count(*) n from clicks"))?.n).toBe(2);
  });

  it("keeps other writers out while a transaction is open", async () => {
    const order: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const tx = store.tx(async () => {
      await store.run("insert into clicks (product, target, action) values ('a', 't', 'in tx')");
      order.push("tx wrote");
      await held;
      order.push("tx ends");
    });
    await new Promise((r) => setTimeout(r, 20));
    // Not inside the transaction's context: it waits for the commit.
    const outside = (async () => {
      const n = (await store.one("select count(*) n from clicks"))?.n;
      order.push(`outside saw ${n}`);
    })();
    await new Promise((r) => setTimeout(r, 50));
    release();
    await Promise.all([tx, outside]);
    expect(order).toEqual(["tx wrote", "tx ends", "outside saw 1"]);
  });

  it("never changes or deletes evidence", async () => {
    const e = await store.one("insert into evidence (hash, kind, source, captured_at, content) values ('h', 'page', 'https://a', 'now', 'v1') returning id");
    await store.run("insert into evidence_seen (evidence_id, at) values (?, 'now')", Number(e?.id));
    await expect(store.run("update evidence set content = 'v2' where id = ?", Number(e?.id))).rejects.toThrow(/never changed/);
    await expect(store.run("delete from evidence where id = ?", Number(e?.id))).rejects.toThrow(/never deleted/);
    await expect(store.run("truncate evidence cascade")).rejects.toThrow(/never deleted/);
    await expect(store.run("delete from evidence_seen")).rejects.toThrow(/never deleted/);
    await expect(store.run("update evidence_seen set at = 'x'")).rejects.toThrow(/never changed/);
    expect((await store.one("select content from evidence"))?.content).toBe("v1");
  });

  it("says which table each commit changed, after it commits", async () => {
    const seen: string[] = [];
    const off = await store.changes((t) => seen.push(t));
    await store.tx(async () => {
      await store.run("insert into products (id, name, dir, truth_version) values ('a', 'A', '/a', '1')");
      await new Promise((r) => setTimeout(r, 20));
      expect(seen).toEqual([]);
      await store.run("insert into agent_requests (product, branch, instruction) values ('a', 'main', 'x')");
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(seen.sort()).toEqual(["agent_requests", "products"]);
    await off();
  });

  it("has pgvector, and an embeddings table nearest-neighbour search works on", async () => {
    await store.run("insert into embeddings (kind, ref, model, embedding) values ('claim', 'a', 'test', '[1,0,0]'), ('claim', 'b', 'test', '[0,1,0]'), ('claim', 'c', 'test', '[0.9,0.1,0]')");
    const near = await store.all("select ref, round((embedding <-> ?::vector)::numeric, 3) d from embeddings order by embedding <-> ?::vector limit 2", "[1,0,0]", "[1,0,0]");
    expect(near).toEqual([
      { ref: "a", d: 0 },
      { ref: "c", d: 0.141 },
    ]);
    expect((await store.one("select extversion from pg_extension where extname = 'vector'"))?.extversion).toBeTruthy();
  });

  it("orders text byte by byte, as SQLite did", async () => {
    for (const id of ["b", "B", "a", "_x", "Z"]) await store.run("insert into products (id, name, dir, truth_version) values (?, ?, '/x', '1')", id, id);
    expect((await store.all("select name from products order by name")).map((r) => r.name)).toEqual(["B", "Z", "_x", "a", "b"]);
  });
});

describe("the old SQLite file after the move", () => {
  it("says when an older Tract wrote to it after the import", async () => {
    const { mkdtempSync, writeFileSync, utimesSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { sqliteChangedAfter } = await import("../src/shared/storehost.ts");
    const file = join(mkdtempSync(join(tmpdir(), "tract-drift-")), "tract.db");
    writeFileSync(file, "");
    const at = new Date("2026-12-06T12:00:00Z");
    utimesSync(file, at, at);
    const report = { from: file, at: at.toISOString(), tables: {}, skipped: [], dangling: [] };
    expect(sqliteChangedAfter(report)).toBeNull();
    const later = new Date("2026-12-06T12:05:00Z");
    utimesSync(file, later, later);
    expect(sqliteChangedAfter(report)).toBe(later.toISOString());
    expect(sqliteChangedAfter(null)).toBeNull();
  });
});
