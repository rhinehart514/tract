// What a bet has to show to go on, said before it begins: its own evidence by its own day, because what
// proves a sale isn't what proves a search page (docs/adr/0058). Nobody writes whether it was met. It's
// worked out from the numbers each time, and what can't be counted says so. Pure.

import { shortDay } from "./dates.ts";
import { kindWords, OUTCOME_KINDS, type OutcomeKind } from "./outcomes.ts";

export interface Test {
  // An outcome kind, one of OWN below, a number this business reads (clicks), or a tool's own event.
  of: string;
  at_least?: number | undefined;
  at_most?: number | undefined;
  // For a number read from a site: only on this page.
  page?: string | undefined;
  // As so many in every 100 of these, once there are at least this many of them to go by.
  out_of?: { of: string; at_least: number } | undefined;
  // What each one may have cost, in dollars, all of the bet's spending counted.
  each_under?: number | undefined;
}
export interface Step {
  if: Test[];
  by: string;
}
export interface Terms {
  steps: Step[];
  // Any one of these ends it, whatever else is going well.
  stop: Test[];
}
// Counted here and nowhere else: people found and not ruled out, people something was sent to, pages
// found to say so, and dollars.
export const OWN = { people: "people found", reached: "people written to", for: "pages that back it", against: "pages against it", earned: "dollars earned", spent: "dollars spent" } as const;
export const ofWords = (of: string): string => (Object.hasOwn(OWN, of) ? OWN[of as keyof typeof OWN] : (OUTCOME_KINDS as readonly string[]).includes(of) ? kindWords(of as OutcomeKind, 2).replace(/^2 /, "") : of.replace(/_/g, " "));
const DOLLARS = new Set(["earned", "spent"]);
const amount = (of: string, n: number): string => (DOLLARS.has(of) ? `$${round(n)} ${of}` : `${round(n).toLocaleString("en-US")} ${ofWords(of)}`);
const round = (n: number): number => Math.round(n * 100) / 100;

// `n`: how many so far. `word`: how many of those rest on an agent's word alone. Null: nothing counts it here.
export type Count = { n: number; word: number } | null;
export type Counts = (of: string, page?: string) => Count;
export interface Checked {
  test: Test;
  says: string;
  // null: it can't be told.
  met: boolean | null;
  // How far along, 0 to 1, for one that asks for enough of something.
  far: number;
}
export const wantsWords = (t: Test): string => {
  const on = t.page ? ` on ${t.page}` : "";
  const some = t.at_least !== undefined ? `at least ${t.out_of ? `${t.at_least} in 100` : amount(t.of, t.at_least)}` : t.at_most !== undefined ? `at most ${t.out_of ? `${t.at_most} in 100` : amount(t.of, t.at_most)}` : "";
  return [`${some}${t.out_of ? ` ${ofWords(t.out_of.of)} ${t.out_of.of === t.of ? "" : `giving ${ofWords(t.of)}`}, from ${t.out_of.at_least} or more`.replace(/\s+,/, ",") : ""}${on}`, t.each_under === undefined ? "" : `each costing under $${t.each_under}`].filter(Boolean).join(", ");
};
const check = (t: Test, counts: Counts): Checked => {
  const c = counts(t.of, t.page);
  const base = { test: t };
  if (!c) return { ...base, met: null, far: 0, says: `${wantsWords(t)}: nothing here counts ${ofWords(t.of)} yet` };
  let value = c.n;
  let so = amount(t.of, c.n);
  if (t.out_of) {
    const all = counts(t.out_of.of, t.page);
    if (!all) return { ...base, met: null, far: 0, says: `${wantsWords(t)}: nothing here counts ${ofWords(t.out_of.of)} yet` };
    // Few can't say what share of many it would be.
    if (all.n < t.out_of.at_least) return { ...base, met: false, far: Math.min(0.9, all.n / t.out_of.at_least), says: `${wantsWords(t)}: ${amount(t.out_of.of, all.n)} so far, too few to go by` };
    value = (c.n / all.n) * 100;
    so = `${so} from ${amount(t.out_of.of, all.n)}`;
  }
  const enough = (t.at_least === undefined || value >= t.at_least) && (t.at_most === undefined || value <= t.at_most);
  const spent = counts("spent")?.n ?? 0;
  const each = t.each_under === undefined ? null : c.n > 0 ? spent / c.n : null;
  const cheap = t.each_under === undefined || (each !== null && each < t.each_under);
  return { ...base, met: enough && cheap, far: t.at_least ? Math.min(1, value / t.at_least) : enough ? 1 : 0, says: `${wantsWords(t)}: ${so} so far${each === null ? "" : `, $${round(each)} each`}${c.word ? ` (${c.word} on an agent's word)` : ""}` };
};

export interface Judged {
  // How many steps it has shown, in a row from the first: what it's given more for.
  level: number;
  is: "open" | "met" | "late" | "stop" | "blind";
  says: string;
  // How far along the step it's on is, 0 to 1.
  far: number;
  next: { by: string; tests: Checked[] } | null;
  steps: { by: string; met: boolean; tests: Checked[] }[];
  stop: Checked[];
}
export const judge = (t: Terms, counts: Counts, today: string): Judged => {
  const steps = t.steps.map((s) => ((tests) => ({ by: s.by, tests, met: tests.every((x) => x.met === true) }))(s.if.map((x) => check(x, counts))));
  const stop = t.stop.map((x) => check(x, counts));
  const first = steps.findIndex((s) => !s.met);
  const level = first < 0 ? steps.length : first;
  const now = steps[level];
  const base = { level, steps, stop, next: now ? { by: now.by, tests: now.tests } : null, far: now ? now.tests.reduce((n, x) => n + x.far, 0) / now.tests.length : 1 };
  const ends = stop.find((x) => x.met);
  if (ends) return { ...base, is: "stop", says: `What was said would end it has happened: ${ends.says}.` };
  if (!now) return { ...base, is: "met", says: "It has shown everything that was asked of it." };
  const left = now.tests.filter((x) => x.met !== true).map((x) => x.says).join("; ");
  if (now.by < today) return { ...base, is: "late", says: `Its day was ${shortDay(now.by)} and it isn't there: ${left}.` };
  if (now.tests.some((x) => x.met === null)) return { ...base, is: "blind", says: `It can't be told yet: ${left}.` };
  return { ...base, is: "open", says: `By ${shortDay(now.by)}: ${left}.` };
};
export const termsWords = (t: Terms): string => [...t.steps.map((s, i) => `${i === 0 ? "To go on" : "Then"}, by ${shortDay(s.by)}: ${s.if.map(wantsWords).join("; ")}.`), ...(t.stop.length ? [`Stops if: ${t.stop.map(wantsWords).join("; or ")}.`] : [])].join("\n");
