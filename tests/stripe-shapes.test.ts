// Stripe Price payloads, as Stripe's API documents them (docs.stripe.com/api/prices/object), through
// everything in Tract that reads one: the read policy an agent's Stripe connector runs under, record_price's
// input mapping (core/stripe.ts fromStripe), the words a fact's proof shows (priceWords), the check of words
// against Stripe (priceMismatch), and the hard check that holds back approving copy that names {price}.
//
// These fixtures follow Stripe's documented object; no live Stripe was called. The live Stripe connector
// wasn't authorized where this was written.
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { readRefusal } from "../src/core/readpolicy.ts";
import { fromStripe, priceMismatch, priceWords, stripePrint, type StripePrice, type StripePriceObject } from "../src/core/stripe.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { updateDoc } from "../src/truth/files.ts";

// ------------------------------------------------------------------ fixtures: Stripe's Price object

// Every field Stripe returns on a price, as its docs show them, so a fixture is what a connector really hands back.
const price = (over: Record<string, unknown>): StripePriceObject => ({
  id: "price_1Pro",
  object: "price",
  active: true,
  billing_scheme: "per_unit",
  created: 1680126545,
  currency: "usd",
  custom_unit_amount: null,
  livemode: false,
  lookup_key: null,
  metadata: {},
  nickname: null,
  product: "prod_NcLYGKH0eY5b8s",
  recurring: { interval: "month", interval_count: 1, trial_period_days: null, usage_type: "licensed", meter: null },
  tax_behavior: "unspecified",
  tiers_mode: null,
  transform_quantity: null,
  type: "recurring",
  unit_amount: 1900,
  unit_amount_decimal: "1900",
  ...over,
}) as StripePriceObject;

const FIXTURES = {
  monthly: price({}),
  yearly: price({ id: "price_1ProYear", unit_amount: 19000, unit_amount_decimal: "19000", recurring: { interval: "year", interval_count: 1, usage_type: "licensed" }, lookup_key: "pro_yearly" }),
  quarterly: price({ id: "price_1ProQuarter", unit_amount: 5000, unit_amount_decimal: "5000", recurring: { interval: "month", interval_count: 3, usage_type: "licensed" } }),
  oneTime: price({ id: "price_1Lifetime", type: "one_time", recurring: null, unit_amount: 4900, unit_amount_decimal: "4900" }),
  tiered: price({
    id: "price_1Seats",
    billing_scheme: "tiered",
    tiers_mode: "graduated",
    tiers: [
      { flat_amount: null, flat_amount_decimal: null, unit_amount: 1000, unit_amount_decimal: "1000", up_to: 5 },
      { flat_amount: null, flat_amount_decimal: null, unit_amount: 800, unit_amount_decimal: "800", up_to: null },
    ],
    unit_amount: null,
    unit_amount_decimal: null,
  }),
  cents: price({ id: "price_1Cents", unit_amount: 1999, unit_amount_decimal: "1999" }),
  subCent: price({ id: "price_1Tokens", unit_amount: null, unit_amount_decimal: "0.5", recurring: { interval: "month", interval_count: 1, usage_type: "metered", meter: "mtr_123" } }),
  yen: price({ id: "price_1Yen", currency: "jpy", unit_amount: 500, unit_amount_decimal: "500" }),
  inactive: price({ id: "price_1Old", active: false }),
  custom: price({ id: "price_1Tip", type: "one_time", recurring: null, unit_amount: null, unit_amount_decimal: null, custom_unit_amount: { maximum: null, minimum: 500, preset: 1000 } }),
  dinar: price({ id: "price_1Kwd", currency: "kwd", unit_amount: 5500, unit_amount_decimal: "5500" }),
  shilling: price({ id: "price_1Ugx", currency: "ugx", unit_amount: 1_000_000, unit_amount_decimal: "1000000" }),
} as const;

const read = (o: StripePriceObject): StripePrice => {
  const r = fromStripe(o);
  if ("error" in r) throw new Error(r.error);
  return r.ok;
};

describe("Stripe's Price object, read the way Tract keeps it", () => {
  it.each([
    ["monthly", "$19 a month"],
    ["yearly", "$190 a year"],
    ["quarterly", "$50 every 3 months"],
    ["oneTime", "$49 once"],
    ["tiered", "Tiered (USD) a month"],
    ["cents", "$19.99 a month"],
    ["subCent", "$0.005 per unit a month"],
    ["yen", "¥500 a month"],
    ["inactive", "$19 a month · archived"],
    ["custom", "Customer chooses (USD) once"],
    ["dinar", "KWD 5.500 a month"],
    ["shilling", "UGX 10,000 a month"],
  ] as const)("%s reads “%s”", (name, words) => {
    // Intl puts a no-break space after a currency code.
    expect(priceWords(read(FIXTURES[name])).replace(/\u00a0/g, " ")).toBe(words);
  });

  it("keeps the amount in the smallest unit, as Stripe gives it, and how it's worked out when there's no single one", () => {
    expect(read(FIXTURES.monthly)).toEqual({ price: "price_1Pro", amount: 1900, currency: "usd", interval: "month", count: 1, active: true });
    expect(read(FIXTURES.oneTime)).toMatchObject({ amount: 4900, interval: null, count: 1 });
    expect(read(FIXTURES.tiered)).toMatchObject({ amount: null, scheme: "tiered" });
    expect(read(FIXTURES.custom)).toMatchObject({ amount: null, scheme: "custom", interval: null });
    expect(read(FIXTURES.subCent)).toMatchObject({ amount: null, decimal: "0.5", metered: true });
    // A decimal that says no more than unit_amount isn't kept.
    expect(read(FIXTURES.cents)).not.toHaveProperty("decimal");
    expect(read(FIXTURES.yen)).toMatchObject({ amount: 500, currency: "jpy" });
    expect(read(FIXTURES.inactive).active).toBe(false);
  });

  it("refuses what isn't a price Stripe could return", () => {
    const why = (o: StripePriceObject) => {
      const r = fromStripe(o);
      return "error" in r ? r.error : null;
    };
    expect(why({ ...FIXTURES.monthly, object: "product" })).toMatch(/Stripe product, not a price/);
    expect(why({ ...FIXTURES.monthly, id: "prod_123" })).toMatch(/isn't a Stripe price id/);
    expect(why({ ...FIXTURES.oneTime, recurring: { interval: "month" } })).toMatch(/one-time price has no recurring/);
    expect(why({ ...FIXTURES.monthly, recurring: null })).toMatch(/recurring price needs/);
    expect(why({ ...FIXTURES.monthly, unit_amount: null, unit_amount_decimal: null })).toMatch(/Stripe gave no amount/);
    expect(why({ ...FIXTURES.monthly, unit_amount: 19.5 })).toMatch(/whole number/);
  });

  it("prints a plain per-unit price exactly as before, so no fact already confirmed goes stale on upgrade", () => {
    expect(stripePrint(read(FIXTURES.monthly))).toBe("1900|usd|month|1");
    expect(stripePrint(read(FIXTURES.oneTime))).toBe("4900|usd|once|1");
    // How the amount is worked out is part of the price: tiered and chosen differ, and so does metered.
    expect(stripePrint(read(FIXTURES.tiered))).not.toBe(stripePrint(read(FIXTURES.custom)));
    expect(stripePrint(read(FIXTURES.subCent))).toBe("0.5|usd|month|1|metered");
  });
});

describe("words against each Stripe price", () => {
  it.each([
    ["monthly", "Pro is $19 a month", null],
    ["monthly", "Pro is $19/mo", null],
    ["monthly", "Pro is $24 a month", "The words say $24 a month; Stripe charges $19 a month."],
    ["yearly", "$190 a year, or $19 a month", null],
    ["yearly", "Pro is $19 a month", "The words say $19 a month; Stripe charges $190 a year."],
    ["oneTime", "Lifetime for $49", null],
    ["cents", "Just $19.99 a month", null],
    ["cents", "Just $20 a month", "The words say $20 a month; Stripe charges $19.99 a month."],
    ["yen", "¥500 a month", null],
    ["yen", "500 JPY a month", null],
    ["yen", "¥5,000 a month", "The words say ¥5,000 a month; Stripe charges ¥500 a month."],
    ["dinar", "KWD 5.50 a month", null],
    ["shilling", "UGX 10,000 a month", null],
    // No single amount to compare: nothing to say.
    ["tiered", "Seats from $10 a month", null],
    ["custom", "Pay what you want", null],
    ["inactive", "Pro is $19 a month", "The words say $19; Stripe's price is archived, so no one new can pay it."],
  ] as const)("%s, “%s”", (name, words, says) => {
    expect(priceMismatch(words, read(FIXTURES[name]))).toBe(says);
  });
});

// ------------------------------------------------------------------ the read policy

describe("the read policy on Stripe's catch-all read tool", () => {
  const tool = "mcp__claude_ai_Stripe__stripe_api_read";
  it.each([
    { method: "GET", path: "/v1/prices/price_1MoBy5LkdIwHu7ixZhnattbh" },
    { method: "GET", path: "/v1/prices", params: { product: "prod_NcLYGKH0eY5b8s", active: true, limit: 10 } },
    { method: "GET", path: "/v1/prices", params: { "lookup_keys[]": ["pro_monthly", "pro_yearly"] } },
    { method: "GET", path: "/v1/prices/price_1Seats", params: { "expand[]": ["tiers"] } },
    { method: "GET", path: "/v1/prices/search", params: { query: "active:'true' AND metadata['plan']:'pro'" } },
    { method: "GET", path: "/v1/products/prod_NcLYGKH0eY5b8s" },
  ])("allows %j", (input) => {
    expect(readRefusal(tool, input)).toBeNull();
  });

  it.each([
    { method: "GET", path: "/v1/customers" },
    { method: "GET", path: "/v1/prices", params: { "expand[]": ["data.product", "customer"] } },
    { method: "GET", path: "/v1/balance" },
    { method: "GET", path: "/v1/api_keys" },
    { method: "GET", path: "/v1/charges" },
  ])("refuses %j", (input) => {
    expect(readRefusal(tool, input)).toMatch(/^Tract only reads here/);
  });
});

// ------------------------------------------------------------------ record_price and the approval gate

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
type Handler = (a: unknown, extra: unknown) => Promise<{ structuredContent: { reads: string; facts: { claim: string; status: string; mismatch: string | null }[] } }>;

describe("record_price and the approval price gate, with each Stripe payload", () => {
  let gtm: Gtm;
  let record: Handler;
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    const dir = mkdtempSync(join(tmpdir(), "tract-stripe-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: sp"));
    updateDoc(file, (d) => {
      d.price = "$19 a month";
      d.facts.push({ id: "price.pro", says: "Pro is $19 a month", proof: "stripe:price_1Pro" });
    });
    await gtm.truth.register(dir);
    const h = (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: Handler }> })._registeredTools.record_price?.handler;
    if (!h) throw new Error("no record_price");
    record = h;
  });
  afterEach(async () => {
    await gtm.close();
  });

  const as = (o: StripePriceObject): StripePriceObject => ({ ...o, id: "price_1Pro" });
  const blocking = async (): Promise<string[]> => {
    const a = await gtm.assets.save("sp", "pro-hero", { kind: "hero", title: "Pro", body: "Every agency gets the full plan for {price}." });
    const now = (await gtm.assets.list("sp")).find((x) => x.id === a.id) ?? a;
    return (await gtm.assets.verdict("sp", now)).blocking.filter((c) => c.id === "claims_price").map((c) => c.value);
  };

  it("takes the Price object as Stripe returned it, and stores what it reads back the same way", async () => {
    for (const name of Object.keys(FIXTURES) as (keyof typeof FIXTURES)[]) {
      const o = as(FIXTURES[name]);
      const r = await record({ product: "sp", price: "price_1Pro", returned: o, agent: "claude" }, {});
      expect(r.structuredContent.reads, name).toBe(priceWords(read(o)));
      const back = await gtm.prices.read("sp", "price_1Pro");
      expect(back.found && back.price, name).toEqual(read(o));
    }
  });

  it("maps the flat fields the same way as the object", async () => {
    const r = await record({ product: "sp", price: "price_1Pro", unit_amount: null, billing_scheme: "tiered", currency: "USD", interval: "month", interval_count: 1, active: true, agent: "claude" }, {});
    expect(r.structuredContent.reads).toBe("Tiered (USD) a month");
    const sub = await record({ product: "sp", price: "price_1Pro", unit_amount: null, unit_amount_decimal: "0.5", usage_type: "metered", currency: "usd", interval: "month", agent: "claude" }, {});
    expect(sub.structuredContent.reads).toBe("$0.005 per unit a month");
    // The old call still works as it did (the fact went stale on the moves above, and the words match again).
    const old = await record({ product: "sp", price: "price_1Pro", unit_amount: 1900, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" }, {});
    expect(old.structuredContent).toMatchObject({ reads: "$19 a month", facts: [{ claim: "price.pro", mismatch: null }] });
  });

  it("refuses a payload for another price, or one with no amount at all", async () => {
    await expect(record({ product: "sp", price: "price_1Pro", returned: FIXTURES.yearly, agent: "claude" }, {})).rejects.toThrow(/price_1ProYear, not price_1Pro/);
    await expect(record({ product: "sp", price: "price_1Pro", unit_amount: null, currency: "usd", interval: "month", agent: "claude" }, {})).rejects.toThrow(/Stripe gave no amount/);
  });

  it.each([
    ["monthly", []],
    ["cents", [/Stripe charges \$19\.99 a month/]],
    ["yearly", [/Stripe charges \$190 a year/]],
    ["inactive", [/archived, so no one new can pay it/]],
    ["tiered", [/changed since it was confirmed: it charges Tiered \(USD\) a month now/]],
    ["custom", [/changed since it was confirmed: it charges Customer chooses \(USD\) once now/]],
  ] as const)("holds copy naming {price} when Stripe returns %s", async (name, want) => {
    // The fact is confirmed against $19 a month first, as a person would have it.
    await record({ product: "sp", price: "price_1Pro", returned: as(FIXTURES.monthly), agent: "claude" }, {});
    expect(await blocking()).toEqual([]);
    await record({ product: "sp", price: "price_1Pro", returned: as(FIXTURES[name]), agent: "claude" }, {});
    const held = await blocking();
    expect(held).toHaveLength(want.length);
    want.forEach((re, i) => expect(held[i]).toMatch(re));
  });
});
