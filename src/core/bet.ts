// How a bet is going: the reading its number names, every count it's had, its chance of passing
// by its date (chance.ts), its checkpoints, and what happened along the way. Pure: the app, the server, the CLI and
// MCP all read a bet through these, so they never disagree about the number.

import type { Asset, Bet } from "./types.ts";
import { chanceToGet, likelyRange, oddsWords, tooEarly } from "./chance.ts";
import { dayWords, measureOf } from "./outcomes.ts";

const DAY = 86_400_000;
export type Tally = { on: string; n: number };

// The number a pass line names: "10 paying landlords" is 10.
export const targetOf = (pass: string | undefined): number | null => {
  const n = Number(/\d+/.exec(pass ?? "")?.[0] ?? NaN);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const letters = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

// The reading a bet's number names. Its exact label wins; otherwise one whose letters the
// other's contain ("Paying landlords" finds "paying"). Null when nothing measures it.
export const primaryOf = <R extends { label: string }>(primary: string | undefined, readings: R[]): R | null => {
  const want = letters(primary ?? "");
  if (!want) return null;
  return readings.find((r) => letters(r.label) === want) ?? readings.find((r) => letters(r.label).length > 2 && (want.includes(letters(r.label)) || letters(r.label).includes(want))) ?? null;
};

// A bet as it's about to be saved, keeping what only the server keeps: every count it's had
// (one per day, the day's last), and on each call the count it was made at.
// Every count it's had, one per day (the day's last): a new count replaces today's.
const tallied = (prev: Bet | null, c: Bet["count"]): Tally[] => {
  const tally = [...(prev?.tally ?? [])];
  if (!c || (c.n === prev?.count?.n && c.on === prev.count.on)) return tally;
  return tally.at(-1)?.on === c.on ? [...tally.slice(0, -1), { on: c.on, n: c.n }] : [...tally, { on: c.on, n: c.n }];
};

export const withHistory = (prev: Bet | null, next: Bet): Bet => {
  const tally = tallied(prev, next.count);
  const latest = next.count ?? prev?.count;
  const log = next.log.map((e, i) => {
    const was = prev?.log[i];
    // A new call is made at the latest count, unless that count came after it.
    const fresh = i >= (prev?.log.length ?? 0) && (latest?.on ?? "").slice(0, 10) <= e.on.slice(0, 10) ? latest?.n : undefined;
    const n = e.n ?? (was?.on === e.on && was.stage === e.stage ? was.n : fresh);
    return n === undefined ? e : { ...e, n };
  });
  return { ...next, log, ...(tally.length ? { tally: tally.slice(-400) } : {}) };
};

// When this run of the test began: the last time it was (re)started, else its first count.
export const startOf = (bet: Pick<Bet, "log" | "tally">): string | null => {
  const ok = (d: string | undefined): d is string => Boolean(d && !Number.isNaN(Date.parse(d.slice(0, 10))));
  const back = [...bet.log].reverse().find((e, i, all) => e.stage === "testing" && all[i + 1]?.stage === "killed");
  if (ok(back?.on)) return back.on.slice(0, 10);
  const firsts = [bet.log[0]?.on, bet.tally?.[0]?.on].filter(ok).map((d) => d.slice(0, 10));
  return firsts.sort()[0] ?? null;
};

export type PaceVerdict = "passed" | "ahead" | "on-pace" | "behind" | "early" | "over" | "unknown";
export interface Pace {
  verdict: PaceVerdict;
  n: number;
  of: number | null;
  by: string;
  // The chance of reaching the number by the date, 0 to 1, from the counts so far (chance.ts).
  // Null when there's nothing honest to say yet, or the number is money.
  chance: number | null;
  // Where the count likely ends by the date (10th to 90th percentile).
  likely: [number, number] | null;
  // Where it lands by the date on a straight line at the rate so far. A detail, not the verdict.
  projected: number | null;
  // Per week: what it's getting, and what it needs from here to pass.
  rate: number | null;
  need: number | null;
  daysIn: number | null;
  daysLeft: number | null;
  // The number is money: amounts aren't counts, so there are no odds, only the straight line.
  amount: boolean;
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00`) - Date.parse(`${from.slice(0, 10)}T12:00:00`)) / DAY);

// Money in the pass line or the number ("$500 MRR", "Revenue"): a total of amounts, not a count.
export const isAmount = (bet: { pass?: string; primary?: string } | null | undefined): boolean => /[$€£]/.test(bet?.pass ?? "") || Boolean(measureOf(bet?.primary)?.money);

// How the test is going. The verdict is the chance of passing (ahead: likely, behind: unlikely);
// under a minimum of evidence it's "early" and says nothing more.
const baseOf = (x: { n: number; of: number | null; start: string | null; by: string; amount?: boolean }, today: string) => ({
  n: x.n,
  of: x.of,
  by: x.by,
  daysIn: x.start ? Math.max(0, days(x.start, today)) : null,
  daysLeft: x.by ? days(today, x.by) : null,
  chance: null,
  likely: null,
  projected: null,
  rate: null,
  need: null,
  amount: Boolean(x.amount),
});

export const paceOf = (x: { n: number; of: number | null; start: string | null; by: string; amount?: boolean }, today: string): Pace => {
  const base = baseOf(x, today);
  const { daysIn, daysLeft, amount } = base;
  if (x.of && x.n >= x.of) return { ...base, verdict: "passed", chance: 1 };
  if (daysLeft !== null && daysLeft < 0) return { ...base, verdict: "over" };
  if (!x.of || daysLeft === null || daysIn === null) return { ...base, verdict: "unknown" };
  const perDay = x.n / Math.max(daysIn, 1);
  const projected = Math.round(x.n + perDay * daysLeft);
  const need = daysLeft > 0 ? ((x.of - x.n) / daysLeft) * 7 : x.of - x.n;
  const shown = { ...base, projected, rate: perDay * 7, need };
  if (tooEarly(x.n, daysIn)) return { ...shown, verdict: "early" };
  // Amounts aren't counts: no odds, only the straight line.
  if (amount) return { ...shown, verdict: band(projected / x.of, 1.2, 1) };
  const chance = chanceToGet(x.n, daysIn, daysLeft, x.of - x.n);
  return { ...shown, chance, likely: likelyRange(x.n, daysIn, daysLeft), verdict: band(chance, LIKELY, EVEN) };
};
const band = (v: number, ahead: number, onPace: number): PaceVerdict => {
  if (v >= ahead) return "ahead";
  return v >= onPace ? "on-pace" : "behind";
};
// Ahead: likely to pass. Behind: more likely to miss than not. Between, it could go either way.
const LIKELY = 0.75;
const EVEN = 0.4;

export const perWeek = (v: number) => {
  if (v >= 10) return Math.round(v).toString();
  return v >= 1 ? v.toFixed(1).replace(/\.0$/, "") : v.toFixed(1);
};

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The chance in a few words: "1 in 8 chance", for a list row.
export const chanceShort = (p: Pace): string | null => (p.chance === null || p.verdict === "passed" ? null : `${oddsWords(p.chance).replace(/^about /, "")} chance`);

// How a test with a rate is going: the odds, or for money the straight line.
const chanceWords = (p: Pace): string => {
  if (p.daysLeft === 0) return `Ends today at ${p.n} of ${p.of}.`;
  if (p.amount || p.chance === null) return `${p.n} so far in ${p.daysIn}d. At that rate, about ${p.projected} of ${p.of} by ${dayWords(p.by)}; amounts vary too much to give odds.`;
  return `${upper(oddsWords(p.chance))} chance of reaching ${p.of} by ${dayWords(p.by)}. ${p.n} so far, in ${p.daysIn}d.`;
};

// One line on how it's going, plain: "About 1 in 8 chance of reaching 10 by Jan 20. 3 so far, in 14 days."
export const paceWords = (p: Pace): string => {
  switch (p.verdict) {
    case "passed":
      return `Passed: ${p.n} of ${p.of}.`;
    case "over":
      return `The test is over at ${p.n}${p.of ? ` of ${p.of}` : ""}. Make the call.`;
    case "early":
      return `Too early to tell: ${p.daysIn}d in, ${p.n} so far.`;
    case "unknown":
      if (!p.of) return "Write a number in the stop rule to see the chance of passing.";
      return p.daysLeft === null ? "Give the test a date to see the chance of passing." : "Count once to see the chance of passing.";
    case "ahead":
    case "on-pace":
    case "behind":
      return chanceWords(p);
  }
};

// The secondary detail under the chance: where it likely ends, and the rate it needs.
// "Likely ends between 4 and 9. Needs 3.5 a week, getting 1.5."
export const paceDetail = (p: Pace): string | null => {
  if (!p.likely || p.need === null || p.rate === null || (p.verdict !== "ahead" && p.verdict !== "on-pace" && p.verdict !== "behind")) return null;
  const [lo, hi] = p.likely;
  const range = lo === hi ? `Likely ends at ${lo}.` : `Likely ends between ${lo} and ${hi}.`;
  return p.need > p.rate ? `${range} Needs ${perWeek(p.need)} a week, getting ${perWeek(p.rate)}.` : range;
};

// ---- Checkpoints: earlier checks on the way ----

export type BetCheckpoint = { by: string; atLeast: number };
export type CheckpointState = BetCheckpoint & {
  // The count on the day (the last one counted on or before it); null while it's still ahead.
  n: number | null;
  // later: still ahead. met: reached it. missed: fell short and no call has been made since.
  // called: fell short, and a call came after (test longer, keep going): you've answered it.
  state: "later" | "met" | "missed" | "called";
};

// Every checkpoint of this run of the test, oldest first, with how it went. The count on a
// checkpoint's day comes from the tally; with no tally (a tool's reading counts it), today's count
// stands in, since a count that's short now was short then.
export const checkpointsOf = (bet: Pick<Bet, "checkpoints" | "log" | "tally"> | null | undefined, n: number, today: string, tally: Tally[] = bet?.tally ?? []): CheckpointState[] => {
  if (!bet?.checkpoints?.length) return [];
  const since = startOf({ log: bet.log, tally });
  return [...bet.checkpoints]
    .filter((c) => !since || c.by >= since)
    .sort((a, b) => a.by.localeCompare(b.by))
    .map((c): CheckpointState => {
      if (c.by >= today) return { ...c, n: null, state: "later" };
      const at = tally.length ? ([...tally].reverse().find((t) => t.on.slice(0, 10) <= c.by)?.n ?? 0) : n;
      if (at >= c.atLeast) return { ...c, n: at, state: "met" };
      const called = bet.log.some((e) => e.on.slice(0, 10) > c.by);
      return { ...c, n: at, state: called ? "called" : "missed" };
    });
};

// The checkpoint a person should see now: one missed and unanswered, else the next one ahead.
export const nextCheckpoint = (all: CheckpointState[]): CheckpointState | null => all.find((c) => c.state === "missed") ?? all.find((c) => c.state === "later") ?? null;

// "Check: at least 3 by Jan 15, or stop." / "Missed the Jan 15 check: 1 of 3. Your rule says stop."
export const checkpointWords = (c: CheckpointState): string => {
  switch (c.state) {
    case "missed":
      return `Missed the ${dayWords(c.by)} check: ${c.n} of ${c.atLeast}. Your rule says stop.`;
    case "met":
      return `Passed the ${dayWords(c.by)} check: ${c.n} of ${c.atLeast}.`;
    case "later":
    case "called":
      return `Next check: at least ${c.atLeast} by ${dayWords(c.by)}, or stop.`;
  }
};

export type Moment =
  | { kind: "count"; on: string; n: number; was: number; after: string[] }
  | { kind: "call"; on: string; stage: Bet["stage"]; why: string; n: number | null }
  | { kind: "published"; on: string; title: string; asset: string };

// What happened on the bet, newest first. Each count that went up names the copy that went
// out in the week before it: not proof, but the first place to look for what moved it.
export const momentsOf = (bet: Pick<Bet, "log" | "tally">, assets: Pick<Asset, "id" | "title" | "kind" | "published">[]): Moment[] => {
  const out: Moment[] = [];
  const shipped = assets.flatMap((a) => (a.published?.on ? [{ on: a.published.on.slice(0, 10), title: a.title || a.kind, asset: a.id }] : []));
  const since = startOf(bet);
  for (const s of shipped) if (!since || s.on >= since) out.push({ kind: "published", ...s });
  let was = 0;
  for (const t of bet.tally ?? []) {
    if (t.n !== was) out.push({ kind: "count", on: t.on, n: t.n, was, after: t.n > was ? shipped.filter((s) => s.on <= t.on && days(s.on, t.on) <= 7).map((s) => s.title) : [] });
    was = t.n;
  }
  for (const e of bet.log) out.push({ kind: "call", on: e.on.slice(0, 10), stage: e.stage, why: e.why, n: e.n ?? null });
  const rank = { call: 0, count: 1, published: 2 };
  return out.sort((a, b) => b.on.localeCompare(a.on) || rank[a.kind] - rank[b.kind]);
};

// A test still running whose date has passed: the call is due.
export const testEnded = (b: Pick<Bet, "stage" | "test"> | null | undefined, today: string): boolean => b?.stage === "testing" && Boolean(b.test?.by) && (b.test?.by ?? "") < today;
