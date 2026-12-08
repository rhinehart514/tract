// The portfolio's rows, kept. Each product's row, its decisions and its line in the menu are
// worked out once and kept in the store (portfolio_rows), with a key made of everything they read:
// the .tract file, the repo's git history and commit hook, the files its facts point at, its rows in
// the store (finds, results and who they're about, pulls, proposals, alerts, requests, recipients,
// code changes, people) and the day. A read
// works out the key for every product (file stats and one query, a few milliseconds for a hundred
// products) and recomputes only a product whose key changed. Any process (the app, `tract status`,
// `tract mcp`) reads and refreshes the same rows, so whoever looks first after a change pays for that
// one product, and nobody pays for the other 99.
//
// A product whose bet counts across the portfolio ("products with results") also keys on every
// product's results; one whose facts rest on a web page keys on the pages read.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { DecisionSource } from "./core/decide.ts";
import type { WorkspaceStore } from "./core/store.ts";
import type { PortfolioRow, ProductSummary } from "./core/types.ts";
import { str } from "./shared/sql.ts";

// Bump when what a row holds changes shape: every kept row is worked out again.
const VERSION = "6";
// Products worked out at once when several changed (a new day, the first read after an upgrade).
const WORKERS = 6;

export interface RowEntry {
  // Null when the file can't be read: the product shows only in the menu, with why.
  row: PortfolioRow | null;
  source: DecisionSource | null;
  // Its line in the menu (State.products), without id, name and dir.
  summary: Omit<ProductSummary, "id" | "name" | "dir">;
  // Repo files its facts point at (relative to the repo): an edit to one can change a fact.
  watch: string[];
  // Its bet counts every product's results.
  wide: boolean;
  // A fact rests on a web page.
  web: boolean;
}

type Product = { id: string; name: string; dir: string };

// One row per product: its store rows, summed so any change to them changes the line.
const STORE_SIG = `
select product, string_agg(s, ';' order by s) sig from (
  select product, 'o' || count(*) || '.' || max(id) || '.' || sum(value) || '.' || count(removed_at) s from signal_outcomes group by product
  union all select product, 'l' || md5(string_agg(asset || '/' || coalesce(since, '') || '/' || coalesce(pr, ''), ',' order by asset)) from canvas_live group by product
  union all select product, 'z' || md5(string_agg(key || '/' || value, ',' order by key)) from product_settings where key like 'keep-later:%' or key like 'wide:%' group by product
  union all select product, 's' || md5(string_agg(id || status, ',' order by id)) from signals group by product
  union all select product, 'r' || count(*) || '.' || max(id) from signal_readings group by product
  union all select product, 'p' || count(*) || '.' || max(id) from signal_pulls group by product
  union all select product, 'e' || md5(string_agg(node_id || '/' || signal_id, ',' order by node_id, signal_id)) from arch_evidence group by product
  union all select product, 'x' || md5(string_agg(id || status, ',' order by id)) from truth_proposals group by product
  union all select product, 'a' || md5(string_agg(id || coalesce(cleared_at, ''), ',' order by id)) from canvas_flags where by = 'tract' group by product
  union all select product, 'q' || md5(string_agg(id || status, ',' order by id)) from agent_requests group by product
  union all select product, 't' || md5(string_agg(asset || '/' || item || '/' || coalesce(recipient, '') || '/' || coalesce(approved, '') || '/' || coalesce(delivered, ''), ',' order by asset, item)) from truth_recipients group by product
  union all select product, 'c' || md5(string_agg(claim_id || fingerprint, ',' order by claim_id)) from truth_claims_seen group by product
  union all select product, 'k' || md5(string_agg(id || status || pr_url, ',' order by id)) from code_changes group by product
  union all select o.product, 'w' || md5(string_agg(p.outcome || '/' || p.entity, ',' order by p.outcome)) from signal_outcome_people p join signal_outcomes o on o.id = p.outcome group by o.product
  union all select owner_product, 'n' || md5(string_agg(id || kind || coalesce(email, ''), ',' order by id)) from entities group by owner_product
) x group by product`;
const WIDE_SIG = "select count(*) || '.' || coalesce(max(id), 0) || '.' || count(removed_at) s from signal_outcomes";
const WEB_SIG = "select coalesce((select max(checked_at) from page_checks), '') || '.' || coalesce((select max(id) from evidence), 0) s";

const stamp = (path: string): string => {
  try {
    const s = statSync(path);
    return `${s.size}.${Math.round(s.mtimeMs)}`;
  } catch {
    return "-";
  }
};
const tractStamp = (dir: string): string => {
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith(".tract"))
      .map((f) => `${f}:${stamp(join(dir, f))}`)
      .join(",");
  } catch {
    return "gone";
  }
};
// What a commit, a checkout or the commit check changes in the repo.
// A worktree's .git is a file naming its own git folder; its hooks and packed refs live in the shared one.
const gitDirs = (dir: string): { own: string; common: string } => {
  const dot = join(dir, ".git");
  try {
    if (statSync(dot).isDirectory()) return { own: dot, common: dot };
    const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(dot, "utf8"));
    if (!m?.[1]) return { own: dot, common: dot };
    const own = isAbsolute(m[1].trim()) ? m[1].trim() : join(dir, m[1].trim());
    let common = own;
    try {
      const c = readFileSync(join(own, "commondir"), "utf8").trim();
      common = isAbsolute(c) ? c : join(own, c);
    } catch {
      // no commondir: a submodule, whose git folder is its own
    }
    return { own, common };
  } catch {
    return { own: dot, common: dot };
  }
};
const repoStamp = (dir: string): string => {
  const { own, common } = gitDirs(dir);
  return [join(own, "HEAD"), join(own, "logs/HEAD"), join(common, "packed-refs"), join(common, "hooks/pre-commit")].map(stamp).join(",");
};

export interface Rows {
  // Every product's entry, recomputing only those whose key changed.
  all(products: Product[], today: string): Promise<Map<string, RowEntry>>;
  // One product's entry.
  one(product: Product, today: string): Promise<RowEntry>;
}

export const createRows = (db: WorkspaceStore, compute: (product: Product, today: string) => Promise<RowEntry>): Rows => {
  // A product being worked out now: a second read waits for the same work.
  const working = new Map<string, Promise<RowEntry>>();

  const keyOf = (p: Product, today: string, sig: string, kept: RowEntry | null, wide: string, web: string): string =>
    createHash("sha1")
      .update([VERSION, today, p.name, p.dir, tractStamp(p.dir), repoStamp(p.dir), ...(kept?.watch ?? []).map((f) => `${f}:${stamp(join(p.dir, f))}`), sig, kept?.wide ? wide : "", kept?.web ? web : ""].join("\n"))
      .digest("hex");

  const refresh = (p: Product, today: string, key: string): Promise<RowEntry> => {
    const k = `${p.id}\n${key}`;
    const running = working.get(k);
    if (running) return running;
    const work = (async () => {
      const e = await compute(p, today);
      // Keyed with what it read now: its watched files and flags may have changed with it.
      await db.run("insert into portfolio_rows (product, key, data) values (?, ?, ?) on conflict (product) do update set key = excluded.key, data = excluded.data", p.id, key, JSON.stringify(e));
      return e;
    })().finally(() => working.delete(k));
    working.set(k, work);
    return work;
  };

  const read = async (products: Product[], today: string, prune: boolean): Promise<Map<string, RowEntry>> => {
    const [sigs, keptRows, wideRow, webRow] = await Promise.all([db.all(STORE_SIG), db.all("select product, key, data from portfolio_rows"), db.one(WIDE_SIG), db.one(WEB_SIG)]);
    const sigOf = new Map(sigs.map((r) => [str(r.product), str(r.sig)]));
    const kept = new Map(keptRows.map((r) => [str(r.product), { key: str(r.key), data: str(r.data) }]));
    const wide = str(wideRow?.s ?? "");
    const web = str(webRow?.s ?? "");
    const got = new Map<string, RowEntry>();
    const stale: { p: Product; key: string }[] = [];
    for (const p of products) {
      const had = kept.get(p.id);
      let entry: RowEntry | null;
      try {
        entry = had ? (JSON.parse(had.data) as RowEntry) : null;
      } catch {
        entry = null;
      }
      const key = keyOf(p, today, sigOf.get(p.id) ?? "", entry, wide, web);
      if (entry && had?.key === key) got.set(p.id, entry);
      else stale.push({ p, key });
    }
    // The ones that changed, a few at a time (git and the files read in parallel; the store queues).
    let next = 0;
    const worker = async () => {
      while (next < stale.length) {
        const s = stale[next++];
        if (!s) continue;
        const fresh = await refresh(s.p, today, s.key);
        // The key is worked out again with what the new entry watches, so the next read matches it.
        const settled = keyOf(s.p, today, sigOf.get(s.p.id) ?? "", fresh, wide, web);
        if (settled !== s.key) await db.run("update portfolio_rows set key = ? where product = ?", settled, s.p.id);
        got.set(s.p.id, fresh);
      }
    };
    await Promise.all(Array.from({ length: Math.min(WORKERS, stale.length) }, worker));
    // In the products' own order: ties in the ranked list keep it.
    const out = new Map<string, RowEntry>();
    for (const p of products) {
      const e = got.get(p.id);
      if (e) out.set(p.id, e);
    }
    // Rows of products that are gone.
    if (prune) for (const id of kept.keys()) if (!products.some((p) => p.id === id)) await db.run("delete from portfolio_rows where product = ?", id);
    return out;
  };

  return {
    all: (products, today) => read(products, today, true),
    async one(product, today) {
      const got = (await read([product], today, false)).get(product.id);
      if (!got) throw new Error(`No row for ${product.id}`);
      return got;
    },
  };
};
