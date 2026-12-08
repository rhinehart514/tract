// Stripe prices over MCP: an agent with the person's own Stripe connector, held to reading by its read
// policy (src/core/readpolicy.ts, adr 0018), records what Stripe returned for a price a fact rests on
// (`stripe:price_…`). It changes no fact, copy or price: the fact whose price moved goes stale and waits
// on the person (adr 0001). Typed outputSchema, so harnesses get structuredContent back.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { CLAIM_STATUSES } from "../core/types.ts";
import { fromStripe, priceMismatch, priceWords, STRIPE_INTERVALS, STRIPE_PRICE_ID, type StripePriceObject } from "../core/stripe.ts";

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });

const RecordPriceOut = z.object({
  price: z.string(),
  reads: z.string().describe("The price in words, as a fact's proof shows it: $19 a month."),
  facts: z.array(z.object({ claim: z.string(), text: z.string(), status: z.enum(CLAIM_STATUSES), mismatch: z.string().nullable().describe("Why the fact's words don't match what Stripe charges, or null.") })),
  note: z.string(),
});

export const registerPriceTools = (server: McpServer, gtm: Gtm, who: (agent: string) => string): void => {
  server.registerTool(
    "record_price",
    {
      title: "Store a Stripe price a fact rests on",
      description:
        "Store what the person's Stripe returned for one price that a fact's proof names (stripe:price_…; get_offer lists them). Read it only with Stripe's own read tool (stripe_api_read with GET /v1/prices/<id>, or list_prices). Best: pass the Price object exactly as Stripe returned it as `returned`. Otherwise pass its fields as Stripe gave them: unit_amount in the smallest unit (1900 for $19.00; null when Stripe gives none), unit_amount_decimal, billing_scheme (tiered prices have no unit_amount), custom_unit_amount (a price the customer chooses), currency, recurring.interval and recurring.interval_count (interval null for a one-time price), recurring.usage_type, and active. Only record what Stripe returned; never estimate. Storing it changes no fact and no copy: a fact whose price moved goes stale and waits on the person.",
      inputSchema: z.object({
        product: z.string(),
        price: z.string().regex(STRIPE_PRICE_ID, "A Stripe price id: price_…"),
        returned: z
          .looseObject({
            id: z.string(),
            object: z.string().optional(),
            active: z.boolean().optional(),
            billing_scheme: z.enum(["per_unit", "tiered"]).optional(),
            currency: z.string(),
            custom_unit_amount: z.looseObject({ maximum: z.number().nullable().optional(), minimum: z.number().nullable().optional(), preset: z.number().nullable().optional() }).nullable().optional(),
            recurring: z.looseObject({ interval: z.string(), interval_count: z.number().optional(), usage_type: z.enum(["licensed", "metered"]).optional() }).nullable().optional(),
            type: z.enum(["one_time", "recurring"]).optional(),
            unit_amount: z.number().nullable().optional(),
            unit_amount_decimal: z.string().nullable().optional(),
          })
          .optional()
          .describe("The Price object exactly as Stripe returned it. When given, the fields below are ignored."),
        unit_amount: z.number().int().nonnegative().nullable().optional(),
        unit_amount_decimal: z.string().nullable().optional(),
        billing_scheme: z.enum(["per_unit", "tiered"]).optional(),
        custom_unit_amount: z.looseObject({}).nullable().optional(),
        currency: z.string().regex(/^[A-Za-z]{3}$/).optional(),
        interval: z.enum(STRIPE_INTERVALS).nullable().optional(),
        interval_count: z.number().int().positive().default(1),
        usage_type: z.enum(["licensed", "metered"]).optional(),
        active: z.boolean().default(true),
        agent: z.string().default("agent"),
      }),
      outputSchema: RecordPriceOut,
      annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (a) => {
      await gtm.truth.repoOf(a.product);
      if (a.returned && a.returned.id !== a.price) throw new Error(`The price Stripe returned is ${a.returned.id}, not ${a.price}.`);
      if (!a.returned && !a.currency) throw new Error("Pass the Price Stripe returned as `returned`, or its currency and amount.");
      const asStripe: StripePriceObject = a.returned ?? {
        id: a.price,
        currency: a.currency ?? "",
        unit_amount: a.unit_amount ?? null,
        unit_amount_decimal: a.unit_amount_decimal ?? null,
        ...(a.billing_scheme ? { billing_scheme: a.billing_scheme } : {}),
        custom_unit_amount: a.custom_unit_amount ?? null,
        recurring: a.interval ? { interval: a.interval, interval_count: a.interval_count, ...(a.usage_type ? { usage_type: a.usage_type } : {}) } : null,
        active: a.active,
      };
      const read = fromStripe(asStripe);
      if ("error" in read) throw new Error(read.error);
      const p = await gtm.prices.record({ ...read.ok, product: a.product, by: who(a.agent) });
      // Reading the offer checks every fact against it now, so a moved price is noticed once, here.
      const offer = await gtm.truth.offer(a.product);
      const facts = offer.claims.filter((c) => c.anchor?.kind === "stripe" && c.anchor.price === a.price).map((c) => ({ claim: c.id, text: c.text, status: c.status, mismatch: priceMismatch(c.text, p) }));
      await gtm.logRun(a.product, a.agent, ["source:Stripe"], [`price:${a.price}`]);
      const moved = facts.filter((f) => f.status === "stale");
      return structured({
        price: a.price,
        reads: priceWords(p),
        facts,
        note: !facts.length ? `No fact rests on ${a.price} yet. Propose one with propose_claim_change and proof stripe:${a.price}.` : moved.length ? `${moved.length} fact${moved.length === 1 ? "" : "s"} changed since the person last checked: they wait on the person.` : "Every fact on this price still holds.",
      });
    },
  );
};
