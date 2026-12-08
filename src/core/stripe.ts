// A price in the person's own Stripe, as a fact's proof (`stripe:price_…`, docs/explorations/visual-canvas.md):
// its amount, currency and interval, how it reads in words, and the deterministic check that the words a
// fact or the offer says ("$19 a month") are what Stripe charges. Pure: the server, the MCP and the app
// all read prices the same way.

export const STRIPE_INTERVALS = ["day", "week", "month", "year"] as const;
export type StripeInterval = (typeof STRIPE_INTERVALS)[number];

// What Stripe returned for one price. `amount` is in the currency's smallest unit (cents), as Stripe
// gives it (`unit_amount`); null for a price the customer chooses. `interval` is null for a one-time price.
export interface StripePrice {
  price: string;
  amount: number | null;
  currency: string;
  interval: StripeInterval | null;
  // Every `count` intervals (3 months); 1 for most prices.
  count: number;
  // An archived price still charges the people already on it, but no one new.
  active: boolean;
}

export const STRIPE_PRICE_ID = /^price_[A-Za-z0-9]+$/;

// What Tract knows of a price: what the person's Stripe connector last returned for it (`note` when that
// read is old), or why it hasn't been read. Tract never calls Stripe itself (adr 0018).
export type StripeRead = { found: true; price: StripePrice; note?: string } | { found: false; why: string };

// Currencies Stripe counts in whole units (no cents): ¥500 is unit_amount 500.
const ZERO_DECIMAL = new Set(["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf"]);
const minorPer = (currency: string): number => (ZERO_DECIMAL.has(currency.toLowerCase()) ? 1 : 100);

// What the fingerprint covers: amount, currency and interval. A changed name or metadata isn't a changed price.
export const stripePrint = (p: StripePrice): string => `${p.amount ?? "custom"}|${p.currency.toLowerCase()}|${p.interval ?? "once"}|${p.count}`;

const money = (minor: number, currency: string): string => {
  const major = minor / minorPer(currency);
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: Number.isInteger(major) ? 0 : 2, maximumFractionDigits: 2 }).format(major);
  } catch {
    return `${major} ${currency.toUpperCase()}`;
  }
};

const every = (interval: StripeInterval | null, count: number): string => (!interval ? "once" : count > 1 ? `every ${count} ${interval}s` : `a ${interval}`);

// "$19 a month", "€190 a year", "$49 once", "Customer chooses (USD) a month". With " · archived" when it is.
export const priceWords = (p: StripePrice): string => `${p.amount === null ? `Customer chooses (${p.currency.toUpperCase()})` : money(p.amount, p.currency)} ${every(p.interval, p.count)}${p.active ? "" : " · archived"}`;

// ------------------------------------------------------------------ words against Stripe

// A price said in words: amount in the smallest unit, the currencies its sign could mean, and the
// interval when the words name one.
export interface SaidPrice {
  amount: number;
  currencies: string[];
  interval: StripeInterval | null;
  text: string;
}

const SIGNS: Record<string, string[]> = {
  $: ["usd", "cad", "aud", "nzd", "sgd", "hkd", "mxn"],
  "€": ["eur"],
  "£": ["gbp"],
  "¥": ["jpy", "cny"],
  "₹": ["inr"],
};
const CODES = "usd|eur|gbp|cad|aud|nzd|sgd|hkd|jpy|chf|sek|nok|dkk|inr|brl|mxn|cny";
const NUMBER = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?`;
// $19, $19.99, $1,299 · 19 USD, USD 19, 19€.
const SAID = new RegExp(String.raw`([$€£¥₹])\s?${NUMBER}|\b(${CODES})\s?${NUMBER}|${NUMBER}\s?(?:([€£])|\b(${CODES})\b)`, "gi");

const INTERVAL_WORDS: [RegExp, StripeInterval][] = [
  [/^\s*(?:\/\s*|per\s+|a\s+|an\s+|each\s+|every\s+)?(?:mo|mos|month|months|monthly)\b/i, "month"],
  [/^\s*(?:\/\s*|per\s+|a\s+|an\s+|each\s+|every\s+)?(?:yr|yrs|year|years|yearly|annually|annual|annum)\b/i, "year"],
  [/^\s*(?:\/\s*|per\s+|a\s+|an\s+|each\s+|every\s+)?(?:wk|week|weeks|weekly)\b/i, "week"],
  [/^\s*(?:\/\s*|per\s+|a\s+|an\s+|each\s+|every\s+)?(?:day|days|daily)\b/i, "day"],
];
// Words like "per agency" or "per seat" may sit between the amount and its interval: "$49 per agency a month".
const intervalAfter = (rest: string): StripeInterval | null => {
  const near = rest.slice(0, 40).replace(/^\s*(?:per|a|an|\/)\s+(?!mo|month|yr|year|wk|week|day)[a-z-]+/i, "");
  for (const [re, interval] of INTERVAL_WORDS) if (re.test(near)) return interval;
  if (/^\s*(?:one[- ]time|once|lifetime|forever)\b/i.test(near)) return null;
  return null;
};

// Every price the words name, in order.
export const saidPrices = (words: string): SaidPrice[] => {
  const out: SaidPrice[] = [];
  for (const m of words.matchAll(SAID)) {
    const [, sign, n1, d1, code1, n2, d2, n3, d3, sign3, code3] = m;
    const whole = n1 ?? n2 ?? n3 ?? "0";
    const cents = d1 ?? d2 ?? d3;
    const code = (code1 ?? code3)?.toLowerCase();
    const s = sign ?? sign3;
    const currencies = code ? [code] : s ? (SIGNS[s] ?? []) : [];
    if (!currencies.length) continue;
    const major = Number(whole.replace(/,/g, "")) + (cents ? Number(cents.padEnd(2, "0")) / 100 : 0);
    const per = minorPer(currencies[0] ?? "usd");
    out.push({ amount: Math.round(major * per), currencies, interval: intervalAfter(words.slice((m.index ?? 0) + m[0].length)), text: m[0].trim() });
  }
  return out;
};

const sameInterval = (said: SaidPrice, p: StripePrice): boolean => said.interval === null || (p.interval === said.interval && p.count === 1) || (p.interval === "month" && p.count === 12 && said.interval === "year");

// Why the words don't match what Stripe charges, in one plain sentence, or null when they do (or when
// the words name no price, so there's nothing to compare). Several prices in the words ("$19 a month or
// $190 a year") match when any one of them is this price.
export const priceMismatch = (words: string, stripe: StripePrice): string | null => {
  const said = saidPrices(words);
  if (!said.length || stripe.amount === null) return null;
  const cur = stripe.currency.toLowerCase();
  if (said.some((s) => s.amount === stripe.amount && s.currencies.includes(cur) && sameInterval(s, stripe))) return null;
  const first = said.find((s) => s.currencies.includes(cur)) ?? said[0];
  if (!first) return null;
  const says = `${first.text}${first.interval ? ` a ${first.interval}` : ""}`;
  return `The words say ${says}; Stripe charges ${priceWords(stripe)}.`;
};
