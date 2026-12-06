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

const tractOf = (dir: string): string | null => {
  try {
    return findTract(dir);
  } catch {
    // No .tract file (yet, or any more): nothing to watch until one appears.
    return null;
  }
};
const mtimeOf = (file: string | null): number => {
  try {
    return file ? statSync(file).mtimeMs : 0;
  } catch {
    // Gone between the listing and the stat: treat as absent.
    return 0;
  }
};

// A watched product folder: the watch itself (null when the folder can't be watched; the mtime
// check still covers it), and its .tract file's mtime when last seen.
interface Watched {
  dir: string;
  watcher: FSWatcher | null;
  file: string | null;
  mtime: number;
}

const watchDir = (dir: string, changed: () => void): FSWatcher | null => {
  try {
    const w = watch(dir, { persistent: false }, (_event, name) => {
      if (!name || name.endsWith(".tract")) changed();
    });
    // The folder went away; the mtime check covers it until the product list changes.
    w.on("error", () => w.close());
    return w;
  } catch {
    return null;
  }
};

// The database's per-product signatures. Only when another connection committed (data_version
// moved) are they compared; a row that changed or went is a change of its query's kind.
const createSignatures = (path: string, emit: (e: LiveEvent) => void) => {
  let db: DatabaseSync | null = null;
  let version = -1;
  const sigs = new Map<string, string>();
  const read = (announce: boolean) => {
    if (!db) return;
    const v = Number(db.prepare("pragma data_version").get()?.data_version ?? 0);
    if (v === version) return;
    version = v;
    const now = new Map<string, string>(SIGNATURES.flatMap((q, i) => (db?.prepare(q.sql).all() ?? []).map((row) => [`${i}:${String(row.product)}`, JSON.stringify(row)] as const)));
    const changed = new Map<string, LiveEvent>();
    for (const key of new Set([...now.keys(), ...sigs.keys()])) {
      if (now.get(key) === sigs.get(key)) continue;
      const [i = "", product = ""] = key.split(/:(.*)/s);
      const kind = SIGNATURES[Number(i)]?.kind ?? "products";
      changed.set(`${kind}:${product}`, { product, kind });
    }
    sigs.clear();
    for (const [k, sig] of now) sigs.set(k, sig);
    if (announce) for (const e of changed.values()) emit(e);
  };
  try {
    db = new DatabaseSync(path, { readOnly: true });
    read(false);
  } catch {
    // No database file yet: file and start changes still arrive.
    db = null;
  }
  return { read: () => read(true), close: () => db?.close() };
};

export const createLive = (src: LiveSources): Live => {
  const listeners = new Set<(e: LiveEvent) => void>();
  const watchers = new Map<string, Watched>();
  const starts = new Map<string, string>();
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  let db: ReturnType<typeof createSignatures> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const emit = (e: LiveEvent) => {
    for (const l of listeners) l(e);
  };

  // Several writes in a row (temp file, rename) are one change.
  const fileChanged = (product: string) => {
    clearTimeout(pending.get(product));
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
    for (const [id, w] of watchers) {
      if (now.some((p) => p.id === id)) continue;
      w.watcher?.close();
      watchers.delete(id);
    }
    for (const p of now) {
      const had = watchers.get(p.id);
      // The safety net: a change the watch didn't report. Not while one is already on its way:
      // re-arming the wait on every tick (faster than the wait) would hold the change back forever.
      if (had?.dir === p.dir) {
        if (!pending.has(p.id) && mtimeOf(had.file ?? tractOf(p.dir)) !== had.mtime) fileChanged(p.id);
        continue;
      }
      had?.watcher?.close();
      const file = tractOf(p.dir);
      watchers.set(p.id, { dir: p.dir, watcher: watchDir(p.dir, () => fileChanged(p.id)), file, mtime: mtimeOf(file) });
    }
  };

  // Starting a product, which only the runner in this process knows about.
  const followStarts = () => {
    for (const [dir, last] of starts) {
      const run = src.starting?.(dir);
      const sig = JSON.stringify(run ?? null);
      if (sig === last) continue;
      starts.set(dir, sig);
      emit({ product: null, kind: "start", dir });
      if (!(run && typeof run === "object" && "status" in run && run.status === "running")) starts.delete(dir);
    }
  };

  const begin = () => {
    db = src.dbPath ? createSignatures(src.dbPath, emit) : null;
    watchProducts();
    timer = setInterval(() => {
      watchProducts();
      db?.read();
      followStarts();
    }, src.every ?? 1000);
    timer.unref();
  };

  const end = () => {
    if (timer) clearInterval(timer);
    timer = null;
    for (const w of watchers.values()) w.watcher?.close();
    watchers.clear();
    for (const t of pending.values()) clearTimeout(t);
    pending.clear();
    db?.close();
    db = null;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) begin();
      return () => {
        if (listeners.delete(listener) && listeners.size === 0) end();
      };
    },
    track: (dir) => void starts.set(dir, ""),
    close() {
      listeners.clear();
      end();
    },
  };
};
