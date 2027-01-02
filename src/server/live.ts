// What changed, as it happens, so the app never polls. Three sources, because three
// kinds of writer touch a product:
//   - its .tract file (a person's save, Claude's MCP edits, copy, the offer): the repo
//     folder is watched (writes land by rename, which a watch on the file itself misses),
//     with a cheap mtime check each second as a safety net;
//   - the store (requests and their steps, finds, proposals, alerts), written by this
//     server and by `tract mcp` in another process: Postgres says which table each commit
//     changed (a trigger's NOTIFY, src/shared/schema.ts), and only then the small per-product
//     signatures over those tables are compared to say which product and what kind changed.
//     Nothing is read from the store while nothing changes;
//     Anything else kept (what was said, asked, allowed) is "moved": something did, look again;
//   - starting a product, which only the runner in this process knows about.
// Nothing runs until someone listens, and everything stops when the last one leaves.

import { statSync, watch, type FSWatcher } from "node:fs";
import type { WorkspaceStore } from "../core/store.ts";
import { findTract, readPath } from "../truth/files.ts";

type LiveKind = "file" | "requests" | "signals" | "offer" | "products" | "start" | "activity" | "moved";
export type LiveEvent = { product: string | null; kind: LiveKind; dir?: string };

export interface Live {
  // Returns the unsubscribe.
  subscribe(listener: (e: LiveEvent) => void): () => void;
  // Follow a product being started in `dir` until its run ends.
  track(dir: string): void;
  close(): void;
}

interface LiveSources {
  products: () => Promise<{ id: string; dir: string }[]>;
  // The store to listen to, or null to watch the products' files only.
  store: WorkspaceStore | null;
  starting?: (dir: string) => unknown;
  every?: number;
}

// Each query returns one row per product; any change to a row's values is a change of that kind.
// `table`: the one table it reads, so a commit to another table doesn't run it.
const SIGNATURES: { kind: LiveKind; table: string; sql: string }[] = [
  {
    kind: "requests",
    table: "agent_requests",
    sql: `select product, count(*) n, max(id) m, count(*) filter (where status = 'done') d, count(*) filter (where status = 'failed') f,
            string_agg(case when status in ('open', 'running') then id || '|' || status || '|' || progress || '|' || length(steps) end, ';' order by id) live
          from agent_requests group by product`,
  },
  { kind: "signals", table: "signals", sql: "select product, count(*) n, max(id) m, count(*) filter (where status = 'open') o, count(*) filter (where status = 'answered') a, count(*) filter (where status = 'dismissed') d from signals group by product" },
  { kind: "signals", table: "signal_readings", sql: "select product, count(*) n, max(id) m from signal_readings group by product" },
  { kind: "signals", table: "arch_evidence", sql: "select product, count(*) n from arch_evidence group by product" },
  // Results by ref and each pull of them (a scheduled pull lands while the board is open).
  { kind: "signals", table: "signal_outcomes", sql: "select product, count(*) n, max(id) m from signal_outcomes group by product" },
  { kind: "signals", table: "signal_pulls", sql: "select product, count(*) n, max(id) m from signal_pulls group by product" },
  { kind: "offer", table: "truth_proposals", sql: "select product, count(*) n, count(*) filter (where status = 'open') o from truth_proposals group by product" },
  { kind: "offer", table: "canvas_alerts", sql: "select product, count(*) n, count(*) filter (where resolved_at is null) o from canvas_alerts group by product" },
  // Who copy goes to lives here, its words in the file: a change to either is a change to the copy.
  { kind: "file", table: "truth_recipients", sql: "select product, count(*) n, md5(string_agg(asset || '|' || item || '|' || coalesce(recipient, '') || '|' || fill || '|' || coalesce(approved, '') || '|' || held || '|' || coalesce(delivered, ''), ';' order by asset, item)) h from truth_recipients group by product" },
  // A yes Tract recorded: an approval in the file counts from then on (src/truth/yeses.ts).
  { kind: "file", table: "truth_yeses", sql: "select product, count(*) n, max(id) m from truth_yeses group by product" },
  // A change to the product's code: proposed, prepared, waiting on the merge, merged.
  { kind: "offer", table: "code_changes", sql: "select product, count(*) n, md5(string_agg(id || ':' || status || ':' || pr_url, ';' order by id)) h from code_changes group by product" },
  { kind: "products", table: "products", sql: "select id product, name, dir, truth_version from products" },
  // The feed: lines any process wrote (an agent on tract mcp, the CLI), runs, checkpoints, switches.
  { kind: "activity", table: "activity", sql: "select product, max(id) m from activity group by product" },
  { kind: "activity", table: "agent_runs", sql: "select product, count(*) n, max(last_at) l from agent_runs group by product" },
  { kind: "activity", table: "checkpoints", sql: "select product, count(*) n from checkpoints group by product" },
  { kind: "activity", table: "product_settings", sql: "select product, string_agg(key || '=' || value, ',' order by key) v from product_settings group by product" },
];

export const createLive = (src: LiveSources): Live => {
  const listeners = new Set<(e: LiveEvent) => void>();
  const watchers = new Map<string, { dir: string; watcher: FSWatcher | null; file: string | null; mtime: number }>();
  const starts = new Map<string, string>();
  const sigs = new Map<string, string>();
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let known: { id: string; dir: string }[] = [];
  // Tables changed since the signatures last ran ("*": all of them, after a reconnect).
  const dirty = new Set<string>();
  let comparing: Promise<void> | null = null;
  let telling: ReturnType<typeof setTimeout> | null = null;
  let unlisten: (() => Promise<void>) | null = null;
  let generation = 0;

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
      // A dev build's own copy, once it made one (src/truth/files.ts).
      return statSync(readPath(file)).mtimeMs;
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

  const refreshProducts = async () => {
    try {
      known = await src.products();
    } catch {
      // The store is out of reach for a moment: keep watching the folders already known.
    }
  };

  const watchProducts = () => {
    const now = known;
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
          if (!name || name.endsWith(".tract")) fileChanged(p.id);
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

  // Compare the signatures over the tables that changed, and say what changed for whom.
  const signatures = async (tables: Set<string>, announce: boolean) => {
    const store = src.store;
    if (!store) return;
    const all = tables.has("*");
    const seen = new Set<string>();
    const ran = new Set<number>();
    const changed = new Map<string, LiveEvent>();
    for (const [i, q] of SIGNATURES.entries()) {
      if (!all && !tables.has(q.table)) continue;
      ran.add(i);
      for (const row of await store.all(q.sql)) {
        const product = String(row.product);
        const key = `${i}:${product}`;
        const sig = JSON.stringify(row);
        seen.add(key);
        if (sigs.get(key) !== sig) {
          sigs.set(key, sig);
          changed.set(`${q.kind}:${product}`, { product, kind: q.kind });
        }
      }
    }
    for (const key of [...sigs.keys()]) {
      const [i, product = ""] = key.split(/:(.*)/s);
      if (seen.has(key) || !ran.has(Number(i))) continue;
      sigs.delete(key);
      const kind = SIGNATURES[Number(i)]?.kind ?? "products";
      changed.set(`${kind}:${product}`, { product, kind });
    }
    if (announce) for (const e of changed.values()) emit(e);
  };

  // One comparison at a time; changes that land meanwhile are compared right after.
  const compare = (): Promise<void> => {
    if (comparing || !dirty.size) return comparing ?? Promise.resolve();
    const tables = new Set(dirty);
    dirty.clear();
    const gen = generation;
    comparing = (async () => {
      try {
        if (tables.has("*") || tables.has("products")) {
          await refreshProducts();
          if (gen === generation) watchProducts();
        }
        await signatures(tables, true);
      } catch {
        // The store is out of reach: compare everything once it's back.
        dirty.add("*");
      } finally {
        comparing = null;
      }
      if (dirty.size && gen === generation) await compare();
    })();
    return comparing;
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
    // Without a store to say when products change, the list is read each tick.
    if (!src.store) {
      refreshProducts()
        .then(() => watchProducts())
        .catch(() => undefined);
    } else watchProducts();
    followStarts();
  };

  const begin = () => {
    const gen = ++generation;
    const store = src.store;
    (async () => {
      await refreshProducts();
      if (gen !== generation) return;
      watchProducts();
      if (!store) return;
      // Listen first, then take the baseline: nothing that lands in between is missed.
      const off = await store.changes((table) => {
        // Who read what is written down too. Saying so would have everyone look again, for ever.
        if (table === "env_looks") return;
        telling ??= setTimeout(() => {
          telling = null;
          emit({ product: null, kind: "moved" });
        }, 40);
        dirty.add(table);
        compare().catch(() => undefined);
      });
      if (gen !== generation) {
        await off();
        return;
      }
      unlisten = off;
      await signatures(new Set(["*"]), false);
    })().catch(() => undefined);
    timer = setInterval(tick, src.every ?? 1000);
    timer.unref();
  };

  const end = () => {
    generation += 1;
    if (timer) clearInterval(timer);
    timer = null;
    if (telling) clearTimeout(telling);
    telling = null;
    for (const w of watchers.values()) w.watcher?.close();
    watchers.clear();
    for (const t of pending.values()) clearTimeout(t);
    pending.clear();
    sigs.clear();
    dirty.clear();
    known = [];
    unlisten?.().catch(() => undefined);
    unlisten = null;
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
