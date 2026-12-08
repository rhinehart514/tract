// The SQLite file people data lived in before Postgres (docs/adr/0011). Kept only to read an old
// file once, on a copy, when its rows move into Postgres (src/shared/import.ts), and to write one
// back for the way back (`tract store export`). Nothing in the app reads or writes it any more.
// These are the old migrations, unchanged, so a file from any earlier version reads the same.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA = `
create table if not exists meta (key text primary key, value text not null);

-- Product Truth: registered products, claim fingerprints last seen, proposals awaiting a person.
create table if not exists products (id text primary key, name text not null, dir text not null, truth_version text not null);
create table if not exists truth_claims_seen (product text not null, claim_id text not null, fingerprint text not null, primary key (product, claim_id));
create table if not exists truth_proposals (
  id integer primary key, product text not null, kind text not null, payload text not null,
  rationale text not null default '', proposed_by text not null, status text not null default 'open',
  created_at text not null default (datetime('now')), decided_at text
);

create table if not exists arch_evidence (product text not null, node_id text not null, signal_id integer not null, primary key (product, node_id, signal_id));

-- Live Signal: what the world says.
create table if not exists entities (
  id integer primary key, kind text not null, name text not null, email text unique, org text, url text unique, owner_product text not null
);
create table if not exists signals (
  id integer primary key, product text not null, kind text not null, title text not null,
  evidence text not null default '', why_now text not null default '', source_name text not null default 'manual', source_url text,
  play text, strength integer not null default 50, observed_at text not null default (datetime('now')),
  themes text not null default '[]', entity_id integer references entities(id), status text not null default 'open',
  truth_version text not null, created_at text not null default (datetime('now')), unique (product, source_url)
);
-- Numbers from connected tools, per map node, and which tools agents may read per product.
create table if not exists signal_readings (
  id integer primary key, product text not null, node_id text not null, label text not null, value real not null,
  period text not null default '', source text not null, at text not null default (datetime('now'))
);
create table if not exists connector_grants (product text not null, name text not null, primary key (product, name));
-- v4.2: results that came back by ref (a visit, a sign-up, a payment, a reply), tied to the copy
-- the ref names. No people in them: a count or an amount, when, and which tool saw it. The
-- same result from the same tool (its source_ref: a Checkout Session id, a query and day) is kept once.
create table if not exists signal_outcomes (
  id integer primary key, product text not null, ref text not null, asset text, kind text not null,
  value real not null, currency text, observed_at text not null, source text not null, source_ref text,
  created_by text not null, created_at text not null default (datetime('now')),
  unique (product, source, source_ref)
);
create index if not exists signal_outcomes_product on signal_outcomes (product, observed_at);
-- Each time an agent pulled results for a product, so the next pull starts where it stopped.
create table if not exists signal_pulls (
  id integer primary key, product text not null, at text not null default (datetime('now')), recorded integer not null default 0,
  note text not null default '', missing text not null default '[]', cost_usd real, ok integer not null default 1
);


-- Evidence: what the world said or showed, kept as it was (content-hashed, never changed or deleted).
-- product '' is a public page any product shares. Sightings say when a source showed which version,
-- so "the page now" is the latest sighting and every earlier version survives.
create table if not exists evidence (
  id integer primary key, hash text not null, kind text not null, source text not null default '',
  captured_at text not null, content text not null, summary text not null default '', meta text not null default '{}',
  untrusted integer not null default 1, product text not null default '',
  unique (product, kind, source, hash)
);
create index if not exists evidence_source on evidence (source, product, kind);
create table if not exists evidence_seen (id integer primary key, evidence_id integer not null references evidence(id), at text not null);
create index if not exists evidence_seen_record on evidence_seen (evidence_id);
create trigger if not exists evidence_never_changes before update on evidence begin select raise(abort, 'Evidence is never changed: add a new record.'); end;
create trigger if not exists evidence_never_deleted before delete on evidence begin select raise(abort, 'Evidence is never deleted.'); end;
create trigger if not exists evidence_seen_never_changes before update on evidence_seen begin select raise(abort, 'Evidence is never changed.'); end;
create trigger if not exists evidence_seen_never_deleted before delete on evidence_seen begin select raise(abort, 'Evidence is never deleted.'); end;
-- When each page was last read, and why the last try failed. Check state, not evidence.
create table if not exists page_checks (url text primary key, checked_at text not null, ok_at text, error text);

-- Before page snapshots: one overwritten row per URL. Read only as a fallback now.
create table if not exists surface_previews (url text primary key, title text not null default '', description text not null default '', image text, fetched_at text not null default (datetime('now')));

-- Alerts raised by events (a fact whose proof changed).
create table if not exists canvas_alerts (
  id integer primary key, product text not null, kind text not null, key text not null unique, severity text not null,
  message text not null, refs text not null default '[]', at text not null default (datetime('now')), resolved_at text
);

create table if not exists agent_requests (
  id integer primary key, product text not null, branch text not null, selection text not null default '[]',
  instruction text not null, status text not null default 'open', response text not null default '',
  created_at text not null default (datetime('now'))
);

-- Shared: the domain event log, agent runs, and every click (the labels agents learn from).
create table if not exists domain_events (id integer primary key, type text not null, product text not null, payload text not null, at text not null default (datetime('now')));
create table if not exists runs (id integer primary key, product text not null, agent text not null, inputs text not null, outputs text not null, truth_version text not null, created_at text not null default (datetime('now')));
create table if not exists clicks (id integer primary key, product text not null, target text not null, action text not null, reason text, created_at text not null default (datetime('now')));

-- Every write to a product, in words, with the board after it (so the day can be replayed).
-- who: you, an agent (Claude Code, Codex, Cursor), a tool, or the file (changed outside Tract).
create table if not exists activity (
  id integer primary key, product text not null, page text not null default '', at text not null,
  who text not null, kind text not null, said text not null, cards text not null default '[]',
  run text, board text
);
create index if not exists activity_product on activity (product, id);
-- One prompt's worth of an agent's writes, so they're judged, kept or undone together.
create table if not exists agent_runs (id text primary key, product text not null, agent text not null, prompt text not null default '', started_at text not null, last_at text not null);
-- A named copy of a GTM's board to come back to.
create table if not exists checkpoints (id integer primary key, product text not null, page text not null, name text not null, by text not null, at text not null, board text not null);
-- Per-product switches a person sets in the app. No agent tool writes here.
create table if not exists product_settings (product text not null, key text not null, value text not null, primary key (product, key));
-- The board's undo history (Postgres's board_history), so an export keeps undo and keep after a restore.
create table if not exists board_history (id integer primary key, product text not null, page text not null, at text not null, by text not null, why text not null default '', added text not null default '[]', changed text not null default '[]', removed text not null default '[]', kept text not null default '[]', lines text not null default '[]', moved text not null default '[]', settled integer not null default 0, run text, board text not null);
`;

const has = (db: DatabaseSync, table: string): boolean => Boolean(db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table));
const hasColumn = (db: DatabaseSync, table: string, col: string): boolean => Boolean(db.prepare(`select 1 from pragma_table_info('${table}') where name = ?`).get(col));

// v4: words going out live in each product's .tract file as copy, so the frames tables go;
// market snapshots go too. Any rows left are kept beside the database as JSON before the drop.
const DROPPED_V4 = ["frame_notes", "frame_signals", "frames", "market_snapshots"];
const migrateV4 = (db: DatabaseSync, path: string): void => {
  const left = Object.fromEntries(DROPPED_V4.filter((t) => has(db, t)).map((t) => [t, db.prepare(`select * from ${t}`).all()]));
  if (path !== ":memory:" && Object.values(left).some((rows) => rows.length)) writeFileSync(`${path}.v4-dropped.json`, JSON.stringify(left, null, 2));
  for (const t of DROPPED_V4) db.exec(`drop table if exists ${t}`);
  // Alerts worked out from copy are computed when read now; only event alerts are stored.
  db.exec("delete from canvas_alerts where kind != 'claim_changed'");
};

export const openSqlite = (path: string): DatabaseSync => {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = off;");
  db.exec(SCHEMA);
  // v2.1: requests can be run by an agent gtm starts.
  if (!hasColumn(db, "agent_requests", "progress")) db.exec("alter table agent_requests add column progress text not null default ''");
  if (!hasColumn(db, "agent_requests", "agent")) db.exec("alter table agent_requests add column agent text not null default ''");
  if (!hasColumn(db, "agent_requests", "steps")) db.exec("alter table agent_requests add column steps text not null default '[]'");
  if (!hasColumn(db, "agent_requests", "asked")) db.exec("alter table agent_requests add column asked text not null default ''");
  // v4.1: what each run Tract started cost, how long it took and on which model (Agent SDK runner).
  if (!hasColumn(db, "agent_requests", "cost_usd")) db.exec("alter table agent_requests add column cost_usd real");
  if (!hasColumn(db, "agent_requests", "duration_ms")) db.exec("alter table agent_requests add column duration_ms integer");
  if (!hasColumn(db, "agent_requests", "model")) db.exec("alter table agent_requests add column model text not null default ''");
  // The agent run a proposal came from (Postgres migration 16).
  if (!hasColumn(db, "truth_proposals", "run")) db.exec("alter table truth_proposals add column run text");
  // v5: a signal points at the evidence it came with.
  if (!hasColumn(db, "signals", "evidence_id")) db.exec("alter table signals add column evidence_id integer references evidence(id)");
  // v3: Tract never sends. The outbound ledger, batches, buyer objections and results are gone.
  for (const t of ["batch_items", "batches", "touches", "exclusions", "accounts", "buyer_signals", "results"]) db.exec(`drop table if exists ${t}`);
  migrateV4(db, path);
  db.exec("insert or replace into meta (key, value) values ('schema', '5')");
  db.exec("pragma foreign_keys = on;");
  return db;
};
