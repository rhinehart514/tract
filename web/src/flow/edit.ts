// What a person does to a drawing, as changes to its boxes and links. Pure: the screen writes the
// result back as text, which is the drawing.

import { boxAt, outs, readFlow, ruleOf, safeId, writeFlow, type Box, type BoxKind, type Flow, type Link } from "../../../src/core/flow.ts";
import { readPlaces, writePlaces, type Places } from "./places.ts";

// The five agents in the tray: a name and what it starts out doing.
export const AGENTS = {
  Finder: "Find more people like these",
  Writer: "Write two lines to each person",
  Chaser: "Nudge whoever went quiet",
  Tester: "Sort out who's worth your time",
  Watcher: "Check each one before it goes",
} as const;

const NEW: Record<BoxKind, { title: string; val: number | null }> = {
  signal: { title: "Someone signs up", val: null },
  people: { title: "New group", val: 100 },
  if: { title: "What happened?", val: null },
  agent: { title: "Helper", val: null },
  wait: { title: "Give them time", val: 3 },
  yes: { title: "You say yes", val: null },
  page: { title: "New page", val: null },
  split: { title: "Old or new", val: 50 },
  price: { title: "Price", val: 100 },
  money: { title: "Sales", val: null },
  goal: { title: "This month", val: 10 },
  note: { title: "Note", val: null },
};

export const newBox = (f: Flow, kind: BoxKind, more: Partial<Box> = {}): Box => {
  const base = kind === "if" ? "choose" : kind;
  let n = 1;
  let id = safeId(base);
  while (boxAt(f, id)) id = `${base}${++n}`;
  return {
    id,
    kind,
    ...NEW[kind],
    ...(kind === "agent" ? { job: "Do this step", when: "as they come" as const, asks: true } : {}),
    ...(kind === "signal" ? { sort: "signup" } : {}),
    ...more,
  };
};

export const linked = (f: Flow, a: string, b: string): boolean => f.links.some((l) => !l.tie && l.a === a && l.b === b);

// A line from one box to another. Out of an `if` it needs a rule; a second line out of a plain box means
// it's up to them which way, so the two are guessed at half each.
export const join = (f: Flow, a: string, b: string): Flow => {
  const from = boxAt(f, a);
  if (!from || !boxAt(f, b) || a === b || linked(f, a, b)) return f;
  const out = outs(f, a);
  const link: Link = { a, b, rate: 100, guess: false, rule: null, tie: false };
  let links = f.links.filter((l) => !(l.tie && l.a === a));
  if (from.kind === "if") {
    link.rate = null;
    link.rule = out.some((l) => ruleOf(l.rule ?? "", from.title).is === "else") ? "they replied" : "otherwise";
  } else if (from.kind !== "split" && out.length) {
    const share = Math.round(100 / (out.length + 1));
    links = links.map((l) => (!l.tie && l.a === a && l.rate === 100 ? { ...l, rate: share, guess: true } : l));
    link.rate = share;
    link.guess = true;
  }
  return { ...f, links: [...links, link] };
};

export const addBox = (f: Flow, box: Box, after?: string | null): Flow => {
  const next = { ...f, boxes: [...f.boxes, box] };
  // Nothing leads to a signal: it's where things start.
  return after && box.kind !== "signal" ? join(next, after, box.id) : next;
};
export const removeBox = (f: Flow, id: string): Flow => ({ ...f, boxes: f.boxes.filter((b) => b.id !== id), links: f.links.filter((l) => l.a !== id && l.b !== id) });
export const patchBox = (f: Flow, id: string, patch: Partial<Box>): Flow => ({ ...f, boxes: f.boxes.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
export const removeLink = (f: Flow, link: Link): Flow => {
  const links = f.links.filter((l) => l !== link);
  const left = links.filter((l) => !l.tie && l.a === link.a);
  // One way left out of a plain box is the way everyone goes.
  const only = left.length === 1 && boxAt(f, link.a)?.kind !== "if" ? left[0] : undefined;
  return { ...f, links: only ? links.map((l) => (l === only ? { ...l, rate: 100, guess: false } : l)) : links };
};
export const patchLink = (f: Flow, link: Link, patch: Partial<Link>): Flow => ({ ...f, links: f.links.map((l) => (l === link ? { ...l, ...patch } : l)) });

// A drawing with one change made to it. Where boxes were put stays.
export const changed = (text: string, change: (f: Flow) => Flow, places?: (p: Places, f: Flow) => Places): string => {
  const flow = change(readFlow(text));
  const at = readPlaces(text);
  return writePlaces(writeFlow(flow), places ? places(at, flow) : at, flow.boxes.map((b) => b.id));
};
// Whether two drawings do the same thing, wherever their boxes sit.
export const sameRun = (a: string, b: string): boolean => {
  const what = (t: string) => writeFlow({ ...readFlow(t), dir: "LR" });
  try {
    return what(a) === what(b);
  } catch {
    return false;
  }
};

// What's being written over what's there: new boxes and lines go on at once, and nothing leaves until
// it's all written.
export const over = (now: Flow, sketch: Flow): Flow => {
  const boxes = new Map(now.boxes.map((b) => [b.id, b]));
  const fresh = new Set(sketch.boxes.filter((b) => !boxes.has(b.id)).map((b) => b.id));
  for (const b of sketch.boxes) boxes.set(b.id, { ...boxes.get(b.id), ...b });
  return { ...now, boxes: [...boxes.values()], links: [...now.links, ...sketch.links.filter((l) => fresh.has(l.a) || fresh.has(l.b))] };
};
