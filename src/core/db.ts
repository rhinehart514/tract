// Private, local data: entities, signals, moves, touches, the run log, rules.
// Lives outside every repo (~/.local/share/gtm/gtm.db) because it holds prospect PII.

import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const defaultDbPath = (): string =>
  process.env.GTM_DB ?? join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "gtm", "gtm.db");

const SCHEMA = `
create table if not exists products (
  id text primary key,
  name text not null,
  dir text not null,
  truth_version text not null
);
-- One row per person, company, surface or query, shared by every product,
-- so history and the weekly cap follow the human, not the product.
create table if not exists entities (
  id integer primary key,
  kind text not null,
  name text not null,
  email text unique,
  org text,
  url text unique,
  owner_product text not null
);
create table if not exists signals (
  id integer primary key,
  product text not null references products(id),
  kind text not null,
  title text not null,
  evidence text not null default '',
  why_now text not null default '',
  source_name text not null default 'manual',
  source_url text,
  play text,
  strength integer not null default 50,
  observed_at text not null default (datetime('now')),
  themes text not null default '[]',
  entity_id integer references entities(id),
  status text not null default 'open',
  truth_version text not null,
  created_at text not null default (datetime('now')),
  unique (product, source_url)
);
create table if not exists moves (
  id integer primary key,
  product text not null references products(id),
  channel text not null,
  status text not null default 'draft',
  title text not null default '',
  recipient text not null default '',
  subject text not null default '',
  body text not null default '',
  entity_id integer references entities(id),
  approved_hash text,
  approved_at text,
  sent_at text,
  outcome text,
  truth_version text not null,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now'))
);
-- One move can answer many signals.
create table if not exists move_signals (
  move_id integer not null references moves(id),
  signal_id integer not null references signals(id),
  primary key (move_id, signal_id)
);
create table if not exists notes (
  id integer primary key,
  move_id integer not null references moves(id),
  author text not null,
  kind text not null,
  body text not null,
  created_at text not null default (datetime('now'))
);
-- Every click you make: the labels the agents learn from.
create table if not exists events (
  id integer primary key,
  product text not null,
  target text not null,
  action text not null,
  reason text,
  created_at text not null default (datetime('now'))
);
create table if not exists touches (
  id integer primary key,
  entity_id integer not null references entities(id),
  product text not null,
  move_id integer references moves(id),
  channel text not null,
  sent_at text not null default (datetime('now'))
);
-- What each agent run was fed and what it produced.
create table if not exists runs (
  id integer primary key,
  product text not null,
  agent text not null,
  inputs text not null,
  outputs text not null,
  truth_version text not null,
  created_at text not null default (datetime('now'))
);
create table if not exists rules (
  id integer primary key,
  product text not null,
  text text not null,
  origin text not null,
  status text not null default 'proposed',
  created_at text not null default (datetime('now'))
);
`;

const has = (db: DatabaseSync, table: string): boolean =>
  Boolean(db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table));

// v0 stored "cards" (signal and response in one row) and "people". Move them to
// signals, entities and moves once, then drop the old tables.
const migrateV0 = (db: DatabaseSync): void => {
  if (!has(db, "cards")) return;
  db.exec("begin");
  try {
    if (has(db, "people")) {
      db.exec(`insert or ignore into entities (id, kind, name, email, org, url, owner_product)
               select id, 'person', name, email, org, url, owner_product from people`);
    }
    db.exec(`insert or ignore into signals (id, product, kind, title, evidence, why_now, source_name, source_url, play, strength, observed_at, entity_id, status, truth_version, created_at)
             select id, product, case kind when 'signal' then 'person' when 'gap' then 'search' when 'reply' then 'inbound' else kind end,
                    title, summary, why_now, source_name, source_url, play, fit, created_at, person_id,
                    case lane when 'closed' then 'dismissed' when 'found' then 'open' when 'writing' then 'open' else 'answered' end,
                    truth_version, created_at from cards`);
    if (has(db, "drafts")) {
      const rows = db.prepare("select d.*, c.product, c.lane, c.person_id, c.truth_version, c.created_at from drafts d join cards c on c.id = d.card_id").all();
      const insert = db.prepare(`insert into moves (product, channel, status, recipient, subject, body, entity_id, approved_hash, approved_at, sent_at, truth_version, created_at)
                                 values (?, 'email', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      const link = db.prepare("insert into move_signals (move_id, signal_id) values (?, ?)");
      for (const r of rows) {
        const lane = String(r.lane);
        const status = lane === "approved" ? "approved" : lane === "sent" ? "sent" : lane === "replied" ? "closed" : "draft";
        const v = (k: string) => r[k] ?? null;
        const id = insert.run(v("product"), status, v("recipient"), v("subject"), v("body"), v("person_id"), v("approved_hash"), v("approved_at"), v("sent_at"), v("truth_version"), v("created_at")).lastInsertRowid;
        link.run(id, v("card_id"));
      }
    }
    if (has(db, "touches") && db.prepare("select 1 from pragma_table_info('touches') where name = 'person_id'").get()) {
      db.exec("alter table touches rename to touches_v0");
      db.exec(`create table touches (id integer primary key, entity_id integer not null references entities(id), product text not null, move_id integer references moves(id), channel text not null, sent_at text not null default (datetime('now')))`);
      db.exec("insert into touches (entity_id, product, channel, sent_at) select person_id, product, 'email', sent_at from touches_v0");
      db.exec("drop table touches_v0");
    }
    if (has(db, "events") && db.prepare("select 1 from pragma_table_info('events') where name = 'card_id'").get()) {
      db.exec("alter table events rename to events_v0");
      db.exec(`create table events (id integer primary key, product text not null, target text not null, action text not null, reason text, created_at text not null default (datetime('now')))`);
      db.exec("insert into events (product, target, action, reason, created_at) select product, 'signal:' || card_id, action, reason, created_at from events_v0");
      db.exec("drop table events_v0");
    }
    for (const t of ["notes", "drafts", "cards", "people"]) {
      if (t === "notes" && has(db, "notes") && !db.prepare("select 1 from pragma_table_info('notes') where name = 'card_id'").get()) continue;
      if (has(db, t)) db.exec(`drop table ${t}`);
    }
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
};

export const openDb = (path = defaultDbPath()): DatabaseSync => {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = off;");
  // Old v0 tables must be migrated before the new schema's notes/touches/events exist.
  if (has(db, "cards")) {
    db.exec(SCHEMA.replace(/create table if not exists (notes|events|touches) \([\s\S]*?\);\n/g, ""));
    migrateV0(db);
  }
  db.exec(SCHEMA);
  db.exec("pragma foreign_keys = on;");
  return db;
};
