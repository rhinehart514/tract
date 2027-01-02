// Where a change belongs: the files it touched, read against the product's map. It names one part only
// when it's likely enough to be right, and says "not sure" otherwise, because a wrong name costs more than
// none. What may be affected is a different question with its own answer: what leans on those files. Pure.

import { IS_CODE, IS_TEST } from "./codefile.ts";
import { WRAPS } from "./nextroutes.ts";
import { PLACING } from "./placingweights.ts";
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
  // How likely the best guess is to be right, 0 to 1, going by the changes this was taught on.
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

// Name a part when it's at least this likely.
export const NAME_AT = 0.6;
// A file this share of all parts lean on is everybody's: only the nearest few are lit for it.
const [WIDE, NEAREST, HINT] = [0.33, 6, 0.02];

const dirOf = (f: string): string => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const NOT_WORK = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|CHANGELOG\.md)$|\.(lock|snap|svg|png|jpe?g|gif|webp|ico|woff2?)$|(^|\/)(locales?|messages|i18n|translations|generated|dist)\/.*\.(json|po|ya?ml)$|(^|\/)generated\//;

type Votes = Map<string, number>;
const add = (v: Votes, k: string, n: number) => v.set(k, (v.get(k) ?? 0) + n);
const sumOf = (v: Votes): number => [...v.values()].reduce((a, b) => a + b, 0);

// The one part all the pages at or below a folder are in, when there is one.
const ownerOf = (map: ProductMap, file: string): string | null => {
  const direct = map.partOf.get(file);
  if (direct) return direct;
  const app = map.apps.find((a) => a === "" || file.startsWith(`${a}/`));
  if (app === undefined) return null;
  const inner = (app ? file.slice(app.length + 1) : file).replace(/^src\//, "");
  if (!inner.startsWith("app/")) return null;
  const floor = `${file.slice(0, file.length - inner.length)}app`;
  const wraps = WRAPS.test((file.split("/").pop() ?? "").replace(/\.[a-z]+$/, ""));
  for (let d = dirOf(file); d.length > floor.length; d = dirOf(d)) {
    const here = map.routes.find((r) => dirOf(r.file) === d && map.partOf.has(r.file));
    if (here && !wraps) return map.partOf.get(here.file) ?? null;
    const below = new Set(map.routes.filter((r) => r.file.startsWith(`${d}/`)).map((r) => map.partOf.get(r.file)).filter((k) => k !== undefined));
    if (below.size === 1) return [...below][0] ?? null;
    if (below.size > 1) return null;
  }
  return null;
};

// The ways a file can say which part it's in. What each is worth is in placingweights.ts.
export const WAYS = ["own", "folder", "inFolder", "first", "file", "inFile", "users", "talk", "most", "app", "share", "talkShare", "hasPage", "says"] as const;
export type Way = (typeof WAYS)[number];
export type Signs = Record<Way, number>;
const none = (): Signs => ({ own: 0, folder: 0, inFolder: 0, first: 0, file: 0, inFile: 0, users: 0, talk: 0, most: 0, app: 0, share: 0, talkShare: 0, hasPage: 0, says: 0 });
type Said = Map<string, Partial<Signs>>;
const say = (s: Said, key: string, way: Way, n: number) => {
  const e = s.get(key) ?? {};
  e[way] = Math.min(1, (e[way] ?? 0) + n);
  s.set(key, e);
};

// What a file's own name and folders say.
const namedFor = (map: ProductMap, file: string): Said => {
  const said: Said = new Map();
  const own = ownerOf(map, file);
  if (own) say(said, own, "own", 1);
  const app = map.apps.find((a) => a !== "" && file.startsWith(`${a}/`)) ?? "";
  const bits = (app ? file.slice(app.length + 1) : file).replace(IS_TEST, "/").split("/").filter(Boolean);
  let first = true;
  bits.forEach((b, i) => {
    const isFile = i === bits.length - 1;
    if (/^[([@]/.test(b) || (own && !isFile)) return;
    const hits = partsNamed(wordsIn(isFile ? b.replace(/\.[a-z]+$/, "") : b), map.words);
    for (const h of hits) {
      say(said, h.key, isFile ? (h.share === 1 ? "file" : "inFile") : h.share === 1 ? "folder" : "inFolder", 1 / hits.length);
      if (first && !isFile) say(said, h.key, "first", 1 / hits.length);
    }
    if (hits.length) first = false;
  });
  // "settings/api-keys" is about API keys, and "groups/expenses" about expenses: the other is where they're kept.
  const inside = [...said.keys()].filter((key) => !map.ways.has(key));
  if (inside.length) for (const key of map.ways) said.delete(key);
  return said;
};

const COMMON_TALK = new Set("import export process update setting status session value config event preview template link card badge group folder search share token log tag image member home page test data cleanup property content client field option filter app server public static class default input output plan run tool context store".split(" "));

// The parts some changed lines name, adding up to 1. A word used everywhere in the code counts for little,
// and one code is full of whatever it's about ("status", "value") hardly counts unless it's in a longer name.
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
  for (const [key, v] of votes) votes.set(key, (v / (all || 1)) * Math.min(1, all / 2));
  return votes;
};

const saidBy = (map: ProductMap, t: Touched): Said => {
  const beside = map.parts.find((p) => p.dir && t.path.startsWith(`${p.dir}/`));
  const said = namedFor(map, t.path);
  if (beside) say(said, beside.key, "app", 1);
  if (!IS_CODE.test(t.path)) return said;
  // Called after nothing: then it belongs with what uses it, if that's mostly one part.
  if (![...said.values()].some((e) => e.own || e.folder || e.file || e.inFile)) {
    const users = [...(map.links.back.get(t.path) ?? [])];
    if (users.length && users.length <= 24) for (const u of users) for (const [key, e] of namedFor(map, u)) say(said, key, "users", Math.min(1, (e.own ?? 0) + (e.folder ?? 0) + (e.file ?? 0) + (e.inFile ?? 0) / 2 + (e.inFolder ?? 0) / 2) / users.length);
  }
  if (t.text) for (const [key, n] of talkOf(map, t.text)) say(said, key, "talk", n);
  return said;
};

const weightOf = (t: Touched): number => (NOT_WORK.test(t.path) ? 0 : Math.log2(2 + Math.min(t.lines ?? 14, 400)) * (IS_TEST.test(t.path) ? 0.4 : IS_CODE.test(t.path) ? 1 : 0.15));

// What the whole change looks like, for how likely it is to be about no part at all.
export const SHAPES = ["always", "quiet", "sweep", "spread", "packages", "small"] as const;
export type Shape = Record<(typeof SHAPES)[number], number>;

// Everything the change says, by part, and what it looks like as a whole. `before` is the map as it
// stood before the change: what it says about a file that's gone now.
export const signsOf = (map: ProductMap, touched: readonly Touched[], before: ProductMap = map): { parts: Map<string, Signs>; shape: Shape; unplaced: string[] } => {
  const parts = new Map<string, Signs>();
  const unplaced: string[] = [];
  const work = touched.map((t) => ({ t, w: weightOf(t) })).filter((x) => x.w > 0);
  const all = work.reduce((n, x) => n + x.w, 0) || 1;
  const biggest = Math.max(0, ...work.map((x) => x.w));
  let quiet = 0;
  for (const { t, w } of work) {
    const said = saidBy(map.has.has(t.path) ? map : before, t);
    if (![...said.values()].some((e) => e.own || e.folder || e.file || e.inFile || e.inFolder)) quiet += w;
    if (!said.size) unplaced.push(t.path);
    for (const [key, e] of said) {
      const to = parts.get(key) ?? none();
      for (const way of WAYS) to[way] += ((e[way] ?? 0) * w) / all;
      if (w === biggest) to.most = Math.max(to.most, Math.min(1, (e.own ?? 0) + (e.folder ?? 0) + (e.file ?? 0) + (e.inFile ?? 0) / 2));
      parts.set(key, to);
    }
  }
  // How much of all that was said was said for this one.
  const named = (e: Signs): number => e.own + e.folder + e.file + (e.inFolder + e.inFile) / 2 + e.users + e.app / 2;
  const [names, talks] = [[...parts.values()].reduce((n, e) => n + named(e), 0) || 1, [...parts.values()].reduce((n, e) => n + e.talk, 0) || 1];
  const sort = new Map(map.parts.map((p) => [p.key, p.sort]));
  for (const [key, e] of parts) {
    e.share = named(e) / names;
    e.talkShare = e.talk / talks;
    e.hasPage = sort.get(key) === "pages" ? 1 : 0;
    e.says = map.says.get(key) ?? 0.5;
  }
  const code = work.filter((x) => IS_CODE.test(x.t.path));
  const tiny = code.filter((x) => (x.t.lines ?? 14) <= 4).length;
  const wide = [...parts.values()].filter((e) => e.own + e.folder + e.file + e.inFile > 0.05).length;
  return {
    parts,
    shape: {
      always: 1,
      quiet: quiet / all,
      sweep: code.length >= 6 ? tiny / code.length : 0,
      spread: Math.min(1, wide / 10),
      packages: touched.some((t) => /(^|\/)package\.json$/.test(t.path) && (t.lines ?? 0) > 0) ? 1 : 0,
      small: code.length <= 2 ? 1 : 0,
    },
    unplaced,
  };
};

// How likely each part is to be what the change is about, and how likely none is, adding up to 1.
export const oddsOf = (signs: ReturnType<typeof signsOf>, weights = PLACING): { likely: { key: string; share: number }[]; none: number } => {
  const score = [...signs.parts].map(([key, e]) => ({ key, n: WAYS.reduce((n, way) => n + weights.ways[way] * e[way], 0) }));
  const no = SHAPES.reduce((n, s) => n + weights.none[s] * signs.shape[s], 0);
  const top = Math.max(no, ...score.map((s) => s.n));
  const all = Math.exp(no - top) + score.reduce((n, s) => n + Math.exp(s.n - top), 0);
  return { likely: score.map((s) => ({ key: s.key, share: Math.exp(s.n - top) / all })).sort((a, b) => b.share - a.share || (a.key < b.key ? -1 : 1)), none: Math.exp(no - top) / all };
};

export const place = (map: ProductMap, touched: readonly Touched[], before: ProductMap = map, nameAt = NAME_AT): Placed => {
  const signs = signsOf(map, touched, before);
  const { likely } = oddsOf(signs);
  const sure = likely[0]?.share ?? 0;
  const part = likely[0] && sure >= nameAt ? likely[0].key : null;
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
    const wide = who.size > Math.max(NEAREST, map.parts.length * WIDE);
    if (wide) everywhere.push(t.path);
    for (const [key, n] of [...who].sort((a, b) => a[1] - b[1]).slice(0, wide ? NEAREST : undefined)) lit(key, n);
  }
  // A part the files are named after may feel it even where no import shows how.
  for (const l of likely) if (l.share >= HINT) lit(l.key, 1);
  const affected = [...near].filter(([key]) => key !== part).map(([key, steps]) => ({ key, steps })).sort((a, b) => a.steps - b.steps);
  return { part, sure, likely: likely.slice(0, 4), affected, everywhere, unplaced: signs.unplaced };
};
