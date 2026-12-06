// What changed, as it happens, so the app never polls. Three sources, because three
// kinds of writer touch a product:
//   - its .tract file (a person's save, Claude's MCP edits, copy, the offer): the repo
//     folder is watched (writes land by rename, which a watch on the file itself misses),
//     with a cheap mtime check each second as a safety net;
//   - the database (requests and their steps, finds, proposals, alerts), written by this
//     server and by `tract mcp` in another process: a second, read-only connection sees
//     every commit through `pragma data_version`, and only then compares small per-product
//     signatures to say which product and what kind changed;
//   - starting a product, which only the runner in this process knows about.
// Nothing runs until someone listens, and everything stops when the last one leaves.

import { statSync, watch, type FSWatcher } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { findTract } from "../truth/files.ts";

type LiveKind = "file" | "requests" | "signals" | "offer" | "products" | "start" | "activity";
export type LiveEvent = { product: string | null; kind: LiveKind; dir?: string };

export interface Live {
  // Returns the unsubscribe.
  subscribe(listener: (e: LiveEvent) => void): () => void;
  // Follow a product being started in `dir` until its run ends.
  track(dir: string): void;
  close(): void;
}

interface LiveSources {
  products: () => { id: string; dir: string }[];
  // The database file, or null (in memory) to skip watching it.
  dbPath: string | null;
  starting?: (dir: string) => unknown;
  every?: number;
}

// Each query returns one row per product; any change to a row's values is a change of that kind.
const SIGNATURES: { kind: LiveKind; sql: string }[] = [
  {
    kind: "requests",
    sql: `select product, count(*) n, max(id) m, sum(status = 'done') d, sum(status = 'failed') f,
            group_concat(case when status in ('open', 'running') then id || '|' || status || '|' || progress || '|' || length(steps) end, ';') live
          from agent_requests group by product`,
  },
  { kind: "signals", sql: "select product, count(*) n, max(id) m, sum(status = 'open') o, sum(status = 'answered') a, sum(status = 'dismissed') d from signals group by product" },
  { kind: "signals", sql: "select product, count(*) n, max(id) m from signal_readings group by product" },
  { kind: "signals", sql: "select product, count(*) n from arch_evidence group by product" },
  // Results by ref and each pull of them (a scheduled pull lands while the board is open).
  { kind: "signals", sql: "select product, count(*) n, max(id) m from signal_outcomes group by product" },
  { kind: "signals", sql: "select product, count(*) n, max(id) m from signal_pulls group by product" },
  { kind: "offer", sql: "select product, count(*) n, sum(status = 'open') o from truth_proposals group by product" },
  { kind: "offer", sql: "select product, count(*) n, sum(resolved_at is null) o from canvas_alerts group by product" },
  { kind: "products", sql: "select id product, name, dir, truth_version from products" },
  // The feed: lines any process wrote (an agent on tract mcp, the CLI), runs, checkpoints, switches.
  { kind: "activity", sql: "select product, max(id) m from activity group by product" },
  { kind: "activity", sql: "select product, count(*) n, max(last_at) l from agent_runs group by product" },
  { kind: "activity", sql: "select product, count(*) n from checkpoints group by product" },
  { kind: "activity", sql: "select product, group_concat(key || '=' || value) v from product_settings group by product" },
];

export const createLive = (src: LiveSources): Live => {
  const listeners = new Set<(e: LiveEvent) => void>();
  const watchers = new Map<string, { dir: string; watcher: FSWatcher | null; file: string | null; mtime: number }>();
  const starts = new Map<string, string>();
  const sigs = new Map<string, string>();
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  let db: DatabaseSync | null = null;
  let version = -1;
  let timer: ReturnType<typeof setInterval> | null = null;

  const emit = (e: LiveEvent) => {
    for (const l of listeners) l(e);
  };

  const tractOf = (dir: string): string | null => {
    try {
      return findTract(dir);
    } catch {
      // No .tract file (yet, or any more): nothing to watch until one appears.
      return null;
    }
  };
  const mtimeOf = (file: string | null): number => {
    if (!file) return 0;
    try {
      return statSync(file).mtimeMs;
    } catch {
      // Gone between the listing and the stat: treat as absent.
      return 0;
    }
  };

  // Several writes in a row (temp file, rename) are one change.
  const fileChanged = (product: string) => {
    const t = pending.get(product);
    if (t) clearTimeout(t);
    pending.set(
      product,
      setTimeout(() => {
        pending.delete(product);
        const w = watchers.get(product);
        if (!w) return;
        w.file = tractOf(w.dir);
        w.mtime = mtimeOf(w.file);
        emit({ product, kind: "file" });
      }, 60),
    );
  };

  const watchProducts = () => {
    const now = src.products();
    const ids = new Set(now.map((p) => p.id));
    for (const [id, w] of watchers) {
      if (ids.has(id)) continue;
      w.watcher?.close();
      watchers.delete(id);
    }
    for (const p of now) {
      const had = watchers.get(p.id);
      if (had && had.dir === p.dir) {
        // The safety net: a change the watch didn't report. Not while one is already on its way:
        // re-arming the wait on every tick (faster than the wait) would hold the change back forever.
        const file = had.file ?? tractOf(p.dir);
        if (!pending.has(p.id) && mtimeOf(file) !== had.mtime) fileChanged(p.id);
        continue;
      }
      had?.watcher?.close();
      let watcher: FSWatcher | null = null;
      try {
        watcher = watch(p.dir, { persistent: false }, (_event, name) => {
          if (!name || String(name).endsWith(".tract")) fileChanged(p.id);
        });
        watcher.on("error", () => {
          // The folder went away; the mtime check covers it until the product list changes.
          watcher?.close();
        });
      } catch {
        // A folder that can't be watched still gets the once-a-second mtime check.
        watcher = null;
      }
      const file = tractOf(p.dir);
      watchers.set(p.id, { dir: p.dir, watcher, file, mtime: mtimeOf(file) });
    }
  };

  const signatures = (announce: boolean) => {
    if (!db) return;
    const v = Number(db.prepare("pragma data_version").get()?.data_version ?? 0);
    if (v === version) return;
    version = v;
    const seen = new Set<string>();
    const changed = new Map<string, LiveEvent>();
    SIGNATURES.forEach((q, i) => {
      for (const row of db?.prepare(q.sql).all() ?? []) {
        const product = String(row.product);
        const key = `${i}:${product}`;
        const sig = JSON.stringify(row);
        seen.add(key);
        if (sigs.get(key) !== sig) {
          sigs.set(key, sig);
          changed.set(`${q.kind}:${product}`, { product, kind: q.kind });
        }
      }
    });
    for (const key of [...sigs.keys()]) {
      if (seen.has(key)) continue;
      sigs.delete(key);
      const [i, product = ""] = key.split(/:(.*)/s);
      const kind = SIGNATURES[Number(i)]?.kind ?? "products";
      changed.set(`${kind}:${product}`, { product, kind });
    }
    if (announce) for (const e of changed.values()) emit(e);
  };

  const followStarts = () => {
    if (!src.starting) return;
    for (const [dir, last] of starts) {
      const run = src.starting(dir);
      const sig = JSON.stringify(run ?? null);
      if (sig === last) continue;
      starts.set(dir, sig);
      emit({ product: null, kind: "start", dir });
      const status = run && typeof run === "object" && "status" in run ? run.status : null;
      if (status !== "running") starts.delete(dir);
    }
  };

  const tick = () => {
    watchProducts();
    signatures(true);
    followStarts();
  };

  const begin = () => {
    if (src.dbPath) {
      try {
        db = new DatabaseSync(src.dbPath, { readOnly: true });
        signatures(false);
      } catch {
        // No database file yet: file and start changes still arrive.
        db = null;
      }
    }
    watchProducts();
    timer = setInterval(tick, src.every ?? 1000);
    timer.unref();
  };

  const end = () => {
    if (timer) clearInterval(timer);
    timer = null;
    for (const w of watchers.values()) w.watcher?.close();
    watchers.clear();
    for (const t of pending.values()) clearTimeout(t);
    pending.clear();
    sigs.clear();
    version = -1;
    db?.close();
    db = null;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) begin();
      return () => {
        if (!listeners.delete(listener)) return;
        if (listeners.size === 0) end();
      };
    },
    track(dir) {
      starts.set(dir, "");
    },
    close() {
      listeners.clear();
      end();
    },
  };
};
