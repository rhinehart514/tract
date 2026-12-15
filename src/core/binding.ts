// A bet bound to its number (docs/evaluation/README.md, piece 1, "Count it"): what counts, how it's
// counted, from which source, and in which words. Tract proposes the binding from the bet's words,
// the product's code and the tools that are connected; the person accepts it in one click on the
// bet card. Pure: the app, the server, the CLI and MCP count a bet through these, so they never disagree.
//
// A rate is judged per week, never summed: five weeks of 100 visitors is 100 a week, not 500.
// Money is either MRR from subscriptions still active, or revenue taken; never every payment ever.

import type { Bet, BetBinding } from "./types.ts";
import { countOf, dayWords, kindWords, moneyWords, PRODUCTS_WITH_RESULTS, startDay, tallied, tracesToCopy, type BetCount, type BetIn, type Counted, type Outcome, type OutcomeKind } from "./outcomes.ts";

export type { BetBinding };

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const at = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
const plus = (d: string, days: number) => new Date(at(d) + days * DAY).toISOString().slice(0, 10);
const cents = (v: number) => Math.round(v * 100) / 100;

// ---- Reading a binding from the bet's words ----

// Which kind of result the words name, tried in this order. "Booked calls" is bookings; "paying
// subscribers" is payments; "newsletter subscribers" is subscribers, never payments.
const KIND_RULES: [RegExp, OutcomeKind][] = [
  [/\b(bookings?|booked|appointments?|reservations?)\b/, "booking"],
  [/\b(calls?|demos?|meetings?|consults?|consultations?)\b/, "call"],
  [/\b(donations?|donors?|donated|pledges?)\b/, "donation"],
  [/\b(listings?|listed)\b/, "listing"],
  [/\b(sold|sales?|paid|paying|payers?|payments?|purchases?|orders?|customers?|pre-?orders?)\b/, "payment"],
  [/\b(subscribers?|subscriptions?|newsletter|members?)\b/, "subscriber"],
  [/\b(sign-?ups?|signed up|registrations?|registered|trials?|accounts?|users?|waitlist)\b/, "signup"],
  [/\b(repl(y|ies)|responses?|answers?|answered)\b/, "reply"],
  [/\b(installs?|installed|downloads?)\b/, "install"],
  [/\b(visits?|visitors?|views?|pageviews?|traffic|clicks?|sessions?|readers?)\b/, "visit"],
];
const MRR = /\b(mrr|arr)\b|monthly recurring|recurring revenue/;
const MONEY = /[$€£]|\b(revenue|income|earned|dollars?|gmv)\b/;
const RETURNING = /\b(returning|come back|comes back|came back|coming back|repeat|return visitors?)\b/;
const PEOPLE = /\b(people|unique|distinct|paying|payers?|customers?|donors?|clients?)\b/;
const WEEKLY = /\b(weekly|a week|per week|each week|every week|wau)\b|\/\s?(wk|week)\b/;
const AVERAGE = /\b(average|avg|averaging)\b/;
// A tool's own event: written in backticks or as a snake_case name ("saved_search events").
const EVENT = /`([a-z0-9_.:-]+)`|\b([a-z][a-z0-9]*_[a-z0-9_]+)\b/;

// A unit mid-sentence: "Weekly visitors" reads as "weekly visitors"; "MRR" stays.
const midUnit = (u: string): string => u.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase());

// The number in the bet's own words: its primary number, else its pass line without the count.
const unitOf = (bet: Pick<Bet, "primary" | "test">): string => bet.primary.trim() || (bet.test?.pass ?? "").replace(/^[^\d]*\d[\d,.]*\s*/, "").trim();

// A binding read from the bet's words alone, counted from any tool. Null when the words name
// nothing a tool or a person could count.
export const bindingFromWords = (bet: Pick<Bet, "primary" | "test">): BetBinding | null => {
  const primary = bet.primary.toLowerCase();
  const pass = (bet.test?.pass ?? "").toLowerCase();
  const both = `${primary} ${pass}`;
  if (!both.trim()) return null;
  const unit = unitOf(bet);
  const per = WEEKLY.test(both) ? { per: "week" as const, judge: AVERAGE.test(both) ? ("average" as const) : ("latest" as const) } : {};
  if (PRODUCTS_WITH_RESULTS.test(primary) || (!primary.trim() && PRODUCTS_WITH_RESULTS.test(pass))) return { what: { products: true }, how: "total", from: "", unit };
  const ev = EVENT.exec(bet.primary) ?? (!primary.trim() ? EVENT.exec(bet.test?.pass ?? "") : null);
  if (ev) return { what: { event: (ev[1] ?? ev[2] ?? "").trim() }, how: RETURNING.test(both) ? "total" : PEOPLE.test(both) ? "people" : "total", ...per, from: "", unit };
  const kind = KIND_RULES.find(([re]) => re.test(primary))?.[1] ?? KIND_RULES.find(([re]) => re.test(pass))?.[1] ?? (MRR.test(both) || MONEY.test(both) ? "payment" : null);
  if (!kind) return null;
  // MRR is a monthly level already: never also a weekly rate.
  if (MRR.test(both)) return { what: { kinds: [kind === "donation" ? "donation" : "payment"] }, how: "mrr", from: "", unit };
  if (MONEY.test(both) && (kind === "payment" || kind === "donation")) return { what: { kinds: [kind] }, how: "revenue", ...per, from: "", unit };
  const how = RETURNING.test(both) && kind === "visit" ? "returning" : PEOPLE.test(both) ? "people" : "total";
  return { what: { kinds: [kind] }, how, ...per, from: "", unit };
};

// The binding the bet counts by: the one the person accepted, else its words.
export const bindingOf = (bet: Pick<Bet, "primary" | "test" | "binding"> | null | undefined): BetBinding | null => (bet ? (bet.binding ?? bindingFromWords(bet)) : null);

export const isMoney = (b: BetBinding | null | undefined): boolean => b?.how === "mrr" || b?.how === "revenue";
export const countsProducts = (b: BetBinding | null | undefined): boolean => Boolean(b && "products" in b.what);
export const kindsOf = (b: BetBinding | null | undefined): OutcomeKind[] => (b && "kinds" in b.what ? b.what.kinds : b && "event" in b.what ? ["other"] : []);

// Does the bet's number talk about money? Its binding, else a $ in its words. The bet sentence and
// the getting-started step use it so a free product never reads "pay".
export const moneyBet = (bet: Pick<Bet, "primary" | "test" | "binding" | "says"> | null | undefined): boolean => {
  if (!bet) return true;
  const b = bindingOf(bet);
  if (b) return isMoney(b) || kindsOf(b).some((k) => k === "payment" || k === "donation");
  return !bet.says.trim() || /\bpa(y|ys|id|ying)\b/i.test(bet.says);
};

// One of the thing it counts, for "Count your first …": "sale", "booking", "returning visitor".
export const unitOne = (b: BetBinding | null): string => {
  if (!b) return "result";
  if ("products" in b.what) return "product with a result";
  if ("event" in b.what) return `${b.what.event} event`;
  if (b.how === "returning") return "returning visitor";
  const k = b.what.kinds[0] ?? "other";
  if (k === "payment") return "sale";
  if (k === "visit") return "visitor";
  return kindWords(k, 1).replace(/^1 /, "");
};

// How it's counted, in a few words: "weekly visitors, judged on the latest full week".
export const howWords = (b: BetBinding): string => {
  const judged = b.per === "week" ? (b.judge === "average" ? ", judged on the average of the last 4 weeks" : ", judged on the latest full week") : "";
  const how =
    b.how === "mrr" ? ", from subscriptions still active" : b.how === "revenue" && b.per !== "week" ? ", money taken since the test began" : b.how === "people" ? ", each person once" : b.how === "returning" ? ", people seen in 2 or more weeks" : "";
  return `${midUnit(b.unit || unitOne(b))}${how}${judged}`;
};

// "Counting weekly visitors from PostHog, judged on the latest full week."
export const bindingWords = (b: BetBinding): string => {
  const from = b.from === "you" ? "counted by hand" : b.from ? `from ${b.from}` : "from any tool that reports it";
  const [unit, ...rest] = howWords(b).split(", ");
  return `Counting ${unit} ${from}${rest.length ? `, ${rest.join(", ")}` : ""}.`;
};

// ---- Counting ----

// What counting needs to know of one result.
export type Countable = Pick<Outcome, "id" | "kind" | "value" | "currency" | "observedAt" | "source"> & { key?: string | null; event?: string | null; asset?: string | null };

export interface BoundCount extends BetCount {
  binding: BetBinding;
  // A rate: each full week since the test began, oldest first, and the week still going. n is the
  // latest full week, or the average of the last 4; with no full week yet, the week so far.
  weeks?: { from: string; n: number }[];
  current?: { from: string; n: number } | null;
  // Money: the currency it's counted in.
  currency?: string | null;
  // MRR: how many subscriptions are active today.
  active?: number;
}

// A subscription with no payment in this many days has lapsed, even with no cancellation seen.
export const MRR_DAYS = 35;

// "Stripe" counts results Stripe recorded; "you", ones you added by hand; "" any tool.
const fromSource = (from: string, source: string): boolean => {
  const f = from.trim().toLowerCase();
  const s = source.trim().toLowerCase();
  if (!f || f === "any") return true;
  if (f === "you") return s === "you";
  return s.includes(f) || f.includes(s);
};

// Does this result count toward the binding? Its kind (or its event), money only with an amount, and
// from the binding's source. A result a tool tagged with an event counts only toward that event,
// except "returning", a tool's own weekly count of returning visitors.
const counts = (b: BetBinding, o: Countable): boolean => {
  if (!fromSource(b.from, o.source)) return false;
  if ("products" in b.what) return false;
  const ev = o.event?.trim().toLowerCase() ?? "";
  if ("event" in b.what) return ev === b.what.event.toLowerCase();
  if (ev && !(ev === "returning" && b.how === "returning")) return false;
  if (!b.what.kinds.includes(o.kind)) return false;
  if (isMoney(b) && !o.currency) return false;
  return true;
};

// Who a result was, to count people once: the tool's own id for them, else the person it was tied
// to; null when nobody can tell.
const whoOf = (o: Countable, whose?: Map<number, number>): string | null => (o.key?.trim() ? `k:${o.key.trim()}` : whose?.has(o.id) ? `e:${whose.get(o.id)}` : null);
const isAggregate = (o: Countable) => o.event?.trim().toLowerCase() === "returning";

// The most common currency among money results; the count is in that one.
const currencyOf = (list: Countable[]): string | null => {
  const by = new Map<string, number>();
  for (const o of list) if (o.currency) by.set(o.currency.toUpperCase(), (by.get(o.currency.toUpperCase()) ?? 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

const day = (o: Countable) => o.observedAt.slice(0, 10);

// Each counted result as a step: "total" adds its count, "revenue" its amount, "people" each new
// person once, "returning" each person on the day they're seen in a second week.
const steps = (b: BetBinding, list: Countable[], start: string, whose?: Map<number, number>): Counted[] => {
  const sorted = [...list].sort((a, c) => day(a).localeCompare(day(c)) || a.id - c.id);
  switch (b.how) {
    case "revenue":
      return sorted.map((o) => ({ id: o.id, day: day(o), add: o.value }));
    case "people": {
      const seen = new Set<string>();
      return sorted.flatMap((o) => {
        const who = whoOf(o, whose);
        if (!who) return [{ id: o.id, day: day(o), add: countOf(o) }];
        if (seen.has(who)) return [];
        seen.add(who);
        return [{ id: o.id, day: day(o), add: 1 }];
      });
    }
    case "returning": {
      // Weeks from the test's start. A tool's own weekly counts can't be added across weeks (the
      // same person comes back in many), so the total counts only people it can tell apart.
      const weeks = new Map<string, Set<number>>();
      const out: Counted[] = [];
      for (const o of sorted) {
        const who = whoOf(o, whose);
        if (!who || isAggregate(o)) continue;
        const w = Math.floor((at(day(o)) - at(start || day(o))) / WEEK);
        const mine = weeks.get(who) ?? new Set<number>();
        const before = mine.size;
        mine.add(w);
        weeks.set(who, mine);
        if (before === 1 && mine.size === 2) out.push({ id: o.id, day: day(o), add: 1 });
      }
      return out;
    }
    case "total":
    case "mrr":
      return sorted.map((o) => ({ id: o.id, day: day(o), add: countOf(o) }));
  }
};

// One week's value: a count, an amount, people, or people who came back from an earlier week.
const weekValue = (b: BetBinding, inWeek: Countable[], earlier: Set<string>, whose?: Map<number, number>): number => {
  switch (b.how) {
    case "revenue":
      return cents(inWeek.reduce((s, o) => s + o.value, 0));
    case "people": {
      const people = new Set<string>();
      let anon = 0;
      for (const o of inWeek) {
        const who = whoOf(o, whose);
        if (who) people.add(who);
        else anon += countOf(o);
      }
      return people.size + anon;
    }
    case "returning": {
      const back = new Set<string>();
      let told = 0;
      for (const o of inWeek) {
        if (isAggregate(o)) told += o.value;
        const who = whoOf(o, whose);
        if (who && !isAggregate(o) && earlier.has(who)) back.add(who);
      }
      return Math.max(back.size, told);
    }
    case "total":
    case "mrr":
      return inWeek.reduce((s, o) => s + countOf(o), 0);
  }
};

// MRR on a day: each subscription's latest payment, while it's under MRR_DAYS old and no
// cancellation came after it. Payments that name no subscription aren't recurring: they don't count.
const mrrOn = (pays: Countable[], cancels: Countable[], on: string): { n: number; active: number } => {
  const latest = new Map<string, Countable>();
  for (const p of pays) if (p.key && day(p) <= on && (!latest.has(p.key) || day(latest.get(p.key) as Countable) <= day(p))) latest.set(p.key, p);
  let n = 0;
  let active = 0;
  for (const [key, p] of latest) {
    const lapsed = (at(on) - at(day(p))) / DAY > MRR_DAYS;
    const ended = cancels.some((c) => c.key === key && day(c) >= day(p) && day(c) <= on);
    if (lapsed || ended) continue;
    n += p.value;
    active += 1;
  }
  return { n: cents(n), active };
};

const measureOfBinding = (b: BetBinding): BetCount["measure"] => ({ kind: "products" in b.what ? "product" : (kindsOf(b)[0] ?? "other"), money: isMoney(b) });

export type CountBetIn = BetIn & Pick<Bet, "test"> & { binding?: BetBinding | null };

// The bet's count by its binding (or its words). Null when nothing it counts came back: the
// person's own count stands. `whose` ties results to people (to count each once); `products`
// is every product's results, for a bet that counts products with results.
export const countBet = (
  bet: CountBetIn | null,
  outcomes: Countable[],
  today: string,
  o: { whose?: Map<number, number>; products?: { product: string; outcomes: Pick<Outcome, "id" | "kind" | "asset" | "observedAt">[] }[] } = {},
): BoundCount | null => {
  const b = bindingOf(bet);
  if (!bet || !b) return null;
  const measure = measureOfBinding(b);
  const start = startDay(bet);

  // Products with results: each product once, on the day of its first result by ref on its copy.
  if ("products" in b.what) {
    const firsts = (o.products ?? []).flatMap((p) => {
      const first = p.outcomes.filter((x) => tracesToCopy(x) && x.observedAt.slice(0, 10) >= start).sort((x, y) => x.observedAt.localeCompare(y.observedAt) || x.id - y.id)[0];
      return first ? [{ product: p.product, id: first.id, day: first.observedAt.slice(0, 10), add: 1 }] : [];
    });
    const c = tallied(bet, measure, firsts);
    return c ? { ...c, binding: b, products: firsts.map((f) => f.product) } : null;
  }

  let list = outcomes.filter((x) => counts(b, x));
  const currency = isMoney(b) ? currencyOf(list) : null;
  if (currency) list = list.filter((x) => x.currency?.toUpperCase() === currency);

  // MRR: a level, not a sum. Every subscription payment counts toward it, before the test too.
  if (b.how === "mrr") {
    if (!list.length) return null;
    const cancels = outcomes.filter((x) => x.kind === "cancel" && x.key && fromSource(b.from, x.source));
    const days = [...new Set([...list, ...cancels].map(day).filter((d) => d >= start && d <= today))].sort();
    const tally: BoundCount["tally"] = [];
    for (const d of [...days, today]) {
      const v = mrrOn(list, cancels, d).n;
      if (tally.at(-1)?.n !== v) tally.push({ on: d, n: v, from: "results", outcomes: list.filter((x) => day(x) === d).map((x) => x.id) });
    }
    const now = mrrOn(list, cancels, today);
    return { n: now.n, on: tally.at(-1)?.on ?? today, from: "results", measure, tally, since: now.active, outcomes: list.map((x) => x.id), binding: b, currency, active: now.active };
  }

  list = list.filter((x) => day(x) >= start);
  if (!list.length) return null;

  // A rate: week by week from the test's start. A count typed by hand is that week's number.
  if (b.per === "week") {
    const from = start || list.map(day).sort()[0] || today;
    const full = Math.max(0, Math.floor((at(today) - at(from)) / WEEK));
    const index = (d: string) => Math.floor((at(d) - at(from)) / WEEK);
    const buckets: Countable[][] = Array.from({ length: full + 1 }, () => []);
    for (const x of list) {
      const i = index(day(x));
      if (i >= 0 && i <= full) buckets[i]?.push(x);
    }
    const typed = new Map<number, number>();
    for (const t of [...(bet.tally ?? []), ...(bet.count ? [bet.count] : [])].sort((x, y) => x.on.localeCompare(y.on))) {
      const i = index(t.on);
      if (i >= 0 && i <= full) typed.set(i, t.n);
    }
    const earlier = new Set<string>();
    const values = buckets.map((inWeek, i) => {
      const v = typed.get(i) ?? weekValue(b, inWeek, earlier, o.whose);
      for (const x of inWeek) {
        const who = whoOf(x, o.whose);
        if (who && !isAggregate(x)) earlier.add(who);
      }
      return v;
    });
    const weeks = values.slice(0, full).map((n, i) => ({ from: plus(from, 7 * i), n }));
    const current = { from: plus(from, 7 * full), n: values[full] ?? 0 };
    const last = weeks.slice(b.judge === "average" ? -4 : -1);
    const n = last.length ? (isMoney(b) ? cents(last.reduce((s, w) => s + w.n, 0) / last.length) : Math.round(last.reduce((s, w) => s + w.n, 0) / last.length)) : current.n;
    const tally = weeks.map((w, i) => ({ on: w.from, n: w.n, from: typed.has(i) ? ("you" as const) : ("results" as const), outcomes: (buckets[i] ?? []).map((x) => x.id) }));
    const shown = tally.length ? tally : [{ on: current.from, n: current.n, from: typed.has(full) ? ("you" as const) : ("results" as const), outcomes: (buckets[full] ?? []).map((x) => x.id) }];
    const lastStep = shown.at(-1) as BoundCount["tally"][number];
    return { n, on: lastStep.on, from: lastStep.from, measure, tally: shown, since: current.n, outcomes: list.map((x) => x.id), binding: b, weeks, current, currency };
  }

  const c = tallied(bet, measure, steps(b, list, start, o.whose));
  return c ? { ...c, binding: b, currency } : null;
};

// Where the count came from, in a line: "100 visitors in the week to Dec 7, from PostHog".
export const boundWords = (c: BoundCount): string => {
  const b = c.binding;
  const from = b.from && b.from !== "you" ? `, from ${b.from}` : "";
  const amount = (v: number) => (c.currency ? moneyWords(c.currency, v) : v.toLocaleString("en-US"));
  const unit = midUnit(b.unit || unitOne(b));
  if (b.how === "mrr") return `${amount(c.n)} MRR from ${c.active === 1 ? "1 active subscription" : `${c.active ?? 0} active subscriptions`}${from}`;
  if (b.per === "week" && c.weeks) {
    if (!c.weeks.length) return `${amount(c.current?.n ?? 0)} so far in the first week${from}. It's judged once a full week is in`;
    if (b.judge === "average") return `Averaging ${amount(c.n)} a week over the last ${Math.min(4, c.weeks.length) === 1 ? "week" : `${Math.min(4, c.weeks.length)} weeks`}${from}`;
    const w = c.weeks.at(-1) as { from: string; n: number };
    return `${amount(w.n)} ${unit} in the week to ${dayWords(plus(w.from, 6))}${from}`;
  }
  if (b.how === "returning") return `${c.n} ${c.n === 1 ? "person" : "people"} came back in a second week${from}`;
  if (b.how === "people") return `${c.n} ${c.n === 1 ? "person" : "people"}, each counted once${from}`;
  if (b.how === "revenue") return `${amount(c.n)} taken since the test began${from}`;
  return "";
};

// ---- Proposing the binding and its source ----

// Which tools can see each kind of thing, and the one to suggest when none is connected. A thing
// people do on a site (visits, returning visitors, events) is counted by an analytics snippet.
type Need = OutcomeKind | "event" | "returning";
export const READERS: Record<Need, { tools: RegExp; say: string; site?: boolean }> = {
  payment: { tools: /stripe|lemon ?squeezy|paddle/i, say: "Stripe" },
  cancel: { tools: /stripe|lemon ?squeezy|paddle/i, say: "Stripe" },
  donation: { tools: /stripe|paypal|donorbox|givebutter/i, say: "Stripe" },
  visit: { tools: /vercel|posthog|plausible|fathom|umami|analytics/i, say: "PostHog", site: true },
  returning: { tools: /posthog|amplitude|mixpanel|plausible|fathom/i, say: "PostHog", site: true },
  event: { tools: /posthog|amplitude|mixpanel|segment/i, say: "PostHog", site: true },
  signup: { tools: /posthog|supabase|clerk|stripe|amplitude|mixpanel|firebase|auth0/i, say: "PostHog", site: true },
  install: { tools: /posthog|vercel|npm|amplitude/i, say: "PostHog" },
  reply: { tools: /gmail|outlook|mail/i, say: "Gmail" },
  booking: { tools: /calendly|cal\.com|calendar|acuity/i, say: "Google Calendar" },
  call: { tools: /calendly|cal\.com|calendar|acuity|zoom/i, say: "Google Calendar" },
  listing: { tools: /supabase|postgres|neon|firebase|airtable|planetscale|mongo/i, say: "Supabase" },
  subscriber: { tools: /beehiiv|substack|convertkit|\bkit\b|mailchimp|buttondown|resend|loops|ghost/i, say: "Beehiiv" },
  other: { tools: /posthog|amplitude|mixpanel/i, say: "PostHog" },
  // A community taking a post down is seen by the person, not a tool: they record it by hand.
  removed: { tools: /^$/, say: "you" },
  flagged: { tools: /^$/, say: "you" },
  bot_question: { tools: /^$/, say: "you" },
};

// Tools the product's code already uses ("Stripe", "PostHog", "Google Analytics"), and its site.
export interface CodeHints {
  tools: string[];
  site: string | null;
}

export interface CountProposal {
  binding: BetBinding;
  // The one smallest step that makes it countable ("Connect Stripe", "Let Claude read Stripe for RodentRadar"); null when a
  // granted tool already counts it.
  step: string | null;
  // Why this source, in a line.
  why: string;
}

// What a person calls a connector: "claude.ai Stripe" is Stripe.
const labelOf = (name: string) => name.replace(/^claude\.ai /i, "").trim();

// Tract's proposal: the binding the words describe, and where its number comes from. A granted tool
// that can see it wins; then one connected to Claude but not allowed for this product ("Let Claude
// read Stripe for RodentRadar"); then one the code already uses but isn't connected ("Connect
// Stripe"); then the smallest new step ("Add PostHog to buffaloprojects.com"). A step reads on with
// what it counts: "Connect Stripe to count kits sold".
// What people do on a site is seen only by a tool the site loads: a connected Vercel can't count a site
// Firebase serves, and a connected PostHog can't count a site without its snippet. PostHog is the step
// to suggest there because Tract can read it (src/core/readpolicy.ts).
// Null when the bet has no number in its words yet.
export const proposeBinding = (bet: Pick<Bet, "primary" | "test">, ctx: { name: string; granted: string[]; connected: string[]; code: CodeHints }): CountProposal | null => {
  const words = bindingFromWords(bet);
  const unit = unitOf(bet);
  if (!words) return unit ? { binding: { what: { kinds: ["other"] }, how: "total", from: "you", unit }, step: null, why: `No tool reports “${unit}”, so you count it by hand.` } : null;
  if ("products" in words.what) return { binding: words, step: null, why: "Counted from every product's results, through your links." };
  const need: Need = words.how === "returning" ? "returning" : "event" in words.what ? "event" : (words.what.kinds[0] ?? "other");
  const r = READERS[need];
  const plural = midUnit(words.unit || unitOne(words));
  // On a site, only the tools its code loads can see it; elsewhere any tool that reads the kind.
  const onSite = ctx.code.tools.filter((t) => r.tools.test(t));
  const fits = (label: string) => r.tools.test(label) && (!r.site || onSite.some((t) => sameTool(t, label)));
  const granted = ctx.granted.map(labelOf).find(fits);
  if (granted) return { binding: { ...words, from: granted }, step: null, why: `${granted} is granted and can see ${plural}.` };
  const connected = ctx.connected.map(labelOf).find(fits);
  if (connected) return { binding: { ...words, from: connected }, step: `Let Claude read ${connected} for ${ctx.name}`, why: `${connected} is connected to Claude, but Claude can't read it for ${ctx.name} yet.` };
  // Google Analytics has no reader here, so it never counts on its own.
  const inCode = ctx.code.tools.find((t) => r.tools.test(t) && !/google analytics/i.test(t));
  if (inCode) return { binding: { ...words, from: inCode }, step: `Connect ${inCode}`, why: `${ctx.name}'s code uses ${inCode}, which can count ${plural}.` };
  if (r.site) {
    const where = ctx.code.site ?? ctx.name;
    const unread = onSite.filter((t) => /google analytics/i.test(t));
    return { binding: { ...words, from: r.say }, step: `Add ${r.say} to ${where}`, why: unread.length ? `${unread.join(" and ")} is on ${where}, but no tool here can read it.` : `Nothing on ${where} counts ${plural} yet.` };
  }
  return { binding: { ...words, from: r.say }, step: `Connect ${r.say}`, why: `No connected tool can see ${plural} yet.` };
};

// The proposal counts the bet with nothing left for the person to do: Tract's own results by ref, or a
// tool that's already granted. Such a bet is counting itself from the day it's written, at 0 until
// something comes back, never "not counted".
export const countsItself = (p: CountProposal | null | undefined, accepted?: BetBinding | null): boolean =>
  Boolean(p && !p.step && p.binding.from !== "you" && (!accepted || accepted.from === p.binding.from));

// The same tool by two names: "PostHog" in code and "claude.ai PostHog" as a connector.
const sameTool = (a: string, b: string): boolean => {
  const x = a.toLowerCase().replace(/[^a-z0-9]/g, "");
  const y = b.toLowerCase().replace(/[^a-z0-9]/g, "");
  return x.length > 0 && y.length > 0 && (x.includes(y) || y.includes(x));
};
