// How a bet is going: the reading its number names, every count it's had, whether it's on pace
// to pass by its date, and what happened along the way. Pure: the app, the server, the CLI and
// MCP all read a bet through these, so they never disagree about the number.

import type { Asset, Bet } from "./types.ts";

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
  // Where it lands by the date at the rate so far.
  projected: number | null;
  // Per week: what it's getting, and what it needs from here to pass.
  rate: number | null;
  need: number | null;
  daysIn: number | null;
  daysLeft: number | null;
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00`) - Date.parse(`${from.slice(0, 10)}T12:00:00`)) / DAY);

const judged = (projected: number, of: number): PaceVerdict => {
  if (projected >= of * 1.2) return "ahead";
  return projected >= of ? "on-pace" : "behind";
};

export const paceOf = (x: { n: number; of: number | null; start: string | null; by: string }, today: string): Pace => {
  const daysLeft = x.by ? days(today, x.by) : null;
  const daysIn = x.start ? Math.max(0, days(x.start, today)) : null;
  const base = { n: x.n, of: x.of, daysIn, daysLeft, projected: null, rate: null, need: null };
  if (x.of && x.n >= x.of) return { ...base, verdict: "passed" };
  if (daysLeft !== null && daysLeft < 0) return { ...base, verdict: "over" };
  if (!x.of || daysLeft === null || daysIn === null) return { ...base, verdict: "unknown" };
  const perDay = x.n / Math.max(daysIn, 1);
  const projected = Math.round(x.n + perDay * daysLeft);
  const shown = { ...base, projected, rate: perDay * 7, need: daysLeft > 0 ? ((x.of - x.n) / daysLeft) * 7 : x.of - x.n };
  // Under three days, or a week with nothing counted, says nothing about the rate yet.
  return { ...shown, verdict: daysIn < 3 || (x.n === 0 && daysIn < 7) ? "early" : judged(projected, x.of) };
};

export const perWeek = (v: number) => {
  if (v >= 10) return Math.round(v).toString();
  return v >= 1 ? v.toFixed(1).replace(/\.0$/, "") : v.toFixed(1);
};

// One line on how it's going, plain: "Behind: on pace for 4 of 10. Needs 2 a week, getting 0.5."
export const paceWords = (p: Pace): string => {
  switch (p.verdict) {
    case "passed":
      return `Passed: ${p.n} of ${p.of}.`;
    case "over":
      return `The test is over at ${p.n}${p.of ? ` of ${p.of}` : ""}. Make the call.`;
    case "early":
      return `Too early to tell: ${p.daysIn}d in, ${p.n} so far.`;
    case "unknown":
      if (!p.of) return "Write a number in the stop rule to see the pace.";
      return p.daysLeft === null ? "Give the test a date to see the pace." : "Count once to see the pace.";
    case "behind":
      return `Behind: on pace for ${p.projected} of ${p.of}. Needs ${perWeek(p.need ?? 0)} a week, getting ${perWeek(p.rate ?? 0)}.`;
    case "on-pace":
      return `On pace for ${p.projected} of ${p.of}.`;
    case "ahead":
      return `Ahead: on pace for ${p.projected} of ${p.of}.`;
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
