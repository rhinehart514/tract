// The whole product as one picture, worked out from its code: the pages people see, what makes each
// work, what it keeps and does on its own, and the services outside it (docs/adr/0067). Where a thing
// sits follows from its name and sort alone, so nothing moves about as code changes. Everything here is
// read; a thing nobody could read is left out and counted, never filled in. Pure.

import type { BrandId } from "./brands.ts";
import { IS_CODE, IS_TEST } from "./codefile.ts";
import { WRAPS } from "./nextroutes.ts";
import { NAMED_CHECK, type StepFound } from "./aisteps.ts";
import { NO_WORDS, wordsFrom, type PageWords } from "./pagewords.ts";
import { pickList, type PickPart } from "./partlist.ts";
import { partOfFile } from "./reading.ts";
import { feels, partsNamed, wordsIn, type ProductMap } from "./productparts.ts";

// What a part is. A page is only one sort: a product can be mostly the work its AI does, which is read by
// ./aisteps.ts. Every screen, fact, sentence and agent's word works on any of them as it is.
export const SORTS = ["page", "agent", "workflow", "call", "review", "code", "data", "timer", "service"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_WORDS: Record<Sort, string> = {
  page: "A page", agent: "An agent it runs", workflow: "Work it does step by step", call: "A model or tool it calls", review: "Where a person checks the work",
  code: "Part of what makes it work", data: "Something it keeps", timer: "Runs on its own", service: "An outside service it leans on",
};
export interface Piece {
  // A part's own key, or one of these for what no agent picks from the list: "code:email", "data:orders",
  // "job:/api/cron/remind", "service:Stripe".
  key: string;
  name: string;
  is: Sort;
  // Its addresses, as somebody would type them.
  at: string[];
  // Where its code is: a few files or folders, for a person to find it.
  code: string[];
  // Only when it's pages: how many it is, and what the plainest one says.
  page?: { count: number; words: PageWords };
  // What it stands on, by key.
  on: string[];
  brand?: BrandId | null;
  // The frame around every page uses it, so it's under all of them and tied to none.
  all?: true;
  // Only for work its AI does and where a person checks it: what in the code shows it, and whether that's
  // more than its name. Its own steps in the order they're written, and what it's handed to use.
  ai?: { because: string; sure: boolean; steps: string[]; uses: string[] };
  // A page whose name says a person checks things there. Nothing else does, so it's never said as so.
  maybe?: "review";
  // A folder nobody can say more about than how many files of code are in it.
  files?: number;
  // When it runs on its own, as it's written: "0 9 * * *".
  when?: string;
  // What it does in an agent's words, and that the whole part is an agent's reading (./reading.ts).
  does?: string;
  by?: "agent";
}
// Somebody else's service has no state of its own here: nothing about it is changed, merged or live.
export const isOurs = (p: Piece): boolean => p.is !== "service";
export interface Picture {
  // "next": read in full. "code": not a Next.js product, so its folders and services are all there is.
  // "read": an agent read it and its parts stand in for the folders. "none": nothing here could be read.
  sort: "next" | "code" | "read" | "none";
  // What to know before reading it, in a sentence. Empty when there's nothing.
  note: string;
  pieces: Piece[];
  files: number;
}

// What the map doesn't keep and the picture needs, read from the same text.
export interface Extra {
  words: ReadonlyMap<string, PageWords>;
  // Tables each schema file makes.
  tables: ReadonlyMap<string, readonly string[]>;
  // Table names a file asks for.
  asks: ReadonlyMap<string, readonly string[]>;
  // What runs on its own: the address, and when.
  jobs: readonly { at: string; when: string; file: string }[];
  // What its AI does, by file.
  steps: ReadonlyMap<string, readonly StepFound[]>;
}
export const NO_EXTRA: Extra = { words: new Map(), tables: new Map(), asks: new Map(), jobs: [], steps: new Map() };

// ---- what a file says about what's kept

const MODEL = /^\s*model\s+([A-Za-z_]\w*)\s*\{/gm;
const TABLE = /\b(?:pgTable|mysqlTable|sqliteTable|pgTableCreator|createTable)\s*\(\s*["'`]([\w.]+)["'`]/g;
const CREATE = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?["`]?(?:public["`]?\s*\.\s*["`]?)?(\w+)["`]?\s*\(/gi;
const DROP = /\bdrop\s+table\s+(?:if\s+exists\s+)?["`]?(?:public["`]?\s*\.\s*["`]?)?(\w+)/gi;
export const IS_SCHEMA = /\.(prisma|sql)$/;
export const tablesIn = (path: string, text: string): string[] => {
  const of = (r: RegExp) => [...text.matchAll(r)].map((m) => m[1] ?? "");
  if (path.endsWith(".prisma")) return of(MODEL);
  if (path.endsWith(".sql")) return of(CREATE).filter((t) => !of(DROP).includes(t));
  return TABLE.test(text) ? of(new RegExp(TABLE.source, "g")) : [];
};
const FROM = /\.from\(\s*["'`](\w+)["'`]\s*\)/g;
const CLIENT = /\b(?:prisma|db|tx|ctx\.(?:db|prisma))\.(?:query\.)?([a-z]\w+)\.(?:find|create|update|delete|upsert|count|aggregate|group)\w*\(/g;
export const tablesAsked = (text: string): string[] => [...new Set([...text.matchAll(FROM), ...text.matchAll(CLIENT)].map((m) => m[1] ?? ""))];

// "order_items", "OrderItem" and "orderItems" are the same table.
const tableKey = (t: string): string => wordsIn(t).join("-");

// ---- where things go

const LAST = ["sign-in", "billing", "setting", "admin", "legal"];
const band = (key: string): number => (key === "home" ? 0 : LAST.includes(key) ? 2 + LAST.indexOf(key) : 1);
// Steps, not counts: one more page doesn't send a part across the screen.
const size = (n: number): number => (n >= 8 ? 2 : n >= 3 ? 1 : 0);
// What something is behind comes before a page of words.
const stands = (p: Piece): number => (p.on.length ? 0 : 1);
const inPlace = (a: Piece, b: Piece): number => band(a.key) - band(b.key) || stands(a) - stands(b) || size(b.page?.count ?? 0) - size(a.page?.count ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const byName = (a: Piece, b: Piece): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// Names that say what sort of code it is and nothing about what it does.
const DULL = new Set("util utility helper type constant config configuration index cn class style theme lib common shared error schema validation validator format date string number env hook provider context client server action service query mutation api logger log cache test data database db db-client prisma drizzle supabase firebase model table route middleware seo metadata font icon site nav url fetch misc core base tool".split(" "));
const HOLDS_WORK = /(^|\/)(lib|libs|server|services?|utils?|actions?|features|modules|core|integrations?|jobs|workers?|functions|emails?|convex|inngest|trigger)\//;
// "lib/agents/triage.ts" is Triage, and "app/api/summarize/route.ts" is Summarize.
const nameOfFile = (file: string): string => {
  const bits = file.replace(/\.[a-z]+$/, "").split("/").filter((b) => !/^[[(@_]/.test(b));
  const own = bits.reverse().find((b) => !DULL.has(wordsIn(b).join("-")) && !/^(src|app|lib|api|ai|llm|agents?|workflows?|functions|trigger|inngest|main|__init__)$/i.test(b));
  return nameOf(own ?? bits[0] ?? file);
};
const nameOf = (s: string): string => {
  const w = s.replace(/\.[a-z]+$/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean).join(" ").toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
};

// Where a file belongs, and nothing when it belongs nowhere in particular: the page it makes, a folder or
// file called by a part's whole name, or the one part that uses it. Code several parts share is theirs
// together, so it's nobody's here.
export const homeOf = (map: ProductMap, pieces: readonly Piece[], file: string): string | null => {
  const own = map.partOf.get(file);
  if (own) return pieceOf(pieces, own)?.key ?? null;
  const code = pieces.find((p) => /^(code|job|ai):/.test(p.key) && p.code.includes(file))?.key ?? partOfFile(pieces, file);
  if (code) return code;
  if (!IS_CODE.test(file) || IS_TEST.test(file)) return null;
  const bits = file.split("/");
  for (let i = bits.length - 1; i >= 0; i--) {
    const bit = bits[i] ?? "";
    if (/^[[(@]/.test(bit)) continue;
    const hit = partsNamed(wordsIn(bit.replace(/\.[a-z]+$/, "")), map.words).find((h) => h.share === 1);
    const at = hit && pieceOf(pieces, hit.key);
    if (at) return at.key;
  }
  const users = new Set(feels(map, file).flatMap((f) => pieceOf(pieces, f.key)?.key ?? []));
  return users.size === 1 ? ([...users][0] ?? null) : null;
};
const folded = new WeakMap<readonly Piece[], Map<string, string>>();
export const foldInto = (pieces: readonly Piece[], list: readonly PickPart[]): void => {
  folded.set(pieces, new Map(list.flatMap((p) => p.also.map((a): [string, string] => [a, p.key]))));
};
// A key as it's in the picture: a near twin is shown with the part it goes with.
export const pieceOf = (pieces: readonly Piece[], key: string): Piece | undefined => pieces.find((p) => p.key === key) ?? pieces.find((p) => p.key === folded.get(pieces)?.get(key));

const MOST_WORK = 12;
const MOST_KEPT = 12;
const MOST_STEPS = 40;

export const pictureOf = (map: ProductMap, x: Extra = NO_EXTRA): Picture => {
  const list = pickList(map);
  const into = new Map(list.flatMap((p) => [[p.key, p.key], ...p.also.map((a): [string, string] => [a, p.key])] as [string, string][]));
  const keyed = (k: string): string => into.get(k) ?? k;
  const pagesOf = Map.groupBy(map.parts.flatMap((p) => p.pages.map((r) => ({ key: keyed(p.key), r }))), (e) => e.key);
  const sortOf = new Map<string, string>();
  for (const p of map.parts) if (!sortOf.has(keyed(p.key)) || p.key === keyed(p.key)) sortOf.set(keyed(p.key), p.sort);

  // What each file takes, the other way round from the map's own links.
  const takes = new Map<string, string[]>();
  for (const [to, froms] of map.links.back) for (const f of froms) takes.set(f, [...(takes.get(f) ?? []), to]);
  const wraps = (f: string): boolean => WRAPS.test((f.split("/").pop() ?? "").replace(/\.[a-z]+$/, "")) || /(^|\/)pages\/_\w+\.[a-z]+$/.test(f);
  const wordsOf = (file: string): PageWords => {
    const own = x.words.get(file) ?? NO_WORDS;
    const near = (takes.get(file) ?? []).filter((f) => /\.(tsx|jsx)$/.test(f) && !wraps(f) && !/(^|\/)(ui|layout|nav|header|footer|icons?)[/.]/i.test(f)).sort();
    return wordsFrom([own, ...near.slice(0, 8).map((f) => x.words.get(f) ?? NO_WORDS)]);
  };
  // Which parts use each file, followed from their own pages and routes. The frame around a page (its
  // layout, its error screen) is around them all, so it's followed apart and ties nothing to anything.
  const users = new Map<string, Set<string>>();
  const EVERY = "*";
  const follow = (from: readonly string[], key: string): void => {
    const todo = [...from];
    const seen = new Set(todo);
    for (let f = todo.pop(); f !== undefined; f = todo.pop()) {
      users.set(f, (users.get(f) ?? new Set()).add(key));
      for (const t of takes.get(f) ?? []) if (!seen.has(t) && !wraps(t) && !map.links.joints.has(t)) {
        seen.add(t);
        todo.push(t);
      }
    }
  };
  for (const [key, its] of Map.groupBy([...map.partOf], ([, k]) => keyed(k))) follow(its.map(([f]) => f), key);
  follow([...map.has].filter((f) => wraps(f) && map.apps.some((a) => !a || f.startsWith(`${a}/`))), EVERY);

  const pieces: Piece[] = list.map((p): Piece => {
    const pages = pagesOf.get(p.key)?.map((e) => e.r) ?? [];
    // The plainest page is the one that stands for it: "/blog" before "/blog/[slug]".
    const [main] = [...pages].sort((a, b) => a.address.split("/").length - b.address.split("/").length || a.address.length - b.address.length || (a.address < b.address ? -1 : 1));
    return { key: p.key, name: p.name, is: main ? "page" : "code", at: p.at, code: p.code, on: [], ...(main ? { page: { count: pages.length, words: wordsOf(main.file) } } : {}) };
  });
  foldInto(pieces, list);
  // What it does on its own, with what each of them uses: code only a timer runs is holding something up too.
  for (const j of x.jobs) {
    const words = j.at.split("/").filter((s) => s && !/^(api|cron|jobs?)$/.test(s) && !s.startsWith("["));
    const key = `job:${j.at}`;
    if (!pieces.some((p) => p.key === key)) pieces.push({ key, name: nameOf(words.join(" ")) || "On a timer", is: "timer", at: [j.at], code: [j.file], on: [], when: j.when });
    follow([j.file], key);
  }
  // The work its AI does. A file that does several of these is the biggest of them; where a person checks is
  // always apart. What answers one address of its own keeps that part's name and key.
  const steps: Piece[] = [];
  const taken = new Set<string>();
  const RANK = { workflow: 0, agent: 1, call: 2, review: 3 } as const;
  const bySort = [...x.steps].flatMap(([file, found]) => ((f) => (f ? [{ file, f, found }] : []))([...found].sort((a, b) => RANK[a.is] - RANK[b.is])[0]))
    .sort((a, b) => Number(b.f.sure) - Number(a.f.sure) || RANK[a.f.is] - RANK[b.f.is] || (a.file < b.file ? -1 : 1)).slice(0, MOST_STEPS);
  for (const { file, f, found } of bySort) {
    const part = map.partOf.get(file);
    const own = part ? pieces.find((p) => p.key === keyed(part) && p.is === "code" && !p.ai) : undefined;
    const name = nameOf(f.name) || nameOfFile(file);
    const check = found.find((e) => e.is === "review");
    let it: Piece | null = null;
    if (f.is !== "review") {
      it = own ?? { key: `ai:${file.replace(/\.[a-z]+$/, "")}`, name, is: f.is, at: [], code: [file], on: [] };
      it.is = f.is;
      if (own) own.code = [...new Set([file, ...own.code])];
      else pieces.push(it);
      it.ai = { because: f.because, sure: f.sure, steps: f.steps.map(nameOf), uses: f.uses };
      steps.push(it);
      follow([file], it.key);
    }
    if (check) {
      const key = `ai:check:${file.replace(/\.[a-z]+$/, "")}`;
      pieces.push({ key, name: nameOf(check.name) || `Check on ${it?.name ?? name}`, is: "review", at: [], code: [file], on: [], ai: { because: check.because, sure: check.sure, steps: [], uses: [] } });
      it?.on.push(key);
    }
    taken.add(file);
  }
  const leaners = (files: readonly string[]): Set<string> => new Set(files.flatMap((f) => [...(users.get(f) ?? [])]));
  const stand = (by: Iterable<string>, key: string): void => {
    for (const k of by) {
      if (k === EVERY) {
        const it = pieces.find((q) => q.key === key);
        if (it) it.all = true;
        continue;
      }
      const p = pieces.find((q) => q.key === k);
      if (p && p.key !== key && !p.on.includes(key)) p.on.push(key);
    }
  };
  for (const p of steps) stand(leaners([p.code[0] ?? ""]), p.key);
  // Work with no model anywhere in it is done on its own, and isn't AI's.
  for (const p of steps) if (p.is === "workflow" && !x.steps.get(p.code[0] ?? "")?.some((f) => f.is === "call" || f.is === "agent") && !p.on.some((k) => steps.some((q) => q.key === k && q.is !== "workflow"))) delete p.ai;
  if (steps.some((p) => p.ai)) for (const p of pieces) if (p.is === "page" && p.at.some((a) => NAMED_CHECK(`${a}/`))) p.maybe = "review";
  // A part with no page of its own holds up whichever pages use it.
  for (const p of pieces.filter((q) => q.is === "code")) {
    const files = [...map.has].filter((f) => IS_CODE.test(f) && !IS_TEST.test(f) && p.code.some((c) => f.startsWith(`${c}/`)));
    const own = map.routes.filter((r) => keyed(map.partOf.get(r.file) ?? "") === p.key).map((r) => r.file);
    stand([...leaners([...own, ...files.slice(0, 40)])].filter((k) => k !== p.key), p.key);
  }

  // Shared code that does something: it reaches a service, asks for what's kept, holds up two pages, or is
  // what a timer runs.
  const serves = new Map<string, string[]>();
  for (const s of map.services) for (const f of s.files) serves.set(f, [...(serves.get(f) ?? []), s.name]);
  const stems = new Map<string, { name: string; files: string[] }>();
  for (const f of map.has) {
    if (!/\.(ts|js|mjs|mts)$/.test(f) || IS_TEST.test(f) || map.partOf.has(f) || taken.has(f) || !HOLDS_WORK.test(f)) continue;
    const bits = f.split("/");
    const base = (bits.pop() ?? "").replace(/\.[a-z]+$/, "");
    const dir = bits.pop() ?? "";
    // "lib/email/send.ts" is Email, and "lib/email.ts" is too.
    const named = /^(lib|libs|server|services?|utils?|actions?|core|integrations?|jobs|workers?|functions|src)$/.test(dir) ? base : dir;
    const key = wordsIn(named).join("-");
    if (!key || key.length < 3 || DULL.has(key) || wordsIn(named).every((w) => DULL.has(w)) || partsNamed(wordsIn(named), map.words).some((h) => h.share === 1)) continue;
    const e = stems.get(key) ?? { name: nameOf(named), files: [] };
    e.files.push(f);
    stems.set(key, e);
  }
  const brands = new Set(map.services.flatMap((s) => [wordsIn(s.name).join("-"), wordsIn(s.name)[0] ?? ""]));
  const work = [...stems].flatMap(([key, e]) => {
    if (brands.has(key)) return [];
    const by = leaners(e.files);
    const reach = e.files.some((f) => serves.has(f)) ? 2 : e.files.some((f) => x.asks.get(f)?.length) ? 1 : 0;
    return by.size && (reach || by.size > 1 || [...by].some((k) => k.startsWith("job:"))) ? [{ key: `code:${key}`, name: e.name, files: e.files.sort(), by, reach }] : [];
  });
  const best = work.sort((a, b) => b.reach - a.reach || size(b.by.size) - size(a.by.size) || (a.key < b.key ? -1 : 1)).slice(0, MOST_WORK);
  for (const w of best) pieces.push({ key: w.key, name: w.name, is: "code", at: [], code: w.files, on: [] });
  // Reminders lean on Email the way a page does.
  for (const w of best) follow(w.files, w.key);
  for (const w of best) stand(leaners(w.files), w.key);

  // What it keeps.
  const tables = new Map<string, { name: string; file: string }>();
  for (const [file, ts] of x.tables) for (const t of ts) if (!tables.has(tableKey(t))) tables.set(tableKey(t), { name: nameOf(t), file });
  const askers = new Map<string, string[]>();
  for (const [f, ts] of x.asks) for (const t of ts) askers.set(tableKey(t), [...(askers.get(tableKey(t)) ?? []), f]);
  // With no schema here, what the code asks for by name is still something it keeps.
  if (!tables.size) for (const [k, fs] of askers) if (fs.length > 1) tables.set(k, { name: nameOf(k), file: fs[0] ?? "" });
  const kept = [...tables].map(([k, t]) => ({ k, t, by: askers.get(k) ?? [] })).sort((a, b) => size(b.by.length) - size(a.by.length) || (a.k < b.k ? -1 : 1));
  const using = (files: readonly string[]): Set<string> => new Set([...leaners(files), ...best.filter((w) => w.files.some((f) => files.includes(f))).map((w) => w.key)]);
  for (const { k, t, by } of kept.slice(0, MOST_KEPT)) {
    pieces.push({ key: `data:${k}`, name: t.name, is: "data", at: [], code: [t.file], on: [] });
    stand(using(by), `data:${k}`);
  }
  if (kept.length > MOST_KEPT) pieces.push({ key: "data:more", name: `${kept.length - MOST_KEPT} more kept`, is: "data", at: [], code: [...new Set(kept.slice(MOST_KEPT).map((e) => e.t.file))].slice(0, 3), on: [] });
  // The services outside, under whatever calls them.
  for (const s of map.services) {
    const key = `service:${s.name}`;
    pieces.push({ key, name: s.name, is: "service", at: [], code: s.files.slice(0, 6), on: [], brand: s.brand });
    const through = best.filter((w) => w.files.some((f) => s.files.includes(f)));
    for (const w of through) stand([w.key], key);
    stand(leaners(s.files.filter((f) => !through.some((w) => w.files.includes(f)))), key);
    for (const j of pieces.filter((p) => p.key.startsWith("job:") && p.code.some((c) => s.files.includes(c)))) stand([j.key], key);
  }

  const order = SORTS.flatMap((is) => pieces.filter((p) => p.is === is).sort(is === "page" ? inPlace : byName));
  foldInto(order, list);
  for (const p of order) p.on.sort();
  const sort = map.apps.length ? "next" : order.length ? "code" : "none";
  const note =
    sort === "none" ? "There’s no code here Cofork can read yet."
    : sort === "code" ? "Cofork can only read pages from Next.js code, so this shows the code, data and services it found. Its pages aren't drawn."
    : !order.some((p) => p.is === "page") ? "This Next.js product has no pages yet."
    : "";
  return { sort, note, pieces: order, files: map.files };
};

// A product that isn't Next.js still has folders with names. The ones its code is mostly in, and the
// services it calls, are true of any of them.
export const codeFolders = (files: readonly string[]): Piece[] => {
  const by = new Map<string, number>();
  for (const f of files) {
    if (IS_TEST.test(f) || !/\.(tsx?|jsx?|mjs|py|rb|go|rs|php|java|kt|swift|cs|vue|svelte|astro|liquid|ex|dart|c|cc|cpp|html)$/.test(f)) continue;
    const bits = f.split("/").slice(0, -1);
    while (bits.length > 1 && /^(src|app|lib|packages|apps|crates|cmd|internal|pkg|source|sources)$/.test(bits[0] ?? "")) bits.shift();
    const top = bits[0];
    if (top && !/^(node_modules|dist|build|vendor|docs?|scripts?|tests?|\..*)$/.test(top)) {
      const dir = f.slice(0, f.split("/").slice(0, f.split("/").indexOf(top) + 1).join("/").length);
      by.set(dir, (by.get(dir) ?? 0) + 1);
    }
  }
  return [...by].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 16)
    .map(([dir, n]): Piece => ({ key: `folder:${dir}`, name: nameOf(dir.split("/").pop() ?? dir), is: "code", at: [], code: [dir], on: [], files: n })).sort(byName);
};
