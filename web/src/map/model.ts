// What the map shows, read off what `look` answers: the businesses, their loops, which loop starts which,
// the people on the way, and the one thing most worth fixing. Pure: the server does the sums, and a value
// it doesn't say is left out.

import { readFlow, type Flow } from "../../../src/core/flow.ts";
import { partsOfAddress } from "../../../src/protocol/client.ts";
import type { Address, Can, Thing } from "../../../src/protocol/types.ts";

export type Running = "on" | "changed" | "ended" | "off" | "drawing";
export interface Loop {
  at: Address;
  space: string;
  name: string;
  state: Running;
  says: string;
  // The drawing that runs, or the latest one when it isn't on.
  flow: Flow;
  text: string;
  day: string;
  in: number;
  won: number;
  wonAs: string;
  here: Record<string, number>;
  been: Record<string, number>;
  leak: { box: string; says: string } | null;
  races: Record<string, string>;
  // The same two counts for the last 7 and 30 days.
  lately: Record<7 | 30, { in: number; won: number }>;
  // What was tried elsewhere with this shape and came to nothing.
  warn: string;
  // Loops it starts, and how many it has.
  starts: { to: Address; n: number }[];
  outOf: "days" | "money" | null;
  winner: Can | null;
}
export interface Business {
  space: string;
  name: string;
  earned: string;
}
export interface Person {
  at: Address;
  // The number in its address: what a waiting yes names.
  id: string;
  loop: Address;
  box: string;
  name: string;
  says: string;
  day: string;
  ref: string;
  state: string;
  signal: Address | null;
  can: Can[];
}
export interface Waits {
  thing: Thing;
  loop: Address;
  item: string;
  // Words already said yes to, still theirs to post.
  post: boolean;
}

const valueOf = (t: Thing, id: string) => t.values?.find((v) => v.id === id)?.value ?? null;
export const numberOf = (t: Thing, id: string): number | null => {
  const v = valueOf(t, id);
  return typeof v === "number" ? v : null;
};
export const textOf = (t: Thing, id: string): string => {
  const v = valueOf(t, id);
  return typeof v === "string" ? v : "";
};
const perBox = (t: Thing, prefix: string): Record<string, number> =>
  Object.fromEntries((t.values ?? []).flatMap((v) => (v.id.startsWith(prefix) && typeof v.value === "number" ? [[v.id.slice(prefix.length), v.value]] : [])));

export const money = (n: number, unit = "$"): string => `${unit === "$" ? "$" : `${unit} `}${Math.round(n).toLocaleString("en-US")}`;

export const readBusiness = (t: Thing): Business => ({
  space: partsOfAddress(t.at).space,
  name: t.name,
  earned: (t.values ?? []).flatMap((v) => (v.id.startsWith("earned ") && typeof v.value === "number" && v.value > 0 ? [money(v.value, v.unit)] : [])).join(" + "),
});

const EMPTY: Flow = { dir: "LR", boxes: [], links: [] };
const drawn = (text: string): Flow => {
  try {
    return readFlow(text);
  } catch {
    return EMPTY;
  }
};

export const readLoop = (t: Thing): Loop => {
  const space = partsOfAddress(t.at).space;
  const text = textOf(t, "drawing");
  const running = textOf(t, "on-text") || text;
  const flow = drawn(running);
  const here = perBox(t, "here:");
  const been = perBox(t, "been:");
  const state = (t.state?.id ?? "drawing") as Running;

  const box = textOf(t, "leak");

  return {
    at: t.at,
    space,
    name: t.name,
    state,
    says: t.says,
    flow,
    text,
    day: t.day ?? "",
    in: numberOf(t, "in") ?? 0,
    won: numberOf(t, "won") ?? 0,
    wonAs: textOf(t, "won-as") || "won",
    here,
    been,
    leak: box ? { box, says: textOf(t, "leak-says") } : null,
    lately: { 7: { in: numberOf(t, "in:7") ?? 0, won: numberOf(t, "won:7") ?? 0 }, 30: { in: numberOf(t, "in:30") ?? 0, won: numberOf(t, "won:30") ?? 0 } },
    warn: textOf(t, "warn"),
    races: Object.fromEntries((t.values ?? []).flatMap((v) => (v.id.startsWith("race:") && typeof v.value === "string" ? [[v.id.slice(5), v.value]] : []))),
    starts: (t.links ?? []).filter((l) => l.as === "starts").map((l) => ({ to: l.to, n: numberOf(t, `started:${partsOfAddress(l.to).id}`) ?? 0 })),
    outOf: state === "ended" ? (t.state?.label.toLowerCase().includes("money") ? "money" : "days") : null,
    winner: t.can?.find((c) => c.act === "take-winner") ?? null,
  };
};

export interface Feeding {
  from: Address;
  to: Address;
  // How many went from one into the next; thicker with more.
  n: number;
}
// What the server says starts what, and how many it has.
export const feedsOf = (loops: Loop[]): Feeding[] => {
  const at = new Set(loops.map((l) => l.at));
  return loops.flatMap((l) => l.starts.flatMap((s) => (at.has(s.to) ? [{ from: l.at, to: s.to, n: s.n }] : [])));
};

export const readPerson = (t: Thing): Person | null => {
  const flow = textOf(t, "flow");
  if (!flow) return null;
  const { space, id } = partsOfAddress(t.at);
  return {
    at: t.at,
    id,
    loop: `${encodeURIComponent(space)}/flow/${flow}`,
    box: textOf(t, "box"),
    name: t.name,
    says: t.says,
    day: t.day ?? "",
    ref: textOf(t, "ref"),
    state: t.state?.id ?? "",
    signal: t.links?.find((l) => l.as === "about")?.to ?? null,
    can: t.can ?? [],
  };
};
// Someone on the way, as against someone who's arrived or stopped.
export const onTheWay = (p: Person): boolean => p.state !== "done" && p.state !== "stopped";

// A yes that waits, or words waiting to be posted: both wait on the person.
export const readWaits = (waiting: Thing[]): Waits[] =>
  waiting.flatMap((t): Waits[] => {
    if (t.waits && t.asks?.act === "go-on" && t.asks.on) return [{ thing: t, loop: t.asks.on, item: String(t.asks.input.item), post: false }];
    if (t.state?.id !== "post") return [];
    const loop = t.links?.find((l) => l.as === "in")?.to;
    const step = t.links?.find((l) => l.as === "step")?.to;
    return loop && step ? [{ thing: t, loop, item: partsOfAddress(step).id, post: true }] : [];
  });

// How far back the map counts: days, or all of it.
export type Over = 7 | 30 | 0;

// ---- the few words a loop says about itself

export const needOf = (l: Loop, waits: number): { says: string; bad: boolean } | null => {
  if (waits) return { says: `${waits} need${waits === 1 ? "s" : ""} you`, bad: false };
  if (l.outOf) return { says: `Out of ${l.outOf}`, bad: true };
  if (l.leak) return { says: l.leak.says, bad: true };
  const race = Object.values(l.races)[0];
  if (race) return { says: race, bad: false };
  if (l.state === "changed") return { says: "Redrawn, not on", bad: false };
  return null;
};
export const stateWord: Record<Running, string> = { on: "On", changed: "On", ended: "Stopped", off: "Off", drawing: "Not on" };

export interface Fix {
  // Which business, by its id.
  space: string;
  says: string;
  button: string;
  loop: Address | null;
  // Set when the button opens a person: their number on the step.
  person: string | null;
  // Set when the button asks for something: offered by the server, and where.
  can: Can | null;
  on: Address;
}
const WHAT: Record<string, string> = { money: "Answer", winner: "Keep the winner", leak: "Fix it", out: "Turn it on again", unwatched: "Draw it" };
// The one thing most worth fixing across all of it: the server's `next`, and where it names none, a yes
// or a post that's waiting.
export const fixOf = (next: Thing | null, waits: Waits[]): Fix | null => {
  const open = (w: Waits): Fix["person"] => w.item;
  if (next) {
    const link = next.links?.[0];
    if (link) {
      const can = next.can?.[0] ?? null;
      const says = next.name;
      // A yes is never a button here: it opens the thing, so it's read before it's given.
      const w = link.as === "answer" ? waits.find((x) => x.thing.at === link.to) : waits.find((x) => partsOfAddress(link.to).kind === "step" && partsOfAddress(link.to).id === x.item);
      const loop = w?.loop ?? (partsOfAddress(link.to).kind === "flow" ? link.to : null);
      return { space: partsOfAddress(link.to).space, says, button: can?.label ?? WHAT[textOf(next, "fix")] ?? "Look", loop, person: w ? open(w) : null, can, on: link.to };
    }
  }
  const first = waits.at(0);
  if (!first) return null;
  return { space: partsOfAddress(first.loop).space, says: `${waits.length} waiting for you`, button: first.post ? "Post it" : "Answer", loop: first.loop, person: first.item, can: null, on: first.thing.at };
};
