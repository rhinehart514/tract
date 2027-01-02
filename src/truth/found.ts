// Reading a project's folder for what it could be as a business (../core/found.ts makes sense of it). Only
// files named here are opened, the same few in every project, and only their first part. Never one that
// holds a secret (.env and the like), never a chat, and nothing leaves this computer (docs/adr/0062).

import { execFile } from "node:child_process";
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { addDays, daysFrom, localDay } from "../core/dates.ts";
import type { Folder, History } from "../core/found.ts";
import { findRepos } from "./repos.ts";
import { online, readRepo } from "./start.ts";

const MOST = 100_000;
// Where a project keeps the part people see, when it isn't at the top.
const BASES = ["", "web", "app", "site", "website", "frontend", "client", "landing", "www", "server", "backend", "api", "functions", "apps/web", "apps/site", "apps/www", "apps/app", "apps/api", "apps/mobile", "packages/web", "packages/app"];
const NAMED = [
  "package.json", "pyproject.toml", "requirements.txt", "Gemfile", "go.mod", "Cargo.toml", "composer.json", "pubspec.yaml", "manifest.json", "public/manifest.json",
  "CNAME", "public/CNAME", "vercel.json", ".vercel/project.json", "netlify.toml", ".netlify/state.json", "wrangler.toml", "wrangler.json", "wrangler.jsonc", "fly.toml", "render.yaml", "railway.json", "railway.toml", "firebase.json", "app.yaml", "Procfile",
  "next-sitemap.config.js", "astro.config.mjs", "astro.config.ts", "public/robots.txt", "public/sitemap.xml", "robots.txt", "sitemap.xml",
  "index.html", "public/index.html", "pricing.html", "public/pricing.html",
];
const PAGES = ["app/layout", "app/page", "app/sitemap", "app/robots", "app/pricing/page", "app/(marketing)/page", "app/(marketing)/pricing/page", "pages/index", "pages/pricing", "pages/_app", "pages/_document", "App", "main", "routes/index", "routes/__root", "routes/pricing", "routes/+page", "routes/+layout", "routes/pricing/+page", "layouts/Layout", "lib/site", "lib/config", "config/site", "config", "site"];
const TYPES = ["tsx", "jsx", "ts", "js", "astro", "svelte", "vue"];
const PARTS = ["components", "components/landing", "components/home", "components/marketing", "components/sections", "pages", "sections"];
const STARTS = ["package.json", "index.html", "pyproject.toml", "requirements.txt", "pubspec.yaml", "src/index.html"];
const SKIPPED = /^(node_modules|dist|build|out|coverage|docs?|examples?|tests?|fixtures|vendor|reference|archive|old|legacy|design|scripts|tools)$/i;
const ABOUT_PRICE = /pric(e|ing)|plans?\b|checkout/i;
const README = /^readme(\.(md|markdown|txt))?$/i;

const partOf = (path: string): string | null => {
  try {
    if (!statSync(path).isFile()) return null;
    const fd = openSync(path, "r");
    try {
      const buf = Buffer.alloc(MOST);
      return buf.subarray(0, readSync(fd, buf, 0, MOST, 0)).toString("utf8");
    } finally {
      closeSync(fd);
    }
  } catch {
    return null; // not there, or not readable: as if it weren't
  }
};
const namesIn = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const filesOf = (dir: string, top: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  const take = (path: string) => {
    if (path in out) return;
    const text = partOf(join(dir, path));
    if (text !== null) out[path] = text;
  };
  // Whatever it's called, a folder with a project of its own in it is a part of this one.
  const more = top.filter((n) => !n.startsWith(".") && !SKIPPED.test(n) && !BASES.includes(n)).filter((n) => STARTS.some((f) => existsSync(join(dir, n, f)))).slice(0, 12);
  for (const base of [...BASES, ...more]) {
    const at = base ? join(dir, base) : dir;
    if (base && !existsSync(at)) continue;
    const to = (p: string) => (base ? `${base}/${p}` : p);
    for (const f of NAMED) take(to(f));
    for (const src of ["", "src/"]) {
      if (src && !existsSync(join(at, "src"))) continue;
      for (const p of PAGES) for (const t of TYPES) take(to(`${src}${p}.${t}`));
      for (const p of PARTS) for (const n of namesIn(join(at, src, p))) if (ABOUT_PRICE.test(n) && /\.(tsx|jsx|ts|js|astro|svelte|vue)$/.test(n)) take(to(`${src}${p}/${n}`));
    }
  }
  const readme = top.find((n) => README.test(n));
  if (readme) take(readme);
  return out;
};

const run = (args: string[], cwd?: string): Promise<string | null> =>
  new Promise((done) => execFile("git", args, { ...(cwd ? { cwd } : {}), encoding: "utf8", timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (err, out) => done(err ? null : out)));
let me: Promise<string[]> | null = null;
const myself = (): Promise<string[]> => (me ??= Promise.all([run(["config", "--global", "user.email"]), run(["config", "--global", "user.name"])]).then((xs) => xs.map((s) => (s ?? "").trim().toLowerCase())));
const settingIn = (config: string, key: string): string => new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, "m").exec(config)?.[1]?.trim() ?? "";
// The same place however it's written: git@github.com:a/b.git and https://github.com/a/b.
const placeOf = (url: string): string | null => url.replace(/^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)/, "").replace(":", "/").replace(/(\.git)?\/?$/, "").toLowerCase() || null;

export const historyFrom = (log: string, today: string): { history: Omit<History, "theirs">; people: string[] } | null => {
  const rows = log.split("\n").flatMap((l) => ((m) => (m?.[1] ? [{ day: m[1], by: [m[2] ?? "", m[3] ?? ""].map((x) => x.trim().toLowerCase()).filter(Boolean) }] : []))(/^(\d{4}-\d{2}-\d{2})\t([^\t]*)\t(.*)$/.exec(l)));
  if (!rows.length) return null;
  const days = [...new Set(rows.map((r) => r.day))].sort();
  const who = new Set(rows.flatMap((r) => r.by));
  const from = addDays(today, -83);
  const weeks = Array.from({ length: 12 }, () => 0);
  for (const r of rows) {
    const w = Math.floor(daysFrom(from, r.day) / 7);
    if (w >= 0 && w < 12) weeks[w] = (weeks[w] ?? 0) + 1;
  }
  return { history: { first: days[0] ?? today, last: days.at(-1) ?? today, days: days.length, changes: rows.length, weeks }, people: [...who] };
};

const kept = new Map<string, { stamp: string; folder: Promise<Folder | null> }>();
const stampOf = (dir: string, top: string[]): string => [".git/index", ".git/HEAD", ".git/logs/HEAD", "package.json", "index.html", ...top.filter((n) => README.test(n))].map((f) => { try { return statSync(join(dir, f)).mtimeMs; } catch { return 0; } }).join() + localDay() + top.join("/");
const readNow = async (dir: string, top: string[]): Promise<Folder | null> => {
  const config = partOf(join(dir, ".git", "config")) ?? "";
  const today = localDay();
  const log = config ? await run(["log", "--no-merges", "--format=%as%x09%ae%x09%an", "-n", "5000"], dir) : null;
  const mine = [settingIn(config, "email").toLowerCase(), ...(config ? await myself() : [])].filter(Boolean);
  const past = log ? historyFrom(log, today) : null;
  const files = filesOf(dir, top);
  const touched = Math.max(0, ...[".git/index", "package.json", "index.html"].map((f) => { try { return statSync(join(dir, f)).mtimeMs; } catch { return 0; } }));
  return { dir, name: dir.slice(dir.lastIndexOf("/") + 1), day: touched ? localDay(touched) : today, tract: top.some((n) => n.endsWith(".tract")), files, top, says: readRepo(dir), remote: placeOf(settingIn(config, "url")), history: past?.history ?? null, people: past?.people ?? [], mine };
};
// Read again only once something in it has moved.
export const readFolder = (dir: string): Promise<Folder | null> => {
  const top = namesIn(dir);
  if (!top.length) return Promise.resolve(null);
  const stamp = stampOf(dir, top);
  const had = kept.get(dir);
  if (had?.stamp === stamp) return had.folder;
  const folder = readNow(dir, top);
  kept.set(dir, { stamp, folder });
  return folder;
};

export interface Projects {
  // Every project found on this computer, or none where there's no computer to look on.
  all(): Promise<Folder[]>;
  one(dir: string): Promise<Folder | null>;
}
// TRACT_HOME says whose folders to look through, and "off" means nobody's.
export const createProjects = (home = process.env.TRACT_HOME ?? homedir()): Projects => {
  const off = online() || home === "off";
  // The same list, not a copy of it, until a folder in it moves: what's made of it (../core/found.ts) is
  // worked out once for each list. Asked for twice at once, it's looked through once.
  let last: Folder[] = [];
  let looking: Promise<Folder[]> | null = null;
  const through = async (): Promise<Folder[]> => {
    const dirs = findRepos(home).map((r) => r.dir);
    const out: Folder[] = [];
    // A few at a time: each asks git for its history. Between them, whoever else is asking is answered.
    for (let i = 0; i < dirs.length; i += 8) {
      out.push(...(await Promise.all(dirs.slice(i, i + 8).map(readFolder))).flatMap((f) => f ?? []));
      await new Promise((r) => setImmediate(r));
    }
    if (out.length !== last.length || out.some((f, i) => f !== last[i])) last = out;
    return last;
  };
  return {
    all: () => (off ? Promise.resolve([]) : (looking ??= through().finally(() => (looking = null)))),
    one: (dir) => (off ? Promise.resolve(null) : readFolder(dir)),
  };
};
