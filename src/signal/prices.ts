// Stripe prices, as proof: what the person's own Stripe connector last returned for each price a fact
// rests on (`stripe:price_…`). Tract never calls Stripe itself. A run with the person's connector reads
// the price under Stripe's read policy (src/core/readpolicy.ts, adr 0018) and records it here with
// record_price; Product Truth reads it back through its `stripe` port. Only the amount, currency and
// interval are kept: never a customer.

import { STRIPE_INTERVALS, type StripeInterval, type StripePrice, type StripeRead } from "../core/stripe.ts";
import { num, numOrNull, str, type Row, type Sql } from "../shared/sql.ts";

// A read older than this still counts, but says how old it is.
export const PRICE_FRESH_DAYS = 7;
const DAY = 86_400_000;

export interface PriceInput extends StripePrice {
  product: string;
  // Which agent or tool recorded it.
  by: string;
}

export interface Prices {
  record(p: PriceInput): Promise<StripePrice>;
  // What Stripe last said about a price for this product, as a fact's proof reads it.
  read(product: string, price: string, now?: number): Promise<StripeRead>;
  list(product: string): Promise<(StripePrice & { at: string })[]>;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const rowOf = (r: Row): StripePrice & { at: string } => ({
  price: str(r.price),
  amount: numOrNull(r.amount),
  currency: str(r.currency).toLowerCase(),
  interval: (STRIPE_INTERVALS as readonly string[]).includes(str(r.interval)) ? (str(r.interval) as StripeInterval) : null,
  count: num(r.interval_count) || 1,
  active: Boolean(num(r.active)),
  ...(str(r.scheme) === "tiered" || str(r.scheme) === "custom" ? { scheme: str(r.scheme) as "tiered" | "custom" } : {}),
  ...(str(r.amount_decimal) ? { decimal: str(r.amount_decimal) } : {}),
  ...(num(r.metered) ? { metered: true as const } : {}),
  at: str(r.read_at),
});

export const createPrices = (db: Sql): Prices => ({
  async record(p) {
    await db.run(
      `insert into stripe_prices (product, price, amount, currency, interval, interval_count, active, scheme, amount_decimal, metered, read_by, read_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (product, price) do update set amount = excluded.amount, currency = excluded.currency, interval = excluded.interval, interval_count = excluded.interval_count, active = excluded.active, scheme = excluded.scheme, amount_decimal = excluded.amount_decimal, metered = excluded.metered, read_by = excluded.read_by, read_at = excluded.read_at`,
      p.product,
      p.price,
      p.amount,
      p.currency.toLowerCase(),
      p.interval,
      p.count,
      p.active ? 1 : 0,
      p.scheme ?? null,
      p.decimal ?? null,
      p.metered ? 1 : 0,
      p.by,
      new Date().toISOString(),
    );
    return { price: p.price, amount: p.amount, currency: p.currency.toLowerCase(), interval: p.interval, count: p.count, active: p.active, ...(p.scheme ? { scheme: p.scheme } : {}), ...(p.decimal ? { decimal: p.decimal } : {}), ...(p.metered ? { metered: true as const } : {}) };
  },
  async read(product, price, now = Date.now()) {
    const r = await db.one("select * from stripe_prices where product = ? and price = ?", product, price);
    if (!r) return { found: false, why: "Stripe hasn't been read for this price yet: grant Stripe to this product in Tract's settings, then pull results" };
    const { at, ...p } = rowOf(r);
    const old = now - Date.parse(at) > PRICE_FRESH_DAYS * DAY;
    return { found: true, price: p, ...(old ? { note: `Stripe was last read ${day(at)}` } : {}) };
  },
  async list(product) {
    return (await db.all("select * from stripe_prices where product = ? order by price", product)).map(rowOf);
  },
});
