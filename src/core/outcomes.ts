// Outcomes: what came back from the world (a visit, a sign-up, a payment, a reply), tied by
// ref to the copy that caused it and, through the bet's primary number, to the bet. No people
// in them: a count or an amount, when, and which tool or person saw it. Pure: the app, the
// server, the CLI and MCP total them through these, so they never disagree (docs/adr/0014).

import type { Bet } from "./types.ts";

export const OUTCOME_KINDS = ["visit", "signup", "payment", "reply", "install", "other"] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];

export interface Outcome {
  id: number;
  product: string;
  ref: string;
  // The copy the ref names, when there is one by that id.
  asset: string | null;
  kind: OutcomeKind;
  // A count (12 visits), or with a currency an amount of money (one payment of 29.5 USD).
  value: number;
  currency: string | null;
  // When it happened in the world (a day or a full time), not when it was recorded.
  observedAt: string;
  // Which tool or person saw it ("Stripe", "Vercel", "you"), and its own id for it, so the
  // same result pulled twice is kept once.
  source: string;
  sourceRef: string | null;
  createdBy: string;
  createdAt: string;
}

// How many of something one outcome is: a payment with an amount is one payment.
export const countOf = (o: Pick<Outcome, "value" | "currency">): number => (o.currency ? 1 : o.value);

export interface Totals {
  // How many of each kind.
  n: Record<OutcomeKind, number>;
  // Money by currency (upper case), from payments with an amount.
  money: Record<string, number>;
  first: string | null;
  last: string | null;
  outcomes: number;
}

const empty = (): Totals => ({ n: { visit: 0, signup: 0, payment: 0, reply: 0, install: 0, other: 0 }, money: {}, first: null, last: null, outcomes: 0 });

export const totalsOf = (outcomes: Pick<Outcome, "kind" | "value" | "currency" | "observedAt">[]): Totals => {
  const t = empty();
  for (const o of outcomes) {
    t.n[o.kind] += countOf(o);
    if (o.currency) t.money[o.currency.toUpperCase()] = (t.money[o.currency.toUpperCase()] ?? 0) + o.value;
    const day = o.observedAt.slice(0, 10);
    if (!t.first || day < t.first) t.first = day;
    if (!t.last || day > t.last) t.last = day;
    t.outcomes += 1;
  }
  return t;
};

// Totals per piece of copy. Outcomes whose ref names no copy are left out.
export const totalsByAsset = (outcomes: Outcome[]): Record<string, Totals> => {
  const by = new Map<string, Outcome[]>();
  for (const o of outcomes) if (o.asset) by.set(o.asset, [...(by.get(o.asset) ?? []), o]);
  return Object.fromEntries([...by].map(([a, os]) => [a, totalsOf(os)]));
};

const WORD: Record<OutcomeKind, [string, string]> = { visit: ["visit", "visits"], signup: ["sign-up", "sign-ups"], payment: ["payment", "payments"], reply: ["reply", "replies"], install: ["install", "installs"], other: ["other result", "other results"] };
const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$", JPY: "¥" };
const round = (v: number) => (Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const moneyWords = (cur: string, v: number): string => (SYMBOL[cur] ? `${SYMBOL[cur]}${round(v)}` : `${round(v)} ${cur}`);
export const kindWords = (kind: OutcomeKind, n: number): string => `${round(n)} ${WORD[kind][n === 1 ? 0 : 1]}`;
export const dayWords = (iso: string): string => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// One plain line: "12 visits · 2 sign-ups · $295 since Dec 6". Payments with an amount show
// as money; null when nothing came back.
const partsOf = (t: Totals): string[] => {
  const parts: string[] = [];
  for (const k of OUTCOME_KINDS) {
    if (k === "payment" && Object.keys(t.money).length) continue;
    if (t.n[k]) parts.push(kindWords(k, t.n[k]));
  }
  for (const [cur, v] of Object.entries(t.money)) parts.push(moneyWords(cur, v));
  return parts;
};
export const totalsLine = (t: Totals, since?: string | null): string | null => {
  if (!t.outcomes) return null;
  const parts = partsOf(t);
  // From when the copy went out, or the first result if one came back before that.
  const out = since?.slice(0, 10) ?? null;
  const from = out && t.first && t.first < out ? t.first : (out ?? t.first);
  return `${parts.join(" · ")}${from ? ` since ${dayWords(from)}` : ""}`;
};

// ---- The bet counts itself ----

// Which outcomes a bet's primary number counts, by its words. Simple and explicit, tried in
// this order: money first ("MRR", "Revenue", "$"), then paying ("Kits sold", "Paying
// landlords"), sign-ups, replies, installs, visits. Null when its words name none of these:
// the person keeps counting by hand.
export type Measure = { kind: OutcomeKind; money: boolean };
const RULES: [RegExp, Measure][] = [
  [/\$|€|£|\b(revenue|mrr|arr|income|earned|dollars?|gmv)\b/, { kind: "payment", money: true }],
  [/\b(sold|sales?|paid|paying|payers?|payments?|purchases?|orders?|customers?|subscribers?|pre-?orders?)\b/, { kind: "payment", money: false }],
  [/\b(sign-?ups?|signed up|registrations?|registered|trials?|accounts?|users?|waitlist)\b/, { kind: "signup", money: false }],
  [/\b(repl(y|ies)|responses?|answers?|answered)\b/, { kind: "reply", money: false }],
  [/\b(installs?|installed|downloads?)\b/, { kind: "install", money: false }],
  [/\b(visits?|visitors?|views?|pageviews?|traffic|clicks?|sessions?)\b/, { kind: "visit", money: false }],
];
export const measureOf = (primary: string | undefined): Measure | null => {
  const p = (primary ?? "").toLowerCase();
  if (!p.trim()) return null;
  return RULES.find(([re]) => re.test(p))?.[1] ?? null;
};

export interface CountStep {
  on: string;
  n: number;
  // "you": the count a person typed that day, which wins on its day. "results": that day's
  // outcomes added to the count before it.
  from: "you" | "results";
  // The outcomes counted that day (ids), so every step traces to what came back.
  outcomes: number[];
}

export interface BetCount {
  n: number;
  on: string;
  from: "you" | "results";
  measure: Measure;
  // Every step, oldest first: the bet's tally, filled in from outcomes.
  tally: CountStep[];
  // What came back since the person last typed a count (all of it when they never did): payments
  // when the number is money, else the count added.
  since: number;
  // Every outcome that counts toward it.
  outcomes: number[];
}

// The bet's count from outcomes. A count a person typed wins on the day it was typed; outcomes
// seen after that day add to it. Outcomes before the test began don't count. Null when the
// primary number names no outcome kind, or none came back and nobody counted.
type Counted = Pick<Outcome, "id" | "kind" | "value" | "currency" | "observedAt">;

// What came back each day: the amount it adds, and which outcomes.
const byDayOf = (counts: Counted[], money: boolean): Map<string, { add: number; ids: number[] }> => {
  const byDay = new Map<string, { add: number; ids: number[] }>();
  for (const o of counts) {
    const d = o.observedAt.slice(0, 10);
    const cur = byDay.get(d) ?? { add: 0, ids: [] };
    cur.add += money ? o.value : countOf(o);
    cur.ids.push(o.id);
    byDay.set(d, cur);
  }
  return byDay;
};

// Day by day: a typed count replaces the running count; results add to it.
type Day = { add: number; ids: number[] };
const stepsOf = (typed: Map<string, number>, byDay: Map<string, Day>, money: boolean) => {
  const tally: CountStep[] = [];
  let since = 0;
  for (const d of [...new Set([...typed.keys(), ...byDay.keys()])].sort()) {
    const got: Day = byDay.get(d) ?? { add: 0, ids: [] };
    const mine = typed.get(d);
    const n = tally.at(-1)?.n ?? 0;
    since = mine === undefined ? since + (money ? got.ids.length : got.add) : 0;
    tally.push(mine === undefined ? { on: d, n: Math.round((n + got.add) * 100) / 100, from: "results", outcomes: got.ids } : { on: d, n: mine, from: "you", outcomes: got.ids });
  }
  return { tally, since };
};

// The test's start: its first call, else the first typed count. With neither, everything counts.
const startDay = (days: (string | undefined)[]): string => days.flatMap((d) => (d ? [d.slice(0, 10)] : [])).sort()[0] ?? "";

export const betCountOf = (bet: Pick<Bet, "primary" | "count" | "tally" | "log"> | null, outcomes: Counted[]): BetCount | null => {
  const measure = measureOf(bet?.primary);
  if (!bet || !measure) return null;
  const typedDays = [...(bet.tally ?? []), ...(bet.count ? [bet.count] : [])];
  const start = startDay([bet.log[0]?.on, ...typedDays.map((t) => t.on)]);
  const counts = outcomes.filter((o) => o.kind === measure.kind && (!measure.money || o.currency) && o.observedAt.slice(0, 10) >= start);
  if (!counts.length) return null;
  const { tally, since } = stepsOf(new Map(typedDays.map((t) => [t.on.slice(0, 10), t.n])), byDayOf(counts, measure.money), measure.money);
  const last = tally.at(-1);
  if (!last) return null;
  return { n: last.n, on: last.on, from: last.from, measure, tally, since, outcomes: counts.map((o) => o.id) };
};

// Where the count came from, in a line: "3 payments came back by ref" or "You counted 5 Dec 3, + 2 payments since".
export const countWords = (c: BetCount): string => {
  const what = (n: number) => (c.measure.money ? kindWords("payment", n) : kindWords(c.measure.kind, n));
  const typedAt = [...c.tally].reverse().find((s) => s.from === "you");
  if (!typedAt) return `From ${what(c.since)} that came back by ref`;
  return c.since ? `You counted ${typedAt.n} ${dayWords(typedAt.on)}, + ${what(c.since)} since` : `You counted it ${dayWords(typedAt.on)}`;
};

// ---- Pulling results on a schedule ----

// The most a product's results pulls may spend in a day (24 hours), enforced in src/canvas/results.ts.
export const PULL_CEILING_USD = 0.25;

// The results line without "since": "31 visits · $98". Null when nothing came back.
export const shortLine = (t: Totals): string | null => (t.outcomes ? partsOf(t).join(" · ") : null);

// What came back, said as counts, payments first: "2 payments ($98) · 31 visits". For "… came back since Tuesday".
export const cameBackWords = (t: Totals): string | null => {
  if (!t.outcomes) return null;
  const money = Object.entries(t.money).map(([cur, v]) => moneyWords(cur, v));
  // What matters most first: money, then people who signed up or answered, then traffic.
  const order: OutcomeKind[] = ["payment", "signup", "reply", "install", "visit", "other"];
  return order.filter((k) => t.n[k])
    .map((k) => (k === "payment" && money.length ? `${kindWords(k, t.n[k])} (${money.join(", ")})` : kindWords(k, t.n[k])))
    .join(" · ");
};

// A time the database wrote ("2026-12-06 09:30:00", UTC) or an ISO time, in milliseconds.
export const atMs = (at: string): number => Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(at) ? at : `${at.replace(" ", "T")}Z`);

export interface PullSummary {
  // The latest pull, whether it worked or not.
  last: { at: string; ok: boolean; recorded: number; note: string; missing: string[]; costUsd: number | null } | null;
  // Spent on pulls in the last 24 hours, and the most it may.
  spent: number;
  ceiling: number;
}

// Spent by the pulls in the 24 hours before `now`.
export const spentInDay = (pulls: { at: string; costUsd: number | null }[], now: number): number =>
  Math.round(pulls.filter((p) => now - atMs(p.at) < 86_400_000).reduce((s, p) => s + (p.costUsd ?? 0), 0) * 10_000) / 10_000;

const agoWords = (ms: number): string => {
  const m = Math.round(ms / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};
const cents = (usd: number): string => (usd < 0.01 && usd > 0 ? "under 1¢" : `$${usd.toFixed(2)}`);

// The last pull in a line: "Pulled 3 hours ago · 2 new · $0.03 of $0.25 a day".
export const pullWords = (p: PullSummary, now: number): string => {
  if (!p.last) return "Not pulled yet";
  const recorded = p.last.recorded ? `${p.last.recorded} new` : "nothing new";
  const what = p.last.ok ? recorded : "didn't finish";
  return `Pulled ${agoWords(now - atMs(p.last.at))} · ${what} · ${cents(p.spent)} of ${cents(p.ceiling)} a day`;
};
