// The next change a drawing asks for, already made (docs/adr/0059): worked out from what really went
// through it, and handed over as a whole drawing with its reason, so there's nothing for a person to
// work out or set up. Nothing here is a guess at how well it'll do, and nothing is offered that the
// counts don't ask for. Pure.

import { boxAt, goesBack, outs, readFlow, ruleOf, safeId, writeFlow, type Box, type BoxKind, type Flow, type Link } from "./flow.ts";
import type { Leak } from "./growth.ts";

// ---- putting a box in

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
export const link = (a: string, b: string, more: Partial<Link> = {}): Link => ({ a, b, rate: 100, guess: false, rule: null, tie: false, ...more });
export const rule = (a: string, b: string, says: string, rate: number | null = null): Link => link(a, b, { rule: says, rate, guess: rate !== null });
export const otherwise = (f: Flow, b: Box): Link | undefined => outs(f, b.id).find((l) => ruleOf(l.rule ?? "", b.title).is === "else");
export const triesAt = (f: Flow, b: Box): Link | undefined => outs(f, b.id).find((l) => ((r) => r.is === "over" && r.fact === "tries")(ruleOf(l.rule ?? "", b.title)));

// Whoever goes quiet at this question is written to again, given the same time, and left alone after
// that. Asked about a question that already goes round, nothing is changed.
export const chase = (f: Flow, asks: Box, o: { days?: number | null; many?: number; job?: string } = {}): { flow: Flow; adds: string[] } | null => {
  if (triesAt(f, asks)) return null;
  const quiet = otherwise(f, asks);
  const chaser = newBox(f, "agent", { title: "Chaser", job: o.job ?? "Write one short follow-up to whoever went quiet" });
  // Back to the wait, so each one is given time again.
  const wait = f.links.filter((l) => !l.tie && l.b === asks.id).map((l) => boxAt(f, l.a)).find((b) => b?.kind === "wait");
  const more = wait ? null : newBox(f, "wait", { title: "Give them time", val: o.days ?? 3 });
  const stop = quiet ? null : newBox(f, "note", { title: "Leave them alone" });
  const end = quiet?.b ?? stop?.id ?? "";
  return {
    adds: [chaser.id, ...(more ? [more.id] : []), ...(stop ? [stop.id] : [])],
    flow: {
      ...f,
      boxes: [...f.boxes.map((b) => (b === wait && o.days ? { ...b, val: o.days } : b)), chaser, ...(more ? [more] : []), ...(stop ? [stop] : [])],
      links: [...f.links.filter((l) => l !== quiet), rule(asks.id, end, `tries over ${o.many ?? 1}`), rule(asks.id, chaser.id, "otherwise"), link(chaser.id, wait?.id ?? more?.id ?? asks.id), ...(more ? [link(more.id, asks.id)] : [])],
    },
  };
};

// ---- what the counts ask for

export const BETTER = ["nudge", "rival", "price", "winner", "changed"] as const;
export type Better = (typeof BETTER)[number];
export interface Ahead {
  id: Better;
  // The whole drawing with it in, and the one it was made from.
  text: string;
  was: string;
  // What it puts in and what it takes out.
  adds: string[];
  drops: string[];
  // What the change is, and the count behind it.
  says: string;
  why: string;
}

const before = (f: Flow, id: string): string[] => {
  const back = goesBack(f);
  const seen: string[] = [];
  const todo = [id];
  for (let at = todo.shift(); at !== undefined; at = todo.shift()) {
    const from = f.links.filter((l) => !l.tie && !back.has(l) && l.b === at && !seen.includes(l.a)).map((l) => l.a);
    seen.push(...from);
    todo.push(...from);
  }
  return seen;
};
// Where boxes were put by hand is kept in comment lines. A box's list and its letter are written anew.
export const rewritten = (text: string, f: Flow): string => [writeFlow(f), ...text.split("\n").filter((l) => /^\s*%%(?!\s*(?:holds|says)\s)/.test(l))].join("\n");

// What it means to stop at this question, in the words of what was asked.
const stopped = (f: Flow, b: Box, l: Leak): string => {
  const asks = outs(f, b.id).map((x) => ruleOf(x.rule ?? "", b.title)).flatMap((r) => (r.is === "same" ? [r.fact] : []));
  return `${l.lost} of ${l.of} ${asks.includes("replied") ? "never answered" : asks.includes("paid") ? "didn't pay" : `stopped at “${b.title}”`}`;
};

// The ways to win back whoever stops at a question, the simplest first. One already in the drawing isn't
// offered again, and neither is one the person said no to: the next one is.
export const aheadOf = (text: string, leak: Leak, passed: readonly string[] = []): Ahead | null => {
  let f: Flow;
  try {
    f = readFlow(text);
  } catch {
    return null;
  }
  const at = boxAt(f, leak.box);
  if (at?.kind !== "if") return null;
  const up = before(f, at.id);
  const writer = up.map((id) => boxAt(f, id)).find((b) => b?.kind === "agent" && !f.links.some((l) => l.tie && l.a === b.id));
  // Nobody has been written to yet, so there's nothing to say again.
  if (!writer) return null;
  const lost = stopped(f, at, leak);
  if (!passed.includes("nudge")) {
    const made = chase(f, at);
    const wait = made && up.map((id) => boxAt(f, id)).find((b) => b?.kind === "wait");
    const days = wait?.val ?? 3;
    if (made) return { id: "nudge", text: rewritten(text, made.flow), was: text, adds: made.adds, drops: [], says: `Write once more to whoever goes quiet, ${days} ${days === 1 ? "day" : "days"} later, then stop`, why: `${lost}, and nobody wrote to them twice.` };
  }
  // Two ways being tried already is enough to learn from at once.
  if (!passed.includes("rival") && !f.boxes.some((b) => b.kind === "split")) {
    const split = newBox(f, "split", { title: "Which opener", val: 50 });
    const other = newBox(f, "agent", { ...writer, id: newBox(f, "agent").id, title: "Shorter", job: "Say it in one short line that ends with a question", says: undefined });
    const links = f.links.map((l) => (!l.tie && l.b === writer.id && !goesBack(f).has(l) ? { ...l, b: split.id } : l));
    const next: Flow = { ...f, boxes: [...f.boxes, split, other], links: [...links, link(split.id, writer.id, { rate: 50 }), link(split.id, other.id, { rate: 50 }), ...outs(f, writer.id).map((l) => ({ ...l, a: other.id }))] };
    return { id: "rival", text: rewritten(text, next), was: text, adds: [split.id, other.id], drops: [], says: "Try a shorter opener on half, and see which wins", why: `${lost}, and they all got the same opener.` };
  }
  return null;
};

// ---- a price nobody has been asked

// Half of whoever's asked to pay is asked another price, and what each half pays is counted apart. The
// one who writes to them says the new one; everybody else hears what they heard before. Null where nobody
// is asked to pay, where two ways are being tried already, or where the price can't be found in a letter.
const moneyIn = (n: number): string => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
// Every time a sentence says this price, and not one that only starts the same.
const AMOUNT = /\$\s?(\d[\d,]*(?:\.\d+)?)/g;
const repriced = (s: string, was: number, now: string): string => s.replace(AMOUNT, (all, n: string) => (Number(n.replace(/,/g, "")) === was ? now : all));
export const priceAhead = (text: string, was: number, now: number, why: string): Ahead | null => {
  let f: Flow;
  try {
    f = readFlow(text);
  } catch {
    return null;
  }
  if (!(now > 0) || now === was || f.boxes.some((b) => b.kind === "split")) return null;
  const asks = f.boxes.find((b) => b.kind === "if" && outs(f, b.id).some((l) => ((r) => r.is === "same" && r.fact === "paid")(ruleOf(l.rule ?? "", b.title))));
  const writer = asks && before(f, asks.id).map((id) => boxAt(f, id)).find((b) => b?.kind === "agent" && !f.links.some((l) => l.tie && l.a === b.id));
  if (!writer) return null;
  const next = moneyIn(now);
  const job = repriced(writer.job ?? "", was, next);
  const says = writer.says ? repriced(writer.says, was, next) : undefined;
  // A letter that doesn't say the price in figures would go out the same to both halves.
  if (writer.says && says === writer.says) return null;
  const split = newBox(f, "split", { title: "Which price", val: 50 });
  const other = newBox(f, "agent", { ...writer, id: newBox(f, "agent").id, title: `Asks ${next}`, job: job === (writer.job ?? "") ? `${job}. The price is ${next}` : job, says });
  const back = goesBack(f);
  const links = f.links.map((l) => (!l.tie && l.b === writer.id && !back.has(l) ? { ...l, b: split.id } : l));
  const drawn: Flow = { ...f, boxes: [...f.boxes, split, other], links: [...links, link(split.id, writer.id, { rate: 50 }), link(split.id, other.id, { rate: 50 }), ...outs(f, writer.id).map((l) => ({ ...l, a: other.id }))] };
  return { id: "price", text: rewritten(text, drawn), was: text, adds: [split.id, other.id], drops: [], says: `Ask half of new buyers ${next}, and keep ${moneyIn(was)} for the rest`, why };
};
// What to ask when most say yes: about a sixth more, in a number people price things at.
export const nextPrice = (was: number): number => {
  const n = was * 1.17;
  return n < 30 ? Math.max(Math.floor(was) + 1, Math.round(n)) : n < 200 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10;
};

// What's different between two drawings of the same thing.
export const between = (was: string, now: string): { adds: string[]; drops: string[] } => {
  try {
    const [a, b] = [readFlow(was), readFlow(now)];
    return { adds: b.boxes.filter((x) => !boxAt(a, x.id)).map((x) => x.id), drops: a.boxes.filter((x) => !boxAt(b, x.id)).map((x) => x.id) };
  } catch {
    return { adds: [], drops: [] };
  }
};

// The same drawing, wherever its boxes were put.
const placed = (text: string): string => text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("%% at ")).join("\n");
export const sameDrawing = (a: string, b: string): boolean => placed(a) === placed(b);
// A no to an idea is for good. One to what somebody drew, or to keeping a winner, was about that drawing:
// drawn again, it's another thing to say yes or no to.
export const stillPassed = (passed: readonly string[]): string[] => passed.filter((p) => p !== "changed" && p !== "winner");
