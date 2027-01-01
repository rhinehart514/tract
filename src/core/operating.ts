// A business as it works (docs/adr/0060, 0061), and the only model of one: its parts, what each does to the others, the money and what can
// be changed by whom. It's worked out on read from what's drawn, said and counted, and it knows nothing
// of how it's shown: a picture, a list in a terminal and an agent all read this. It isn't a line of steps.
// Buyers send friends, a limit holds a sale back, and two ways of doing one thing run side by side, so
// parts are tied in every direction and what goes round is found, not drawn. Pure.

import { brandAt, brandName, brandOf, brandsIn, onceEach, uses, type Uses } from "./brands.ts";
import { addDays } from "./dates.ts";
import { FEW } from "./growth.ts";
import { count } from "./numbers.ts";
import { earnsWith, pathOf, pathWords, stuckOn, type Path, type PathFacts, type StepData, type Stuck } from "./path.ts";

// ---- a number, and what it stands on

// Counted from something that happened. Set by a person, like a price. Assumed: somebody's word for what
// nothing counts. Projected: worked out for something that hasn't happened. Unknown: nobody can say yet.
export const STANDS = ["counted", "set", "assumed", "projected", "unknown"] as const;
export type Stands = (typeof STANDS)[number];
export interface Num {
  v: number | null;
  unit: string;
  is: Stands;
  // Where it's from; for one nobody knows, what would tell.
  from: string;
}
// A sum is only as good as the worst thing in it.
export const worst = (...xs: Stands[]): Stands => xs.reduce<Stands>((a, b) => (STANDS.indexOf(b) > STANDS.indexOf(a) ? b : a), "counted");
const cents = (n: number) => Math.round(n * 100) / 100;
export const cash = (n: number, unit = "$"): string => {
  const a = Math.abs(n);
  const s = a.toLocaleString("en-US", a < 100 && a % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
  return `${n < 0 ? "-" : ""}${unit === "$" ? `$${s}` : `${s} ${unit}`}`;
};
const people = (n: number): string => `${count(n)} ${n === 1 ? "person" : "people"}`;

// ---- what it's worked out from

export const SPAN = 30;
export interface Went {
  // The day it started, and the day it last moved.
  day: string;
  moved: string;
  live: boolean;
  // Waiting for the person, not for anybody outside.
  waits: boolean;
  // The loop that passed it on, or null for someone new; and the way in the whole chain began with.
  via: string | null;
  root: string;
  paid: string | null;
  replied: string | null;
  got: boolean;
  // Turned off under it: it never had its chance.
  left: boolean;
  money: { id: number; day: string; value: number }[];
}
export interface Race {
  says: string;
  ways: { name: string; n: number; won: number }[];
}
export interface LoopFact {
  id: string;
  at: string;
  name: string;
  is: "on" | "off" | "ended" | "drawing";
  // The day it was first drawn.
  since: string;
  starts: { sort: string; says: string }[];
  // What it says happened, for others to start from.
  tells: string[];
  sells: boolean;
  // Asks somebody to bring somebody.
  spreads: boolean;
  went: Went[];
  limits: { a_day: number; spend: number; spent: number; until: string; asks: boolean } | null;
  cost: number;
  lost: string | null;
  races: Race[];
  // The outside tools and places its boxes name.
  uses?: Uses[];
}
export interface WayFact {
  id: string;
  at: string | null;
  name: string;
  days: [string, number | null][];
  from: string;
}
export const SAID = ["each", "month", "ads", "limit", "needs"] as const;
export type SaidKind = (typeof SAID)[number];
export interface SaidFact {
  id: string;
  is: SaidKind;
  name: string;
  value: number | null;
  per: "week" | "month";
  by: string;
  day: string;
  // Taken back on that day.
  gone?: boolean;
}
export interface TryFact {
  id: string;
  at: string;
  name: string;
  says: string;
  life: "going" | "paused" | "stopped" | "kept";
  // What's different from the business as it is.
  changes: { part: string; was: string; now: string }[];
  // The furthest it has got, in words, and "" for nowhere yet.
  got: string;
  paid: boolean;
  cost: number;
  day: string;
}
export interface RuleFact {
  at: string | null;
  says: string;
  never: boolean;
  until: string | null;
}
export interface BusinessFacts {
  space: string;
  name: string;
  today: string;
  unit: string;
  sells: { promise: string; offer: string; price: string; who: { id: string; who: string }[] };
  ways: WayFact[];
  loops: LoopFact[];
  // Payments, whatever they came through.
  took: { id: number; day: string; value: number; by?: string }[];
  // Everything said about how it runs, in order: the last word on each is the one that stands.
  said: SaidFact[];
  tries: TryFact[];
  rules: RuleFact[];
  // What agents cost over the span, in dollars, and what the person lets them spend in a day.
  agents: number;
  aDay: number;
  // What was changed, and when.
  changes: { day: string; says: string }[];
  // What its own folder shows is there and isn't (./found.ts), for before anything is drawn or counted.
  built?: { says: string; next: string; part: "offer" | "price" | "money"; pays: string | null; has: (Uses & { is: string })[] } | undefined;
  // What's counted on the way from a stranger to money, what's aimed for, and what's been tried on it.
  path: PathFacts;
}

const whose = (by: string): string => (by === "you" ? "your number" : `${by}'s number`);
const standing = (said: SaidFact[]): SaidFact[] => [...new Map(said.map((s) => [s.id, s])).values()].filter((s) => !s.gone);

// How many people were on file that day isn't kept, so a past day doesn't say.
const pathAsOf = (p: PathFacts, day: string): PathFacts => ({
  ...p,
  today: day,
  reach: null,
  acting: {},
  series: p.series.flatMap((s) => ((days) => (days.length ? [{ ...s, days, through: s.through < day ? s.through : day }] : []))(s.days.filter(([d]) => d <= day))),
  results: p.results.filter((r) => r.day <= day),
  fell: p.fell.filter((x) => x.day <= day),
  sets: p.sets.filter((s) => s.day <= day),
  aims: p.aims.filter((a) => a.day === null || a.day <= day),
  assumptions: p.assumptions.filter((a) => a.day <= day),
  tests: p.tests.filter((t) => t.day <= day).map((t) => ({ ...t, ended: null })),
  moves: p.moves?.filter((m) => m.day <= day),
});

// The same facts as they stood at the end of a day. What's written down has no history here, so a price or
// a promise is always the one it has now, and whoever shows a past day says so.
export const asOf = (f: BusinessFacts, day: string): BusinessFacts => {
  if (day >= f.today) return f;
  const by = (d: string | null): string | null => (d !== null && d <= day ? d : null);
  return {
    ...f,
    today: day,
    path: pathAsOf(f.path, day),
    took: f.took.filter((t) => t.day <= day),
    said: f.said.filter((s) => s.day <= day),
    tries: f.tries.filter((t) => t.day <= day),
    changes: f.changes.filter((c) => c.day <= day),
    ways: f.ways.map((w) => ({ ...w, days: w.days.filter(([d]) => d <= day) })),
    loops: f.loops
      .filter((l) => l.since <= day || l.went.some((w) => w.day <= day))
      .map((l) => ({
        ...l,
        races: [],
        lost: null,
        went: l.went.filter((w) => w.day <= day).map((w) => ({ ...w, live: w.live || w.moved > day, waits: w.waits && w.moved <= day, got: w.got && w.moved <= day, left: w.left && w.moved <= day, paid: by(w.paid), replied: by(w.replied), money: w.money.filter((m) => m.day <= day) })),
      })),
  };
};

// ---- the model

export const PART_KINDS = ["who", "way", "offer", "price", "loop", "money", "make", "limit", "needs"] as const;
export type PartKind = (typeof PART_KINDS)[number];
export interface Part {
  id: string;
  kind: PartKind;
  name: string;
  // One line on what it's doing.
  says: string;
  // Where its own page is, when it has one.
  at: string | null;
  nums: (Num & { id: string; label: string })[];
  state: "on" | "off" | "idea" | "gap";
  // What goes on inside it that nobody has to see from here.
  of: string[];
  // What may be done to it without asking, in words.
  may: string;
  // The system of loops it belongs to.
  group: string | null;
  // The steps counted on it, and what's been tried on it, by address.
  steps: string[];
  tests: string[];
  // The outside tools and places it leans on: who takes the money, where people come from.
  uses: Uses[];
}
export const TIES = ["finds", "brings", "passes", "pays", "makes", "has", "tells", "shapes", "limits", "needs"] as const;
export type TieKind = (typeof TIES)[number];
export interface Tie {
  a: string;
  b: string;
  is: TieKind;
  says: string;
  n: Num;
}
export interface Round {
  parts: string[];
  says: string;
}
export interface Line {
  id: "in" | "make" | "get" | "left";
  label: string;
  num: Num;
  says: string;
}
export interface Economics {
  // Days it's over.
  span: number;
  lines: Line[];
  sold: Num;
  // For one sale: what it brings, what it costs to make and to get, and what's left.
  each: { price: Num; make: Num; get: Num; left: Num };
  // The most that could be left, when what it costs isn't known.
  most: number | null;
}
// Why: a number broke, too few come, nothing counts what's next, one step is weak, a limit is full, it
// waits on the person, people are lost in something running, nothing is on, nothing asks to be paid,
// nothing is there yet, or nobody can say.
export type HeldBy = Stuck["is"] | "full" | "you" | "lost" | "off" | "unsold" | "empty";
export interface Holds {
  is: HeldBy;
  part: string;
  // The step of the way through it's on.
  step: string;
  says: string;
  why: string[];
  wouldTell: string | null;
  // Other things that are true and hold it back too.
  also: { step: string; says: string }[];
}
export interface Model {
  space: string;
  name: string;
  day: string;
  past: boolean;
  unit: string;
  parts: Part[];
  ties: Tie[];
  rounds: Round[];
  money: Economics;
  tries: TryFact[];
  races: (Race & { part: string })[];
  rules: RuleFact[];
  path: Path;
  holds: Holds;
  // The most agents may cost in a day, in dollars.
  aDay: number;
  // How many of its numbers stand on what.
  stands: Record<Stands, number>;
}

const counted = (v: number, unit: string, from: string): Num => ({ v, unit, is: "counted", from });
const unknown = (unit: string, from: string): Num => ({ v: null, unit, is: "unknown", from });
const within = (d: string | null, from: string, to: string): boolean => d !== null && d >= from && d <= to;
const won = (l: LoopFact, w: Went): boolean => (l.sells ? w.paid !== null : w.replied !== null || w.got);
// Whoever is still on the way hasn't been lost, and whoever a turn-off took never had the chance.
export const settled = (l: LoopFact): { of: number; won: number } => {
  const done = l.went.filter((w) => won(l, w) || (!w.live && !w.left));
  return { of: done.length, won: done.filter((w) => won(l, w)).length };
};
const middle = (xs: number[]): number | null => ((s) => s[Math.floor(s.length / 2)] ?? null)([...xs].sort((a, b) => a - b));
export const wayId = (says: string): string => `way:${says.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
export const loopId = (id: string): string => `loop:${id}`;

// Loops that start each other are one system.
const systemsOf = (loops: LoopFact[], feeds: [string, string][]): Map<string, string> => {
  const top = new Map(loops.map((l) => [l.id, l.id]));
  const root = (x: string): string => ((y) => (y === x ? x : root(y)))(top.get(x) ?? x);
  for (const [a, b] of feeds) if (top.has(a) && top.has(b)) top.set(root(b), root(a));
  return new Map(loops.map((l) => [l.id, root(l.id)]));
};

// Every set of parts from which each can be got to from each of the others: what goes round.
export const roundsIn = (ids: string[], ties: Pick<Tie, "a" | "b">[]): string[][] => {
  const out = new Map(ids.map((i) => [i, ties.filter((t) => t.a === i).map((t) => t.b)]));
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const found: string[][] = [];
  const visit = (v: string): void => {
    index.set(v, index.size);
    low.set(v, index.get(v) ?? 0);
    stack.push(v);
    for (const w of out.get(v) ?? []) {
      if (!out.has(w)) continue;
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (stack.includes(w)) low.set(v, Math.min(low.get(v) ?? 0, index.get(w) ?? 0));
    }
    if (low.get(v) !== index.get(v)) return;
    const set = stack.splice(stack.indexOf(v));
    if (set.length > 1) found.push(ids.filter((i) => set.includes(i)));
  };
  for (const i of ids) if (!index.has(i)) visit(i);
  return found;
};

const moneyOf = (f: BusinessFacts, from: string): { money: Economics; price: Num } => {
  const u = f.unit;
  const took = f.took.filter((t) => within(t.day, from, f.today));
  const any = f.took.length > 0;
  const total = cents(took.reduce((n, t) => n + t.value, 0));
  const sold = any ? counted(took.length, "sales", "payments recorded here") : unknown("sales", "Record one payment, or connect what takes them");
  const inn = any ? counted(total, u, "payments recorded here") : unknown(u, "Record one payment, or connect what takes them");
  const each = f.said.find((s) => s.is === "each");
  const month = f.said.filter((s) => s.is === "month");
  const ads = f.said.filter((s) => s.is === "ads");
  const sum = (xs: SaidFact[]) => xs.reduce((n, s) => n + (s.value ?? 0) * (s.per === "week" ? SPAN / 7 : 1), 0);
  const words = (xs: SaidFact[]) => [...new Set(xs.map((s) => whose(s.by)))].join(" and ");
  // A fixed cost alone doesn't say what one costs.
  const makeKnown = each !== undefined;
  const make: Num = each ? { v: cents((each.value ?? 0) * took.length + sum(month)), unit: u, is: "assumed", from: words([each, ...month]) } : unknown(u, "Say what one costs you to make");
  const get: Num = ads.length ? { v: cents(f.agents + sum(ads)), unit: u, is: "assumed", from: `${words(ads)}, and what agents cost here` } : counted(cents(f.agents), u, "what agents cost here");
  const rest = (inn.v ?? 0) - (get.v ?? 0) - (make.v ?? 0);
  const left: Num = inn.v === null ? unknown(u, inn.from) : makeKnown ? { v: cents(rest), unit: u, is: worst(inn.is, make.is, get.is), from: `what came in, less ${make.from} and what getting people cost` } : unknown(u, "Say what one costs you to make");
  const typical = middle(took.length ? took.map((t) => t.value) : f.took.map((t) => t.value));
  const written = /(\d[\d,]*(?:\.\d+)?)/.exec(f.sells.price)?.[1];
  // What the person said it costs is the price for everything worked out here, until somebody has paid.
  const told = earnsWith(f.path);
  const price: Num = typical !== null ? counted(typical, u, "what people paid") : told.price && told.by !== "worked out" ? { v: told.price.amount, unit: u, is: "set", from: told.price.says } : written ? { v: Number(written.replace(/,/g, "")), unit: u, is: "set", from: "the price as written" } : unknown(u, "Say what it costs");
  const n = took.length;
  const one: Num = each ? { v: each.value, unit: u, is: "assumed", from: whose(each.by) } : unknown(u, "Say what one costs you to make");
  const reach: Num = n && get.v !== null ? { ...get, v: cents(get.v / n) } : unknown(u, n ? get.from : "It takes a sale to say");
  const part = (label: string, v: number | null) => (v === null ? label : `${label} ${cash(v, u)}`);
  return {
    price,
    money: {
      span: SPAN,
      sold,
      each: { price, make: one, get: reach, left: price.v !== null && one.v !== null && reach.v !== null ? { v: cents(price.v - one.v - reach.v), unit: u, is: worst(price.is, one.is, reach.is), from: "the price, less making it and getting the buyer" } : unknown(u, one.v === null ? one.from : reach.from) },
      most: inn.v !== null && !makeKnown ? cents(rest) : null,
      lines: [
        { id: "in", label: "Came in", num: inn, says: any ? `${count(n)} ${n === 1 ? "sale" : "sales"}${typical !== null && n ? `, mostly ${cash(typical, u)}` : ""}` : "No payment has been recorded" },
        { id: "get", label: "Getting them", num: get, says: [part("Agents", cents(f.agents)), ...ads.map((a) => part(a.name || "Ads", a.value))].join(", ") },
        { id: "make", label: "Making it", num: make, says: each ? [`${cash(each.value ?? 0, u)} for each one`, ...month.map((m) => part(m.name, m.value))].join(", ") : "Nobody has said what one costs" },
        { id: "left", label: "Left over", num: left, says: left.v === null && inn.v !== null ? `At most ${cash(rest, u)}` : left.is === "assumed" ? "Rests on a number nobody has counted" : "" },
      ],
    },
  };
};

const mayOf = (l: LoopFact, unit: string): string =>
  !l.limits || l.is === "off" || l.is === "drawing" ? "Nothing runs until you turn it on." : l.is === "ended" ? "It has reached its limit, so nothing new starts." : `Takes up to ${l.limits.a_day} a day${l.limits.spend ? `, ${cash(l.limits.spent, unit)} of ${cash(l.limits.spend, unit)} spent` : ", spends nothing"}. ${l.limits.asks ? "Asks you before anyone is written to." : "Its agents only write drafts."}`;

export const modelOf = (facts: BusinessFacts): Model => {
  const f = { ...facts, said: standing(facts.said) };
  const from = addDays(f.today, -(SPAN - 1));
  const u = f.unit;
  const { money, price } = moneyOf(f, from);
  const parts: Part[] = [];
  const ties: Tie[] = [];
  const add = (p: Partial<Part> & Pick<Part, "id" | "kind" | "name" | "says">): void => void parts.push({ at: null, nums: [], state: "on", of: [], may: "Agents can propose a change. Only you make it.", group: null, steps: [], tests: [], uses: [], ...p });
  const tie = (a: string, b: string, is: TieKind, says: string, n: Num): void => void ties.push({ a, b, is, says, n });
  const loops = f.loops;
  const feeds = loops.flatMap((a) => loops.filter((b) => b.id !== a.id && b.starts.some((s) => a.tells.includes(s.sort))).map((b): [string, string] => [a.id, b.id]));
  const systems = systemsOf(loops, feeds);

  // Who it's for. With several, nothing here says which of them any one person is.
  const fresh = loops.flatMap((l) => l.went.filter((w) => w.via === null));
  const here = fresh.filter((w) => within(w.day, from, f.today)).length;
  const who = f.sells.who.length ? f.sells.who : [{ id: "anyone", who: "" }];
  for (const w of who) {
    const alone = who.length === 1;
    add({ id: `who:${w.id}`, kind: "who", name: w.who || "Nobody named yet", state: w.who ? "on" : "gap", says: !w.who ? "Say who it's for." : alone ? (fresh.length ? `${people(here)} came in ${SPAN} days.` : "Nobody has come yet.") : "Nothing says which of the people here are these.", nums: [{ id: "came", label: "Came", ...(alone ? counted(here, "people", "people who started something here") : unknown("people", "Ask people which they are")) }] });
  }
  const buyers = who.map((w) => `who:${w.id}`);

  // Where a way in is, when it's somewhere with a name: by where its events come from, then by its words.
  const placeOf = (name: string, from: string, read: boolean): Uses[] => {
    const id = brandOf(name) ?? brandsIn(name)[0];
    return id ? [{ ...uses(brandName(id), "Brings people", from, read), brand: id }] : [];
  };
  const cameFrom = (name: string): Uses[] => {
    const sort = loops.flatMap((l) => l.starts).find((s) => wayId(s.says) === wayId(name))?.sort ?? "";
    const id = sort.includes("/") ? brandAt(sort) : null;
    return id ? [{ name: brandName(id), brand: id, does: "Brings people", from: "where they turned up", read: true }] : placeOf(name, "what starts it", false);
  };

  // Ways in: where somebody new turned up, and what else is known to bring people.
  const byWay = new Map<string, { name: string; into: Map<string, number>; came: number; all: number }>();
  for (const l of loops)
    for (const w of l.went) {
      if (w.via !== null) continue;
      const id = wayId(w.root);
      const way = byWay.get(id) ?? { name: w.root, into: new Map<string, number>(), came: 0, all: 0 };
      way.all += 1;
      if (within(w.day, from, f.today)) {
        way.came += 1;
        way.into.set(l.id, (way.into.get(l.id) ?? 0) + 1);
      } else if (!way.into.has(l.id)) way.into.set(l.id, 0);
      byWay.set(id, way);
    }
  // A loop that's on and starts on something outside has a way in, even before anyone has used it.
  const told = new Set(loops.flatMap((l) => l.tells));
  for (const l of loops)
    for (const s of l.starts) {
      if (told.has(s.sort) || l.is === "drawing") continue;
      const id = wayId(s.says);
      const way = byWay.get(id) ?? { name: s.says, into: new Map<string, number>(), came: 0, all: 0 };
      if (!way.into.has(l.id)) way.into.set(l.id, 0);
      byWay.set(id, way);
    }
  for (const [id, way] of byWay) {
    const sent = loops.flatMap((l) => l.went.filter((w) => wayId(w.root) === id).flatMap((w) => w.money));
    const made = cents(sent.filter((m) => within(m.day, from, f.today)).reduce((n, m) => n + m.value, 0));
    add({
      id, kind: "way", name: way.name, uses: cameFrom(way.name), says: way.all ? `${people(way.came)} in ${SPAN} days.` : "Nobody has come this way yet.",
      nums: [{ id: "came", label: "Came", ...counted(way.came, "people", "people who started something here") }, { id: "made", label: "Came to", ...counted(made, u, "payments from people who came this way") }],
    });
    for (const b of buyers) tie(b, id, "finds", "come this way", buyers.length === 1 ? counted(way.came, "people", "people who started something here") : unknown("people", "Ask people which they are"));
    for (const [l, n] of way.into) tie(id, loopId(l), "brings", "starts", counted(n, "people", "people who started something here"));
  }
  for (const w of f.ways) {
    const days = w.days.filter(([d, v]) => d >= from && v !== null);
    const n = days.length ? days.reduce((t, [, v]) => t + (v ?? 0), 0) : null;
    const id = wayId(w.name);
    if (parts.some((p) => p.id === id)) continue;
    add({ id, kind: "way", name: w.name, at: w.at, uses: placeOf(w.name, w.from || "its own page here", n !== null), state: n === null ? "gap" : "on", says: n === null ? "Nothing counts who comes this way." : `${count(n)} in ${SPAN} days.`, nums: [{ id: "came", label: "Came", ...(n === null ? unknown("people", "Connect what counts it") : counted(n, "people", w.from)) }] });
    for (const b of buyers) tie(b, id, "finds", "come this way", n === null || buyers.length > 1 ? unknown("people", "Nothing says which they are") : counted(n, "people", w.from));
    // Nothing follows somebody from the site into a loop, so it reaches what's sold and no further.
    tie(id, "offer", "brings", "see it", n === null ? unknown("people", "Connect what counts it") : counted(n, "people", w.from));
  }

  // What's sold, and for how much.
  const tried = (part: string) => f.tries.filter((t) => t.life === "going" && t.changes.some((c) => c.part === part)).length;
  const beside = (n: number) => (n ? ` ${n} ${n === 1 ? "other is" : "others are"} being tried.` : "");
  const has = f.built?.has ?? [];
  add({ id: "offer", kind: "offer", uses: onceEach(has.filter((u) => u.is !== "pays")), name: f.sells.promise || f.sells.offer || f.name, state: f.sells.promise || f.sells.offer ? "on" : "gap", says: `${f.sells.promise && f.sells.offer && f.sells.offer !== f.sells.promise ? f.sells.offer : "What it promises."}${beside(tried("promise"))}` });
  add({ id: "price", kind: "price", name: price.v === null ? "No price yet" : cash(price.v, u), state: price.v === null ? "gap" : "on", says: `${price.is === "counted" ? "What people have paid." : price.is === "set" ? "As written. Nobody has paid it yet." : "Say what it costs."}${beside(tried("price"))}`, nums: [{ id: "price", label: "Price", ...price }] });
  tie("price", "offer", "shapes", "for it", price);

  // What's running.
  const sellers = loops.filter((l) => l.sells);
  for (const l of loops) {
    const mine = l.went.filter((w) => within(w.day, from, f.today));
    const live = l.went.filter((w) => w.live);
    const s = settled(l);
    const made = cents(l.went.flatMap((w) => w.money).filter((m) => within(m.day, from, f.today)).reduce((n, m) => n + m.value, 0));
    const waits = l.went.filter((w) => w.live && w.waits).length;
    const asks = middle(l.went.flatMap((w) => w.money).map((m) => m.value));
    add({
      id: loopId(l.id), kind: "loop", name: l.name, at: l.at, uses: onceEach(l.uses ?? []), group: systems.get(l.id) ?? null,
      state: l.is === "on" ? "on" : l.is === "drawing" ? "idea" : "off",
      says: l.is === "drawing" ? "Only a drawing." : waits ? `${count(waits)} ${waits === 1 ? "waits" : "wait"} for you.` : l.is === "ended" ? "Reached its limit." : l.is === "off" ? "Off." : live.length ? `${count(live.length)} on the way.` : "Nobody on the way.",
      nums: [
        { id: "in", label: "In", ...counted(mine.length, "people", `people it took in ${SPAN} days`) },
        { id: "won", label: l.sells ? "Paid" : "Answered", ...counted(s.won, "people", l.sells ? "payments from people it reached" : "answers from people it reached") },
        { id: "share", label: l.sells ? "Share who pay" : "Share who answer", ...(s.of ? counted(Math.round((s.won / s.of) * 100), "%", `${s.won} of ${s.of} who are done with it${s.of < FEW ? ", too few to lean on" : ""}`) : unknown("%", "It takes people going through it")) },
        ...(l.sells ? [{ id: "made", label: "Brought in", ...counted(made, u, "payments from people it reached") }] : []),
        ...(asks !== null && asks !== price.v ? [{ id: "asks", label: "Asks", ...counted(asks, u, "what people paid here") }] : []),
        ...(l.cost ? [{ id: "cost", label: "Cost", ...counted(cents(l.cost), u, "what its agents cost") }] : []),
        { id: "live", label: "On the way", ...counted(live.length, "people", "people in it now") },
        ...(waits ? [{ id: "waits", label: "Waiting for you", ...counted(waits, "people", "words that need your yes, or are yours to post") }] : []),
      ],
      may: mayOf(l, u),
    });
    if (l.sells) {
      const sales = l.went.flatMap((w) => w.money).filter((m) => within(m.day, from, f.today));
      tie(loopId(l.id), "money", "pays", "pay", counted(made, u, "payments from people it reached"));
      tie(loopId(l.id), "make", "makes", "to make", counted(sales.length, "sales", "payments from people it reached"));
      // One that sells something else asks its own price.
      if (l.is !== "drawing" && (asks === null || asks === price.v)) tie("price", loopId(l.id), "shapes", "is what it asks", price);
    }
    if (l.spreads) {
      const sent = l.went.filter((w) => within(w.replied, from, f.today)).length;
      for (const b of buyers) tie(loopId(l.id), b, "tells", "tell a friend", counted(sent, "people", "people who answered when asked for someone"));
    }
  }
  for (const [a, b] of feeds) tie(loopId(a), loopId(b), "passes", "go on to", counted(loops.find((l) => l.id === b)?.went.filter((w) => w.via === a && within(w.day, from, f.today)).length ?? 0, "people", "people one passed to the other"));

  const inn = money.lines[0]?.num ?? unknown(u, "");
  const by = Map.groupBy(f.took.filter((t) => brandOf(t.by ?? "")), (t) => brandOf(t.by ?? ""));
  const paidBy = [...by.values()].map((ts) => uses(ts[0]?.by ?? "", "Takes payment", `${count(ts.length)} ${ts.length === 1 ? "payment" : "payments"} counted from it`, true));
  add({ id: "money", kind: "money", uses: onceEach([...paidBy, ...has.filter((u) => u.is === "pays")]), name: inn.v === null ? "No money counted" : cash(inn.v, u), state: inn.v === null ? "gap" : "on", says: inn.v === null && f.built?.pays ? `${f.built.pays} is in the code. Nothing has been read from it.` : (money.lines[0]?.says ?? ""), nums: money.lines.map((l) => ({ id: l.id, label: l.label, ...l.num })) });
  // Money nothing here brought: somebody paid, and no loop saw them.
  const through = new Set(loops.flatMap((l) => l.went.flatMap((w) => w.money.map((m) => m.id))));
  const loose = f.took.filter((t) => !through.has(t.id) && within(t.day, from, f.today));
  if (loose.length) tie("offer", "money", "pays", "paid without coming through anything here", counted(cents(loose.reduce((n, t) => n + t.value, 0)), u, "payments nothing here led to"));

  const one = money.each.make;
  const sold = money.sold;
  add({ id: "make", kind: "make", name: "Making it", state: one.v === null ? "gap" : "on", says: one.v === null ? "Nobody has said what one costs." : `${cash(one.v, u)} for each one.`, nums: [{ id: "make", label: "For each", ...one }, { id: "sold", label: "Made", ...sold }], may: "Only you say what it costs." });
  if (sold.v) for (const b of buyers) tie("make", b, "has", "have it now", sold);

  for (const s of f.said.filter((x) => x.is === "limit" || x.is === "needs")) {
    const id = `${s.is}:${s.id.replace(`${s.is}-`, "")}`;
    const most = s.value === null ? null : s.per === "week" ? (s.value * SPAN) / 7 : s.value;
    const full = most && sold.v !== null ? sold.v / most : null;
    add({
      id, kind: s.is === "limit" ? "limit" : "needs", name: s.name,
      says: s.is === "limit" ? `${s.value === null ? "A limit" : `At most ${count(s.value)} a ${s.per}`}${full === null ? "." : `. ${Math.round(full * 100)} in 100 of it is used.`}` : "It stops without this.",
      nums: most === null ? [] : [{ id: "most", label: `Most in ${SPAN} days`, v: Math.round(most), unit: "sales", is: "assumed", from: whose(s.by) }],
      may: "Only you say what this is.",
    });
    tie(id, "make", s.is === "limit" ? "limits" : "needs", s.is === "limit" ? "is the most it can do" : "can't be made without it", most === null ? unknown("sales", "Say how much") : { v: Math.round(most), unit: "sales", is: "assumed", from: whose(s.by) });
  }

  const moving = ties.filter((t) => t.is !== "shapes" && t.is !== "limits" && t.is !== "needs");
  // Everyone who buys has it, so a round only counts when someone in it goes on to do something.
  const friends = loops.filter((l) => l.spreads && l.is !== "drawing");
  const rounds: Round[] = roundsIn(parts.map((p) => p.id), moving.filter((t) => t.is !== "has")).map((set) => {
    const by = friends.find((l) => set.includes(loopId(l.id)));
    const sent = by ? by.went.filter((w) => within(w.replied, from, f.today)).length : 0;
    return { parts: set, says: by ? (sent ? `${people(sent)} who bought answered when asked for a friend, and a friend starts again from the top.` : "Buyers are asked for a friend, and nobody has sent one yet.") : "What comes out of this goes back into it." };
  });

  // Each step on the way is on one part, and so is what's been tried there.
  const path = pathOf(f.path);
  for (const s of path.steps) parts.find((p) => p.id === partOfStep(s, parts))?.steps.push(s.id);
  for (const t of path.tests) parts.find((p) => p.steps.includes(t.step))?.tests.push(t.at);

  const nums = [...parts.filter((p) => p.kind !== "money").flatMap((p) => p.nums), ...money.lines.map((l) => l.num)];
  const stands = Object.fromEntries(STANDS.map((s) => [s, nums.filter((n) => n.is === s).length])) as Record<Stands, number>;
  return {
    space: f.space, name: f.name, day: f.today, past: false, unit: u, parts, ties, rounds, money, tries: f.tries, rules: f.rules, path, aDay: f.aDay, stands,
    races: loops.flatMap((l) => l.races.map((r) => ({ ...r, part: loopId(l.id) }))),
    holds: holdsOf(f, parts, money, loops, sellers, path),
  };
};

// What's still being tried on a step: one somebody said to keep is part of how it is now.
export const openTests = (m: Pick<Model, "path">): Path["tests"] => m.path.tests.filter((t) => !t.ended);

const partOfStep = (s: Pick<StepData, "role">, parts: Part[]): string => {
  const has = (id: string | undefined) => id !== undefined && parts.some((p) => p.id === id);
  const google = wayId("Google search");
  switch (s.role) {
    case "shown":
    case "visit":
      return has(google) ? google : "offer";
    case "pay":
      return "money";
    case "stay":
      return "make";
    case "found":
    case "told":
    case "answered":
      return parts.find((p) => p.kind === "who")?.id ?? "offer";
    case "try":
    case "join":
    case "ask":
    case "list":
      return "offer";
  }
};

// The one thing that holds it back, and what says so. A break comes first, then what would stop any more
// sales from counting, then what's running, then where the count on the way through stops.
const holdsOf = (f: BusinessFacts, parts: Part[], money: Economics, loops: LoopFact[], sellers: LoopFact[], path: Path): Holds => {
  const notes = path.notes;
  const stuck = stuckOn(path.steps, path.aim, path.back, { betSays: f.path.betSays, notes, changes: f.path.changes, from: f.path.from });
  const counted = path.steps.some((s) => s.route === "main" && s.number);
  const onStep = (role: StepData["role"]) => (path.steps.find((s) => s.role === role && s.route === "main") ?? path.steps.find((s) => s.id === stuck.step))?.id ?? stuck.step;
  const fromPath: Holds = { ...stuck, part: parts.find((p) => p.steps.includes(stuck.step))?.id ?? "offer" };
  const held = (is: HeldBy, part: string, says: string, why: string[], step = stuck.step): Holds => ({ is, part, step, says, why, wouldTell: null, also: [...(counted ? [{ step: stuck.step, says: stuck.says }] : []), ...stuck.also].slice(0, 3) });
  const on = loops.filter((l) => l.is === "on");
  if (stuck.is === "broke") return fromPath;
  if (!loops.length) return counted || path.aim ? fromPath : f.built ? held("empty", f.built.part, f.built.says, [`${f.built.next}.`]) : held("empty", "offer", "Nothing is drawn yet, so nobody is being brought in.", []);
  const limit = parts.find((p) => p.kind === "limit" && ((most) => most !== null && most !== undefined && (money.sold.v ?? 0) >= most * 0.9)(p.nums[0]?.v));
  if (limit) return held("full", limit.id, `${limit.name} is nearly full, so more buyers wouldn't mean more sales.`, [limit.says], onStep("pay"));
  if (!on.length) return held("off", loopId(loops[0]?.id ?? ""), "Nothing is on.", [`${count(loops.length)} ${loops.length === 1 ? "drawing is" : "drawings are"} here and none of them runs.`]);
  const waits = on.map((l) => ({ l, n: l.went.filter((w) => w.live && w.waits).length, live: l.went.filter((w) => w.live).length })).sort((a, b) => b.n - a.n)[0];
  if (waits && waits.n >= 5 && waits.n * 2 >= waits.live) return held("you", loopId(waits.l.id), `${people(waits.n)} in “${waits.l.name}” wait for you.`, [`${count(waits.live)} are on the way, and half of them or more can't go on without you.`]);
  // Of the loops enough people have been through, the one that lost most.
  const worstOf = on.map((l) => ({ l, ...settled(l) })).filter((x) => x.of >= FEW && x.won < x.of).sort((a, b) => b.of - b.won - (a.of - a.won))[0];
  if (worstOf) return held("lost", loopId(worstOf.l.id), `${count(worstOf.of - worstOf.won)} of ${count(worstOf.of)} are lost in “${worstOf.l.name}”.`, [worstOf.l.lost ? `${worstOf.l.lost}.` : `That's more than anywhere else here.`], onStep(worstOf.l.sells ? "pay" : "ask"));
  if (!sellers.length) return held("unsold", "money", "Nothing here asks anyone to pay.", [], onStep("pay"));
  return counted ? fromPath : held("unknown", loopId(on[0]?.id ?? ""), "Too few people have been through to say what holds it back.", [`It takes about ${FEW} through one drawing.`]);
};

// ---- seen from far enough to take in

// However much goes on, a few parts stand for it. Loops that start each other fold into the system they
// make, and past that what matters least is one part with the rest in it. `open` are ones already opened.
export const MOST = { loop: 6, way: 4, who: 3, limit: 2, needs: 2 } as const;
const REST = { loop: "more running", way: "more ways in", who: "more kinds of buyer", limit: "more limits", needs: "more it needs" } as const;
const weigh = (p: Part): number => {
  const n = (id: string) => p.nums.find((x) => x.id === id)?.v ?? 0;
  return n("made") * 10 + n("in") + n("came") + n("waits") * 5 + (p.state === "on" ? 1 : 0);
};
const sumOf = (ps: Part[]): Part["nums"] => {
  const by = new Map<string, Part["nums"][number]>();
  for (const x of ps.flatMap((p) => p.nums)) {
    // A share of shares means nothing.
    if (x.unit === "%") continue;
    const had = by.get(x.id);
    by.set(x.id, had ? { ...had, v: had.v === null && x.v === null ? null : cents((had.v ?? 0) + (x.v ?? 0)), is: worst(had.is, x.is) } : { ...x });
  }
  return [...by.values()];
};
export const folded = (m: Model, open: ReadonlySet<string> = new Set()): { parts: Part[]; ties: Tie[]; into: Map<string, string> } => {
  const into = new Map<string, string>();
  let parts = m.parts;
  const fold = (ps: Part[], id: string, name: string, says: string): void => {
    if (ps.length < 2 || open.has(id)) return;
    for (const p of ps) into.set(p.id, id);
    const first = ps[0] as Part;
    const at = parts.indexOf(first);
    const one: Part = { ...first, id, name, says, at: null, nums: sumOf(ps), of: ps.flatMap((p) => (p.of.length ? p.of : [p.id])), steps: ps.flatMap((p) => p.steps), tests: ps.flatMap((p) => p.tests), uses: onceEach(ps.flatMap((p) => p.uses)), state: ps.some((p) => p.state === "on") ? "on" : first.state, may: "Open it to see what each may do." };
    parts = [...parts.slice(0, at), one, ...parts.slice(at)].filter((p) => !ps.includes(p));
  };
  const of = (kind: PartKind) => parts.filter((p) => p.kind === kind);
  if (of("loop").length > MOST.loop) {
    const groups = new Map<string, Part[]>();
    for (const p of of("loop")) groups.set(p.group ?? p.id, [...(groups.get(p.group ?? p.id) ?? []), p]);
    for (const [g, ps] of groups) {
      const lead = [...ps].sort((a, b) => weigh(b) - weigh(a))[0] as Part;
      fold(ps, `system:${g}`, lead.name, `And ${ps.length - 1} ${ps.length === 2 ? "other" : "others"} that start each other.`);
    }
  }
  for (const kind of ["loop", "way", "who", "limit", "needs"] as const) {
    const all = of(kind);
    if (all.length <= MOST[kind]) continue;
    const rest = [...all].sort((a, b) => weigh(b) - weigh(a)).slice(MOST[kind] - 1);
    fold(rest, `rest:${kind}`, `${count(rest.flatMap((p) => (p.of.length ? p.of : [p.id])).length)} ${REST[kind]}`, "The ones with least going through them.");
  }
  // One folded into another that was itself folded.
  const final = (id: string): string => ((to) => (to === undefined ? id : final(to)))(into.get(id));
  const by = new Map<string, Tie>();
  for (const t of m.ties) {
    const [a, b] = [final(t.a), final(t.b)];
    if (a === b) continue;
    const key = `${a} ${b} ${t.is}`;
    const had = by.get(key);
    by.set(key, had ? { ...had, n: { ...had.n, v: t.is === "shapes" ? had.n.v : had.n.v === null && t.n.v === null ? null : cents((had.n.v ?? 0) + (t.n.v ?? 0)), is: worst(had.n.is, t.n.is) } } : { ...t, a, b });
  }
  return { parts, ties: [...by.values()], into: new Map([...into.keys()].map((k) => [k, final(k)])) };
};

// ---- what moved between two days

export interface Moved {
  part: string;
  says: string;
  was: number;
  now: number;
  // The money it made or lost, when it can be worked out.
  worth: number;
}
// What came in is people, times the share who pay, times what they paid. Which of those moved says where to
// look. It's what happened, never why.
export const movedBetween = (was: Model, now: Model): { says: string; moved: Moved[]; was: number; now: number } => {
  const read = (m: Model) => {
    const came = m.parts.filter((p) => p.kind === "way" && p.nums.some((n) => n.id === "made")).reduce((n, p) => n + (p.nums.find((x) => x.id === "came")?.v ?? 0), 0);
    const sold = m.money.sold.v ?? 0;
    const inn = m.money.lines[0]?.num.v ?? 0;
    return { came, sold, inn, share: came ? sold / came : 0, each: sold ? inn / sold : 0 };
  };
  const [a, b] = [read(was), read(now)];
  const u = now.unit;
  const moved: Moved[] = [];
  const way = now.parts.filter((p) => p.kind === "way").map((p) => ({ p, d: (p.nums.find((x) => x.id === "came")?.v ?? 0) - (was.parts.find((x) => x.id === p.id)?.nums.find((x) => x.id === "came")?.v ?? 0) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  if (a.came !== b.came) moved.push({ part: way?.p.id ?? "offer", was: a.came, now: b.came, worth: cents((b.came - a.came) * a.share * a.each), says: `${people(b.came)} came, against ${count(a.came)}${way && way.d ? `. Most of that is “${way.p.name}”` : ""}.` });
  if (a.came && b.came && Math.abs(b.share - a.share) >= 0.01) moved.push({ part: now.parts.find((p) => p.kind === "loop" && p.nums.some((n) => n.id === "made"))?.id ?? "price", was: a.share, now: b.share, worth: cents(b.came * (b.share - a.share) * a.each), says: `${Math.round(b.share * 100)} sales for every 100 who came, against ${Math.round(a.share * 100)}${Math.min(a.came, b.came) < FEW ? ". Too few to lean on" : ""}.` });
  if (a.sold && b.sold && Math.abs(b.each - a.each) >= 0.5) moved.push({ part: "price", was: cents(a.each), now: cents(b.each), worth: cents(b.sold * (b.each - a.each)), says: `${cash(b.each, u)} a sale, against ${cash(a.each, u)}.` });
  moved.sort((x, y) => Math.abs(y.worth) - Math.abs(x.worth));
  const d = b.inn - a.inn;
  return { was: a.inn, now: b.inn, moved, says: !a.inn && !b.inn ? "No money has come in on either side of that day." : Math.abs(d) < 0.5 ? "As much came in as before." : `${cash(b.inn, u)} came in over ${SPAN} days, against ${cash(a.inn, u)} in the ${SPAN} before.` };
};

// ---- the same, in lines for whoever reads words

const num = (n: Num): string => (n.v === null ? `not known (${n.from})` : `${n.unit === "%" ? `${n.v} in 100` : n.unit === "people" || n.unit === "sales" ? count(n.v) : cash(n.v, n.unit)}${n.is === "counted" ? "" : ` (${n.is})`}`);
export const modelWords = (m: Model): string[] => {
  const name = (id: string) => m.parts.find((p) => p.id === id)?.name ?? id;
  return [
    `Holding it back: ${m.holds.says} ${m.holds.why.join(" ")}`.trim(),
    ...(m.holds.wouldTell ? [`What would tell: ${m.holds.wouldTell}`] : []),
    ...m.holds.also.map((a) => `Also: ${a.says}`),
    ...m.money.lines.map((l) => `${l.label}, ${m.money.span} days: ${num(l.num)}${l.says ? `. ${l.says}` : ""}`),
    ...m.parts.filter((p) => p.kind !== "money").map((p) => `${p.id} “${p.name}”: ${p.says}${p.nums.length ? ` ${p.nums.map((n) => `${n.label} ${num(n)}`).join(", ")}.` : ""} ${p.may}`),
    ...m.parts.flatMap((p) => p.uses.map((u) => `${p.id} leans on ${u.name}: ${u.does.toLowerCase()} (${u.from}).${u.read ? "" : " Nothing was read from it."}`)),
    ...m.ties.map((t) => `${name(t.a)} -> ${name(t.b)}: ${t.says}, ${num(t.n)}`),
    ...m.rounds.map((r) => `Goes round: ${r.parts.map(name).join(", ")}. ${r.says}`),
    ...m.tries.map((t) => `Beside it, “${t.name}” (${t.life}): ${t.changes.map((c) => `${c.part} ${c.was ? `“${c.was}” becomes ` : ""}“${c.now}”`).join(", ") || t.says.replace(/[.\s]+$/, "")}. ${t.got || "Nothing yet"}.`),
    ...m.races.map((r) => `Two ways in “${name(r.part)}”: ${r.ways.map((w) => `${w.name} ${w.won} of ${w.n}`).join(", ")}. ${r.says}.`),
    ...m.rules.map((r) => `${r.never ? "Never" : "Without asking"}: ${r.says}`),
    ...pathWords(m.path),
  ];
};
