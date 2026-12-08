// A price in the person's own Stripe, as a fact's proof (`stripe:price_…`, docs/explorations/visual-canvas.md):
// its amount, currency and interval, how it reads in words, and the deterministic check that the words a
// fact or the offer says ("$19 a month") are what Stripe charges. Pure: the server, the MCP and the app
// all read prices the same way.

export const STRIPE_INTERVALS = ["day", "week", "month", "year"] as const;
export type StripeInterval = (typeof STRIPE_INTERVALS)[number];

// What Stripe returned for one price. `amount` is in the currency's smallest unit (cents), as Stripe
// gives it (`unit_amount`); null when Stripe gives none: a tiered price, one the customer chooses, or one
// with a fraction of a cent (`decimal`). `interval` is null for a one-time price.
export interface StripePrice {
  price: string;
  amount: number | null;
  currency: string;
  interval: StripeInterval | null;
  // Every `count` intervals (3 months); 1 for most prices.
  count: number;
  // An archived price still charges the people already on it, but no one new.
  active: boolean;
  // How Stripe works the amount out when there's no single `amount`: by tiers of quantity
  // (`billing_scheme: tiered`), or the customer types it (`custom_unit_amount`). Unset: per unit.
  scheme?: "tiered" | "custom";
  // Stripe's `unit_amount_decimal`, in the smallest unit, when it isn't a whole number ("0.5": half a cent).
  decimal?: string;
  // Charged per unit of use, counted over the interval (`recurring.usage_type: metered`).
  metered?: true;
}

export const STRIPE_PRICE_ID = /^price_[A-Za-z0-9]+$/;

// What Tract knows of a price: what the person's Stripe connector last returned for it (`note` when that
// read is old), or why it hasn't been read. Tract never calls Stripe itself (adr 0018).
export type StripeRead = { found: true; price: StripePrice; note?: string } | { found: false; why: string };

// How many of a currency's smallest unit make one (docs.stripe.com/currencies). Zero-decimal currencies
// count whole units: ¥500 is unit_amount 500. Three-decimal ones count thousandths. ISK and UGX moved to
// zero decimals but Stripe still counts them in hundredths (5 UGX is 500), so they stay at 100.
const ZERO_DECIMAL = new Set(["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "vnd", "vuv", "xaf", "xof", "xpf"]);
const THREE_DECIMAL = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);
const minorPer = (currency: string): number => (ZERO_DECIMAL.has(currency.toLowerCase()) ? 1 : THREE_DECIMAL.has(currency.toLowerCase()) ? 1000 : 100);

// What the fingerprint covers: amount, currency and interval, and how the amount is worked out. A changed
// name or metadata isn't a changed price. A plain per-unit price prints as it always has.
export const stripePrint = (p: StripePrice): string => `${p.amount ?? p.decimal ?? (p.scheme === "tiered" ? "tiered" : "custom")}|${p.currency.toLowerCase()}|${p.interval ?? "once"}|${p.count}${p.metered ? "|metered" : ""}`;

const money = (minor: number, currency: string): string => {
  const major = minor / minorPer(currency);
  const places = Math.log10(minorPer(currency));
  // A fraction of the smallest unit ("$0.005") shows its digits instead of rounding to nothing.
  const digits = Number.isInteger(minor) ? places : Math.min(12, places + (String(minor).split(".")[1]?.length ?? 0));
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: Number.isInteger(major) ? 0 : places, maximumFractionDigits: Math.max(places, digits) }).format(major);
  } catch {
    return `${major} ${currency.toUpperCase()}`;
  }
};

const every = (interval: StripeInterval | null, count: number): string => (!interval ? "once" : count > 1 ? `every ${count} ${interval}s` : `a ${interval}`);

const amountWords = (p: StripePrice): string => {
  if (p.amount !== null) return money(p.amount, p.currency);
  if (p.decimal !== undefined && Number.isFinite(Number(p.decimal))) return money(Number(p.decimal), p.currency);
  return p.scheme === "tiered" ? `Tiered (${p.currency.toUpperCase()})` : `Customer chooses (${p.currency.toUpperCase()})`;
};

// "$19 a month", "€190 a year", "$49 once", "Tiered (USD) a month", "$0.005 per unit a month",
// "Customer chooses (USD) once". With " · archived" when it is.
export const priceWords = (p: StripePrice): string => `${amountWords(p)}${p.metered ? " per unit" : ""} ${every(p.interval, p.count)}${p.active ? "" : " · archived"}`;

// ------------------------------------------------------------------ Stripe's own Price object

// A Price as Stripe's API returns it (docs.stripe.com/api/prices/object), the fields Tract reads. Every
// other field (nickname, metadata, lookup_key, product…) is left alone.
export interface StripePriceObject {
  id: string;
  object?: string;
  active?: boolean;
  billing_scheme?: "per_unit" | "tiered";
  currency: string;
  custom_unit_amount?: { maximum?: number | null; minimum?: number | null; preset?: number | null } | null;
  recurring?: { interval: string; interval_count?: number; usage_type?: "licensed" | "metered" } | null;
  type?: "one_time" | "recurring";
  unit_amount?: number | null;
  unit_amount_decimal?: string | null;
}

// One Stripe Price into what Tract keeps, or why it can't be read as one. Pure: record_price and its
// tests read the same fixtures the same way.
export const fromStripe = (o: StripePriceObject): { ok: StripePrice } | { error: string } => {
  if (!STRIPE_PRICE_ID.test(o.id)) return { error: `“${o.id}” isn't a Stripe price id (price_…).` };
  if (o.object !== undefined && o.object !== "price") return { error: `That's a Stripe ${o.object}, not a price.` };
  if (!/^[a-z]{3}$/i.test(o.currency)) return { error: `“${o.currency}” isn't a currency code.` };
  const r = o.recurring ?? null;
  if (o.type === "recurring" && !r) return { error: "A recurring price needs its recurring.interval." };
  if (o.type === "one_time" && r) return { error: "A one-time price has no recurring interval." };
  const interval = r ? (STRIPE_INTERVALS as readonly string[]).includes(r.interval) ? (r.interval as StripeInterval) : null : null;
  if (r && !interval) return { error: `“${r.interval}” isn't an interval Stripe uses (day, week, month, year).` };
  const count = r?.interval_count ?? 1;
  if (!Number.isInteger(count) || count < 1) return { error: "recurring.interval_count is a whole number, 1 or more." };
  const amount = o.unit_amount ?? null;
  if (amount !== null && (!Number.isInteger(amount) || amount < 0)) return { error: "unit_amount is a whole number in the smallest unit (1900 for $19.00)." };
  const tiered = o.billing_scheme === "tiered";
  const custom = Boolean(o.custom_unit_amount);
  const dec = o.unit_amount_decimal ?? null;
  // Stripe gives unit_amount_decimal beside unit_amount too ("1900"); it's only kept when it says more.
  const decimal = amount === null && !tiered && !custom && dec !== null && /^\d+(\.\d+)?$/.test(dec) ? dec : undefined;
  if (amount === null && !tiered && !custom && decimal === undefined) return { error: "Stripe gave no amount: pass unit_amount, unit_amount_decimal, billing_scheme tiered, or custom_unit_amount as it returned them." };
  return {
    ok: {
      price: o.id,
      amount: tiered || custom ? null : amount,
      currency: o.currency.toLowerCase(),
      interval,
      count: interval ? count : 1,
      active: o.active ?? true,
      ...(tiered ? { scheme: "tiered" as const } : custom ? { scheme: "custom" as const } : {}),
      ...(decimal !== undefined ? { decimal } : {}),
      ...(r?.usage_type === "metered" ? { metered: true as const } : {}),
    },
  };
};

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
// An archived price disagrees with any words that sell it: no one new can pay it.
export const priceMismatch = (words: string, stripe: StripePrice): string | null => {
  const said = saidPrices(words);
  if (!said.length) return null;
  if (!stripe.active) return `The words say ${said[0]?.text ?? "a price"}; Stripe's price is archived, so no one new can pay it.`;
  if (stripe.amount === null) return null;
  const cur = stripe.currency.toLowerCase();
  if (said.some((s) => s.amount === stripe.amount && s.currencies.includes(cur) && sameInterval(s, stripe))) return null;
  const first = said.find((s) => s.currencies.includes(cur)) ?? said[0];
  if (!first) return null;
  const says = `${first.text}${first.interval ? ` a ${first.interval}` : ""}`;
  return `The words say ${says}; Stripe charges ${priceWords(stripe)}.`;
};
