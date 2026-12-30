// Ideas as ground: which stands up best, and where each one lies on the sheet. Pure, and worked out each
// time from what the things say about themselves, so nothing here is ever kept or put on record.
//
// The rule for the strongest, whole:
//  1. One with more pages against it than for it, or whose own guesses lose money, can't be it.
//  2. Of the rest, one with more pages for it than against it comes before one without.
//  3. Then the one that leaves the most money in the first month, if its guesses hold.
//  4. Then the one more pages speak for.
// When none passes the first, the best of them is only the closest. When nothing tells two apart, none is.

// By their paths, so the tests can read this too.
import { workOut, type Sums } from "../../../src/core/ideas.ts";
import type { Address, Thing } from "../../../src/protocol/types.ts";

export interface Plot {
  at: Address;
  thing: Thing;
  // Its number on the sheet: its place by the rule above.
  n: number;
  pages: { for: number; against: number };
  sums: Sums | null;
  // Left in the first month if its guesses hold; null when nobody has made any.
  left: number | null;
  // How many times over its buyers cover the cost: 2 means half as many could buy and it still would.
  slack: number;
  // How it stands as kept, while a guess is being tried.
  was?: Plot;
}
export type Typed = Partial<Record<keyof Sums, string>>;
export type Tries = Record<Address, Typed>;

const num = (t: Thing, id: string): number | null => ((v) => (typeof v === "number" ? v : null))(t.values?.find((v) => v.id === id)?.value);
export const readNumber = (s: string): number | null => ((n) => (s.trim() && Number.isFinite(n) && n >= 0 ? n : null))(Number(s.replace(/[$,%\s]/g, "")));
const PARTS = ["people", "buy", "price", "cost"] as const;
export const sumsOf = (t: Thing, typed: Typed = {}): Sums | null => {
  const n = PARTS.map((k) => (typed[k] === undefined ? num(t, `sum-${k}`) : readNumber(typed[k])));
  const [people, buy, price, cost] = n;
  return people == null || buy == null || price == null || cost == null || buy > 100 ? null : { people, buy, price, cost };
};
// Anything that says how many pages are for and against it can be put on the ground.
export const placeable = (things: Thing[]): boolean => things.some((t) => num(t, "for") !== null && num(t, "against") !== null);
const isAway = (t: Thing) => t.state?.id === "away";

export const stands = (p: Pick<Plot, "pages" | "left">): boolean => p.pages.against <= p.pages.for && (p.left ?? 0) >= 0;
const net = (p: Pick<Plot, "pages">) => p.pages.for - p.pages.against;
const compare = (a: Omit<Plot, "n">, b: Omit<Plot, "n">): number =>
  Number(stands(b)) - Number(stands(a)) || Number(net(b) > 0) - Number(net(a) > 0) || (b.left ?? 0) - (a.left ?? 0) || net(b) - net(a);

export const plotsOf = (things: Thing[]): Plot[] =>
  things
    .filter((t) => !isAway(t) && num(t, "for") !== null)
    .map((t) => {
      const sums = sumsOf(t);
      const w = sums && workOut(sums);
      return { at: t.at, thing: t, pages: { for: num(t, "for") ?? 0, against: num(t, "against") ?? 0 }, sums, left: w ? w.left : null, slack: slackOf(sums) };
    })
    .sort(compare)
    .map((p, i) => ({ ...p, n: i + 1 }));
const slackOf = (s: Sums | null): number => ((even) => (!s || even === null || even === undefined ? 0 : even === 0 ? 100 : s.buy / even))(s && workOut(s).even);
// The same plot with a guess moved: it rises or sinks, and keeps its number and its place across.
export const tried = (p: Plot, typed: Typed | undefined): Plot => {
  const sums = typed && Object.keys(typed).length ? sumsOf(p.thing, typed) : null;
  return sums ? { ...p, sums, left: workOut(sums).left, slack: slackOf(sums), was: p } : p;
};

export interface Lead {
  plot: Plot;
  label: string;
  why: string;
}
export const leadOf = (ps: Plot[]): Lead | null => {
  const [a, b] = ps;
  if (!a) return null;
  const alone = !b;
  if (!alone && compare(a, b) === 0) return null;
  if (!stands(a)) return { plot: a, label: alone ? "The only idea so far" : "Closest so far", why: a.pages.against > a.pages.for ? "More pages against it than for it." : "It loses money on its own guesses." };
  if (net(a) > 0) return { plot: a, label: alone ? "The only idea so far" : "Strongest so far", why: a.left === null ? "More pages for it than against it." : "Pages back it, and it leaves the most." };
  if (a.left === null) return alone ? { plot: a, label: "The only idea so far", why: "" } : null;
  return { plot: a, label: alone ? "The only idea so far" : "Strongest on paper", why: a.pages.for ? "It would leave the most. The pages are split." : "It would leave the most. Nobody has checked it." };
};
export const RULE = "Strongest means: it doesn't lose money and no more pages speak against it than for it. Ones that pages back come first, then whichever leaves the most in month one. The money is guesses, never a forecast. Within a strip, one further right could be more wrong and still cover its cost.";

export const pagesWords = ({ pages: p }: Pick<Plot, "pages">): string => (p.for || p.against ? [p.for ? `${p.for} for` : "", p.against ? `${p.against} against` : ""].filter(Boolean).join(", ") : "Not checked");

// What was asked for, when the words themselves say how much a month: "$500 a month", "$2k/month".
export const targetIn = (says: string): number | null => {
  const m = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?\s?(?:a|per|each|every|\/)\s?month/i.exec(says);
  const n = m?.[1] ? Number(m[1].replaceAll(",", "")) * (m[2] ? 1000 : 1) : 0;
  return n > 0 ? n : null;
};

// ---- where each lies

export type Side = "against" | "open" | "for";
export const SIDES: Side[] = ["against", "open", "for"];
const sideOf = (p: Plot): Side => (net(p) > 0 ? "for" : net(p) < 0 ? "against" : "open");
export interface Placed extends Plot {
  x: number;
  y: number;
  r: number;
  // How far apart the lines round it are.
  gap: number;
}
export interface Sheet {
  placed: Placed[];
  strips: { side: Side; x: number; w: number; n: number }[];
  ticks: { value: number; y: number }[];
  // The shore, where it breaks even; null when nobody has worked any money out.
  shore: number | null;
  // Where the ones nobody has worked the money out for begin.
  shelf: number | null;
  target: number | null;
  scale: (left: number) => number;
}

const nice = (rough: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= rough) ?? 10 * p;
};
const LINE = 18;
const root = (n: number) => Math.sign(n) * Math.sqrt(Math.abs(n));

export function layOut(ps: Plot[], w: number, h: number, target: number | null, { big, gap }: { big: number; gap: number }): Sheet {
  const summed = ps.filter((p) => p.left !== null);
  // By what's kept: a guess being tried moves its own plot, and the scale only once it would leave the sheet.
  const kept = summed.map((p) => p.was?.left ?? p.left ?? 0);
  const trying = summed.flatMap((p) => (p.was ? [p.left ?? 0] : []));
  const past = Math.max(...kept, 0) - Math.min(...kept, 0) || 1;
  const lefts = [...kept, ...trying.filter((v) => v > Math.max(...kept, 0) + past * 0.1 || v < Math.min(...kept, 0) - past * 0.1)];
  const some = summed.length > 0;
  // Across: against, not settled, for. Ground with something on it gets the room.
  const n = (s: Side) => ps.filter((p) => sideOf(p) === s).length;
  const weights = SIDES.map((s) => (n(s) ? 1.4 + n(s) : 0.9));
  const all = weights.reduce((a, b) => a + b, 0);
  let x = 0;
  const strips = SIDES.map((side, i) => {
    const s = { side, x, w: ((weights[i] ?? 1) / all) * w, n: n(side) };
    x += s.w;
    return s;
  });
  const shelfH = !some ? h : summed.length < ps.length ? Math.min(92, h * 0.2) : 0;
  const top = 0;
  const bottom = h - shelfH;
  // Up: the money, one straight scale; by its root only when one idea dwarfs the rest.
  const reach = target !== null && target <= 12 * Math.max(...lefts, 1) ? target : null;
  const most = Math.max(...lefts, reach ?? 0, 1);
  const least = Math.min(...lefts, 0);
  const spread = [...lefts].map(Math.abs).sort((a, b) => b - a);
  const bent = (spread[0] ?? 0) > 12 * Math.max(spread[Math.floor(spread.length / 2)] ?? 1, 1);
  const f = bent ? root : (v: number) => v;
  const hi = f(most);
  const lo = f(least);
  const span = hi - lo;
  // Room above the highest, and always some water below the shore.
  const people = Math.max(...summed.map((p) => p.sums?.people ?? 0), 1);
  const sized = (p: Plot, slot: number): { r: number; gap: number } => {
    // Every line fits beside its neighbour; past a crowd they close up.
    const g = Math.max(2.6, Math.min(gap, (slot * 0.5 - 12) / Math.max(1, lines(p))));
    // In a crowd on a small screen, too small for a number.
    const least = slot < 18 ? 7 : 12;
    return { r: Math.max(least, Math.max(least, Math.min(big, slot * 0.6)) * Math.sqrt((p.sums?.people ?? 0) / people)), gap: g };
  };
  const high = summed.filter((p) => (p.left ?? 0) >= most * 0.8).map((p) => reachOf({ ...p, ...sized(p, w / ps.length) }));
  const y0 = Math.min((bottom - top) * 0.4, Math.max((bottom - top) * 0.14, ...high.map((d) => d + 6)));
  const low = summed.filter((p) => (p.left ?? 0) === least).map((p) => reachOf({ ...p, ...sized(p, w / ps.length) }));
  const y1 = bottom - Math.min((bottom - top) * 0.3, Math.max((bottom - top) * (least < 0 ? 0.12 : 0.15), ...low.map((d) => d + 4)));
  const scale = (v: number) => y1 - ((f(v) - lo) / span) * (y1 - y0);
  const ticks: Sheet["ticks"] = [];
  if (some) {
    const step = nice((most - least) / Math.max(2, Math.min(6, (bottom - top) / 80)));
    const marks = bent ? [0, ...[1, 0.5, 0.2, 0.05].map((k) => nice(most * k * 0.8))] : Array.from({ length: 24 }, (_, i) => (i - 8) * step);
    for (const v of new Set(marks)) {
      const y = scale(v);
      if (y > top + 14 && y < bottom - 8 && ticks.every((t) => Math.abs(t.y - y) > 22)) ticks.push({ value: v, y });
    }
  }
  const placed: Placed[] = [];
  for (const s of strips) {
    for (const on of [true, false]) {
      const here = ps.filter((p) => sideOf(p) === s.side && (p.left !== null) === on).sort((a, b) => (a.was ?? a).slack - (b.was ?? b).slack || b.n - a.n);
      const slot = s.w / Math.max(1, here.length);
      here.forEach((p, i) => {
        const z = sized(p, slot);
        const d = reachOf({ ...p, ...z });
        placed.push({ ...p, ...z, x: Math.max(d + 3, Math.min(w - d - 3, s.x + slot * (i + 0.5))), y: on ? scale(p.left ?? 0) : some ? bottom + shelfH / 2 + 8 : h * (0.3 + 0.4 * ((i * 0.618) % 1)) });
      });
    }
  }
  return { placed: placed.sort((a, b) => a.n - b.n), strips, ticks: ticks.sort((a, b) => a.y - b.y), shore: some ? scale(0) : null, shelf: shelfH && some ? bottom : null, target: some ? reach : null, scale };
}

// Where words that belong to a line can go without covering a plot; null when nowhere's clear.
export const clearOf = (placed: Placed[], w: number, y: number, long: number, from: "left" | "right"): number | null => {
  const each = Array.from({ length: 12 }, (_, i) => 8 + (i * (w - long - 16)) / 11);
  return (from === "left" ? each : each.reverse()).find((x) => placed.every((p) => x > p.x + reachOf(p) || x + long < p.x - reachOf(p) || y > p.y + reachOf(p) || y + LINE < p.y - reachOf(p))) ?? null;
};

// ---- names beside plots, where there's room

export interface Tag {
  x: number;
  y: number;
  w: number;
  side: "right" | "left";
}
export const tagsOf = (placed: Placed[], w: number, h: number, first: Address | null, only: number, notes: { x: number; y: number; w: number }[]): Map<Address, Tag> => {
  const out = new Map<Address, Tag>();
  const taken = [...placed.map((p) => ({ x0: p.x - reachOf(p), x1: p.x + reachOf(p), y0: p.y - reachOf(p), y1: p.y + reachOf(p), of: p.at })), ...notes.map((n) => ({ x0: n.x, x1: n.x + n.w, y0: n.y, y1: n.y + LINE, of: "" }))];
  const order = [...placed].sort((a, b) => Number(b.at === first) - Number(a.at === first) || a.n - b.n).slice(0, only);
  for (const p of order) {
    const long = Math.min(176, p.thing.name.length * 7.2 + 6);
    const tall = LINE * (1 + Math.min(3, Math.ceil((p.thing.name.length * 7.4) / 168)));
    const d = reachOf(p) + 3;
    // The one in hand has its sight line through its middle: its name sits on it.
    const mid = p.at === first ? p.y - tall - 3 : p.y - tall / 2;
    const spots: { x: number; y: number; side: Tag["side"] }[] = [
      { x: p.x + d, y: mid, side: "right" },
      { x: p.x - d - long, y: mid, side: "left" },
      { x: p.x - 14, y: p.y + d - 4, side: "right" },
      { x: p.x - 14, y: p.y - d - tall + 4, side: "right" },
      { x: p.x + 14 - long, y: p.y + d - 4, side: "left" },
      { x: p.x + 14 - long, y: p.y - d - tall + 4, side: "left" },
    ];
    const fit = spots.find((s) => s.x > 6 && s.x + long < w - 6 && s.y > 26 && s.y + tall < h - 4 && taken.every((t) => t.of === p.at || s.x > t.x1 || s.x + long < t.x0 || s.y > t.y1 || s.y + tall < t.y0));
    if (!fit) continue;
    out.set(p.at, { ...fit, w: long });
    taken.push({ x0: fit.x - 4, x1: fit.x + long + 4, y0: fit.y - 2, y1: fit.y + tall + 2, of: "" });
  }
  return out;
};

// ---- the shape of a plot: its own, the same wherever it's drawn

const seed = (s: string): (() => number) => {
  let a = 2166136261;
  for (const c of s) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = Math.imul(a ^ (a >>> 15), 2246822507) + 0x9e3779b9;
    return ((a ^ (a >>> 13)) >>> 0) / 4294967296;
  };
};
export interface Outline {
  corners: [number, number][];
  // How far out line `j` is in a direction: straight sides near the plot, easier curves further out.
  at: (turn: number, out: number) => number;
  // Which way it's steep.
  steep: number;
}
export const outlineOf = (at: Address): Outline => {
  const next = seed(at);
  // Four corners or five, longer one way than the other, lying as it lies: how land gets divided.
  const n = 4 + Math.floor(next() * 2);
  const lie = (next() - 0.5) * 1.1;
  const [c, d] = [Math.cos(lie), Math.sin(lie)];
  const corners = Array.from({ length: n }, (_, i): [number, number] => {
    const a = ((i + 0.5 + (next() - 0.5) * 0.36) / n) * Math.PI * 2;
    const r = 1.06 + next() * 0.22;
    const [x, y] = [Math.cos(a) * r * 1.16, Math.sin(a) * r * 0.88];
    return [x * c - y * d, x * d + y * c];
  });
  const steep = next() * Math.PI * 2;
  const edge = (t: number): number => {
    const [dx, dy] = [Math.cos(t), Math.sin(t)];
    for (let i = 0; i < n; i++) {
      const [[ax, ay], [bx, by]] = [corners[i] ?? [1, 0], corners[(i + 1) % n] ?? [1, 0]];
      const [ex, ey] = [bx - ax, by - ay];
      const d = dx * ey - dy * ex;
      if (Math.abs(d) < 1e-9) continue;
      const k = (ax * ey - ay * ex) / d;
      const u = (ax * dy - ay * dx) / d;
      if (k > 0 && u >= -1e-6 && u <= 1 + 1e-6) return k;
    }
    return 1;
  };
  const soft = (t: number, by: number) => [-2, -1, 0, 1, 2].reduce((a, i) => a + edge(t + (i * by) / 2), 0) / 5;
  return { corners, at: (t, out) => soft(t, 0.25 + 0.12 * out), steep };
};
// The nth line round a plot of size r: closer on its steep side, like ground.
const around = (o: Outline, r: number, gap: number, j: number, t: number): number => o.at(t, j) * r + j * gap * (1 + 0.42 * Math.sin(t + o.steep) + 0.16 * Math.sin(2 * t + o.steep * 3) + 0.08 * Math.sin(3 * t - o.steep));
const STEPS = 64;
const points = (o: Outline, r: number, gap: number, j: number): [number, number][] => Array.from({ length: STEPS }, (_, i) => { const t = (i / STEPS) * Math.PI * 2; const d = around(o, r, gap, j, t); return [Math.cos(t) * d, Math.sin(t) * d]; });
const f1 = (n: number) => n.toFixed(1);
export const ringOf = (o: Outline, r: number, gap: number, j: number): string => `M${points(o, r, gap, j).map(([x, y]) => `${f1(x)},${f1(y)}`).join("L")}Z`;
// A line with ticks pointing in: ground that falls away. One for each page against.
export const ticksOf = (o: Outline, r: number, gap: number, j: number): string => points(o, r, gap, j).filter((_, i) => i % Math.max(2, Math.round((STEPS * 10) / (2 * Math.PI * (r + j * gap)))) === 0).map(([x, y]) => { const d = Math.hypot(x, y); const k = (d - Math.min(4, gap * 0.6)) / d; return `M${f1(x)},${f1(y)}L${f1(x * k)},${f1(y * k)}`; }).join("");
export const MOST_LINES = 7;
const lines = (p: Pick<Plot, "pages">): number => Math.min(MOST_LINES, p.pages.for) + Math.min(MOST_LINES, p.pages.against);
export const reachOf = (p: Pick<Placed, "r" | "gap" | "pages">): number => p.r * 1.12 + lines(p) * p.gap * 1.25 + 2;
