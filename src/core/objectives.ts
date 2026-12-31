// Objectives (docs/adr/0054): what somebody wants done, with its measure, day, money, who's on it,
// what it waits for, its state and its place. Nothing here is stored: it's replayed from what was said,
// in the order it was settled, so two agents reading it agree on who has it. Pure.

export interface Holder {
  key: string;
  name: string;
  until: number;
}
export interface Objective {
  measure: string | null;
  due: string | null;
  money: number | null;
  order: number | null;
  waits: string[];
  // Other businesses it covers, besides the one it was said in.
  across: string[];
  phase: "open" | "paused" | "done";
  // Who set that, and why.
  phaseBy: string;
  why: string;
  holder: Holder | null;
  // Handed to somebody by name, who has this long to pick it up.
  handTo: { name: string; until: number } | null;
  // What each one left for whoever picks it up next, oldest first.
  notes: { by: string; note: string; day: string }[];
}
export const blank = (): Objective => ({ measure: null, due: null, money: null, order: null, waits: [], across: [], phase: "open", phaseBy: "", why: "", holder: null, handTo: null, notes: [] });

export const HELD_HOURS = 4;
const HANDED_HOURS = 24;
const HOUR = 3_600_000;

export interface Change {
  goal?: string | undefined;
  measure?: string | null | undefined;
  due?: string | null | undefined;
  money?: number | null | undefined;
  order?: number | null | undefined;
  waits?: string[] | undefined;
  across?: string[] | undefined;
  state?: "open" | "paused" | "done" | undefined;
  why?: string | undefined;
}
export const change = <T extends Objective>(o: T, c: Change, by: string): T => {
  const next = { ...o };
  for (const k of ["measure", "due", "money", "order", "waits", "across"] as const) if (c[k] !== undefined) (next as Record<string, unknown>)[k] = c[k];
  if (c.state !== undefined) Object.assign(next, { phase: c.state, phaseBy: by, why: c.why ?? "", ...(c.state === "open" ? {} : { holder: null, handTo: null }) });
  return next;
};

// Whether this one gets it: nobody else has it, and it wasn't handed to somebody else.
export const taken = (o: Objective, key: string, name: string, at: number): Holder | { name: string; until: number } | null =>
  o.holder && o.holder.key !== key && o.holder.until > at ? o.holder : o.handTo && o.handTo.name.toLowerCase() !== name.toLowerCase() && o.handTo.until > at ? o.handTo : null;
export const pickUp = <T extends Objective>(o: T, key: string, name: string, at: number, hours = HELD_HOURS): T => (taken(o, key, name, at) || o.phase !== "open" ? o : { ...o, holder: { key, name, until: at + hours * HOUR }, handTo: null });
export const handOff = <T extends Objective>(o: T, by: { key: string; name: string; person: boolean }, at: number, day: string, note: string, to?: string): T =>
  o.holder && o.holder.key !== by.key && o.holder.until > at && !by.person ? o : { ...o, holder: null, handTo: to ? { name: to, until: at + HANDED_HOURS * HOUR } : null, notes: note ? [...o.notes, { by: by.name, note, day }] : o.notes };

export const onIt = (o: Objective, now: number): Holder | null => (o.holder && o.holder.until > now ? o.holder : null);

// What it still waits for: other objectives that aren't done, or words nobody has cleared.
export const waitsOn = (o: Objective, done: (address: string) => boolean): string[] => o.waits.filter((w) => !done(w));

// First what somebody can start, by its place, then its day, then the newest.
// What's still going comes first, then what's paused, then what's done.
const PHASE: Record<string, number> = { open: 0, paused: 1, done: 2 };
export const inLine = <T extends Objective & { seq: number }>(a: T, b: T): number =>
  (PHASE[a.phase] ?? 0) - (PHASE[b.phase] ?? 0) || (a.order ?? Infinity) - (b.order ?? Infinity) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.seq - a.seq;

// ---- moving money

const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export interface Side {
  name: string;
  money: number;
  spent: number;
  due: string | null;
}
// What each gives up and gets, in words, before or after it's done.
export const moveWords = (from: Side, to: Side, amount: number): string[] => {
  const left = Math.max(0, from.money - amount - from.spent);
  return [
    `“${from.name}” goes from ${usd(from.money)} to ${usd(from.money - amount)}. It gives up ${usd(amount)}${from.spent ? `: ${usd(from.spent)} is already spent` : ""}, leaving ${usd(left)} to spend${from.due ? ` by ${from.due}` : ""}.`,
    `“${to.name}” goes from ${usd(to.money)} to ${usd(to.money + amount)}.`,
  ];
};
