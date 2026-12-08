// Stripe prices over MCP: an agent with the person's own Stripe connector, held to reading by its read
// policy (src/core/readpolicy.ts, adr 0018), records what Stripe returned for a price a fact rests on
// (`stripe:price_…`). It changes no fact, copy or price: the fact whose price moved goes stale and waits
// on the person (adr 0001). Typed outputSchema, so harnesses get structuredContent back.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { CLAIM_STATUSES } from "../core/types.ts";
import { priceMismatch, priceWords, STRIPE_INTERVALS, STRIPE_PRICE_ID } from "../core/stripe.ts";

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
        "Store what the person's Stripe returned for one price that a fact's proof names (stripe:price_…; get_offer lists them). Read it only with Stripe's own read tool (stripe_api_read with GET /v1/prices/<id>, or list_prices), then pass unit_amount as Stripe gave it in the smallest unit (1900 for $19.00; null for a price the customer chooses), currency, recurring.interval and recurring.interval_count (interval null for a one-time price), and active. Only record what Stripe returned; never estimate. Storing it changes no fact and no copy: a fact whose price moved goes stale and waits on the person.",
      inputSchema: z.object({
        product: z.string(),
        price: z.string().regex(STRIPE_PRICE_ID, "A Stripe price id: price_…"),
        unit_amount: z.number().int().nonnegative().nullable(),
        currency: z.string().regex(/^[A-Za-z]{3}$/),
        interval: z.enum(STRIPE_INTERVALS).nullable(),
        interval_count: z.number().int().positive().default(1),
        active: z.boolean().default(true),
        agent: z.string().default("agent"),
      }),
      outputSchema: RecordPriceOut,
      annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (a) => {
      await gtm.truth.repoOf(a.product);
      const p = await gtm.prices.record({ product: a.product, price: a.price, amount: a.unit_amount, currency: a.currency, interval: a.interval, count: a.interval_count, active: a.active, by: who(a.agent) });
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
