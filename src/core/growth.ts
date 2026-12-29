// What a set of loops says when it's seen from above (docs/specs/growth-map.md): which one starts
// which, where each loses people, which of two ways is winning, and when it's too early to tell. All of
// it is worked out from counts, here, so the map, an agent and the terminal never disagree. Pure.

import { addDays } from "./dates.ts";
import { boxAt, goalCounts, outs, readFlow, ruleOf, writeFlow, type Box, type Flow, type Walker } from "./flow.ts";
import { sortOf, SORTS } from "./signals.ts";

// Under this many people, a share says more about luck than about the box.
export const FEW = 20;
// Both ways of a test need this many results between them before one can be called ahead.
export const WINS = 5;
// How sure before one is called the winner. Stricter than 95%, since the map is looked at every day and
// each look is another chance to be fooled.
export const SURE = 0.975;

// ---- one loop starts another

export interface Loop {
  at: string;
  space: string;
  flow: Flow;
}
export interface Feed {
  from: string;
  to: string;
  sort: string;
}
// A signal box that something leads to says that it happened, for other loops to start from.
export const announces = (f: Flow, b: Box): boolean => b.kind === "signal" && f.links.some((l) => !l.tie && l.b === b.id);
export const startsFrom = (f: Flow): Box[] => f.boxes.filter((b) => b.kind === "signal" && !announces(f, b));
export const feeds = (loops: Loop[]): Feed[] =>
  loops.flatMap((a) =>
    [...new Set(a.flow.boxes.filter((b) => announces(a.flow, b)).flatMap((b) => b.sort ?? []))].flatMap((sort) =>
      loops.filter((b) => b.at !== a.at && b.space === a.space && startsFrom(b.flow).some((x) => x.sort === sort)).map((b) => ({ from: a.at, to: b.at, sort })),
    ),
  );

// ---- where people are lost

export interface Count {
  // Got to this box, and how many of those have gone on to another one, are still at it, or ended there.
  been: number;
  on: number;
  here: number;
  ended: number;
}
export interface Leak {
  box: string;
  lost: number;
  of: number;
}
// Between what the share could be, give or take luck (Wilson, 95%).
export const between = (k: number, n: number): [number, number] => {
  if (!n) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const mid = p + (z * z) / (2 * n);
  const give = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  const all = 1 + (z * z) / n;
  return [Math.max(0, (mid - give) / all), Math.min(1, (mid + give) / all)];
};
// Boxes where a loop is meant to end, or that only turn people away on purpose, don't leak.
const leaks = (f: Flow, id: string): boolean => {
  const b = boxAt(f, id);
  return b !== undefined && outs(f, id).length > 0 && b.kind !== "goal" && b.kind !== "money" && b.kind !== "note";
};
// The box that loses the most people, once enough have been through it to say so. `early`: the most any
// box has had, when none has had enough.
export const leakOf = (f: Flow, counts: Record<string, Count>): { leak: Leak } | { early: number } | null => {
  const at = Object.entries(counts).filter(([id]) => leaks(f, id));
  // Whoever is still there hasn't been lost.
  const settled = at.map(([box, c]) => ({ box, lost: c.ended, of: c.on + c.ended }));
  const enough = settled.filter((x) => x.of >= FEW).sort((a, b) => b.lost - a.lost || between(b.lost, b.of)[0] - between(a.lost, a.of)[0]);
  const worst = enough[0];
  if (worst) return worst.lost ? { leak: worst } : null;
  const most = Math.max(0, ...settled.map((x) => x.of));
  return most ? { early: most } : null;
};

// ---- which of two ways is winning

export interface Way {
  to: string;
  n: number;
  won: number;
  // Still on the way and not won: they could yet.
  open?: number;
  // How many of the won are replies only an agent told of.
  told?: number;
}
const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
const lnGamma = (x: number): number => {
  const y = x - 1;
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(LANCZOS.reduce((s, c, i) => s + c / (y + i + 1), 0.9999999999998099));
};
const lnBeta = (a: number, b: number): number => lnGamma(a) + lnGamma(b) - lnGamma(a + b);
// The chance the second way really wins more often than the first, knowing nothing beforehand.
export const chanceBetter = (a: Way, b: Way): number => {
  const [wa, la, wb, lb] = [a.won + 1, a.n - a.won + 1, b.won + 1, b.n - b.won + 1];
  let p = 0;
  for (let i = 0; i < wb; i++) p += Math.exp(lnBeta(wa + i, la + lb) - Math.log(lb + i) - lnBeta(1 + i, lb) - lnBeta(wa, la));
  return Math.min(1, Math.max(0, p));
};
export type Race = { is: "early"; more: number } | { is: "close"; ahead: string; sure: number } | { is: "won"; winner: string; sure: number };
export const raceOf = (a: Way, b: Way): Race => {
  const short = Math.max(FEW - a.n, FEW - b.n, 0);
  if (short || a.won + b.won < WINS) return { is: "early", more: short };
  const p = chanceBetter(a, b);
  const [ahead, sure] = p >= 0.5 ? [b.to, p] : [a.to, 1 - p];
  // Not while the other way's waiting ones could still put it level: a slower way only looks worse.
  const [first, other] = ahead === a.to ? [a, b] : [b, a];
  const settled = first.won * other.n > (other.won + (other.open ?? 0)) * first.n;
  return sure >= SURE && settled ? { is: "won", winner: ahead, sure } : { is: "close", ahead, sure };
};

// ---- what a loop's people came to

// One thing that went through a loop. `money`, `paid` and `replied` count its own link and the links of
// every loop it went on to, so a result is counted by each loop its person came through.
export interface Gone {
  at: string;
  live: boolean;
  // Turned off under it: neither lost nor gone on.
  left: boolean;
  visits: Walker["visits"];
  took: string[];
  started: string;
  moved: string;
  paid: string | null;
  replied: string | null;
  // Every reply was an agent's word: `told` with the tool's own id for it, `loose` with nothing.
  word?: "told" | "loose" | undefined;
  money: { id?: number; day: string; value: number }[];
}
export type Won = "paid" | "got there" | "replied";
// A loop is for money when it has a money box, asks whether they paid or has a goal that counts it. Else
// its goal is what winning is, and with none, a reply. A payment that started it isn't something it won.
export const wonAs = (f: Flow): Won => {
  const goals = f.boxes.filter((b) => b.kind === "goal").map((b) => goalCounts(b.title));
  const asksPaid = f.links.some((l) => l.rule !== null && ((r) => (r.is === "same" && r.fact === "paid") || (r.is === "over" && r.fact === "amount"))(ruleOf(l.rule, boxAt(f, l.a)?.title)));
  if (asksPaid || goals.some((g) => g === "money" || g === "paying") || f.boxes.some((b) => b.kind === "money")) return "paid";
  return goals.includes("reached") ? "got there" : "replied";
};
const wonDay = (f: Flow, as: Won, g: Gone): string | null => {
  if (as === "paid") return g.paid;
  if (as === "replied") return g.replied;
  return f.boxes.some((b) => b.kind === "goal" && g.visits[b.id]) ? g.moved : null;
};

export interface Window {
  in: number;
  won: number;
  amount: number;
}
export interface Tally extends Window {
  as: Won;
  days: Record<7 | 30, Window>;
  counts: Record<string, Count>;
  took: Record<string, number>;
  races: { box: string; ways: [Way, Way]; race: Race }[];
}
const deadEnd = (f: Flow, id: string): boolean => boxAt(f, id)?.kind === "note" && !outs(f, id).length;

export const tallyOf = (f: Flow, gone: Gone[], today: string): Tally => {
  const as = wonAs(f);
  const counts: Record<string, Count> = {};
  const took: Record<string, number> = {};
  const window = (since: string): Window => ({
    in: gone.filter((g) => g.started >= since).length,
    won: gone.filter((g) => ((d) => d !== null && d >= since)(wonDay(f, as, g))).length,
    // By result, so one that counts for two of them is money once.
    amount: [...new Map(gone.flatMap((g) => g.money).map((x, i) => [x.id ?? -i - 1, x])).values()].reduce((n, x) => n + (x.day >= since ? x.value : 0), 0),
  });
  for (const g of gone) {
    for (const key of g.took) took[key] = (took[key] ?? 0) + 1;
    // Sent to a note that goes nowhere without having got what the loop is for: lost at the box that sent them.
    const turned = !g.live && !g.left && deadEnd(f, g.at) && wonDay(f, as, g) === null ? new Set(f.links.filter((l) => !l.tie && l.b === g.at && (g.took.length ? g.took.includes(`${l.a}>${l.b}`) : g.visits[l.a])).map((l) => l.a)) : null;
    for (const box of Object.keys(g.visits)) {
      const c = (counts[box] ??= { been: 0, on: 0, here: 0, ended: 0 });
      c.been += 1;
      if (box === g.at) {
        if (g.live) c.here += 1;
        else if (!g.left) c.ended += 1;
      } else if (turned?.has(box)) c.ended += 1;
      else c.on += 1;
    }
  }
  const races = f.boxes.flatMap((b) => {
    const [x, y] = outs(f, b.id);
    if (b.kind !== "split" || !x || !y || outs(f, b.id).length !== 2) return [];
    const way = (to: string): Way => {
      // Whoever a turn-off took never had the chance, so they're not a miss.
      const its = gone.filter((g) => g.took.includes(`${b.id}>${to}`) && (!g.left || wonDay(f, as, g) !== null));
      // A reply with nothing to look it up by still shows, and could yet be true, but it can't pick a winner.
      const loose = (g: Gone) => as === "replied" && g.word === "loose" && wonDay(f, as, g) !== null;
      const won = its.filter((g) => wonDay(f, as, g) !== null && !loose(g));
      const told = as === "replied" ? won.filter((g) => g.word === "told").length : 0;
      return { to, n: its.length, won: won.length, open: its.filter((g) => loose(g) || (g.live && wonDay(f, as, g) === null)).length, ...(told ? { told } : {}) };
    };
    const ways: [Way, Way] = [way(x.b), way(y.b)];
    return [{ box: b.id, ways, race: raceOf(...ways) }];
  });
  // The last 7 days are today and the six before it.
  return { as, ...window(""), days: { 7: window(addDays(today, -6)), 30: window(addDays(today, -29)) }, counts, took, races };
};

export const raceSays = (f: Flow, r: Race): string => {
  if (r.is === "early") return r.more ? `Too early: ${r.more} more each way` : "Too early: hardly any have won yet";
  const box = boxAt(f, r.is === "won" ? r.winner : r.ahead);
  // Two ways are often the same agent: what each does tells them apart.
  const name = `“${(box?.kind === "agent" ? box.job : box?.title) ?? ""}”`;
  return r.is === "won" ? `${name} wins` : `${name} is ahead, not sure yet`;
};
export const leakSays = (f: Flow, l: ReturnType<typeof leakOf>): string | null => {
  if (!l) return null;
  return "leak" in l ? `${l.leak.lost} of ${l.leak.of} stop at “${boxAt(f, l.leak.box)?.title ?? l.leak.box}”` : `Too early: ${l.early} of the ${FEW} it takes`;
};

// Whether a test is still the one that ran: the same two ways, each doing the same thing.
export const sameTest = (a: Flow, b: Flow, box: string): boolean => {
  const ways = (f: Flow) => JSON.stringify(outs(f, box).map((l) => boxAt(f, l.b)));
  return ways(a) === ways(b);
};

// The drawing with the losing way gone: what led to the test now leads to the winner, and whatever only
// the loser led to goes with it. Null when the box isn't a test with that way out of it.
export const takeWay = (text: string, box: string, winner: string): string | null => {
  let f: Flow;
  try {
    f = readFlow(text);
  } catch {
    return null;
  }
  const out = outs(f, box);
  if (boxAt(f, box)?.kind !== "split" || out.length !== 2 || !out.some((l) => l.b === winner)) return null;
  const links = f.links.filter((l) => l.a !== box).map((l) => (l.b === box ? { ...l, b: winner } : l));
  const into = new Set(f.links.filter((l) => !l.tie).map((l) => l.b));
  const keep = new Set(f.boxes.filter((b) => !into.has(b.id) && b.id !== box && !links.some((l) => l.tie && l.a === b.id)).map((b) => b.id));
  for (const id of keep) for (const l of links) if (l.a === id && !l.tie) keep.add(l.b);
  // An agent that looks after a box stays with it.
  for (const l of links) if (l.tie && keep.has(l.b)) keep.add(l.a);
  const next = writeFlow({ dir: f.dir, boxes: f.boxes.filter((b) => keep.has(b.id)), links: links.filter((l) => keep.has(l.a) && keep.has(l.b) && l.a !== l.b) });
  // Where boxes were put is kept in comment lines.
  return [next, ...text.split("\n").filter((l) => l.trim().startsWith("%%"))].join("\n");
};

// ---- the same loop, somewhere else

const last = (sort: string): string => sort.split("/").at(-1) ?? sort;
// The drawing as it would start here. A business names its own happenings, so one that starts on
// "bakery.com/sign-up" is started by this business's own "sign-up" when exactly one thing here is called
// that. `quiet` is what it starts on that nothing here has ever said.
export const startingHere = (text: string, known: ReadonlySet<string>): { text: string; quiet: string[] } => {
  const f = readFlow(text);
  let to = text;
  const quiet: string[] = [];
  for (const sort of new Set(startsFrom(f).flatMap((b) => b.sort ?? []))) {
    if (known.has(sort) || Object.hasOwn(SORTS, sort)) continue;
    const same = [...known].filter((k) => last(k) === last(sort));
    const now = same.length === 1 ? same[0] : Object.hasOwn(SORTS, last(sort)) ? last(sort) : undefined;
    if (now === undefined) quiet.push(sort);
    else to = to.replaceAll(` / ${sort}"`, ` / ${now}"`);
  }
  return { text: to, quiet };
};
export const quietSays = (quiet: string[]): string => `Nothing here has said ${quiet.map((q) => `“${sortOf(q).says}”`).join(" or ")} yet, so it won't start until something does.`;

// What starts it and which kinds of box lead to which, whatever they're called.
export const shapeOf = (f: Flow): string => {
  const kind = (id: string) => boxAt(f, id)?.kind ?? "";
  const starts = startsFrom(f).map((b) => sortOf(b.sort ?? "").says).sort();
  return `${starts.join(",")}|${f.links.filter((l) => !l.tie).map((l) => `${kind(l.a)}>${kind(l.b)}`).sort().join(",")}`;
};
// Enough of them, and enough won, to be worth offering to another business. None at all after that many is
// worth a warning.
export const worthOffering = (t: Window): boolean => t.in >= FEW && t.won >= WINS;
export const triedAndLost = (t: Window): boolean => t.in >= FEW && t.won === 0;

// ---- the one thing most worth fixing

// In the order they're worth fixing: money somebody is waiting on, a test with a winner, people being
// lost, a loop that has stopped, and something happening that nothing is on.
export const FIXES = ["money", "winner", "leak", "out", "unwatched"] as const;
export type FixKind = (typeof FIXES)[number];
export const firstFix = <T extends { fix: FixKind; weight: number }>(all: T[]): T | null =>
  [...all].sort((a, b) => FIXES.indexOf(a.fix) - FIXES.indexOf(b.fix) || b.weight - a.weight)[0] ?? null;
