// Where ideas stand beside each other: which one is ahead and why, and one scale for what they could
// all earn. Pure, and worked out from the pages and the guesses each time: nothing here is kept.

import { workOut, type Sums } from "./ideas.ts";

export interface Stand {
  // Pages Tract opened and found the words on, each counted once.
  for: number;
  against: number;
  sums: Sums | null;
}

// What an idea leaves in a month if its guesses hold; null when nobody has made them.
export const leftOf = (s: Stand): number | null => (s.sums ? workOut(s.sums).left : null);
// The same with half as many buying, and with twice as many (never more than everyone).
export const rangeOf = (s: Stand): [number, number] | null =>
  s.sums && [workOut({ ...s.sums, buy: s.sums.buy / 2 }).left, workOut({ ...s.sums, buy: Math.min(100, s.sums.buy * 2) }).left];

// ---- who's ahead

export type Tier = "backed" | "open" | "behind";
export const TIERS: Tier[] = ["backed", "open", "behind"];
// Pages first. More for it than against is ahead of nobody knowing, which is ahead of more against.
// One that loses money on its own guesses is behind whatever pages say.
export const tierOf = (s: Stand): Tier => (s.against > s.for || (leftOf(s) ?? 1) <= 0 ? "behind" : s.for > s.against ? "backed" : "open");
export const TIER_WORDS: Record<Tier, string> = { backed: "More pages for it than against", open: "Not settled by any page", behind: "More against it, or losing money" };
export const RULE = "Pages first, then money. An idea with more pages for it than against is ahead of one no page has settled, and that's ahead of one with more against it or one that loses money. Within each, what's left in a month decides. A page counts once Tract has opened it and found the words.";

// Below zero when a stands ahead of b. The same standing is 0, so a stable sort keeps the order they came in.
export const byStanding = (a: Stand, b: Stand): number => TIERS.indexOf(tierOf(a)) - TIERS.indexOf(tierOf(b)) || (leftOf(b) ?? -Infinity) - (leftOf(a) ?? -Infinity) || b.for - b.against - (a.for - a.against) || 0;

// What can be said of the one in front. "pages": pages put it there. "guesses": only its numbers do.
// "alone": there's nothing to be ahead of. Null: nothing sets one apart, or the best of them is behind.
export type Lead = "pages" | "guesses" | "alone" | null;
export const leadOf = (sorted: Stand[]): Lead => {
  const [first, second] = sorted;
  if (!first || tierOf(first) === "behind") return null;
  if (!second) return "alone";
  if (byStanding(first, second) === 0) return null;
  return tierOf(first) === "backed" ? "pages" : leftOf(first) === null ? null : "guesses";
};
export const LEAD_WORDS: Record<NonNullable<Lead>, string> = { pages: "Strongest so far", guesses: "Ahead, on guesses alone", alone: "The only one so far" };

// ---- what was wanted

// A monthly amount somebody said they want to make, in their own words: "Earn $500 a month". A price
// that happens to be monthly ("shops would pay $90 a month") isn't one, and nor is "$2,000 this winter".
export const wantedAMonth = (goal: string): number | null => {
  const m = /\b(?:earn|earning|make|making|clear|net|reach|hit|get to|bring in|bringing in|take home)\b[^$.,;]{0,24}\$\s?(\d[\d,]*(?:\.\d+)?)(k?)\s*(?:a|per|each|every|\/)\s*(?:month|mo)\b/i.exec(goal);
  const n = m ? Number(m[1]?.replaceAll(",", "")) * (m[2] ? 1000 : 1) : 0;
  return n > 0 && Number.isFinite(n) ? n : null;
};

// ---- one scale for all of them

export interface Scale {
  from: number;
  to: number;
  // Null when it's even. When one idea dwarfs the rest it's drawn tighter the further from nothing, and
  // this is about where that starts.
  unit: number | null;
  ticks: number[];
}
const bend = (s: Pick<Scale, "unit">, v: number) => (s.unit ? Math.asinh(v / s.unit) : v);
const unbend = (s: Pick<Scale, "unit">, v: number) => (s.unit ? Math.sinh(v) * s.unit : v);
const step = (room: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(room, 1e-9)));
  return ([1, 2, 2.5, 5, 10].find((k) => k * p >= room) ?? 10) * p;
};
export const scaleOf = (values: number[], ticks = 6): Scale => {
  // No amounts, so none are named: only which side of nothing is which.
  if (!values.some((v) => v !== 0)) return { from: -18, to: 82, unit: null, ticks: [0] };
  const sizes = values.map(Math.abs).filter((v) => v > 0).sort((a, b) => a - b);
  const usual = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const unit = sizes.length > 3 && (sizes.at(-1) ?? 0) > 12 * usual ? usual : null;
  const [low, high] = [bend({ unit }, Math.min(0, ...values)), bend({ unit }, Math.max(0, ...values))];
  // Always some room below nothing: losing money has to have somewhere to be.
  const wide = high - low;
  const [from, to] = [unbend({ unit }, Math.min(low - wide * 0.04, -wide * 0.14)), unbend({ unit }, high > 0 ? high + wide * 0.06 : wide * 0.3)];
  if (unit) {
    const powers = Array.from({ length: 12 }, (_, i) => 10 ** i).flatMap((p) => [-p, p]).filter((v) => v >= from && v <= to && Math.abs(v) >= unit / 10);
    return { from, to, unit, ticks: [0, ...powers].sort((x, y) => x - y) };
  }
  const by = step((to - from) / ticks);
  return { from, to, unit, ticks: Array.from({ length: Math.floor(to / by) - Math.ceil(from / by) + 1 }, (_, i) => (Math.ceil(from / by) + i) * by) };
};
// Where a number is along it, 0 to 100, and back.
export const placeOf = (s: Scale, v: number): number => Math.min(100, Math.max(0, ((bend(s, v) - bend(s, s.from)) / (bend(s, s.to) - bend(s, s.from))) * 100));
export const valueAt = (s: Scale, place: number): number => unbend(s, bend(s, s.from) + (Math.min(100, Math.max(0, place)) / 100) * (bend(s, s.to) - bend(s, s.from)));
// How many in 100 would have to buy for an idea to stand at `left`: null when no number of them moves it.
export const buyFor = (s: Sums, left: number): number | null => {
  const each = (s.people * s.price) / 100;
  if (each <= 0) return null;
  const buy = Math.min(100, Math.max(0, (left + s.cost) / each));
  const by = buy < 3 ? 0.1 : buy < 20 ? 0.5 : 1;
  return Math.round(Math.round(buy / by) * by * 10) / 10;
};
