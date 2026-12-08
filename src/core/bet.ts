// How a bet is going: the reading its number names, every count it's had, its chance of passing
// by its date (chance.ts), its checkpoints, and what happened along the way. Pure: the app, the server, the CLI and
// MCP all read a bet through these, so they never disagree about the number.

import type { Asset, Bet } from "./types.ts";
import { chanceToGet, likelyRange, oddsWords, tooEarly } from "./chance.ts";
import { dayWords } from "./outcomes.ts";
import { bindingOf, isMoney } from "./binding.ts";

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
export const withHistory = (prev: Bet | null, next: Bet): Bet => {
  const tally = [...(prev?.tally ?? [])];
  const c = next.count;
  if (c && (c.n !== prev?.count?.n || c.on !== prev?.count?.on)) {
    if (tally.at(-1)?.on === c.on) tally[tally.length - 1] = { on: c.on, n: c.n };
    else tally.push({ on: c.on, n: c.n });
  }
  const at = c?.n ?? prev?.count?.n;
  const log = next.log.map((e, i) => {
    const was = prev?.log[i];
    // A new call is made at the latest count, unless that count came after it.
    const counted = (c ?? prev?.count)?.on ?? "";
    const fresh = i >= (prev?.log.length ?? 0) && counted.slice(0, 10) <= e.on.slice(0, 10) ? at : undefined;
    const n = e.n ?? (was && was.on === e.on && was.stage === e.stage ? was.n : fresh);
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
  // A weekly rate: n is the week it's judged on (the latest full one, or the average of the last 4),
  // passing means a week at the target, and the chance is that the judged week reaches it.
  per: "week" | null;
  // A rate: how many full weeks are in.
  weeksIn: number | null;
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00`) - Date.parse(`${from.slice(0, 10)}T12:00:00`)) / DAY);

// Money in the pass line or the number ("$500 MRR", "Revenue"): a total of amounts, not a count.
export const isAmount = (bet: { pass?: string; primary?: string; binding?: Bet["binding"] } | null | undefined): boolean =>
  /[$€£]/.test(bet?.pass ?? "") || isMoney(bindingOf({ primary: bet?.primary ?? "", test: { by: "", pass: bet?.pass ?? "" }, binding: bet?.binding }));

// How the bet's number is judged over time: a weekly rate, or a total. From its binding, else its words.
export const perOf = (bet: { pass?: string; primary?: string; binding?: Bet["binding"] } | null | undefined): { per: "week" | null; judge: "latest" | "average" } => {
  const b = bindingOf({ primary: bet?.primary ?? "", test: { by: "", pass: bet?.pass ?? "" }, binding: bet?.binding });
  return { per: b?.per ?? null, judge: b?.judge ?? "latest" };
};

// paceOf's input for a bet, read the same way everywhere: its target, its start, its date, money or
// not, and for a rate the full weeks counted (a count typed by hand is one week's number).
export const paceInput = (bet: Pick<Bet, "primary" | "test" | "log" | "tally"> & { binding?: Bet["binding"] }, n: number, weeks?: number[] | null) => {
  const { per, judge } = perOf({ pass: bet.test?.pass, primary: bet.primary, binding: bet.binding });
  return { n, of: targetOf(bet.test?.pass), start: startOf(bet), by: bet.test?.by ?? "", amount: isAmount({ pass: bet.test?.pass, primary: bet.primary, binding: bet.binding }), per, judge, weeks: per ? (weeks ?? (bet.tally?.length || n ? [n] : [])) : null };
};

// How the test is going. The verdict is the chance of passing (ahead: likely, behind: unlikely);
// under a minimum of evidence it's "early" and says nothing more.
export const paceOf = (x: { n: number; of: number | null; start: string | null; by: string; amount?: boolean; per?: "week" | null; judge?: "latest" | "average"; weeks?: number[] | null }, today: string): Pace => {
  const daysLeft = x.by ? days(today, x.by) : null;
  const daysIn = x.start ? Math.max(0, days(x.start, today)) : null;
  const amount = Boolean(x.amount);
  const per = x.per ?? null;
  const weeks = per ? (x.weeks ?? []) : [];
  const base = { n: x.n, of: x.of, by: x.by, daysIn, daysLeft, chance: null, likely: null, projected: null, rate: null, need: null, amount, per, weeksIn: per ? weeks.length : null };
  if (per) return ratePace(x, base, weeks, x.judge ?? "latest");
  if (x.of && x.n >= x.of) return { ...base, verdict: "passed", chance: 1 };
  if (daysLeft !== null && daysLeft < 0) return { ...base, verdict: "over" };
  if (!x.of || daysLeft === null || daysIn === null) return { ...base, verdict: "unknown" };
  const perDay = x.n / Math.max(daysIn, 1);
  const projected = Math.round(x.n + perDay * daysLeft);
  const need = daysLeft > 0 ? ((x.of - x.n) / daysLeft) * 7 : x.of - x.n;
  const shown = { ...base, projected, rate: perDay * 7, need };
  if (tooEarly(x.n, daysIn)) return { ...shown, verdict: "early" };
  if (amount) return { ...shown, verdict: projected >= x.of * 1.2 ? "ahead" : projected >= x.of ? "on-pace" : "behind" };
  const chance = chanceToGet(x.n, daysIn, daysLeft, x.of - x.n);
  const likely = likelyRange(x.n, daysIn, daysLeft);
  return { ...shown, chance, likely, verdict: chance >= LIKELY ? "ahead" : chance >= EVEN ? "on-pace" : "behind" };
};
// Ahead: likely to pass. Behind: more likely to miss than not. Between, it could go either way.
const LIKELY = 0.75;
const EVEN = 0.4;

// A weekly rate is judged per week, never summed: five weeks of 100 is 100 a week, not 500. It
// passes when the week it's judged on (a full one) reaches the target. The chance is that the judged
// week does, at the rate so far: the same Poisson-Gamma model over the weeks counted (chance.ts).
const ratePace = (x: { n: number; of: number | null; by: string }, base: Omit<Pace, "verdict">, weeks: number[], judge: "latest" | "average"): Pace => {
  const W = weeks.length;
  const S = weeks.reduce((s, v) => s + v, 0);
  if (x.of && W > 0 && x.n >= x.of) return { ...base, verdict: "passed", chance: 1 };
  if (base.daysLeft !== null && base.daysLeft < 0) return { ...base, verdict: "over" };
  if (!x.of || base.daysLeft === null) return { ...base, verdict: "unknown" };
  if (W === 0) return { ...base, verdict: "early", need: x.of };
  const rate = S / W;
  const shown = { ...base, rate, need: x.of };
  if (base.amount) return { ...shown, verdict: rate >= x.of ? "on-pace" : "behind" };
  if (tooEarly(S, W * 7)) return { ...shown, verdict: "early" };
  const k = judge === "average" ? 4 : 1;
  const chance = chanceToGet(S, W * 7, 7 * k, x.of * k);
  const [lo, hi] = likelyRange(S, W * 7, 7 * k);
  const likely: [number, number] = [Math.round((lo - S) / k), Math.round((hi - S) / k)];
  return { ...shown, chance, likely, verdict: chance >= LIKELY ? "ahead" : chance >= EVEN ? "on-pace" : "behind" };
};

export const perWeek = (v: number) => (v >= 10 ? Math.round(v).toString() : v >= 1 ? v.toFixed(1).replace(/\.0$/, "") : v.toFixed(1));

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The chance in a few words: "1 in 8 chance", for a list row.
export const chanceShort = (p: Pace): string | null => (p.chance === null || p.verdict === "passed" ? null : `${oddsWords(p.chance).replace(/^about /, "")} chance`);

// One line on how it's going, plain: "About 1 in 8 chance of reaching 10 by Jan 20. 3 so far, in 14 days."
export const paceWords = (p: Pace): string => {
  if (p.per === "week") return rateWords(p);
  switch (p.verdict) {
    case "passed":
      return `Passed: ${p.n} of ${p.of}.`;
    case "over":
      return `The test is over at ${p.n}${p.of ? ` of ${p.of}` : ""}. Make the call.`;
    case "early":
      return `Too early to tell: ${p.daysIn}d in, ${p.n} so far.`;
    case "unknown":
      return !p.of ? "Write a number in the stop rule to see the chance of passing." : p.daysLeft === null ? "Give the test a date to see the chance of passing." : "Count once to see the chance of passing.";
    case "ahead":
    case "behind":
    case "on-pace":
      if (p.daysLeft === 0) return `Ends today at ${p.n} of ${p.of}.`;
      if (p.amount || p.chance === null) return `${p.n} so far in ${p.daysIn}d. At that rate, about ${p.projected} of ${p.of} by ${dayWords(p.by)}; amounts vary too much to give odds.`;
      return `${upper(oddsWords(p.chance))} chance of reaching ${p.of} by ${dayWords(p.by)}. ${p.n} so far, in ${p.daysIn}d.`;
  }
};

const rateWords = (p: Pace): string => {
  switch (p.verdict) {
    case "passed":
      return `Passed: ${p.n} in a full week, against ${p.of} a week.`;
    case "over":
      return `The test is over at ${p.n} a week${p.of ? `, against ${p.of}` : ""}. Make the call.`;
    case "early":
      if (p.weeksIn) return `Too early to tell: ${p.n} a week so far.`;
      // Weeks have gone by with nothing counted: say what it takes, not "too early".
      return p.daysIn !== null && p.daysIn >= 7 ? "Count a full week to see the chance of passing." : `Too early to tell: no full week yet, ${p.n} so far this week.`;
    case "unknown":
      return !p.of ? "Write a number in the stop rule to see the chance of passing." : "Give the test a date to see the chance of passing.";
    case "ahead":
    case "behind":
    case "on-pace":
      if (p.amount || p.chance === null) return `${p.n} in the latest full week, against ${p.of} a week.`;
      return `${upper(oddsWords(p.chance))} chance a week reaches ${p.of} by ${dayWords(p.by)}. ${p.n} in the latest full week.`;
  }
};

// The secondary detail under the chance: where it likely ends, and the rate it needs.
// "Likely ends between 4 and 9. Needs 3.5 a week, getting 1.5."
export const paceDetail = (p: Pace): string | null => {
  if (!p.likely || p.need === null || p.rate === null || (p.verdict !== "ahead" && p.verdict !== "on-pace" && p.verdict !== "behind")) return null;
  const [lo, hi] = p.likely;
  if (p.per === "week") return `${lo === hi ? `A week likely brings ${lo}.` : `A week likely brings ${lo} to ${hi}.`}${p.need > p.rate ? ` Needs ${perWeek(p.need)} a week, averaging ${perWeek(p.rate)}.` : ""}`;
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
export const checkpointWords = (c: CheckpointState): string =>
  c.state === "missed" ? `Missed the ${dayWords(c.by)} check: ${c.n} of ${c.atLeast}. Your rule says stop.` : c.state === "met" ? `Passed the ${dayWords(c.by)} check: ${c.n} of ${c.atLeast}.` : `Next check: at least ${c.atLeast} by ${dayWords(c.by)}, or stop.`;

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
