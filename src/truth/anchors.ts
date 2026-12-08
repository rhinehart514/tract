// Anchors tie a claim to where it is true in the product's own repo, and turn
// that place into a fingerprint so a code change is noticed.
//
//   src/lib/plans.ts                 the whole file
//   src/lib/plans.ts:12  or  :12-14  those lines
//   src/lib/plans.ts#PRO_PRICE       the first line containing that phrase (survives lines moving)
//   https://…                        a page outside the repo: checked against the text of its latest
//                                    snapshot, so the fact goes stale when the page changes
//   route:/pricing                   a page of the product's own Next.js app, resolved on read to its file
//                                    (app router or pages router) and fingerprinted like a file
//   stripe:price_…                   a price in the person's own Stripe: amount, currency and interval, as
//                                    last read through their Stripe connector (never read from here)
//   event:signup_completed           an event the product's own code sends: found by reading the repo for the
//                                    analytics call that sends it (posthog.capture, analytics.track, gtag…),
//                                    else the name as a plain string, and fingerprinted by that line

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { priceWords, stripePrint, type StripeRead } from "../core/stripe.ts";
import type { Anchor } from "../core/types.ts";

// With `repo`, a route's file is found now, so the claim says where its page lives.
export const parseAnchor = (raw: string | null, repo?: string): Anchor | null => {
  if (!raw) return null;
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return { kind: "url", raw: s, url: s };
  const route = /^route:\s*(\/\S*)$/i.exec(s);
  if (route) {
    const path = normalRoute(route[1] ?? "/");
    return { kind: "route", raw: s, route: path, file: repo ? (routeFile(pageFiles(repo), path) ?? "") : "" };
  }
  const stripe = /^stripe:\s*(price_[A-Za-z0-9]+)$/i.exec(s);
  if (stripe) return { kind: "stripe", raw: s, price: stripe[1] ?? "" };
  // event:signup_completed, an event the product's code sends. With `repo`, `file` is where it's sent
  // ("src/app/onboarding.tsx:42"), and "" when nothing sends it.
  const event = /^event:\s*([A-Za-z0-9_.:$-]+)$/i.exec(s);
  if (event) {
    const name = event[1] ?? "";
    const at = repo ? eventSent(repo, name) : null;
    return { kind: "event", raw: s, event: name, file: at ? `${at.file}:${at.line}` : "" };
  }
  const hash = s.indexOf("#");
  if (hash > 0) return { kind: "phrase", raw: s, path: s.slice(0, hash).trim(), phrase: s.slice(hash + 1).trim() };
  const lines = /^(.+?):(\d+)(?:-(\d+))?$/.exec(s);
  if (lines) return { kind: "lines", raw: s, path: lines[1] ?? "", from: Number(lines[2]), to: Number(lines[3] ?? lines[2]) };
  return { kind: "file", raw: s, path: s };
};

// `unchecked`: nobody could look (a page that didn't answer, or a check that skips pages). That
// isn't the proof being gone, so a fact keeps its last status instead of turning "removed".
export type Read = { found: true; fingerprint: string; excerpt: string; unchecked?: string } | { found: false; why: string; unchecked?: true };

// What a page says now, as far as Tract knows: its latest snapshot (`note` when the last try to
// read it failed), or why it hasn't been read.
export type WebRead = { found: true; fingerprint: string; excerpt: string; note?: string } | { found: false; why: string };
export type WebProof = (url: string) => WebRead;

const sha = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 16);

// What url proof was locked to before pages were read: the address itself. A lock like this has
// no page to compare against yet; the first snapshot becomes its baseline.
export const addressFingerprint = (url: string): string => sha(url);

// Before a commit (`tract check --staged`), facts are checked against what is being committed,
// not against the files on disk, which may hold edits that aren't part of the commit.
const textAt = (repo: string, rel: string, full: string): string | null => {
  if (process.env.TRACT_STAGED === "1") {
    const r = spawnSync("git", ["-C", repo, "show", `:${rel.split(sep).join("/")}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    // Not in the commit (deleted or never added): the proof is gone for this commit.
    return r.status === 0 ? r.stdout : null;
  }
  return existsSync(full) && statSync(full).isFile() ? readFileSync(full, "utf8") : null;
};

export type { StripeRead };
export type StripeProof = (price: string) => StripeRead;

// Read what an anchor points at, inside the repo only. A page is read through `web` (its snapshots);
// without it, or before its first snapshot, url proof is unchecked. A Stripe price is read through
// `stripe` the same way: nothing that can read it leaves the fact's last status, never "removed".
export const readAnchor = (repo: string, a: Anchor, web?: WebProof, stripe?: StripeProof): Read => {
  if (a.kind === "url") {
    if (!web) return { found: false, why: "pages aren't read here", unchecked: true };
    const w = web(a.url);
    if (!w.found) return { found: false, why: w.why, unchecked: true };
    return { found: true, fingerprint: w.fingerprint, excerpt: w.excerpt, ...(w.note ? { unchecked: w.note } : {}) };
  }
  if (a.kind === "stripe") {
    if (!stripe) return { found: false, why: "Stripe isn't read here", unchecked: true };
    const r = stripe(a.price);
    if (!r.found) return { found: false, why: r.why, unchecked: true };
    return { found: true, fingerprint: sha(stripePrint(r.price)), excerpt: priceWords(r.price), ...(r.note ? { unchecked: r.note } : {}) };
  }
  // An event: the line that sends it, wherever it moved to. Gone when no code sends it any more.
  if (a.kind === "event") {
    const at = eventSent(repo, a.event);
    if (!at) return { found: false, why: `nothing in the code sends ${a.event}` };
    return { found: true, fingerprint: sha(at.text), excerpt: at.text.slice(0, 200) };
  }
  if (a.kind === "route") {
    const file = routeFile(pageFiles(repo), a.route);
    if (!file) return { found: false, why: `no page for ${a.route}` };
    const r = pageRead(repo, file);
    return r.found ? r : { found: false, why: `no page for ${a.route}` };
  }
  const full = resolve(repo, a.path);
  const rel = relative(repo, full);
  if (rel.startsWith("..") || isAbsolute(rel)) return { found: false, why: "outside the repo" };
  const text = textAt(repo, rel, full);
  if (text === null) return { found: false, why: "file not found" };
  const lines = text.split("\n");
  if (a.kind === "file")
    return {
      found: true,
      fingerprint: sha(text),
      excerpt:
        lines
          .find((l) => l.trim())
          ?.trim()
          .slice(0, 200) ?? "",
    };
  if (a.kind === "lines") {
    if (a.from < 1 || a.to > lines.length || a.from > a.to) return { found: false, why: "lines not found" };
    const part = lines.slice(a.from - 1, a.to).join("\n");
    return { found: true, fingerprint: sha(part), excerpt: part.trim().slice(0, 200) };
  }
  const line = lines.find((l) => l.includes(a.phrase));
  if (!line) return { found: false, why: "phrase not found" };
  return { found: true, fingerprint: sha(line.trim()), excerpt: line.trim().slice(0, 200) };
};

// ------------------------------------------------------------------ routes

// "/Pricing/" and "/pricing?x=1#top" are "/pricing".
export const normalRoute = (r: string): string => `/${r.split(/[?#]/)[0]?.split("/").filter(Boolean).join("/") ?? ""}`;

const PAGE_EXT = /\.(tsx|ts|jsx|js|mdx)$/;
const ROOTS = ["app", "src/app", "pages", "src/pages"];
const SKIP = new Set(["node_modules", ".next", ".git", "dist", "build", "out"]);

// Every file under the app and pages folders, relative to the repo with forward slashes. Before a commit
// (`tract check --staged`) it's the files being committed, so a page deleted in the commit is gone.
export const pageFiles = (repo: string): string[] => {
  if (process.env.TRACT_STAGED === "1") {
    const r = spawnSync("git", ["-C", repo, "ls-files", "--cached", "--", ...ROOTS], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : [];
  }
  const out: string[] = [];
  const walk = (rel: string, depth: number) => {
    if (depth > 12) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(resolve(repo, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (SKIP.has(e.name)) continue;
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.isFile() && PAGE_EXT.test(e.name)) out.push(p);
    }
  };
  for (const r of ROOTS) walk(r, 0);
  return out;
};

type Seg = { kind: "static"; name: string } | { kind: "group" } | { kind: "dynamic" } | { kind: "catchall"; optional: boolean } | { kind: "hidden" };
const segOf = (name: string): Seg => {
  if (/^\(.+\)$/.test(name)) return { kind: "group" };
  if (/^\[\[\.\.\..+\]\]$/.test(name)) return { kind: "catchall", optional: true };
  if (/^\[\.\.\..+\]$/.test(name)) return { kind: "catchall", optional: false };
  if (/^\[.+\]$/.test(name)) return { kind: "dynamic" };
  // Private folders (_components) and parallel slots (@modal) aren't part of the address.
  if (/^[_@]/.test(name)) return { kind: "hidden" };
  return { kind: "static", name };
};
// How well a match fits, so /blog/hello prefers blog/hello/page.tsx over blog/[slug]/page.tsx: static
// beats dynamic beats catch-all, segment by segment.
const RANK: Record<Seg["kind"], number> = { static: 0, group: 0, hidden: 9, dynamic: 1, catchall: 2 };

// Does a page's folder path (its segments, without the page file) serve this route? Returns its rank, lower better.
const serves = (dirs: string[], route: string[]): number[] | null => {
  const go = (i: number, j: number): number[] | null => {
    if (i === dirs.length) return j === route.length ? [] : null;
    const s = segOf(dirs[i] ?? "");
    if (s.kind === "hidden") return null;
    if (s.kind === "group") return go(i + 1, j);
    if (s.kind === "catchall") {
      if (i !== dirs.length - 1) return null;
      return route.length - j >= (s.optional ? 0 : 1) ? [RANK.catchall] : null;
    }
    if (j >= route.length) return null;
    if (s.kind === "static" && s.name.toLowerCase() !== (route[j] ?? "").toLowerCase()) return null;
    const rest = go(i + 1, j + 1);
    return rest ? [RANK[s.kind], ...rest] : null;
  };
  return go(0, 0);
};

const better = (a: number[], b: number[]): boolean => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? -1) !== (b[i] ?? -1)) return (a[i] ?? -1) < (b[i] ?? -1);
  return false;
};

// The file a route is served from, among the repo's files: the app router's page.* first (route groups
// in parentheses don't count, [slug] and [...rest] match), then the pages router (pricing.tsx,
// pricing/index.tsx, [slug].tsx). Null when no page serves it. Pure, so tests give it a list.
export const routeFile = (files: string[], route: string): string | null => {
  const want = normalRoute(route).split("/").filter(Boolean);
  let best: { file: string; rank: number[]; app: boolean } | null = null;
  for (const f of files) {
    const parts = f.split("/");
    const at = parts[0] === "src" ? 1 : 0;
    const root = parts[at];
    const name = parts.at(-1) ?? "";
    if (!PAGE_EXT.test(name)) continue;
    let dirs: string[];
    if (root === "app") {
      if (!/^page\.(tsx|ts|jsx|js|mdx)$/.test(name)) continue;
      dirs = parts.slice(at + 1, -1);
    } else if (root === "pages") {
      const base = name.replace(PAGE_EXT, "");
      if (/^_(app|document|error)$/.test(base) || parts[at + 1] === "api") continue;
      dirs = [...parts.slice(at + 1, -1), ...(base === "index" ? [] : [base])];
    } else continue;
    const rank = serves(dirs, want);
    if (!rank) continue;
    const app = root === "app";
    if (!best || (app && !best.app) || (app === best.app && better(rank, best.rank))) best = { file: f, rank, app };
  }
  return best?.file ?? null;
};

// A page file as proof: fingerprinted whole, like a file, with the first line a visitor would read as
// its excerpt (text between tags, a title or a heading), else its first line.
const pageRead = (repo: string, file: string): Read => {
  const full = resolve(repo, file);
  const text = textAt(repo, relative(repo, full), full);
  if (text === null) return { found: false, why: "file not found" };
  const lines = text.split("\n").map((l) => l.trim());
  const shown = lines.find((l) => />[^<>{}]*[A-Za-z]{3,}[^<>{}]*</.test(l) || /^#\s+\S/.test(l) || /\btitle:\s*["'`]/.test(l)) ?? lines.find((l) => l && !/^(import|"use |'use )/.test(l)) ?? lines.find(Boolean) ?? "";
  return { found: true, fingerprint: sha(text), excerpt: shown.replace(/\s+/g, " ").slice(0, 200) };
};

// ------------------------------------------------------------------ events

const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|mts|cts)$/;
// Dependencies, build output and tests don't send anything to anyone.
const NOT_SENT_FROM = new Set([...SKIP, "coverage", "vendor", "tests", "test", "__tests__", "e2e", "__mocks__", "fixtures"]);
const TEST_FILE = /\.(test|spec|stories)\.[a-z]+$/;
const MAX_FILES = 8000;
const MAX_BYTES = 1024 * 1024;
const kept = (rel: string): boolean => CODE_EXT.test(rel) && !TEST_FILE.test(rel) && !rel.split("/").some((part) => NOT_SENT_FROM.has(part) || part.startsWith("."));

// The code files an event could be sent from, relative with forward slashes and sorted, so the same repo
// always gives the same answer. Before a commit (`tract check --staged`), the files being committed.
export const codeFiles = (repo: string): string[] => {
  if (process.env.TRACT_STAGED === "1") {
    const r = spawnSync("git", ["-C", repo, "ls-files", "--cached"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return r.status === 0 ? r.stdout.split("\n").filter((f) => f && kept(f)).sort().slice(0, MAX_FILES) : [];
  }
  const out: string[] = [];
  const walk = (rel: string, depth: number) => {
    if (depth > 12 || out.length >= MAX_FILES) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(rel ? resolve(repo, rel) : repo, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (NOT_SENT_FROM.has(e.name) || e.name.startsWith(".")) continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.isFile() && kept(p)) out.push(p);
    }
  };
  walk("", 0);
  return out.sort();
};

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The ways code sends a named event, strongest first:
//   posthog.capture("x"), analytics.track("x") (Segment), mixpanel.track("x"), amplitude.track("x"),
//   amplitude.logEvent("x"), logEvent(analytics, "x") (Firebase), track("x"), trackEvent("x"), capture("x")
//   gtag("event", "x")
//   posthog.capture({ event: "x" }), analytics.track({ event: "x" }) (the server SDKs)
// then the name as a plain string anywhere ("x"), for an event sent through the product's own wrapper.
export const eventPatterns = (name: string): { how: "call" | "string"; re: RegExp }[] => {
  const n = escaped(name);
  const q = (i: number) => `(["'\`])${n}\\${i}`;
  return [
    { how: "call", re: new RegExp(`(?:^|[^\\w$])(?:[\\w$]+\\??\\.)*(?:capture|track|trackEvent|logEvent|sendEvent)\\s*\\(\\s*(?:[\\w$.]+\\s*,\\s*)?${q(1)}`) },
    { how: "call", re: new RegExp(`\\bgtag\\s*\\(\\s*(["'\`])event\\1\\s*,\\s*${q(2)}`) },
    { how: "call", re: new RegExp(`\\bevent\\s*:\\s*${q(1)}`) },
    { how: "string", re: new RegExp(q(1)) },
  ];
};

export interface EventSent {
  file: string;
  // 1-based.
  line: number;
  // The line, trimmed: what the fact is locked to.
  text: string;
  how: "call" | "string";
}

// Where the product's code sends an event: the first analytics call that names it, else the first line
// that names it as a string. Null when nothing does.
export const eventSent = (repo: string, name: string): EventSent | null => {
  if (!name) return null;
  const files: [string, string[]][] = [];
  for (const file of codeFiles(repo)) {
    const full = resolve(repo, file);
    if (process.env.TRACT_STAGED !== "1") {
      try {
        if (statSync(full).size > MAX_BYTES) continue;
      } catch {
        continue;
      }
    }
    const text = textAt(repo, relative(repo, full), full);
    // Cheap first: a file that never says the name is skipped.
    if (text === null || !text.includes(name)) continue;
    files.push([file, text.split("\n")]);
  }
  for (const { how, re } of eventPatterns(name))
    for (const [file, lines] of files) {
      const i = lines.findIndex((l) => re.test(l));
      if (i >= 0) return { file, line: i + 1, text: (lines[i] ?? "").trim(), how };
    }
  return null;
};
