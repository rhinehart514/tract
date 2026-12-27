// The record: what changed in a product, what was read about it from outside, and what one did to
// the other. Changes and readings are kept as they were; every verdict is worked out here, on read,
// from the readings alone. Nobody, person or agent, can write one, so an agent can't grade itself.
//
// The judge would rather say "can't tell" than be wrong: small products have small numbers.

import { addDays, daysFrom } from "./dates.ts";

// One number, about one thing, on one day. `about` is a path on the site, or "" for all of it.
export interface Reading {
  site: string;
  source: string;
  metric: string;
  about: string;
  day: string;
  value: number;
}

// Something that was done to the product. `about` is the paths it touched ("/events/*"); empty when
// that isn't known, and then it can't be judged, only shown beside what moved.
export interface Change {
  id: string;
  day: string;
  says: string;
  about: string[];
  source: string;
  // The day someone wrote it down, when it wasn't read from the code: long after, and they had seen the numbers.
  told?: string;
  // It also changed code many pages may share, so `about` isn't all of what it touched.
  shared?: boolean;
}

export const VERDICTS = ["up", "down", "no-clear-change", "new-pages", "too-early", "too-few", "cant-tell", "unread"] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface Effect {
  metric: string;
  verdict: Verdict;
  // A sentence a person can read: the numbers, and why the verdict isn't stronger.
  says: string;
  // Per day, before and after.
  before: number | null;
  after: number | null;
  // The days each was read over, first and last.
  over?: { before: [string, string]; after: [string, string] };
  // How far it moved once the rest of the site's move is taken out (1 = no change).
  times: number | null;
  // The first day the question can be answered, while it can't be.
  ask: string | null;
  // What it came to, in a few words ("497 clicks", "12 more views a day"), when there's an answer.
  got?: string;
}

const WINDOW = 14;
const LAG = 3;
const ENOUGH_DAYS = 7;
const CLEAR = 3;
const FEWEST = 40;
const SMALLEST_MOVE = 0.2;
// Fewest days to compare with when a change follows a break: usually the repair of it.
const JUST_BROKE = 2;

// One path pattern as a test, built once: a product's history asks about the same few thousands of times.
const patterns = new Map<string, RegExp>();
const patternOf = (a: string): RegExp => {
  let p = patterns.get(a);
  if (!p) patterns.set(a, (p = new RegExp(`^${a.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`)));
  return p;
};
const matcher = (about: readonly string[]): ((path: string) => boolean) => {
  const exact = new Set(about);
  const wide = about.filter((a) => a.includes("*")).map(patternOf);
  return (path) => exact.has(path) || wide.some((p) => p.test(path));
};
export const touches = (about: readonly string[], path: string): boolean => matcher(about)(path);

type Days = Map<string, number>;
const sum = (d: Days, from: string, to: string): number => {
  let n = 0;
  for (let x = from; x <= to; x = addDays(x, 1)) n += d.get(x) ?? 0;
  return n;
};
const readIn = (read: Set<string>, from: string, to: string): number => {
  let n = 0;
  for (let x = from; x <= to; x = addDays(x, 1)) if (read.has(x)) n++;
  return n;
};
const span = (from: string, to: string): number => (to < from ? 0 : daysFrom(from, to) + 1);
const add = (d: Days, day: string, v: number) => d.set(day, (d.get(day) ?? 0) + v);
const round = (n: number): number => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

// One metric on one site, page by page, ready to be asked about any set of pages.
export interface Pages {
  by: Map<string, Days>;
  // The days anyone read, whether or not anything was counted. Any other day is unknown, never 0.
  read: Set<string>;
  all: Days;
  first: string;
  last: string;
}
export const pagesOf = (readings: readonly Reading[]): Pages => {
  const p: Pages = { by: new Map(), read: new Set(), all: new Map(), first: "", last: "" };
  for (const r of readings) {
    p.read.add(r.day);
    if (!r.about) continue;
    let days = p.by.get(r.about);
    if (!days) p.by.set(r.about, (days = new Map<string, number>()));
    add(days, r.day, r.value);
    add(p.all, r.day, r.value);
    if (!p.first || r.day < p.first) p.first = r.day;
    if (r.day > p.last) p.last = r.day;
  }
  return p;
};
interface Split {
  read: Set<string>;
  touched: Days;
  rest: Days;
  first: string;
  last: string;
}
const splits = new WeakMap<Pages, Map<string, Split>>();
const split = (p: Pages, about: readonly string[]): Split | null => {
  if (!p.first) return null;
  // A product's changes land on the same pages over and over.
  const kept = splits.get(p) ?? new Map<string, Split>();
  splits.set(p, kept);
  const key = [...about].sort().join("\n");
  const had = kept.get(key);
  if (had) return had;
  const touched: Days = new Map();
  const has = matcher(about);
  for (const [path, days] of p.by) if (has(path)) for (const [d, v] of days) add(touched, d, v);
  const rest: Days = new Map();
  for (const [d, v] of p.all) rest.set(d, v - (touched.get(d) ?? 0));
  const made = { read: p.read, touched, rest, first: p.first, last: p.last };
  kept.set(key, made);
  return made;
};

interface Move {
  s0: number;
  s1: number;
  n0: number;
  n1: number;
  c0: number;
  c1: number;
  // Log of the change, less the rest of the site's.
  l: number;
  compared: boolean;
}
const later = (a: string, b: string): string => (a > b ? a : b);
const moveAt = (s: Split, day: string, to: string, floor = ""): Move => {
  const start = later(later(addDays(day, -WINDOW), s.first), floor);
  const n0 = readIn(s.read, start, addDays(day, -1));
  const after = addDays(day, LAG);
  const n1 = readIn(s.read, after, to);
  const s0 = sum(s.touched, start, addDays(day, -1));
  const s1 = sum(s.touched, after, to);
  const c0 = sum(s.rest, start, addDays(day, -1));
  const c1 = sum(s.rest, after, to);
  const lift = (a: number, b: number) => Math.log((b + 0.5) / Math.max(1, n1)) - Math.log((a + 0.5) / Math.max(1, n0));
  // The rest of the site is only worth comparing with when it's a fair share of it.
  const compared = c0 >= FEWEST && c0 >= s0 * 0.25;
  return { s0, s1, n0, n1, c0, c1, l: lift(s0, s1) - (compared ? lift(c0, c1) : 0), compared };
};

const deviation = (xs: readonly number[]): number => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, xs.length - 1));
};

// What one change did to one metric. `breaks`: days the whole site's number broke (shiftsIn). Pages
// don't all break alike, so nothing is judged across one: the days on its far side are left out.
// Written down once its numbers could already be seen, so what came of it was known when it was claimed.
export const toldLate = (c: Pick<Change, "day" | "told">): boolean => c.told !== undefined && daysFrom(c.day, c.told) > LAG;
export const effectOf = (c: Pick<Change, "day" | "about" | "told">, pages: Pages, metric: string, breaks: readonly string[] = []): Effect => {
  const blank = { metric, before: null, after: null, times: null, ask: null };
  if (!c.about.length) return { ...blank, verdict: "unread", says: "Which pages it touched isn't known, so it can't be judged." };
  if (toldLate(c)) return { ...blank, verdict: "cant-tell", says: `It was written down on ${c.told ?? ""}, after its numbers could be seen, so it isn't judged.` };
  const s = split(pages, c.about);
  if (!s) return { ...blank, verdict: "unread", says: `Nobody has read ${metric} page by page yet.` };
  const start = addDays(c.day, LAG);
  const enough = addDays(start, ENOUGH_DAYS - 1);
  const full = addDays(start, WINDOW - 1);
  let to = s.last < full ? s.last : full;

  // Pages with nothing before need no comparison: what they bring in is theirs. They're found slowly,
  // so all of it counts, not the first two weeks; `after` is what they bring in a day now.
  if (s.last >= enough && s.first <= addDays(c.day, -ENOUGH_DAYS)) {
    const all = moveAt(s, c.day, s.last);
    const total = sum(s.touched, c.day, s.last);
    if (all.n0 >= ENOUGH_DAYS / 2 && all.s0 < all.n0 * 0.2 && total >= FEWEST) {
      const from = later(addDays(s.last, 1 - WINDOW), c.day);
      const now = round(sum(s.touched, from, s.last) / Math.max(1, readIn(s.read, from, s.last)));
      return { metric, verdict: "new-pages", before: round(all.s0 / all.n0), after: now, times: null, ask: null, got: `${total.toLocaleString("en-US")} ${metric}`, says: `Almost nothing before; ${total} ${metric} in the ${span(c.day, s.last)} days since, ${now} a day lately.` };
    }
  }

  const broke = [...breaks].filter((d) => d <= c.day && d > addDays(c.day, -WINDOW)).sort().pop() ?? "";
  const breaking = [...breaks].filter((d) => d > c.day && d <= to).sort()[0];
  if (breaking && addDays(breaking, -1) < enough) return { ...blank, verdict: "cant-tell", says: `The whole site's ${metric} broke on ${breaking}, in the days this would be judged on.` };
  if (breaking) to = addDays(breaking, -1);
  if (s.last < enough) return { ...blank, verdict: "too-early", says: `Read through ${s.last}; it needs ${metric} through ${enough}.`, ask: enough };
  if (s.first > addDays(c.day, -ENOUGH_DAYS)) return { ...blank, verdict: "unread", says: `The readings start ${s.first}, too close to the change to say what it was like before.` };
  if (broke && daysFrom(broke, c.day) < JUST_BROKE) return { ...blank, verdict: "cant-tell", says: `The whole site's ${metric} broke on ${broke}, just before it, so there's nothing steady to compare with.` };

  const m = moveAt(s, c.day, to, broke);
  if (m.n0 < Math.min(ENOUGH_DAYS, span(broke || "0000", addDays(c.day, -1))) / 2 || m.n1 < ENOUGH_DAYS / 2) return { ...blank, verdict: "unread", says: `Only ${m.n0} of the days before it and ${m.n1} of the days after were read: too few to tell.` };
  const before = round(m.s0 / m.n0);
  const after = round(m.s1 / m.n1);
  const over: Effect["over"] = { before: [later(later(addDays(c.day, -WINDOW), s.first), broke), addDays(c.day, -1)], after: [start, to] };
  const rates = { metric, before, after, over, times: Math.round(Math.exp(m.l) * 100) / 100, ask: null };
  if (m.s0 + m.s1 < FEWEST) return { ...rates, verdict: "too-few", says: `${m.s1 || "No"} ${metric} in ${m.n1} days after, ${m.s0 || "none"} in ${m.n0} before: too few to tell.` };
  const moved = `${before} ${metric} a day before, ${after} after`;
  if (!m.compared) return { ...rates, verdict: "cant-tell", says: `${moved}. It touched most of what people find, so there's nothing left to compare with.` };

  // How much these same pages move, against the same rest of the site, when nothing was done: the
  // same sum at every earlier day that fits. And never surer than the counts themselves allow.
  const idle: number[] = [];
  const width = span(start, to) - 1 + LAG;
  for (let k = 1; k <= 60; k++) {
    const d = addDays(c.day, -k);
    const end = addDays(d, width);
    if (addDays(d, -WINDOW) < s.first) break;
    if (end < c.day && !breaks.some((b) => b > addDays(d, -WINDOW) && b <= end)) idle.push(moveAt(s, d, end).l);
  }
  const counts = Math.sqrt(3 * (1 / (m.s0 + 1) + 1 / (m.s1 + 1) + 1 / (m.c0 + 1) + 1 / (m.c1 + 1)));
  const usual = idle.length >= 5 && !broke ? deviation(idle) : 0.25;
  // The pages themselves have to have moved that way too: falling less than the rest isn't "up".
  const own = Math.log((m.s1 + 0.5) / m.n1) - Math.log((m.s0 + 0.5) / m.n0);
  const clear = Math.abs(m.l) / Math.max(counts, usual) >= CLEAR && Math.abs(Math.exp(m.l) - 1) >= SMALLEST_MOVE && Math.sign(own) === Math.sign(m.l) && Math.abs(own) >= 0.1;
  const against = ` (the rest of the site: ${round(m.c0 / m.n0)} to ${round(m.c1 / m.n1)})`;
  if (!clear) return { ...rates, verdict: "no-clear-change", says: `${moved}${against}: not clearly more than these pages do anyway.` };
  return { ...rates, verdict: m.l > 0 ? "up" : "down", got: `${round(Math.abs(after - before))} ${after > before ? "more" : "fewer"} ${metric} a day`, says: `${moved}${against}.` };
};

// A day the whole site's number broke from what it had been doing.
export interface Shift {
  site: string;
  source: string;
  metric: string;
  day: string;
  before: number;
  after: number;
  // How many days the "after" has so far.
  days: number;
}
const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
};

// `readings`: one site, one source, one metric, for the whole site (about "").
export const shiftsIn = (readings: readonly Reading[]): Shift[] => {
  const rs = readings.filter((r) => !r.about).sort((a, b) => (a.day < b.day ? -1 : 1));
  const log = (n: number) => Math.log(n + 1);
  const found: (Shift & { size: number })[] = [];
  for (let i = 7; i + 1 < rs.length; i++) {
    const r = rs[i];
    if (!r) continue;
    const past = rs.slice(Math.max(0, i - WINDOW), i).map((x) => x.value);
    const next = rs.slice(i, i + 5).map((x) => x.value);
    const before = median(past);
    const after = median(next);
    if (Math.max(before, after) < 20) continue;
    const size = Math.abs(log(after) - log(before));
    const usual = Math.max(0.12, median(past.map((v) => Math.abs(log(v) - log(before)))) * 1.48);
    // Every one of the days that follow has to be on the far side: one odd day isn't a shift.
    const holds = next.every((v) => (after > before ? v > before * 1.3 : v < before * 0.77));
    if (size < Math.log(1.6) || size / usual < 3 || !holds) continue;
    found.push({ site: r.site, source: r.source, metric: r.metric, day: r.day, before: round(before), after: round(after), days: rs.length - i, size: Math.abs(log(r.value) - log(rs[i - 1]?.value ?? 0)) });
  }
  // A shift shows on the days around it too: keep the day with the biggest step.
  const kept: typeof found = [];
  for (const f of found.sort((a, b) => b.size - a.size)) if (!kept.some((k) => Math.abs(daysFrom(k.day, f.day)) <= WINDOW / 2)) kept.push(f);
  return kept.sort((a, b) => (a.day < b.day ? 1 : -1)).map(({ site, source, metric, day, before, after, days }) => ({ site, source, metric, day, before, after, days }));
};

// Which parts of the site a shift was in, biggest first: the pages are what a repair has to be about.
export interface Where {
  about: string;
  before: number;
  after: number;
}
const PARTS = 4;
// The parts of a site, or of one part of it, by how many see them now and just before: what a site
// looks like from outside. `day`: when "now" starts. Biggest first, before or now.
export interface OnDay {
  day: string;
  // null: nobody read that day.
  value: number | null;
}
export interface Part {
  about: string;
  // How many pages it stands for.
  pages: number;
  before: number;
  now: number;
  // The biggest ones carry their line.
  days?: OnDay[];
}
const LINED = 8;
export const partsOf = (pages: Pages, day: string, within: readonly string[] = [], since = ""): Part[] => {
  if (!pages.first) return [];
  const has = within.length ? matcher(within) : null;
  const parts = new Map<string, { b: number; a: number; n: number; one: string }>();
  const from = later(addDays(day, -WINDOW), pages.first);
  for (const [path, days] of pages.by) {
    if (has && !has(path)) continue;
    const at = path.indexOf("/", 1);
    const key = has || at < 0 ? path : `${path.slice(0, at)}/*`;
    const p = parts.get(key) ?? { b: 0, a: 0, n: 0, one: path };
    p.b += sum(days, from, addDays(day, -1));
    p.a += sum(days, day, pages.last);
    p.n++;
    parts.set(key, p);
  }
  // A folder and the page that opens it ("/rats" and "/rats/…") are one part to a person.
  for (const [key, p] of [...parts]) {
    const door = key.slice(0, -2);
    const front = key.endsWith("/*") ? parts.get(door) : undefined;
    if (!front) continue;
    parts.delete(door);
    parts.delete(key);
    parts.set(`${door},${key}`, { b: p.b + front.b, a: p.a + front.a, n: p.n + front.n, one: "" });
  }
  const [nb, na] = [Math.max(1, readIn(pages.read, from, addDays(day, -1))), Math.max(1, readIn(pages.read, day, pages.last))];
  return [...parts].map(([about, p]) => ({ about: p.n === 1 ? p.one : about, pages: p.n, before: round(p.b / nb), now: round(p.a / na) })).filter((p) => p.before + p.now > 0).sort((x, y) => Math.max(y.before, y.now) - Math.max(x.before, x.now)).map((p, i) => (i < LINED ? { ...p, days: daysOf(pages, p.about.split(","), since) } : p));
};
// One line a day for some of the pages.
export const daysOf = (pages: Pages, about: readonly string[], since: string): OnDay[] => {
  const s = split(pages, about);
  if (!s) return [];
  const out: OnDay[] = [];
  for (let d = later(since, s.first); d <= s.last; d = addDays(d, 1)) out.push({ day: d, value: s.read.has(d) ? (s.touched.get(d) ?? 0) : null });
  return out;
};

export const weeksOf = (pages: Pages, about: readonly string[], since: string): { from: string; days: number; value: number }[] => {
  const s = split(pages, about);
  if (!s) return [];
  const out: { from: string; days: number; value: number }[] = [];
  for (let from = later(since, s.first); from <= s.last; from = addDays(from, 7)) {
    const end = addDays(from, 6) < s.last ? addDays(from, 6) : s.last;
    out.push({ from, days: span(from, end), value: sum(s.touched, from, end) });
  }
  return out;
};
export const whereIn = (s: Pick<Shift, "day" | "days" | "before" | "after">, pages: Pages): Where[] => {
  const end = addDays(s.day, Math.min(s.days, WINDOW) - 1);
  const parts = new Map<string, { b: number; a: number; n: number; one: string }>();
  for (const [path, days] of pages.by) {
    const at = path.indexOf("/", 1);
    const part = at < 0 ? path : `${path.slice(0, at)}/*`;
    const p = parts.get(part) ?? { b: 0, a: 0, n: 0, one: path };
    p.b += sum(days, addDays(s.day, -WINDOW), addDays(s.day, -1)) / Math.max(1, readIn(pages.read, addDays(s.day, -WINDOW), addDays(s.day, -1)));
    p.a += sum(days, s.day, end) / Math.max(1, readIn(pages.read, s.day, end));
    p.n++;
    parts.set(part, p);
  }
  const way = Math.sign(s.after - s.before);
  return [...parts]
    .map(([about, p]) => ({ about: p.n === 1 ? p.one : about, before: round(p.b), after: round(p.a) }))
    // One that hardly moved isn't where it happened.
    .filter((p) => (p.after - p.before) * way >= 0.05 * Math.abs(s.after - s.before))
    .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before))
    .slice(0, PARTS);
};

// What the same number did on another site over the same days, so a holiday or an update that hit
// everyone can be told from something that happened to one product.
export const sameDaysAt = (shift: Shift, other: readonly Reading[]): number | null => {
  const v = new Map(other.filter((r) => !r.about).map((r) => [r.day, r.value]));
  const at = (from: number, to: number) => {
    const xs: number[] = [];
    for (let k = from; k <= to; k++) {
      const x = v.get(addDays(shift.day, k));
      if (x !== undefined) xs.push(x);
    }
    return xs;
  };
  const past = at(-WINDOW, -1);
  const next = at(0, Math.min(4, shift.days - 1));
  if (past.length < 7 || !next.length || median(past) < 20) return null;
  return Math.round((median(next) / median(past)) * 100) / 100;
};

export interface Coverage {
  site: string;
  source: string;
  metric: string;
  // The days it holds, and when someone last read it.
  from: string;
  through: string;
  read: string;
  pages: number;
}

type Named = Pick<Change, "id" | "day" | "says">;
export interface Judged extends Change {
  effects: Effect[];
  // Other changes to the same pages around the same days: what happened is all of theirs.
  with: Named[];
}
export interface ShiftSeen extends Shift {
  // The same days on the person's other sites: 1 is no move.
  elsewhere: { site: string; times: number }[];
  // The parts of the site it was in, biggest first. Empty when nobody has read it by page.
  where: Where[];
  // Changes to those parts: in the days before it, and since.
  near: Named[];
  since: Named[];
}

const overlap = (a: readonly string[], b: readonly string[]): boolean => {
  const inA = matcher(a);
  const inB = matcher(b);
  return b.some(inA) || a.some(inB);
};

// Changes to the same pages within the same two weeks can't be told apart by what happened next, so
// they share one answer: the first in the list carries it, the rest are named beside it.
export const together = (js: readonly Judged[]): Judged[] => {
  const kept: Judged[] = [];
  for (const j of js) {
    const lead = kept.find((k) => Math.abs(daysFrom(k.day, j.day)) <= WINDOW && overlap(k.about, j.about));
    if (lead) lead.with.push({ id: j.id, day: j.day, says: j.says });
    else kept.push({ ...j, with: [...j.with] });
  }
  return kept;
};

// Changes to the parts of the site a shift was in, the ones covering most of it first.
export const changesTo = (where: readonly Where[], changes: readonly Change[]): Change[] => {
  const weight = (c: Change) => where.reduce((n, w) => n + (overlap(c.about, [w.about]) ? Math.abs(w.after - w.before) / Math.max(1, c.about.length) : 0), 0);
  return changes.map((c) => ({ c, w: weight(c) })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w).map((x) => x.c);
};

export const ANSWERS = ["worked", "seen", "hurt", "waiting", "none"] as const;
export type Answer = (typeof ANSWERS)[number];

export interface Told {
  id: string;
  day: string;
  says: string;
  about: string[];
  answer: Answer;
  because: string;
  // Whether its numbers could answer at all: "none" without this is "can't tell", not "no difference".
  judged: boolean;
  // Written down after its numbers could be seen, so never judged.
  late: boolean;
  got: string;
  ask: string | null;
  // What moved, in numbers, for each metric that could be read before and after.
  moved: { metric: string; before: number; after: number; over?: Effect["over"] }[];
  // How big the difference was, to put the biggest first.
  size: number;
  under?: string;
}

export interface Happened {
  product: string;
  today: string;
  sites: string[];
  shifts: ShiftSeen[];
  // Changes with a clear answer, biggest first; the rest are counted. Worked: more people came.
  // Seen: more people were shown it, and hardly any came yet.
  worked: Judged[];
  seen: Judged[];
  hurt: Judged[];
  // Can't be answered yet, soonest first.
  waiting: Judged[];
  unclear: number;
  cantTell: number;
  // Every change in the period, and how many could be judged at all.
  changes: number;
  judged: number;
  coverage: Coverage[];
  // What isn't being read, in words.
  blind: string[];
  // With pages asked for: what they brought in, by week, oldest first.
  // The parts of the site (or of the pages asked for), before and now, by source and metric.
  parts: { source: string; metric: string; since: string; parts: Part[] }[];
  // Every change to a known page, newest first, with the answer it got.
  // `because`: the numbers in a sentence. `under`: it shares the answer of that change, to the same pages.
  history: Told[];
  // Each number for the whole site (or the pages asked for), day by day: the line the changes are drawn on.
  lines: { source: string; metric: string; days: OnDay[] }[];
  weeks: { metric: string; weeks: { from: string; days: number; value: number }[] }[];
}

// How far apart the two are, said one way everywhere.
export const changeWords = (before: number, after: number): string => (after < before ? `fell ${Math.round((1 - after / Math.max(before, 1)) * 100)}%` : `rose ${before ? `${Math.round((after / before) * 10) / 10} times` : "from nothing"}`);
// The middle of the days before it, and of the first days after: five, or as many as there are.
export const firstDays = (s: Pick<Shift, "days">): number => Math.min(5, s.days);
const fold = (s: Shift): string => changeWords(s.before, s.after);
export const shiftWords = (s: ShiftSeen): string => {
  const flat = s.elsewhere.filter((e) => e.times > 0.6 && e.times < 1.6);
  const same = s.elsewhere.filter((e) => (s.after < s.before ? e.times <= 0.6 : e.times >= 1.6));
  const others = same.length ? ` ${same.map((e) => e.site).join(" and ")} did the same, so it may not be about this product.` : flat.length ? ` ${flat.map((e) => e.site).join(" and ")} didn't, so it isn't something that hit everyone.` : "";
  const where = s.where.length ? ` Mostly ${s.where.slice(0, 3).map((w) => `${w.about} (${w.before} to ${w.after})`).join(", ")}.` : "";
  return `${s.day}: ${s.source} ${s.metric} ${fold(s)}, ${s.before} to ${s.after} a day in the first ${firstDays(s) === 1 ? "day" : `${firstDays(s)} days`} (${s.days} read since).${others}${where}`;
};

// The first day there's enough after a change to answer for it.
export const askOn = (day: string): string => addDays(day, LAG + ENOUGH_DAYS - 1);
// A commit's own words without its bookkeeping: "fix(seo): Titles say the price (#12)" is "Titles say the price".
export const plainChange = (says: string): string => {
  const s = says.replace(/^\w+(\([^)]*\))?!?:\s*/, "").replace(/\s*\(#\d+\)$/, "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : says;
};
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const best = (j: Judged): Effect | undefined => j.effects.find((e) => e.verdict === "up" || e.verdict === "down" || e.verdict === "new-pages") ?? j.effects[0];

// Views that brought nobody are half an answer: the clicks are said beside them.
export const saysOf = (j: Judged): string => {
  const b = best(j);
  const clicks = j.effects.find((e) => e.metric === "clicks" && e.verdict === "too-few");
  // What rose or fell is only as wide as the pages known: named, so nobody reads it as all of the change.
  const pages = b && (b.verdict === "up" || b.verdict === "down") ? `${j.about.slice(0, 3).join(", ")}${j.about.length > 3 ? ` and ${j.about.length - 3} more` : ""}: ` : "";
  const wider = pages && j.shared ? " It also changed shared code, so pages not counted here may have moved too." : "";
  return b ? `${pages}${b.says}${b.metric === "views" && clicks ? ` ${clicks.says}` : ""}${wider}` : "";
};

// The record in words: what the CLI prints. The MCP tool returns the same thing as data.
export const happenedText = (h: Happened): string => {
  const line = (j: Judged) => `  ${j.day}  ${clip(j.says, 90)}${j.with.length ? ` (and ${j.with.length} more to the same pages)` : ""}\n              ${saysOf(j)}`;
  const out: string[] = [];
  if (h.shifts.length) out.push("Broke from what it had been doing", ...h.shifts.flatMap((s) => [`  ${shiftWords(s)}`, ...s.near.slice(0, 3).map((c) => `              just before: ${c.day} ${clip(c.says, 80)}`), ...(s.after < s.before ? s.since : []).slice(0, 3).map((c) => `              since: ${c.day} ${clip(c.says, 80)}${askOn(c.day) > h.today ? ` (whether it helped can be told from ${askOn(c.day)})` : ""}`)]), "");
  if (h.worked.length) out.push("Worked", ...h.worked.slice(0, 8).map(line), "");
  if (h.seen.length) out.push("Seen more, hardly anyone came", ...h.seen.slice(0, 5).map(line), "");
  if (h.hurt.length) out.push("Went down after", ...h.hurt.slice(0, 5).map(line), "");
  if (h.waiting.length) out.push("Too early to say", ...h.waiting.slice(0, 6).map(line), "");
  for (const w of h.weeks) out.push(`${w.metric} by week: ${w.weeks.map((x) => `${x.from} ${x.value}${x.days < 7 ? ` (${x.days} days)` : ""}`).join(", ")}`);
  out.push(`${h.changes} changes, ${h.judged} judged, ${h.unclear} with no clear effect, ${h.cantTell} that can't be told apart from something else.`);
  for (const c of h.coverage.filter((x) => x.pages > 0)) out.push(`Read: ${c.site} ${c.source} ${c.metric}, ${c.from} to ${c.through}.`);
  out.push(...h.blind.map((b) => `Blind: ${b}`));
  return out.join("\n");
};

// What a session needs before it starts, in at most four lines: the newest shift, what was done about
// it, the next question that can be answered, and what nobody is reading.
export const happenedBrief = (h: Happened): string[] => {
  const recent = h.shifts.find((s) => daysFrom(s.day, h.today) <= 21);
  const out: string[] = [];
  if (recent) {
    out.push(`- ${shiftWords(recent)}`);
    if (recent.after < recent.before && recent.since[0]) {
      const c = recent.since[0];
      out.push(`- Done about it: ${c.day} ${clip(c.says, 100)}${askOn(c.day) > h.today ? `. Whether it helped can be told from ${askOn(c.day)}` : ""}.`);
    }
  }
  const next = recent && recent.after < recent.before ? undefined : h.waiting[0];
  const ask = next ? best(next)?.ask : null;
  if (next && ask) out.push(`- Too early to judge until ${ask}: ${clip(next.says, 100)}`);
  if (h.blind[0]) out.push(`- ${h.blind[0]}`);
  return out;
};
