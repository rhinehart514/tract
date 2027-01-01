// Who gets what of the five things a business runs out of: money, agents' work, the person's decisions,
// people it may write to, and time (docs/adr/0058). In rounds: everyone starts small and equal, and each
// time a bet shows what it said it would, what it may use doubles. The same facts always give the same
// answer, and each thing is told apart: no score adds a dollar to a decision. Pure.

export const SCARCE = ["work", "money", "decisions", "people"] as const;
export type Scarce = (typeof SCARCE)[number];
export type Amounts = Record<Scarce, number>;
export const NONE: Amounts = { work: 0, money: 0, decisions: 0, people: 0 };
export const SCARCE_WORDS: Record<Scarce, string> = { work: "agents' work", money: "money to spend", decisions: "your decisions", people: "people to write to" };
export const amountWords = (k: Scarce, n: number): string => (k === "work" || k === "money" ? `$${n.toFixed(2).replace(/\.00$/, "")} of ${k === "work" ? "agents' work" : "spending"}` : k === "decisions" ? `${n} of your decisions` : `${n} ${n === 1 ? "person" : "people"} to write to`);

export interface Pool extends Amounts {
  // The most bets worked on at the same moment, and the last day any of it may be used.
  at_once: number;
  until: string;
}
export interface Bet {
  at: string;
  // Steps of its terms shown so far; null when it has no terms, so it gets nothing.
  level: number | null;
  // Met everything, missed its day, hit what ends it, put away or paused: it gets no more.
  over: string | null;
  far: number;
  used: Amounts;
  // Turns it has had, and whether one is going on now.
  turns: number;
  busy: boolean;
  order: number;
}
export interface Share {
  at: string;
  // What it may use in all so far, and what's left of that.
  may: Amounts;
  left: Amounts;
  // Why it can't have a turn now, or null.
  no: string | null;
}
export interface Split {
  shares: Share[];
  left: Amounts;
  // The next one to work on, and why it's that one; null with why nobody is.
  next: { at: string; why: string } | null;
  why: string;
}
const WHOLE = new Set<Scarce>(["decisions", "people"]);
const cents = (n: number): number => Math.round(n * 100) / 100;
// Below this an agent can't get through a piece of work: turns of 6 to 9 cents ended in seconds with
// nothing done (the first nights on a real business, Jan 1).
export const SMALLEST_TURN = 0.15;
// Of every four turns, one goes to whoever has had the fewest: what looks best early often isn't.
const FRESH = 4;

export const split = (pool: Pool, bets: Bet[], today: string): Split => {
  const used = (k: Scarce) => bets.reduce((n, b) => n + b.used[k], 0);
  const left = Object.fromEntries(SCARCE.map((k) => [k, Math.max(0, cents(pool[k] - used(k)))])) as Amounts;
  // Those with terms, over or not: one ending doesn't make the others' first round bigger.
  const n = Math.max(1, bets.filter((b) => b.level !== null).length);
  // Half of it is for the first round, shared equally, and no bet alone starts with more than a third.
  const first = (k: Scarce): number => ((x) => (WHOLE.has(k) ? (pool[k] > 0 ? Math.max(1, Math.floor(x)) : 0) : x))(Math.min(pool[k] / 3, pool[k] / 2 / n));
  const late = pool.until < today;
  const shares = bets.map((b): Share => {
    const may = Object.fromEntries(SCARCE.map((k) => [k, b.level === null ? 0 : Math.min(pool[k], cents(first(k) * (2 ** (b.level + 1) - 1)))])) as Amounts;
    const mine = Object.fromEntries(SCARCE.map((k) => [k, b.over || late ? 0 : Math.max(0, Math.min(cents(may[k] - b.used[k]), left[k]))])) as Amounts;
    const no = late ? "Its last day has passed." : b.over ? b.over : b.level === null ? "Nobody has said what it has to show, so it gets nothing yet." : b.busy ? "Somebody is on it." : mine.work < SMALLEST_TURN ? (left.work < SMALLEST_TURN ? "The goal's agents' work is used up." : "It has used its round. It gets more once it shows what it has to.") : null;
    return { at: b.at, may, left: mine, no };
  });
  const can = bets.filter((_, i) => shares[i]?.no === null);
  const turns = bets.reduce((t, b) => t + b.turns, 0);
  const busy = bets.filter((b) => b.busy).length;
  const nobody = (why: string): Split => ({ shares, left, next: null, why });
  if (late) return nobody("Its last day has passed.");
  if (busy >= pool.at_once) return nobody(`${busy} ${busy === 1 ? "is" : "are"} being worked on now, and that's the most at once.`);
  if (!can.length) return nobody(bets.length ? "None of them can have a turn now." : "There's nothing to work on yet: add ideas to the goal, each with what it has to show.");
  const fewest = [...can].sort((a, b) => a.turns - b.turns || a.order - b.order)[0] as Bet;
  // Only where some have had fewer: with every one level, it's no reason to pick any.
  const behind = can.some((b) => b.turns > fewest.turns);
  if ((turns % FRESH === FRESH - 1 && behind) || fewest.turns === 0) return { shares, left, next: { at: fewest.at, why: fewest.turns === 0 ? "Nobody has worked on it yet." : "It has had the fewest turns." }, why: "" };
  const best = [...can].sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || b.far - a.far || a.used.decisions - b.used.decisions || a.used.work - b.used.work || a.order - b.order)[0] as Bet;
  return { shares, left, next: { at: best.at, why: best.level ? `It has shown the most: ${best.level} of its steps.` : best.far > 0 ? "It's the furthest along." : "It has used the least." }, why: "" };
};
