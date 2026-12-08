// Moving people data from the old SQLite file into Postgres: every row, once, with the original
// left exactly as it was; a failure leaves nothing half-moved; and the way back out.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exportSqlite, readSqlite } from "../src/shared/import.ts";
import { TABLES } from "../src/shared/schema.ts";
import { openSqlite } from "../src/shared/sqlite.ts";
import { connectStore, host, importReportOf, type Host } from "../src/shared/storehost.ts";
import type { WorkspaceStore } from "../src/core/store.ts";

const open: (Host | WorkspaceStore)[] = [];
afterEach(async () => {
  for (const x of open.splice(0)) await x.close();
});

// An old file with rows in every table, written the way the old app wrote them (WAL on, so recent
// rows sit in the -wal file until a checkpoint).
const oldFile = (dir: string): string => {
  const path = join(dir, "tract.db");
  const db = openSqlite(path);
  const run = (sql: string, ...p: (string | number | null)[]) => db.prepare(sql).run(...p);
  run("insert into products (id, name, dir, truth_version) values ('alpha', 'Alpha ✓', '/repos/alpha', 'v1')");
  run("insert into truth_claims_seen values ('alpha', 'price', 'abc123')");
  run("insert into truth_proposals (product, kind, payload, rationale, proposed_by) values ('alpha', 'fact', '{\"claim\":\"price\",\"text\":\"$9\"}', 'Because “quotes”', 'claude')");
  run("insert into arch_evidence values ('alpha', 'n1', 3)");
  run("insert into entities (kind, name, email, url, owner_product) values ('person', 'Ana', 'ana@example.com', null, 'alpha'), ('company', 'Acme', null, 'https://acme.test', 'alpha')");
  run("insert into evidence (hash, kind, source, captured_at, content, product) values ('h1', 'page', 'https://acme.test', '2026-12-01T10:00:00Z', 'Line one\nLine two — ünïcode', '')");
  run("insert into evidence_seen (evidence_id, at) values (1, '2026-12-01T10:00:00Z')");
  run("insert into signals (product, kind, title, evidence, source_url, strength, entity_id, truth_version, evidence_id) values ('alpha', 'person', 'Wants it', 'I want this', 'https://x.test/1', 80, 1, 'v1', 1)");
  run("insert into signal_readings (product, node_id, label, value, period, source) values ('alpha', 'n1', 'Visits', 12.75, 'last 7 days', 'posthog')");
  run("insert into connector_grants values ('alpha', 'stripe')");
  run("insert into signal_outcomes (product, ref, asset, kind, value, currency, observed_at, source, source_ref, created_by) values ('alpha', 'launch', 'launch', 'payment', 49.99, 'USD', '2026-12-02', 'Stripe', 'cs_1', 'claude')");
  run("insert into signal_pulls (product, recorded, note, missing, cost_usd, ok) values ('alpha', 1, 'One payment.', '[]', 0.0123, 1)");
  run("insert into page_checks values ('https://acme.test', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', null)");
  run("insert into surface_previews (url, title) values ('https://old.test', 'Old')");
  run("insert into canvas_alerts (product, kind, key, severity, message) values ('alpha', 'claim_changed', 'claim:alpha:price', 'block', 'Its proof changed.')");
  run("insert into agent_requests (product, branch, instruction, status, cost_usd, duration_ms, model) values ('alpha', 'production', 'Draft it', 'done', 0.05, 1200, 'claude-haiku')");
  run("insert into domain_events (type, product, payload) values ('CodeClaimChanged', 'alpha', '{}')");
  run("insert into runs (product, agent, inputs, outputs, truth_version) values ('alpha', 'claude', '[]', '[]', 'v1')");
  run("insert into clicks (product, target, action, reason) values ('alpha', 'signal:1', 'dismiss', 'noise')");
  run("insert into activity (product, page, at, who, kind, said, board) values ('alpha', 'main', '2026-12-01T10:00:00Z', 'you', 'board', 'Started', '{\"nodes\":[],\"edges\":[]}')");
  run("insert into agent_runs values ('r1', 'alpha', 'Claude Code', 'Launch', '2026-12-01T10:00:00Z', '2026-12-01T10:05:00Z')");
  run("insert into checkpoints (product, page, name, by, at, board) values ('alpha', 'main', 'Before', 'you', '2026-12-01', '{}')");
  run("insert into product_settings values ('alpha', 'trust', 'on')");
  // Gaps in ids, as deletes leave them: the next id must still follow the largest.
  run("insert into clicks (id, product, target, action) values (40, 'alpha', 'x', 'y')");
  // A table from an older Tract that nothing reads any more, one with a row and one empty.
  db.exec("create table board_notes (id integer primary key, product text, text text); insert into board_notes (product, text) values ('alpha', 'an old note'); create table board_areas (id integer primary key)");
  db.close();
  return path;
};

const digest = (path: string): string => (existsSync(path) ? createHash("sha256").update(readFileSync(path)).digest("hex") : "none");
const fingerprint = (path: string) => ["", "-wal", "-shm"].map((s) => [digest(`${path}${s}`), existsSync(`${path}${s}`) ? statSync(`${path}${s}`).mtimeMs : 0]);

const start = async (dir: string, sqlite: string): Promise<{ h: Host; store: WorkspaceStore }> => {
  const h = await host(dir, { sqlite, idleMs: 60_000 });
  if (!h) throw new Error("another host owns it");
  const store = await connectStore(dir, { sqlite, waitMs: 5000 });
  open.push(store, h);
  return { h, store };
};

describe("moving SQLite into Postgres", () => {
  it("copies every row of every table once, keeps ids, and leaves the SQLite file exactly as it was", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "tract-import-"));
    const sqlite = oldFile(tmp);
    const before = fingerprint(sqlite);
    const source = readSqlite(sqlite);
    const dir = join(tmp, "tract.pg");

    const { h, store } = await start(dir, sqlite);
    expect(fingerprint(sqlite)).toEqual(before);
    expect(h.info.imported?.from).toBe(sqlite);
    for (const t of TABLES) {
      const rows = source.tables.get(t)?.rows ?? [];
      expect(h.info.imported?.tables[t], t).toBe(rows.length);
      // Every value, as it was.
      const got = await store.all(`select * from ${t}`);
      for (const want of rows) expect(got, t).toContainEqual(expect.objectContaining(want));
    }
    expect(h.info.imported?.tables.clicks).toBe(2);
    expect(h.info.imported?.dangling).toEqual([]);
    // Unused tables aren't copied in, but their rows are kept beside the store, not only in the old file.
    // Tables Tract dropped later (migration 20: checkpoints, stored alerts, the old runs log) are leftovers too.
    expect(h.info.imported?.skipped).toEqual([
      { table: "board_areas", rows: 0 },
      { table: "board_notes", rows: 1 },
      { table: "canvas_alerts", rows: 1 },
      { table: "checkpoints", rows: 1 },
      { table: "runs", rows: 1 },
    ]);
    expect(JSON.parse(readFileSync(`${dir}.leftovers.json`, "utf8"))).toMatchObject({ board_areas: [], board_notes: [{ id: 1, product: "alpha", text: "an old note" }], checkpoints: [{ name: "Before" }] });
    // The next id follows the largest one copied in.
    expect((await store.one("insert into clicks (product, target, action) values ('alpha', 'z', 'z') returning id"))?.id).toBe(41);
    // And the report is kept beside the store.
    expect(JSON.parse(readFileSync(importReportOf(dir), "utf8")).tables.signals).toBe(1);
  });

  it("happens once: a second start leaves the rows and the SQLite file alone", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "tract-import-"));
    const sqlite = oldFile(tmp);
    const dir = join(tmp, "tract.pg");
    const first = await start(dir, sqlite);
    await first.store.run("insert into clicks (product, target, action) values ('alpha', 'after', 'move')");
    await first.store.close();
    await first.h.close();
    open.length = 0;
    // A row added to the SQLite file after the move isn't moved again (the file is the backup now).
    const db = openSqlite(sqlite);
    db.prepare("insert into clicks (product, target, action) values ('alpha', 'late', 'x')").run();
    db.close();
    const before = fingerprint(sqlite);
    const again = await start(dir, sqlite);
    expect(again.h.info.imported?.at).toBe(first.h.info.imported?.at);
    expect((await again.store.all("select target from clicks order by id")).map((r) => r.target)).toEqual(["signal:1", "x", "after"]);
    expect(fingerprint(sqlite)).toEqual(before);
  });

  it("stops before moving anything when a column has nowhere to go, and starts nothing empty", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "tract-import-"));
    const sqlite = oldFile(tmp);
    const db = openSqlite(sqlite);
    db.exec("alter table signals add column mood text; update signals set mood = 'keen'");
    db.close();
    const before = fingerprint(sqlite);
    const dir = join(tmp, "tract.pg");
    await expect(host(dir, { sqlite, idleMs: 60_000 })).rejects.toThrow(/signals has columns Postgres has no place for \(mood\)/);
    expect(existsSync(dir)).toBe(false);
    expect(existsSync(`${dir}.importing`)).toBe(false);
    expect(existsSync(`${dir}.lock`)).toBe(false);
    expect(fingerprint(sqlite)).toEqual(before);
  });

  it("starts empty with no SQLite file", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "tract-import-"));
    const { h, store } = await start(join(tmp, "tract.pg"), join(tmp, "none.db"));
    expect(h.info.imported).toBeNull();
    expect((await store.one("select count(*) n from products"))?.n).toBe(0);
  });

  it("writes every row back into a SQLite file the old app reads", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "tract-import-"));
    const sqlite = oldFile(tmp);
    const { store } = await start(join(tmp, "tract.pg"), sqlite);
    const back = join(tmp, "back.db");
    const counts = await exportSqlite(store, back);
    expect(counts.signals).toBe(1);
    const a = readSqlite(sqlite);
    const b = readSqlite(back);
    for (const t of TABLES) expect(b.tables.get(t)?.rows, t).toEqual(a.tables.get(t)?.rows);
    await expect(exportSqlite(store, back)).rejects.toThrow(/already exists/);
    // The board's undo history goes out too, and comes back in.
    await store.run("insert into board_history (product, page, at, by, why, board) values ('alpha', 'main', '2026-12-07T10:00:00.000Z', 'claude', 'Drafted', '{\"nodes\":[],\"edges\":[]}')");
    const withHistory = join(tmp, "back-2.db");
    expect((await exportSqlite(store, withHistory)).board_history).toBe(1);
    expect(readSqlite(withHistory).tables.get("board_history")?.rows[0]).toMatchObject({ product: "alpha", by: "claude", why: "Drafted" });
  });
});
