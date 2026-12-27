// Only a replaceable research cache. Never the Tract workspace store or its people data.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defaultStorePath } from "../../shared/store.ts";
import { Experiment, type Experiment as ExperimentRow, Metric, Observation, type Metric as MetricRow, type Observation as ObservationRow } from "./model.ts";

export const fingerprint = (v: unknown): string => createHash("sha256").update(JSON.stringify(v)).digest("hex");
export const cachePath = (repo: string): string => join(dirname(defaultStorePath()), "research", fingerprint(realpathSync(repo)).slice(0, 24), "research.db");

export interface RouteResult {
  path: string;
  url: string;
  at: string;
  status: "pass" | "fail" | "error";
  problems: string[];
  elapsedMs: number;
  configHash: string;
}
export interface CacheRead { observations: ObservationRow[]; metrics: MetricRow[]; routes: RouteResult[]; experiments: ExperimentRow[] }
export const readCache = (repo: string): CacheRead => {
  const path = cachePath(repo);
  if (!existsSync(path)) return { observations: [], metrics: [], routes: [], experiments: [] };
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = (table: "observations" | "metrics" | "routes" | "experiments") => db.prepare(`SELECT payload FROM ${table} ORDER BY at DESC, id DESC`).all().map((r) => JSON.parse(String(r.payload)) as unknown);
    const hasExperiments = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='experiments'").get();
    return { experiments: hasExperiments ? rows("experiments").map((r) => Experiment.parse(r)) : [], observations: rows("observations").map((r) => Observation.parse(r)), metrics: rows("metrics").map((r) => Metric.parse(r)), routes: rows("routes") as RouteResult[] };
  } finally { db.close(); }
};

export const cacheWrite = (repo: string, data: Partial<CacheRead>): void => {
  const path = cachePath(repo);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS observations(id TEXT PRIMARY KEY, at TEXT NOT NULL, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS metrics(id TEXT PRIMARY KEY, at TEXT NOT NULL, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS routes(id TEXT PRIMARY KEY, at TEXT NOT NULL, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS experiments(id TEXT PRIMARY KEY, at TEXT NOT NULL, payload TEXT NOT NULL);");
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const o of data.observations ?? []) db.prepare("INSERT OR IGNORE INTO observations VALUES(?, ?, ?)").run(fingerprint(o), o.observedAt, JSON.stringify(o));
      for (const m of data.metrics ?? []) db.prepare("INSERT INTO metrics VALUES(?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").run(fingerprint([m.source, m.surface, m.page, m.date]), m.date, JSON.stringify(m));
      for (const r of data.routes ?? []) db.prepare("INSERT OR IGNORE INTO routes VALUES(?, ?, ?)").run(fingerprint(r), r.at, JSON.stringify(r));
      for (const e of data.experiments ?? []) db.prepare("INSERT INTO experiments VALUES(?, ?, ?) ON CONFLICT(id) DO UPDATE SET at=excluded.at, payload=excluded.payload").run(e.id, e.shipped, JSON.stringify(e));
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
  } finally { db.close(); }
};
