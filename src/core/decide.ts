// What to decide first, across every product: one ranked list. Pure, so the portfolio home, a
// product's Inbox, the phone deck, `tract status` and get_portfolio all read the same order and the
// same count.
//
// A decision ranks by two things:
// - What it unblocks. A test that has ended blocks the bet's whole call; a bet that has never been
//   counted can't show a chance of passing, so every line and odds on it waits; a fact only you can
//   vouch for blocks every page that states it, more so the more places say it. Telling people what
//   you shipped, or turning on a check, unblocks less.
// - How soon its bet ends. Of two equal decisions, the one whose bet ends first goes first; a test
//   that's already over is as soon as it gets.
// Ties keep the order they came in (each product's own order, then the products' order), so the
// list is stable as you work through it.

import { writtenOnly } from "./claimtext.ts";
import type { Claim, GateItem } from "./types.ts";

export interface DecisionSource {
  product: string;
  name: string;
  // Days until the product's bet ends; negative once it's over; null with no date.
  daysLeft: number | null;
  items: GateItem[];
}

export interface Decision extends GateItem {
  product: string;
  name: string;
  score: number;
}

// Whole days from `today` to `by` (both YYYY-MM-DD); negative once it's passed.
export const daysLeftOf = (by: string | null | undefined, today: string): number | null => {
  if (!by) return null;
  const t = Date.parse(by.slice(0, 10));
  return Number.isNaN(t) ? null : Math.round((t - Date.parse(today)) / 86_400_000);
};

// A yes only the person can give (a fact no file can prove: a service, support hours, a review by
// a person) is asked for again after this many days. A fact the code proves never expires: the
// commit check re-reads it.
export const RECONFIRM_DAYS = 90;

// A verified fact you vouched for, with your yes older than RECONFIRM_DAYS on `today`: the days since.
export const reconfirmDue = (c: Claim, today: string): number | null => {
  if (c.status !== "verified" || !c.confirmedOn || !writtenOnly(c)) return null;
  const days = daysLeftOf(today, c.confirmedOn.slice(0, 10));
  return days !== null && days >= RECONFIRM_DAYS ? days : null;
};

// The decision that asks for it: kind "fact", its id `fact-again-<claim>`.
export const reconfirmItem = (c: Claim, days: number, places = 0): GateItem => ({
  id: `fact-again-${c.id}`,
  kind: "fact",
  title: `Still true? “${c.text}”`,
  sub: `You said yes ${Math.floor(days / 30)} months ago. Only you can vouch for it.${places > 1 ? ` Your copy says it in ${places} places.` : ""}`,
  ref: { claim: c.id },
  places,
});

// How much a fact you vouch for weighs per place that states it, and the most that adds.
const PER_PLACE = 8;
const PLACES_CAP = 4;

// What each kind of decision unblocks, highest first.
const unblocks = (t: GateItem): number => {
  switch (t.kind) {
    case "call":
      return 100;
    case "bet":
      return 95;
    case "count":
      return 90;
    case "alert":
      return 85;
    case "copy":
      // Approved words waiting to go out come before Claude's words waiting to be read.
      return t.sub.startsWith("Approved") ? 65 : 60;
    case "fact":
      // One with nothing left to point at needs new proof or to go; one only you can vouch for
      // weighs more the more places state it.
      // A yes that's gone old weighs a little less than one never given.
      return t.id.startsWith("fact-lost-") ? 70 : (t.id.startsWith("fact-again-") ? 42 : 50) + PER_PLACE * Math.min(t.places ?? 0, PLACES_CAP);
    case "proposal":
      // Claude's fix to a fact stands in for the fact itself.
      return t.ref?.claim || t.ref?.proposals ? 70 : 55;
    case "find":
      return 45;
    case "change":
      // A pull request waiting on your merge is the lever already built; a proposal to start comes next.
      return t.title.startsWith("Waiting on your merge") ? 68 : t.title.startsWith("Change the product") ? 62 : 48;
    case "asked":
      // People who asked for what shipped: replies drafted for all of them weigh more than one piece of copy.
      return t.ref?.asset ? 66 : 58;
    case "ship":
      return 40;
    case "setup":
      return 30;
    case "advice":
      return 25;
  }
};

// How soon the bet ends, 0 to 30: over is 30, 90 days or more (or no date) is 0.
const HORIZON = 90;
const soonness = (daysLeft: number | null): number => (daysLeft === null ? 0 : 30 * (1 - Math.min(Math.max(daysLeft, 0), HORIZON) / HORIZON));

export const scoreOf = (t: GateItem, daysLeft: number | null): number => Math.round((unblocks(t) + soonness(daysLeft)) * 10) / 10;

export const rankDecisions = (sources: DecisionSource[]): Decision[] =>
  sources
    .flatMap((s) => s.items.map((t) => ({ ...t, product: s.product, name: s.name, score: scoreOf(t, s.daysLeft) })))
    // Array.prototype.sort is stable: equal scores keep the order they came in.
    .sort((a, b) => b.score - a.score);

// One product's own list, in the same order the portfolio puts it.
export const rankItems = <T extends GateItem>(items: T[], daysLeft: number | null): T[] =>
  items
    .map((t) => ({ t, score: scoreOf(t, daysLeft) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.t);
