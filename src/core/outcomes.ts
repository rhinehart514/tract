// Outcomes: what came back from the world (a visit, a sign-up, a payment, a reply), tied by
// ref to the copy that caused it and, through the bet's primary number, to the bet. No people
// in them: a count or an amount, when, and which tool or person saw it. Pure: the app, the
// server, the CLI and MCP total them through these, so they never disagree (docs/adr/0014).

import type { Bet } from "./types.ts";

// "cancel": a subscription someone ended (it moves their relationship to "left", src/core/relationships.ts).
// booking, call, donation, listing and subscriber: what bets that aren't sales count. A donation
// can carry an amount, like a payment.
export const OUTCOME_KINDS = ["visit", "signup", "payment", "reply", "install", "cancel", "booking", "call", "donation", "listing", "subscriber", "other"] as const;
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
  // The tool's own anonymous id for who or what it's about (a visitor id, a subscription id), so
  // people can be counted once and a subscription followed. Never a name or an email.
  key?: string | null;
  // A tool's own event by name ("saved_search"), when a bet counts one.
  event?: string | null;
  createdBy: string;
  createdAt: string;
  // A person said it isn't real (src/signal/outcomes.ts remove): it counts for nothing until they take that back.
  removedAt?: string | null;
}

// Where a result came from: Tract's own pull from a tool the person granted, an agent's record_outcome,
// or a person adding it by hand. Self-reported by the process that stored it, and shown wherever
// results are listed so a forged one stands out; a person can say any one isn't real.
export const PULLED_BY = "Tract pull";
export type ResultOrigin = "pulled" | "agent" | "person";
export const originOf = (o: Pick<Outcome, "createdBy">): ResultOrigin => (o.createdBy === PULLED_BY ? "pulled" : o.createdBy === "you" ? "person" : "agent");
export const ORIGIN_WORDS: Record<ResultOrigin, string> = { pulled: "pulled from a tool", agent: "recorded by an agent", person: "added by a person" };
// How many of these results an agent recorded on its own word, for the bet's count.
export const fromAgents = (outcomes: Pick<Outcome, "id" | "createdBy">[], ids: number[]): number => {
  const counted = new Set(ids);
  return outcomes.filter((o) => counted.has(o.id) && originOf(o) === "agent").length;
};

// Kinds that can carry an amount of money.
export const MONEY_KINDS: readonly OutcomeKind[] = ["payment", "donation"];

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

const empty = (): Totals => ({ n: Object.fromEntries(OUTCOME_KINDS.map((k) => [k, 0])) as Record<OutcomeKind, number>, money: {}, first: null, last: null, outcomes: 0 });

// Two totals as one (a frame's copy added up).
export const addTotals = (a: Totals | undefined, b: Totals): Totals => {
  const out = a ? { ...a, n: { ...a.n }, money: { ...a.money } } : empty();
  for (const k of OUTCOME_KINDS) out.n[k] += b.n[k];
  for (const [cur, v] of Object.entries(b.money)) out.money[cur] = (out.money[cur] ?? 0) + v;
  out.first = [out.first, b.first].filter((x): x is string => Boolean(x)).sort()[0] ?? null;
  out.last = [out.last, b.last].filter((x): x is string => Boolean(x)).sort().at(-1) ?? null;
  out.outcomes += b.outcomes;
  return out;
};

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

const WORD: Record<OutcomeKind, [string, string]> = {
  visit: ["visit", "visits"],
  signup: ["sign-up", "sign-ups"],
  payment: ["payment", "payments"],
  reply: ["reply", "replies"],
  install: ["install", "installs"],
  cancel: ["cancellation", "cancellations"],
  booking: ["booking", "bookings"],
  call: ["call", "calls"],
  donation: ["donation", "donations"],
  listing: ["listing", "listings"],
  subscriber: ["subscriber", "subscribers"],
  other: ["other result", "other results"],
};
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
// this order: products with results first ("Products with results": a count across the
// portfolio, below), then money ("MRR", "Revenue", "$"), paying ("Kits sold", "Paying
// landlords"), sign-ups, replies, installs, visits. Null when its words name none of these:
// the person keeps counting by hand.
// kind "product": how many products in the portfolio have a result by ref (portfolioCountOf).
export type Measure = { kind: OutcomeKind | "product"; money: boolean };
// "Products with results", "products that got results", "products with outcomes": products, then
// with/that have/that got, then results or outcomes. Nothing looser: "Product sign-ups" is sign-ups.
export const PRODUCTS_WITH_RESULTS = /\bproducts?\b.*\b(with|having|that have|that got|that get)\b.*\b(results?|outcomes?)\b/;
const RULES: [RegExp, Measure][] = [
  [PRODUCTS_WITH_RESULTS, { kind: "product", money: false }],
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
  // For a count of products: the products counted, by id.
  products?: string[];
}

export type Counted = { id: number; day: string; add: number };
export type BetIn = Pick<Bet, "primary" | "count" | "tally" | "log">;

// The test's start: its first call, else the first typed count. With neither, everything counts.
export const typedOf = (bet: BetIn) => [...(bet.tally ?? []), ...(bet.count ? [bet.count] : [])];
export const startDay = (bet: BetIn): string =>
  [bet.log[0]?.on, ...typedOf(bet).map((t) => t.on)].filter((d): d is string => Boolean(d)).map((d) => d.slice(0, 10)).sort()[0] ?? "";

// Typed counts and what came back, day by day. A count a person typed wins on its day; what came
// back after adds to it. Null when nothing came back.
export const tallied = (bet: BetIn, measure: Measure, counted: Counted[]): BetCount | null => {
  if (!counted.length) return null;
  const typed = new Map(typedOf(bet).map((t) => [t.on.slice(0, 10), t.n]));
  const byDay = new Map<string, { add: number; ids: number[] }>();
  for (const o of counted) {
    const cur = byDay.get(o.day) ?? { add: 0, ids: [] };
    cur.add += o.add;
    cur.ids.push(o.id);
    byDay.set(o.day, cur);
  }
  const days = [...new Set([...typed.keys(), ...byDay.keys()])].sort();
  const tally: CountStep[] = [];
  let n = 0;
  let since = 0;
  for (const d of days) {
    const got = byDay.get(d);
    const mine = typed.get(d);
    if (mine !== undefined) {
      n = mine;
      since = 0;
      tally.push({ on: d, n, from: "you", outcomes: got?.ids ?? [] });
    } else if (got) {
      n = Math.round((n + got.add) * 100) / 100;
      since += measure.money ? got.ids.length : got.add;
      tally.push({ on: d, n, from: "results", outcomes: got.ids });
    }
  }
  const last = tally.at(-1) as CountStep;
  return { n: last.n, on: last.on, from: last.from, measure, tally, since, outcomes: counted.map((o) => o.id) };
};

// The bet's count from outcomes. A count a person typed wins on the day it was typed; outcomes
// seen after that day add to it. Outcomes before the test began don't count. Null when the
// primary number names no outcome kind (or counts products: portfolioCountOf), or none came back.
export const betCountOf = (bet: BetIn | null, outcomes: Pick<Outcome, "id" | "kind" | "value" | "currency" | "observedAt">[]): BetCount | null => {
  const measure = measureOf(bet?.primary);
  if (!bet || !measure || measure.kind === "product") return null;
  const start = startDay(bet);
  const counts = outcomes.filter((o) => o.kind === measure.kind && (!measure.money || o.currency) && o.observedAt.slice(0, 10) >= start);
  return tallied(bet, measure, counts.map((o) => ({ id: o.id, day: o.observedAt.slice(0, 10), add: measure.money ? o.value : countOf(o) })));
};

// Does this result count toward "products with results"? It came back by ref on that product's own
// copy (its ref names a piece of copy, so it traces to words that went out), and it's something
// gained: a cancellation isn't a result.
export const tracesToCopy = (o: Pick<Outcome, "asset" | "kind">): boolean => o.asset !== null && o.kind !== "cancel";

// A bet that counts products ("3 products with results"): each product in the portfolio counts
// once, on the day of its first result that traces to its copy (tracesToCopy) since the test
// began. Null unless the bet's number counts products, or when no product has one yet.
export const portfolioCountOf = (bet: BetIn | null, products: { product: string; outcomes: Pick<Outcome, "id" | "kind" | "asset" | "observedAt">[] }[]): BetCount | null => {
  const measure = measureOf(bet?.primary);
  if (!bet || measure?.kind !== "product") return null;
  const start = startDay(bet);
  const firsts = products.flatMap((p) => {
    const first = p.outcomes
      .filter((o) => tracesToCopy(o) && o.observedAt.slice(0, 10) >= start)
      .sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.id - b.id)[0];
    return first ? [{ product: p.product, id: first.id, day: first.observedAt.slice(0, 10), add: 1 }] : [];
  });
  const c = tallied(bet, measure, firsts);
  return c ? { ...c, products: firsts.map((f) => f.product) } : null;
};

// Where the count came from, in a line: "3 payments came back by ref" or "You counted 5 Dec 3, + 2 payments since".
export const countWords = (c: BetCount): string => {
  const kind = c.measure.kind;
  const what = (n: number) => (c.measure.money ? `${n === 1 ? "1 payment" : `${n} payments`}` : kind === "product" ? (n === 1 ? "1 product with a result" : `${n} products with results`) : kindWords(kind, n));
  const typedAt = [...c.tally].reverse().find((s) => s.from === "you");
  if (!typedAt) return kind === "product" ? `${what(c.since)} by ref` : `From ${what(c.since)} that came back by ref`;
  return c.since ? `You counted ${typedAt.n} ${dayWords(typedAt.on)}, + ${what(c.since)} since` : `You counted it ${dayWords(typedAt.on)}`;
};

// ---- Pulling results on a schedule ----

// The most a product's results pulls may spend in a day (24 hours), enforced in src/canvas/schedule.ts.
export const PULL_CEILING_USD = 0.25;

// The results line without "since": "31 visits · $98". Null when nothing came back.
export const shortLine = (t: Totals): string | null => (t.outcomes ? partsOf(t).join(" · ") : null);

// What came back, said as counts, payments first: "2 payments ($98) · 31 visits". For "… came back since Tuesday".
export const cameBackWords = (t: Totals): string | null => {
  if (!t.outcomes) return null;
  const money = Object.entries(t.money).map(([cur, v]) => moneyWords(cur, v));
  // What matters most first: money, then people who signed up or answered, then traffic.
  const order: OutcomeKind[] = ["payment", "donation", "subscriber", "signup", "booking", "call", "reply", "listing", "install", "visit", "cancel", "other"];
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
  const what = p.last.ok ? (p.last.recorded ? `${p.last.recorded} new` : "nothing new") : "didn't finish";
  return `Pulled ${agoWords(now - atMs(p.last.at))} · ${what} · ${cents(p.spent)} of ${cents(p.ceiling)} a day`;
};

// A count said short: 1,042 · 12.4k · 1.2M.
export const countShort = (n: number): string => (n < 10_000 ? n.toLocaleString("en-US") : n < 1_000_000 ? `${(n / 1000).toFixed(n < 100_000 ? 1 : 0)}k` : `${(n / 1_000_000).toFixed(1)}M`);
