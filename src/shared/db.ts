// One local SQLite file holds every context's private state. Each context owns
// its own tables (prefixed by context) and no context writes another's tables.
// Committed truth (gtm/ files) lives in the product repos, never here.

import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const defaultDbPath = (): string => process.env.GTM_DB ?? join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "gtm", "gtm.db");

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
create table if not exists buyer_signals (
  id integer primary key, product text not null, entity_id integer references entities(id), frame_id integer,
  source text not null, quote text not null, category text not null, offer_version text not null,
  at text not null default (datetime('now'))
);
create table if not exists market_snapshots (
  id integer primary key, product text not null, url text not null, captured_at text not null default (datetime('now')),
  title text not null default '', headline text not null default '', description text not null default '',
  prices text not null default '[]', claims text not null default '[]', text_hash text not null, diff text not null default '[]'
);
create table if not exists results (
  id integer primary key, ref text not null, frame_id integer, product text not null, kind text not null,
  value real not null default 0, source text not null, at text not null default (datetime('now'))
);

-- Numbers from connected tools, per map node, and which tools agents may read per product.
create table if not exists signal_readings (
  id integer primary key, product text not null, node_id text not null, label text not null, value real not null,
  period text not null default '', source text not null, at text not null default (datetime('now'))
);
create table if not exists connector_grants (product text not null, name text not null, primary key (product, name));

create table if not exists surface_previews (url text primary key, title text not null default '', description text not null default '', image text, fetched_at text not null default (datetime('now')));

-- Strategy Canvas: frames (a unit of channel content), their links to signals, notes, alerts.
create table if not exists frames (
  id integer primary key, product text not null, channel text not null, audience text not null default 'default',
  status text not null default 'draft', title text not null default '', recipient text not null default '',
  subject text not null default '', body text not null default '', entity_id integer references entities(id),
  approved_hash text, approved_at text, sent_at text, outcome text, override_reason text,
  truth_version text not null, created_at text not null default (datetime('now')), updated_at text not null default (datetime('now'))
);
create table if not exists frame_signals (frame_id integer not null references frames(id), signal_id integer not null references signals(id), primary key (frame_id, signal_id));
create table if not exists frame_notes (
  id integer primary key, frame_id integer not null references frames(id), author text not null, kind text not null,
  body text not null, created_at text not null default (datetime('now'))
);
create table if not exists canvas_alerts (
  id integer primary key, product text not null, kind text not null, key text not null unique, severity text not null,
  message text not null, refs text not null default '[]', at text not null default (datetime('now')), resolved_at text
);

create table if not exists agent_requests (
  id integer primary key, product text not null, branch text not null, selection text not null default '[]',
  instruction text not null, status text not null default 'open', response text not null default '',
  created_at text not null default (datetime('now'))
);

-- Execution & Safety: the account ledger, exclusions, touches, batches.
create table if not exists accounts (
  entity_id integer primary key references entities(id), domain text, status text not null default 'cold',
  last_touched_at text, cooldown_until text, locked_by_frame integer, replied_product text
);
create table if not exists exclusions (id integer primary key, pattern text not null unique, reason text not null, created_at text not null default (datetime('now')));
create table if not exists touches (
  id integer primary key, entity_id integer not null references entities(id), product text not null, frame_id integer,
  channel text not null, sent_at text not null default (datetime('now'))
);
create table if not exists batches (
  id integer primary key, product text not null, channel text not null, state text not null default 'dry_run',
  risk text not null default 'low', created_by text not null, created_at text not null default (datetime('now')),
  approved_at text, executed_at text, aborted_reason text
);
create table if not exists batch_items (
  batch_id integer not null references batches(id), frame_id integer not null references frames(id),
  state text not null default 'pending', reason text, primary key (batch_id, frame_id)
);

-- Shared: the domain event log, agent runs, and every click (the labels agents learn from).
create table if not exists domain_events (id integer primary key, type text not null, product text not null, payload text not null, at text not null default (datetime('now')));
create table if not exists runs (id integer primary key, product text not null, agent text not null, inputs text not null, outputs text not null, truth_version text not null, created_at text not null default (datetime('now')));
create table if not exists clicks (id integer primary key, product text not null, target text not null, action text not null, reason text, created_at text not null default (datetime('now')));
`;

const has = (db: DatabaseSync, table: string): boolean => Boolean(db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table));
const hasColumn = (db: DatabaseSync, table: string, col: string): boolean => Boolean(db.prepare(`select 1 from pragma_table_info('${table}') where name = ?`).get(col));

const tx = (db: DatabaseSync, fn: () => void): void => {
  db.exec("begin");
  try {
    fn();
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
};

// v0 stored cards (signal and response in one) and people.
const migrateV0 = (db: DatabaseSync): void => {
  if (!has(db, "cards")) return;
  tx(db, () => {
    db.exec(`create table if not exists entities (id integer primary key, kind text not null, name text not null, email text unique, org text, url text unique, owner_product text not null)`);
    db.exec(`create table if not exists signals (id integer primary key, product text not null, kind text not null, title text not null, evidence text not null default '', why_now text not null default '', source_name text not null default 'manual', source_url text, play text, strength integer not null default 50, observed_at text not null default (datetime('now')), themes text not null default '[]', entity_id integer, status text not null default 'open', truth_version text not null, created_at text not null default (datetime('now')), unique (product, source_url))`);
    db.exec(`create table if not exists moves (id integer primary key, product text not null, channel text not null, status text not null default 'draft', title text not null default '', recipient text not null default '', subject text not null default '', body text not null default '', entity_id integer, approved_hash text, approved_at text, sent_at text, outcome text, truth_version text not null, created_at text not null default (datetime('now')), updated_at text not null default (datetime('now')))`);
    db.exec(`create table if not exists move_signals (move_id integer not null, signal_id integer not null, primary key (move_id, signal_id))`);
    if (has(db, "people")) db.exec(`insert or ignore into entities (id, kind, name, email, org, url, owner_product) select id, 'person', name, email, org, url, owner_product from people`);
    db.exec(`insert or ignore into signals (id, product, kind, title, evidence, why_now, source_name, source_url, play, strength, observed_at, entity_id, status, truth_version, created_at)
             select id, product, case kind when 'signal' then 'person' when 'gap' then 'search' when 'reply' then 'inbound' else kind end,
                    title, summary, why_now, source_name, source_url, play, fit, created_at, person_id,
                    case lane when 'closed' then 'dismissed' when 'found' then 'open' when 'writing' then 'open' else 'answered' end, truth_version, created_at from cards`);
    if (has(db, "drafts")) {
      const rows = db.prepare("select d.*, c.product, c.lane, c.person_id, c.truth_version, c.created_at from drafts d join cards c on c.id = d.card_id").all();
      const ins = db.prepare(`insert into moves (product, channel, status, recipient, subject, body, entity_id, approved_hash, approved_at, sent_at, truth_version, created_at) values (?, 'email', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      const link = db.prepare("insert into move_signals (move_id, signal_id) values (?, ?)");
      for (const r of rows) {
        const v = (k: string) => r[k] ?? null;
        const lane = String(r.lane);
        const status = lane === "approved" ? "approved" : lane === "sent" ? "sent" : lane === "replied" ? "closed" : "draft";
        const id = ins.run(v("product"), status, v("recipient"), v("subject"), v("body"), v("person_id"), v("approved_hash"), v("approved_at"), v("sent_at"), v("truth_version"), v("created_at")).lastInsertRowid;
        link.run(id, v("card_id"));
      }
    }
    if (has(db, "touches") && hasColumn(db, "touches", "person_id")) {
      db.exec("alter table touches rename to touches_v0");
      db.exec(`create table touches (id integer primary key, entity_id integer not null, product text not null, move_id integer, channel text not null, sent_at text not null default (datetime('now')))`);
      db.exec("insert into touches (entity_id, product, channel, sent_at) select person_id, product, 'email', sent_at from touches_v0");
      db.exec("drop table touches_v0");
    }
    for (const t of ["notes", "drafts", "cards", "people", "events"]) if (has(db, t) && (t !== "events" || hasColumn(db, "events", "card_id"))) db.exec(`drop table ${t}`);
  });
};

// v1 called frames "moves" and kept clicks in "events".
const migrateV1 = (db: DatabaseSync): void => {
  if (!has(db, "moves")) return;
  tx(db, () => {
    db.exec("alter table moves rename to frames");
    db.exec("alter table frames add column audience text not null default 'default'");
    db.exec("alter table frames add column override_reason text");
    db.exec("update frames set status = case status when 'approved' then 'staged' when 'sent' then 'live' when 'closed' then 'live' else status end");
    db.exec("alter table move_signals rename to frame_signals");
    db.exec("alter table frame_signals rename column move_id to frame_id");
    if (has(db, "notes")) {
      db.exec("alter table notes rename to frame_notes");
      db.exec("alter table frame_notes rename column move_id to frame_id");
    }
    if (has(db, "touches") && hasColumn(db, "touches", "move_id")) db.exec("alter table touches rename column move_id to frame_id");
    if (has(db, "events") && hasColumn(db, "events", "target")) db.exec("alter table events rename to clicks");
    if (has(db, "rules")) db.exec("drop table rules");
  });
};

export const openDb = (path = defaultDbPath()): DatabaseSync => {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = off;");
  migrateV0(db);
  migrateV1(db);
  db.exec(SCHEMA);
  // v2.1: requests can be run by an agent gtm starts.
  if (!hasColumn(db, "agent_requests", "progress")) db.exec("alter table agent_requests add column progress text not null default ''");
  if (!hasColumn(db, "agent_requests", "agent")) db.exec("alter table agent_requests add column agent text not null default ''");
  if (!hasColumn(db, "agent_requests", "steps")) db.exec("alter table agent_requests add column steps text not null default '[]'");
  db.exec("insert or replace into meta (key, value) values ('schema', '2')");
  db.exec("pragma foreign_keys = on;");
  return db;
};
