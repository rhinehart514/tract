// Private, local data: people, cards, drafts, touches, the run log, rules.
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
-- One row per human across every product, so caps and history are shared.
create table if not exists people (
  id integer primary key,
  name text not null,
  email text unique,
  org text,
  url text,
  owner_product text not null
);
create table if not exists cards (
  id integer primary key,
  product text not null references products(id),
  kind text not null,
  lane text not null default 'found',
  title text not null,
  summary text not null default '',
  why_now text not null default '',
  source_url text,
  source_name text not null default 'manual',
  play text,
  fit integer not null default 50,
  urgency integer not null default 50,
  person_id integer references people(id),
  truth_version text not null,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now')),
  unique (product, source_url)
);
create table if not exists drafts (
  card_id integer primary key references cards(id),
  recipient text not null default '',
  subject text not null default '',
  body text not null default '',
  approved_hash text,
  approved_at text,
  sent_at text
);
create table if not exists notes (
  id integer primary key,
  card_id integer not null references cards(id),
  author text not null,
  kind text not null,
  body text not null,
  created_at text not null default (datetime('now'))
);
-- Every click you make: the labels the agents learn from.
create table if not exists events (
  id integer primary key,
  card_id integer references cards(id),
  product text not null,
  action text not null,
  reason text,
  created_at text not null default (datetime('now'))
);
create table if not exists touches (
  id integer primary key,
  person_id integer not null references people(id),
  product text not null,
  card_id integer references cards(id),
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

export const openDb = (path = defaultDbPath()): DatabaseSync => {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = on;");
  db.exec(SCHEMA);
  return db;
};
