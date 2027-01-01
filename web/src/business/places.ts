// Where each part of a business goes, for what somebody is trying to do. The model (src/core/operating.ts)
// knows nothing of this: the same parts stand in a ring when you look at all of it, along a bar when you
// ask about money, and beside what's being tried when you ask for that. Pure, so it can be tested.

import { openTests, type Model, type Part, type Tie } from "../../../src/core/operating.ts";
import type { View } from "../../../src/core/view.ts";

export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Line {
  tie: Tie;
  d: string;
  mid: { x: number; y: number };
  length: number;
}
export interface Arranged {
  // Parts, by id. One that isn't here isn't part of the answer.
  parts: Map<string, Slot>;
  // What only this way of looking has: "goal", "try:…", "lever:price".
  figs: Map<string, Slot>;
  lines: Line[];
  box: Slot;
}
export interface Shown {
  parts: Part[];
  ties: Tie[];
}
export const PHONE = 360;
export const MOST_TRIES = 8;

const mid = (s: Slot) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });
const at = (cx: number, cy: number, w: number, h: number): Slot => ({ x: cx - w / 2, y: cy - h / 2, w, h });
const GAP = 16;

// A line leaves the side that faces where it's going, and arrives the same way.
// `over`: something stands between them, so it goes round the top.
export const route = (a: Slot, b: Slot, arch = false): { d: string; mid: { x: number; y: number }; length: number } => {
  const [p, q] = [mid(a), mid(b)];
  const right = b.x >= a.x + a.w;
  const left = b.x + b.w <= a.x;
  const under = b.y >= a.y + a.h;
  const over = b.y + b.h <= a.y;
  const flat = Math.abs(q.x - p.x) >= Math.abs(q.y - p.y) * 0.8;
  const out = arch ? "t" : right && (flat || !(under || over)) ? "r" : left && (flat || !(under || over)) ? "l" : under ? "b" : "t";
  // Going round a corner it comes in from the side it's on.
  const into = arch ? "t" : out === "r" || out === "l" ? (out === "r" ? "l" : "r") : left ? "r" : right ? "l" : out === "b" ? "t" : "b";
  const on = (s: Slot, side: string) => (side === "r" ? { x: s.x + s.w, y: mid(s).y } : side === "l" ? { x: s.x, y: mid(s).y } : side === "b" ? { x: mid(s).x, y: s.y + s.h } : { x: mid(s).x, y: s.y });
  const way: Record<string, [number, number]> = { r: [1, 0], l: [-1, 0], b: [0, 1], t: [0, -1] };
  const s = on(a, out);
  // Round the top, it comes down where the number is rather than in the middle of a wide card.
  const e = arch ? { x: b.x + Math.min(48, b.w / 2), y: b.y } : on(b, into);
  const far = Math.hypot(e.x - s.x, e.y - s.y);
  const pull = arch ? 90 : Math.max(18, far * 0.45);
  const [o, i] = [way[out] as [number, number], way[into] as [number, number]];
  const c1 = { x: s.x + o[0] * pull, y: s.y + o[1] * pull };
  const c2 = { x: e.x + i[0] * pull, y: e.y + i[1] * pull };
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    d: `M${r(s.x)} ${r(s.y)}C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(e.x)} ${r(e.y)}`,
    mid: { x: (s.x + 3 * c1.x + 3 * c2.x + e.x) / 8, y: (s.y + 3 * c1.y + 3 * c2.y + e.y) / 8 },
    length: far * 1.15,
  };
};

// The order things happen in, as far as one passes to another. One that goes round counts once.
export const inOrder = (loops: Part[], ties: Tie[]): Part[] => {
  const ids = new Set(loops.map((l) => l.id));
  const before = (id: string) => ties.filter((t) => t.is === "passes" && t.b === id && ids.has(t.a)).map((t) => t.a);
  const deep = (id: string, seen: string[] = []): number => (seen.includes(id) ? 0 : Math.max(0, ...before(id).map((b) => 1 + deep(b, [...seen, id]))));
  return loops.map((l, i) => ({ l, i, n: deep(l.id) })).sort((a, b) => a.n - b.n || a.i - b.i).map((x) => x.l);
};

const LOOP = { w: 204, h: 104 };
const PILE = { w: 150, h: 128 };
const TRY = { w: 236, h: 150 };
// Lines worth drawing when nothing is picked. What a price shapes is on the thing it's for.
const QUIET = new Set(["finds", "has", "shapes"]);

interface Put {
  parts: Map<string, Slot>;
  figs: Map<string, Slot>;
}
const put = (): Put => ({ parts: new Map(), figs: new Map() });
const grid = (n: number, cols: number, x: number, y: number, s: { w: number; h: number }, gap = GAP): Slot[] => Array.from({ length: n }, (_, i) => ({ x: x + (i % cols) * (s.w + gap), y: y + Math.floor(i / cols) * (s.h + gap), ...s }));
// Side by side about a middle.
const row = (n: number, cx: number, y: number, s: { w: number; h: number }, gap = GAP): Slot[] => grid(n, Math.max(1, n), cx - (n * s.w + (n - 1) * gap) / 2, y, s, gap);

const whole = (m: Shown, phone: boolean): Put => {
  const o = put();
  const of = (k: Part["kind"]) => m.parts.filter((p) => p.kind === k);
  const sends = new Set(m.ties.filter((t) => t.is === "tells").map((t) => t.a));
  const loops = inOrder(of("loop"), m.ties);
  const on = loops.filter((l) => !sends.has(l.id));
  const back = loops.filter((l) => sends.has(l.id));
  const [who, ways, edges] = [of("who"), of("way"), [...of("limit"), ...of("needs")]];
  const set = (ps: Part[], ss: Slot[]) => ps.forEach((p, i) => ss[i] && o.parts.set(p.id, ss[i]));
  if (phone) {
    // Down the page: what's sold, who comes, what runs, the money, and what sends people back to the top.
    o.parts.set("offer", { x: 76, y: 0, w: 176, h: 168 });
    o.parts.set("price", { x: 208, y: 112, w: 116, h: 66 });
    let y = 200;
    set(who, grid(who.length, 1, 30, y, { w: 300, h: 44 }, 4));
    y += who.length * 48;
    const pw = Math.min(150, PHONE / Math.max(1, ways.length));
    set(ways, row(ways.length, PHONE / 2, y, { w: pw, h: PILE.h }, 0));
    y += (ways.length ? PILE.h : 0) + 44;
    const list = grid(on.length, 1, 40, y, { w: 280, h: LOOP.h }, 40);
    set(on, list);
    y += on.length * (LOOP.h + 40);
    o.parts.set("money", { x: 40, y, w: 280, h: 150 });
    y += 190;
    o.parts.set("make", { x: 40, y, w: 280, h: 84 });
    y += 84 + 28;
    set(edges, grid(edges.length, 1, 40, y, { w: 280, h: 72 }, 12));
    y += edges.length ? edges.length * 84 + 24 : 12;
    set(back, grid(back.length, 1, 40, y, { w: 280, h: LOOP.h }, 20));
    return o;
  }
  // With nothing running there's nothing to leave room for: closer, so it can be read.
  const rx = on.length || back.length ? Math.max(480, on.length * 134 + 130) : 270;
  o.parts.set("offer", at(0, 6, 190, 218));
  o.parts.set("price", { x: 46, y: 70, w: 128, h: 74 });
  const tall = who.length * 48 + ways.length * PILE.h;
  let y = 6 - tall / 2;
  for (const w of who) {
    o.parts.set(w.id, { x: -rx - 155, y, w: 230, h: 44 });
    y += 48;
  }
  set(ways, grid(ways.length, 1, -rx - 115, y, PILE, 0));
  // What runs bends over the thing it sells.
  on.forEach((l, i) => {
    const cx = (i - (on.length - 1) / 2) * 268;
    o.parts.set(l.id, at(cx, -224 + (on.length > 1 ? (cx / rx) ** 2 * 90 : 0), LOOP.w, LOOP.h));
  });
  back.forEach((l, i) => o.parts.set(l.id, at((i - (back.length - 1) / 2) * -268, 226, LOOP.w, LOOP.h)));
  const col = 166 + 20 + 84 + (edges.length ? 28 + edges.length * 84 : 0);
  let r = Math.max(-150, 6 - col / 2 - 10);
  o.parts.set("money", { x: rx - 70, y: r, w: 226, h: 166 });
  r += 186;
  o.parts.set("make", { x: rx - 70, y: r, w: 226, h: 84 });
  r += 84 + 28;
  set(edges, grid(edges.length, 1, rx - 70, r, { w: 226, h: 72 }, 12));
  return o;
};

const num = (p: Part | undefined, id: string): number => p?.nums.find((n) => n.id === id)?.v ?? 0;
const sellers = (m: Shown) => m.parts.filter((p) => p.kind === "loop" && p.nums.some((n) => n.id === "made")).sort((a, b) => num(b, "made") - num(a, "made"));

// How the money splits, as shares of the bar's width. Costs bigger than what came in make the bar the costs.
export const split = (m: Model): { id: "get" | "make" | "left"; w: number }[] => {
  const v = (id: string) => m.money.lines.find((l) => l.id === id)?.num.v ?? null;
  const [inn, get, make] = [v("in") ?? 0, v("get") ?? 0, v("make")];
  const left = make === null ? null : Math.max(0, inn - get - make);
  const known = [get, make ?? 0, left ?? (inn - get) / 2];
  if (make === null) known[1] = (inn - get) / 2;
  const sum = known.reduce((n, x) => n + Math.max(0, x), 0);
  // Each keeps room for its words.
  const least = 0.2;
  const raw = known.map((x) => (sum > 0 ? Math.max(0, x) / sum : 1 / 3));
  const short = raw.filter((x) => x < least).length;
  const over = raw.filter((x) => x >= least).reduce((n, x) => n + x, 0) || 1;
  const w = raw.map((x) => (x < least ? least : (x / over) * (1 - short * least)));
  return (["get", "make", "left"] as const).map((id, i) => ({ id, w: w[i] ?? 1 / 3 }));
};

const money = (m: Shown, full: Model, phone: boolean): Put => {
  const o = put();
  const from = sellers(m).slice(0, 4);
  if (phone) {
    o.parts.set("money", { x: 0, y: 0, w: PHONE, h: 92 });
    o.figs.set("bar:get", { x: 0, y: 100, w: PHONE, h: 84 });
    o.parts.set("make", { x: 0, y: 192, w: PHONE, h: 116 });
    o.figs.set("bar:left", { x: 0, y: 316, w: PHONE, h: 84 });
    o.figs.set("each", { x: 0, y: 424, w: PHONE, h: 150 });
    from.forEach((l, i) => o.parts.set(l.id, { x: 0, y: 598 + i * 116, w: PHONE, h: LOOP.h }));
    return o;
  }
  row(from.length, 0, -268, LOOP, 24).forEach((s, i) => from[i] && o.parts.set(from[i].id, s));
  const W = 900;
  o.parts.set("money", { x: -W / 2, y: -104, w: W, h: 92 });
  let x = -W / 2;
  for (const s of split(full)) {
    const slot = { x, y: -4, w: W * s.w - (s.id === "left" ? 0 : 8), h: 116 };
    if (s.id === "make") o.parts.set("make", slot);
    else o.figs.set(`bar:${s.id}`, slot);
    x += W * s.w;
  }
  o.figs.set("each", { x: -W / 2, y: 148, w: W, h: 84 });
  return o;
};

// Kinds of thing that are tried, and the ones on the go before the ones that are over.
export const triesShown = (m: Model, part?: string) =>
  m.tries
    .filter((t) => !part || t.changes.some((c) => c.part === part))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => Number(b.t.life === "going") - Number(a.t.life === "going") || Number(b.t.got !== "") - Number(a.t.got !== "") || Number(a.t.at.includes("/idea/")) - Number(b.t.at.includes("/idea/")) || a.i - b.i)
    .map((x) => x.t)
    .slice(0, MOST_TRIES);
// How many more they asked for than are there, and always room for one.
export const blanks = (m: Model, v: View): number => Math.min(6, Math.max(1, (v.many ?? 0) - m.tries.filter((t) => t.life === "going").length - m.races.length - openTests(m).length));

const ways = (m: Shown, full: Model, v: View, phone: boolean): Put => {
  const o = put();
  const cells = [...full.races.map((_, i) => `race:${i}`), ...openTests(full).slice(0, MOST_TRIES).map((t) => `test:${t.at}`), ...triesShown(full).map((t) => `try:${t.id}`), ...Array.from({ length: blanks(full, v) }, (_, i) => `blank:${i}`)];
  if (phone) {
    o.parts.set("offer", { x: 92, y: 26, w: 176, h: 168 });
    o.parts.set("price", { x: 224, y: 138, w: 116, h: 66 });
    o.figs.set("now", { x: 0, y: 0, w: PHONE, h: 22 });
    grid(cells.length, 1, 0, 230, { w: PHONE, h: 150 }, 12).forEach((s, i) => o.figs.set(cells[i] ?? "", s));
    return o;
  }
  const cols = cells.length > 9 ? 4 : cells.length > 2 ? 3 : 2;
  const rows = Math.ceil(cells.length / cols);
  const tall = rows * (TRY.h + GAP) - GAP;
  const wide = cols * (TRY.w + GAP) - GAP;
  const left = -(wide + 270) / 2;
  o.parts.set("offer", { x: left, y: -109, w: 190, h: 218 });
  o.parts.set("price", { x: left + 140, y: 56, w: 128, h: 74 });
  o.figs.set("now", { x: left, y: -140, w: 190, h: 22 });
  grid(cells.length, cols, left + 300, -tall / 2, TRY).forEach((s, i) => o.figs.set(cells[i] ?? "", s));
  return o;
};

const why = (m: Shown, v: View, phone: boolean): Put => {
  const o = put();
  const moved = v.moved?.moved ?? [];
  const had = new Set(m.parts.map((p) => p.id));
  const W = phone ? PHONE : 620;
  const x = phone ? 0 : -210;
  o.figs.set("before", phone ? { x: 0, y: 0, w: PHONE, h: 220 } : { x: -570, y: -140, w: 320, h: 280 });
  let y = phone ? 240 : -Math.max(140, (moved.length * 120) / 2);
  const used = new Set<string>();
  moved.forEach((d, i) => {
    const part = had.has(d.part) && !used.has(d.part) ? d.part : null;
    used.add(d.part);
    if (part && !phone) o.parts.set(part, { x, y, w: 204, h: 104 });
    o.figs.set(`moved:${i}`, { x: part && !phone ? x + 220 : x, y, w: part && !phone ? W - 220 : W, h: phone ? 92 : 104 });
    y += phone ? 104 : 120;
  });
  const n = v.moved?.changes.length ?? 0;
  if (n) o.figs.set("changes", { x, y, w: W, h: 36 + n * (phone ? 44 : 28) });
  return o;
};

const people = (m: Shown, full: Model, phone: boolean): Put => {
  const o = put();
  const who = m.parts.filter((p) => p.kind === "who");
  const list = m.parts.filter((p) => p.kind === "way").sort((a, b) => num(b, "made") - num(a, "made") || num(b, "came") - num(a, "came"));
  const other = [...triesShown(full, "buyer").slice(0, 5).map((t) => `try:${t.id}`), "blank:buyer"];
  const tall = who.length * 48 + list.length * 136;
  const x = phone ? 0 : -570;
  let y = phone ? 0 : -tall / 2;
  for (const w of who) {
    o.parts.set(w.id, { x, y, w: phone ? PHONE : 300, h: 44 });
    y += 48;
  }
  for (const w of list) {
    o.parts.set(w.id, { x, y, w: phone ? 120 : PILE.w, h: PILE.h });
    o.figs.set(`earn:${w.id}`, { x: x + (phone ? 128 : 166), y: y + 26, w: phone ? PHONE - 128 : 260, h: 72 });
    y += 136;
  }
  if (phone) {
    o.figs.set("others", { x: 0, y: y + 12, w: PHONE, h: 22 });
    grid(other.length, 1, 0, y + 42, { w: PHONE, h: 150 }, 12).forEach((s, i) => o.figs.set(other[i] ?? "", s));
    return o;
  }
  const rows = Math.ceil(other.length / 2);
  const top = (-rows * (TRY.h + GAP)) / 2;
  o.figs.set("others", { x: -70, y: top - 30, w: 480, h: 22 });
  grid(other.length, 2, -70, top, TRY).forEach((s, i) => o.figs.set(other[i] ?? "", s));
  return o;
};

const reach = (v: View, phone: boolean): Put => {
  const o = put();
  const levers = v.levers?.levers ?? [];
  if (!levers.length) return o;
  if (phone) {
    o.figs.set("goal", { x: 0, y: 0, w: PHONE, h: 84 });
    grid(levers.length, 1, 0, 100, { w: PHONE, h: 184 }, 12).forEach((s, i) => o.figs.set(`lever:${levers[i]?.id}`, s));
    return o;
  }
  o.figs.set("goal", { x: -380, y: -206, w: 760, h: 92 });
  row(levers.length, 0, -74, { w: 244, h: 214 }).forEach((s, i) => o.figs.set(`lever:${levers[i]?.id}`, s));
  return o;
};

const across = (m: Shown, others: string[], phone: boolean, best: string | null): Put => {
  const o = put();
  const ids = others.map((s) => `there:${s}`);
  const one = m.parts.find((p) => p.id === best)?.id;
  if (phone) {
    if (one) o.parts.set(one, { x: 0, y: 0, w: PHONE, h: LOOP.h });
    grid(ids.length, 1, 0, one ? 130 : 0, { w: PHONE, h: 132 }, 12).forEach((s, i) => o.figs.set(ids[i] ?? "", s));
    return o;
  }
  const cols = ids.length > 4 ? 2 : 1;
  const tall = Math.ceil(ids.length / cols) * 124 - GAP;
  if (one) o.parts.set(one, { x: -480, y: -LOOP.h / 2, w: 250, h: LOOP.h });
  grid(ids.length, cols, one ? -70 : -cols * 160, -tall / 2, { w: 320, h: 108 }).forEach((s, i) => o.figs.set(ids[i] ?? "", s));
  return o;
};

const rules = (m: Shown, full: Model, phone: boolean): Put => {
  const o = put();
  const loops = inOrder(m.parts.filter((p) => p.kind === "loop"), m.ties);
  const n = Math.max(1, full.rules.length);
  const s = { w: phone ? PHONE : 272, h: 128 };
  const list = { w: phone ? PHONE : 560, h: 70 + n * 30 };
  if (phone) {
    o.figs.set("aday", { x: 0, y: 0, w: PHONE, h: 88 });
    o.figs.set("rules", { x: 0, y: 100, ...list });
    grid(loops.length, 1, 0, 112 + list.h, s, 12).forEach((x, i) => loops[i] && o.parts.set(loops[i].id, x));
    return o;
  }
  const cols = Math.min(3, Math.max(1, loops.length));
  const W = Math.max(cols * (s.w + GAP) - GAP, 272 + GAP + 560);
  const top = -(Math.ceil(loops.length / cols) * (s.h + GAP) + list.h) / 2;
  o.figs.set("aday", { x: -W / 2, y: top, w: 272, h: list.h });
  o.figs.set("rules", { x: -W / 2 + 272 + GAP, y: top, w: W - 272 - GAP, h: list.h });
  grid(loops.length, cols, -W / 2, top + list.h + GAP, s).forEach((x, i) => loops[i] && o.parts.set(loops[i].id, x));
  return o;
};

const boxOf = (ss: Slot[]): Slot => {
  if (!ss.length) return { x: 0, y: 0, w: 1, h: 1 };
  const [x, y] = [Math.min(...ss.map((s) => s.x)), Math.min(...ss.map((s) => s.y))];
  return { x, y, w: Math.max(...ss.map((s) => s.x + s.w)) - x, h: Math.max(...ss.map((s) => s.y + s.h)) - y };
};

export interface Ask {
  model: Model;
  shown: Shown;
  view: View | null;
  phone: boolean;
  // A part that's picked: everything it's tied to is drawn.
  picked?: string | null;
  // For a look across: the businesses, and the loop that could go there.
  others?: string[];
  best?: string | null;
}
export const arrange = ({ model, shown, view, phone, picked = null, others = [], best = null }: Ask): Arranged => {
  const lens = view?.lens ?? "whole";
  const o =
    lens === "money" ? money(shown, model, phone)
    : lens === "ways" && view ? ways(shown, model, view, phone)
    : lens === "why" && view?.moved ? why(shown, view, phone)
    : lens === "people" ? people(shown, model, phone)
    : lens === "reach" && view?.levers ? reach(view, phone)
    : lens === "across" && others.length ? across(shown, others, phone, best)
    : lens === "rules" ? rules(shown, model, phone)
    : whole(shown, phone);
  const round = lens === "whole" || lens === "money";
  const lines = shown.ties.flatMap((tie): Line[] => {
    const [a, b] = [o.parts.get(tie.a), o.parts.get(tie.b)];
    const on = picked !== null && (tie.a === picked || tie.b === picked);
    if (!round || !a || !b || (QUIET.has(tie.is) && !(on && tie.is === "shapes"))) return [];
    if (lens === "money" && !(tie.is === "pays" && tie.b === "money")) return [];
    if (lens === "money" && phone) return [];
    // On a phone, what starts again goes up the side.
    if (phone && mid(b).y < mid(a).y) {
      const [s, e] = [{ x: a.x, y: mid(a).y }, { x: b.x, y: mid(b).y }];
      const side = 8;
      return [{ tie, d: `M${s.x} ${s.y}C${side} ${s.y} ${side} ${s.y} ${side} ${s.y - 40}L${side} ${e.y + 40}C${side} ${e.y} ${side} ${e.y} ${e.x} ${e.y}`, mid: { x: side + 6, y: (s.y + e.y) / 2 }, length: s.y - e.y }];
    }
    const between = tie.a.includes(":") && [...o.parts].some(([id, s]) => id !== tie.a && id !== tie.b && s.x > a.x && s.x + s.w < b.x && Math.abs(mid(s).y - mid(a).y) < 90);
    // Each sale is made too, and that's already on the one beside it.
    if (between && tie.is === "makes" && !on) return [];
    return [{ tie, ...route(a, b, between && !phone && lens === "whole") }];
  });
  // From what works here to where else it could go.
  const from = best ? o.parts.get(best) : undefined;
  if (lens === "across" && best && from && !phone) for (const [id, slot] of o.figs) if (slot.x > from.x + from.w) lines.push({ tie: { a: best, b: id, is: "passes", says: "could go to", n: { v: null, unit: "people", is: "unknown", from: "" } }, ...route(from, slot) });
  const high = lines.map((l) => ({ x: l.mid.x, y: l.mid.y - 10, w: 1, h: 1 }));
  return { ...o, lines, box: boxOf([...o.parts.values(), ...o.figs.values(), ...high]) };
};
