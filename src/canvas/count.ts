// Can this product count? (docs/explorations/go-wide.md, 1; the reading itself is src/core/count.ts.) Reads
// the product's code (its tracked files, as text) and opens its live site once with a test ref, a normal
// read-only page load. The verdict is kept per product (product_settings "count-check") and shown on the
// board and in get_checks. When it fails, Tract proposes one code change through the existing runs
// (src/canvas/changes.ts): the person starts it, Claude opens a pull request in the product's own repo,
// and the person merges it. Tract never merges, and nothing here writes to the product's code.
//
// It runs again when the code moved (a new HEAD) or a day has passed, from the code schedule, and on the
// first open of a new board. TRACT_COUNT_CHECK=off turns the page load off (the code is still read); tests run that way.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { countFileWanted, countVerdict, readCountCode, TEST_REF, type CodeFile, type CountCheck, type PageLoad } from "../core/count.ts";

export type { CountCheck };
import { tagUrl } from "../core/ref.ts";
import { str, type Sql } from "../shared/sql.ts";
import type { CodeChanges } from "./changes.ts";

export interface CountPorts {
  repoOf(product: string): Promise<string>;
  // The product's live address, when Tract knows it.
  siteOf(product: string): Promise<string | null>;
  // A normal page load; injectable for tests.
  load?(url: string): Promise<PageLoad>;
  // Said once in Activity when the verdict changes (its first run, or pass to fail and back).
  said?(product: string, line: string): Promise<void>;
}

export interface CountChecks {
  get(product: string): Promise<CountCheck | null>;
  // Runs it now, or when `due`, only when the code moved or a day passed since the last run.
  run(product: string, o?: { due?: boolean; now?: number }): Promise<CountCheck | null>;
}

const KEY = "count-check";
const DAY_MS = 86_400_000;
// Enough to cover a real product's site code without reading a monorepo end to end.
const MAX_FILES = 3000;
const MAX_BYTES = 256_000;

const git = (dir: string, args: string[]): string | null => {
  try {
    return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
};

export const headOf = (dir: string): string | null => git(dir, ["rev-parse", "HEAD"])?.trim() || null;

// The product's code, as text: the files git tracks (and new ones it doesn't ignore), skipping tests,
// build output and anything large.
export const codeFiles = (dir: string): CodeFile[] => {
  const listed = git(dir, ["ls-files", "--cached", "--others", "--exclude-standard"]);
  if (listed === null) return [];
  const out: CodeFile[] = [];
  for (const path of listed.split("\n").filter(countFileWanted).slice(0, MAX_FILES)) {
    const full = join(dir, path);
    try {
      if (!existsSync(full) || statSync(full).size > MAX_BYTES) continue;
      out.push({ path, text: readFileSync(full, "utf8") });
    } catch {
      // unreadable: as if it weren't there
    }
  }
  return out;
};

// The site the repo names for itself: package.json's homepage, else the first web link in the README
// that isn't a code host, a badge or a package registry.
export const siteFromRepo = (dir: string): string | null => {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { homepage?: unknown };
    if (typeof pkg.homepage === "string" && /^https?:\/\//.test(pkg.homepage) && !/github\.com|gitlab\.com|npmjs/.test(pkg.homepage)) return pkg.homepage;
  } catch {
    // no package.json, or not JSON
  }
  for (const f of ["README.md", "readme.md", "Readme.md", "README"]) {
    try {
      const t = readFileSync(join(dir, f), "utf8");
      const link = [...t.matchAll(/https?:\/\/[^\s)>\]<"'`]+/g)].map((m) => m[0].replace(/[.,;:!?]+$/, "")).find((u) => !/github\.com|gitlab\.com|shields\.io|badge|npmjs\.com|img\.|\.(png|svg|gif|jpe?g)$|localhost|127\.0\.0\.1|example\.com/i.test(u));
      if (link) return link;
    } catch {
      // no README by that name
    }
  }
  return null;
};

// One normal page load with the test ref, following redirects: the status and where it ended up.
export const loadPage = async (url: string): Promise<PageLoad> => {
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; Tract count check)", accept: "text/html" }, signal: AbortSignal.timeout(15_000) });
    await r.body?.cancel().catch(() => undefined);
    return { url, status: r.status, finalUrl: r.url || url };
  } catch (e) {
    return { url, status: null, finalUrl: null, error: (e instanceof Error ? e.message : String(e)).split("\n")[0]?.slice(0, 120) ?? "no answer" };
  }
};

export const createCountChecks = (db: Sql, changes: Pick<CodeChanges, "list" | "propose">, ports: CountPorts): CountChecks => {
  const get = async (product: string): Promise<CountCheck | null> => {
    const r = await db.one("select value from product_settings where product = ? and key = ?", product, KEY);
    if (!r) return null;
    try {
      return JSON.parse(str(r.value)) as CountCheck;
    } catch {
      return null;
    }
  };
  const inFlight = new Map<string, Promise<CountCheck | null>>();
  const run = (product: string, o: { due?: boolean; now?: number } = {}): Promise<CountCheck | null> => {
    const running = inFlight.get(product);
    if (running) return running;
    const p = (async (): Promise<CountCheck | null> => {
      const now = o.now ?? Date.now();
      const dir = await ports.repoOf(product);
      const head = headOf(dir);
      const last = await get(product);
      if (o.due && last && last.head === head && now - Date.parse(last.at) < DAY_MS) return last;
      const site = await ports.siteOf(product).catch(() => null);
      const page = site && process.env.TRACT_COUNT_CHECK !== "off" ? await (ports.load ?? loadPage)(tagUrl(site, TEST_REF)) : null;
      const verdict = countVerdict(readCountCode(codeFiles(dir)), page);
      // A failing check offers its fix once. The same change on its way is that one (changes.propose keeps
      // one); one the person let go, or merged and not deployed yet, isn't offered again.
      let change: number | null = null;
      if (verdict.fix) {
        const fix = verdict.fix;
        const settled = (await changes.list(product)).find((c) => c.title === fix.title && (c.status === "dismissed" || c.status === "merged"));
        if (!settled) change = (await changes.propose(product, { title: fix.title, change: fix.change, why: fix.why, by: "Tract" })).id;
      }
      const check: CountCheck = { ...verdict, at: new Date(now).toISOString(), head, site, change };
      await db.run("insert into product_settings (product, key, value) values (?, ?, ?) on conflict (product, key) do update set value = excluded.value", product, KEY, JSON.stringify(check));
      // A failure is news, and so is the fix landing; a check that can't open the site yet isn't.
      if ((check.level === "fail" && last?.line !== check.line) || (last?.level === "fail" && check.level === "pass")) await ports.said?.(product, check.line).catch(() => undefined);
      return check;
    })();
    inFlight.set(product, p);
    return p.finally(() => inFlight.delete(product));
  };
  return { get, run };
};
