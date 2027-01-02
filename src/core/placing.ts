// Where a change belongs: the files it touched, read against the product's map. It names one part only
// when the files agree on one, and says "not sure" otherwise, because a wrong name costs more than none.
// What may be affected is a different question with its own answer: everything that leans on those files. Pure.

import { IS_CODE, IS_TEST } from "./codefile.ts";
import { WRAPS } from "./nextroutes.ts";
import { feels, partsNamed, wordsIn, type ProductMap } from "./productparts.ts";

export interface Touched {
  path: string;
  // Lines added and taken away, when it's known.
  lines?: number;
  // The lines themselves, when they're to hand: a file called "helpers" is placed by what was written in it.
  text?: string;
}
export interface Placed {
  // The part changed, or null for "not sure".
  part: string | null;
  // 0 to 1: how far the files agree.
  sure: number;
  // The best candidates, the likeliest first: what to offer when it isn't sure, or is wrong.
  likely: { key: string; share: number }[];
  // Other parts that may feel it, the nearest first.
  affected: { key: string; steps: number }[];
  // Files so widely shared that nearly every part leans on them. Only the nearest parts are in
  // `affected` for these, so this has to be said beside it.
  everywhere: string[];
  // Files that said nothing about where.
  unplaced: string[];
}

const dirOf = (f: string): string => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const NOT_WORK = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|CHANGELOG\.md)$|\.(lock|snap|svg|png|jpe?g|gif|webp|ico|woff2?)$|(^|\/)(locales?|messages|i18n|translations|generated|dist)\/.*\.(json|po|ya?ml)$|(^|\/)generated\//;

// Settled by trying them on projects this was built on, never on the ones it's scored on.
export const WEIGH = {
  // To be named, a part needs this share of what was said, this much more than the next, and this much
  // behind it for every line changed. Less when the files' names and what's written in them agree.
  share: 0.4, lead: 0.15, strong: 0.15, agree: 0.6,
  // A name that is the part's whole name says 1. One that only holds it says from `part` up.
  part: 0.5, whole: 0.35,
  file: 0.9, top: 0.2, common: 0.35, beside: 0.35,
  // What the changed lines talk about, and who uses a file nothing is called after, beside a name.
  talk: 0.5, users: 0.6, test: 0.4,
  // A file this share of all parts lean on is everybody's: only the nearest few are lit for it.
  wide: 0.33, hint: 0.05, near: 3,
};
export type Weigh = typeof WEIGH;

type Votes = Map<string, number>;
const add = (v: Votes, k: string, n: number) => v.set(k, (v.get(k) ?? 0) + n);
const sumOf = (v: Votes): number => [...v.values()].reduce((a, b) => a + b, 0);
const scaled = (v: Votes, to: number): Votes => {
  const all = sumOf(v) || 1;
  return new Map([...v].map(([k, n]) => [k, (n / all) * to]));
};
const topOf = (v: Votes): string | null => [...v].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;

// The one part all the pages at or below a folder are in, when there is one.
const ownerOf = (map: ProductMap, file: string): string | null => {
  const direct = map.partOf.get(file);
  if (direct) return direct;
  const app = map.apps.find((a) => a === "" || file.startsWith(`${a}/`));
  if (app === undefined) return null;
  const inner = (app ? file.slice(app.length + 1) : file).replace(/^src\//, "");
  if (!inner.startsWith("app/")) return null;
  const floor = file.slice(0, file.length - inner.length) + "app";
  for (let d = dirOf(file); d.length > floor.length; d = dirOf(d)) {
    const here = map.routes.filter((r) => dirOf(r.file) === d && map.partOf.has(r.file));
    if (here.length && !WRAPS.test((file.split("/").pop() ?? "").replace(/\.[a-z]+$/, ""))) return map.partOf.get((here[0] as { file: string }).file) ?? null;
    const below = new Set(map.routes.filter((r) => r.file.startsWith(`${d}/`)).map((r) => map.partOf.get(r.file)).filter((k) => k !== undefined));
    if (below.size === 1) return [...below][0] ?? null;
    if (below.size > 1) return null;
  }
  return null;
};

// Words code is full of whatever it's about: said in a line, they don't say a part. In a name they do.
const COMMON_TALK = new Set("import export process update setting status session value config event preview template link card badge group folder search share token log tag image member home page test data cleanup property content client field option filter app server public static class default input output plan run tool context store".split(" "));

// The parts some changed lines name, adding up to 1. A word used everywhere in the code counts for little.
const talkOf = (map: ProductMap, text: string): Votes => {
  const votes: Votes = new Map();
  let n = 0;
  for (const [name] of text.slice(0, 60_000).matchAll(/[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*/g)) {
    if (name.length < 3) continue;
    if (++n > 6000) break;
    const words = wordsIn(name);
    for (const h of partsNamed(words, map.words)) if (!COMMON_TALK.has(h.key) || words.length > 1) add(votes, h.key, (COMMON_TALK.has(h.key) ? 0.3 : 1) * h.share * (map.says.get(h.key) ?? 1) ** 2);
  }
  const all = sumOf(votes);
  // Said once in passing isn't what it's about.
  const loud = Math.min(1, all / 2);
  return scaled(votes, loud);
};

// What a file's own name and folders say.
const namedFor = (map: ProductMap, file: string, k: Weigh): Votes => {
  const votes: Votes = new Map();
  const own = ownerOf(map, file);
  if (own) add(votes, own, 1);
  const app = map.apps.find((a) => a !== "" && file.startsWith(`${a}/`)) ?? "";
  const bits = (app ? file.slice(app.length + 1) : file).replace(IS_TEST, "/").split("/").filter(Boolean);
  bits.forEach((b, i) => {
    const isFile = i === bits.length - 1;
    if (/^[([@]/.test(b) || (own && !isFile)) return;
    const hits = partsNamed(wordsIn(isFile ? b.replace(/\.[a-z]+$/, "") : b), map.words);
    for (const h of hits) {
      const plain = h.share === 1 ? 1 : k.part + k.whole * h.share;
      // The nearer the file, the more a folder says.
      const near = isFile ? k.file : k.top + ((1 - k.top) * (i + 1)) / bits.length;
      add(votes, h.key, (own ? k.beside : 1) * plain * near * (k.common + (1 - k.common) * (map.says.get(h.key) ?? 1)) * (1 / Math.sqrt(hits.length)));
    }
  });
  // "settings/api-keys" is about API keys: Settings is only where they're kept.
  if (votes.size > 1) votes.delete("setting");
  const all = sumOf(votes);
  return all > 1 ? scaled(votes, 1) : votes;
};

// What one file says about where it belongs, adding up to 1 at most, leaving out what's written in it.
export const votesOf = (map: ProductMap, file: string, k: Weigh = WEIGH): Votes => {
  const beside = map.parts.find((p) => p.sort === "app" && !p.behind && file.startsWith(`${p.dir ?? p.key}/`));
  if (beside) return new Map([[beside.key, 1]]);
  const votes = namedFor(map, file, k);
  if (sumOf(votes) >= 0.25 || !IS_CODE.test(file)) return votes;
  // Called after nothing: then it belongs with what uses it, if that's mostly one part.
  const users = [...(map.links.back.get(file) ?? [])];
  if (!users.length || users.length > 24) return votes;
  const theirs: Votes = new Map();
  for (const u of users) for (const [key, n] of namedFor(map, u, k)) add(theirs, key, n);
  for (const [key, n] of theirs) add(votes, key, (n / users.length) * k.users);
  return votes;
};

const weightOf = (t: Touched, k: Weigh): number => {
  if (NOT_WORK.test(t.path)) return 0;
  const size = Math.log2(2 + Math.min(t.lines ?? 14, 400));
  return size * (IS_TEST.test(t.path) ? k.test : IS_CODE.test(t.path) ? 1 : 0.15);
};

// `before` is the map as it stood before the change: what it says about a file that's gone now.
export const place = (map: ProductMap, touched: readonly Touched[], k: Weigh = WEIGH, before: ProductMap = map): Placed => {
  const [called, talked]: [Votes, Votes] = [new Map(), new Map()];
  const unplaced: string[] = [];
  const inApp: Votes = new Map();
  let all = 0;
  for (const t of touched) {
    const w = weightOf(t, k);
    if (!w) continue;
    all += w;
    const its = map.has.has(t.path) ? map : before;
    const v = votesOf(its, t.path, k);
    if (!v.size) unplaced.push(t.path);
    for (const [key, n] of v) add(called, key, n * w);
    if (t.text && IS_CODE.test(t.path)) for (const [key, n] of talkOf(its, t.text)) add(talked, key, n * w * k.talk);
    const app = map.parts.find((p) => p.behind && t.path.startsWith(`${p.dir ?? p.key}/`));
    if (app) add(inApp, app.key, w);
  }
  const votes: Votes = new Map(called);
  for (const [key, n] of talked) add(votes, key, n);
  const said = sumOf(votes);
  const likely = [...votes].map(([key, n]) => ({ key, share: n / said })).sort((a, b) => b.share - a.share || (a.key < b.key ? -1 : 1));
  const [top, next] = likely;
  const ease = top && topOf(called) === top.key && topOf(talked) === top.key ? k.agree : 1;
  let part = top && top.share >= k.share * ease && top.share - (next?.share ?? 0) >= k.lead * ease && (votes.get(top.key) ?? 0) / all >= k.strong ? top.key : null;
  // Spread over many parts, and all of it in the one app that answers them: it's about that app.
  const whole = topOf(inApp);
  if (!part && whole && (inApp.get(whole) ?? 0) / all > 0.75 && likely.filter((l) => l.share > 0.08).length >= 4) part = whole;
  const near = new Map<string, number>();
  const lit = (key: string, steps: number) => {
    if ((near.get(key) ?? Infinity) > steps) near.set(key, steps);
  };
  const everywhere: string[] = [];
  for (const t of touched) {
    if (NOT_WORK.test(t.path) || IS_TEST.test(t.path)) continue;
    const beside = map.parts.find((p) => p.dir && t.path.startsWith(`${p.dir}/`));
    if (beside) lit(beside.key, 0);
    const who = new Map<string, number>();
    for (const m of before === map ? [map] : [map, before]) for (const f of feels(m, t.path)) who.set(f.key, Math.min(f.steps, who.get(f.key) ?? Infinity));
    const wide = who.size > Math.max(k.near, map.parts.length * k.wide);
    if (wide) everywhere.push(t.path);
    for (const [key, n] of [...who].sort((a, b) => a[1] - b[1]).slice(0, wide ? k.near : undefined)) lit(key, n);
  }
  // A part the files are named after may feel it even where no import shows how.
  for (const l of likely) if (l.share >= k.hint) lit(l.key, 1);
  const affected = [...near].filter(([key]) => key !== part).map(([key, steps]) => ({ key, steps })).sort((a, b) => a.steps - b.steps);
  return { part, sure: top?.share ?? 0, likely: likely.slice(0, 4), affected, everywhere, unplaced };
};
