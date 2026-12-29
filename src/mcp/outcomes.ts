// Results by ref over MCP (docs/adr/0005, 0014). An agent with a person's read-only tools
// (Stripe, Vercel, PostHog, Gmail) records what came back for a piece of copy; it never sends,
// approves or confirms anything. Typed outputSchema, so harnesses get structuredContent back.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { recordAsAgent } from "../env/money.ts";
import type { Speaker } from "../env/said.ts";
import { OUTCOME_KINDS, totalsLine, type Totals } from "../core/outcomes.ts";

const Kind = z.enum(OUTCOME_KINDS);
const OutcomeSchema = z.object({
  id: z.number().int(),
  product: z.string(),
  ref: z.string(),
  asset: z.string().nullable(),
  kind: Kind,
  value: z.number(),
  currency: z.string().nullable(),
  observedAt: z.string(),
  source: z.string(),
  sourceRef: z.string().nullable(),
  key: z.string().nullable().optional(),
  event: z.string().nullable().optional(),
  createdBy: z.string(),
  createdAt: z.string(),
});
const TotalsSchema = z.object({
  n: z.object({ visit: z.number(), signup: z.number(), payment: z.number(), reply: z.number(), install: z.number(), cancel: z.number(), booking: z.number(), call: z.number(), donation: z.number(), listing: z.number(), subscriber: z.number(), other: z.number(), removed: z.number(), flagged: z.number(), bot_question: z.number() }),
  money: z.record(z.string(), z.number()),
  first: z.string().nullable(),
  last: z.string().nullable(),
  outcomes: z.number().int(),
}) satisfies z.ZodType<Totals>;
const BetCountSchema = z.object({
  n: z.number(),
  on: z.string(),
  from: z.enum(["you", "results"]),
  measure: z.object({ kind: z.union([Kind, z.literal("product")]), money: z.boolean() }),
  tally: z.array(z.object({ on: z.string(), n: z.number(), from: z.enum(["you", "results"]), outcomes: z.array(z.number().int()) })),
  since: z.number(),
  outcomes: z.array(z.number().int()),
  // A weekly rate: each full week's count, oldest first. n is the week it's judged on.
  weeks: z.array(z.object({ from: z.string(), n: z.number() })).optional(),
  says: z.string(),
});

const RecordOut = z.object({ outcome: OutcomeSchema.nullable().describe("Null while it waits for a yes."), waiting: z.string().optional().describe("Where money you told of waits for the person's yes: it counts once they say it happened."), duplicate: z.boolean(), person: z.boolean().describe("Whether it was tied to a person or company on this machine."), asset: z.string().nullable(), line: z.string().nullable(), note: z.string() });
const GetOut = z.object({
  product: z.string(),
  outcomes: z.array(OutcomeSchema),
  byAsset: z.record(z.string(), z.object({ totals: TotalsSchema, line: z.string().nullable() })),
  bet: BetCountSchema.nullable(),
  lastPull: z.string().nullable(),
  // Only when nothing came back: what that means and how results get in, so no count is guessed.
  none: z.string().optional(),
});

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });
// No people: a ref, a source and its id are never an email address.
const NoEmail = (max: number) => z.string().max(max).refine((s) => !/[^\s@]+@[^\s@]+\.[^\s@]+/.test(s), "Never an email address.");

export const registerOutcomeTools = (server: McpServer, gtm: Gtm, who: (agent: string) => string, from: (name: string) => Promise<Speaker>): void => {
  server.registerTool(
    "record_outcome",
    {
      title: "Record a result by ref",
      description:
        "Record one result that came back for a piece of copy, by its ref (the copy's id, carried as ?ref= on its links and as client_reference_id on Stripe Payment Links): a visit, sign-up, payment, reply or install. kind payment with currency is one payment of that amount (value 29 and currency USD); any other is a count (value 12 visits). A payment or donation above 1 with no currency is in the currency the price is written in (refused when the price names none). A ref a letter off a copy's id is refused with the id it likely meant. observed_at is when it happened (YYYY-MM-DD or a full time), never later than today. source is the tool (Stripe, Vercel, PostHog, Gmail) and source_ref the tool's own id for it (the Checkout Session id, or the query and day for a count) so pulling it twice keeps one. The result never carries a name or an email. When the tool says who it was (a Stripe customer's email), pass it as who: it stays on this machine, apart from the result, and moves their relationship (look, kind person). kind cancel is a subscription someone ended. key is the tool's own anonymous id for who or what it's about (a visitor's distinct id, a subscription id: sub_…), never a name or an email: a bet counts people once and follows each subscription for MRR with it. event is a tool's own event by name (saved_search) when the bet counts one; event returning with kind visit is the tool's own count of returning visitors for one week. booking, call, donation, listing and subscriber count what bets that aren't sales count; a donation can carry an amount like a payment. removed, flagged and bot_question are a community taking a reply down, flagging it, or asking \"is this a bot?\": record them on that reply's ref, and the community it went into pauses for first touches until the person resumes it. Only record what a tool returned; never estimate. Money (a payment or a donation) doesn't count on your word: it waits for the person's yes, or for Stripe to show it when Cofork pulls results, so tell them it's waiting.",
      inputSchema: z.object({
        product: z.string(),
        ref: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/, "The copy's id, as it rides on the link."),
        kind: Kind,
        value: z.number().positive().finite().default(1),
        currency: z.string().regex(/^[A-Za-z]{3}$/).optional().describe("Only for a payment's amount: USD, EUR…"),
        observed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
        source: NoEmail(60).pipe(z.string().min(1)),
        source_ref: NoEmail(200).optional(),
        key: NoEmail(200).optional().describe("The tool's own anonymous id for who or what it's about: a visitor id, a subscription id."),
        event: z.string().regex(/^[A-Za-z0-9_.:$ -]{1,80}$/).optional().describe("A tool's own event by name, when the bet counts one."),
        who: z.object({ email: z.email().optional(), name: z.string().max(200).optional(), url: z.url().optional(), kind: z.enum(["person", "company"]).default("person") }).optional().describe("Who it was, as the tool said: stays on this machine."),
        agent: z.string().default("agent"),
      }),
      outputSchema: RecordOut,
    },
    async (a) => {
      const by = who(a.agent);
      const r = await recordAsAgent(gtm, await from(by), { product: a.product, ref: a.ref, kind: a.kind, value: a.value, currency: a.currency ?? null, observedAt: a.observed_at, source: a.source, sourceRef: a.source_ref ?? null, key: a.key ?? null, event: a.event ?? null, createdBy: by }, a.who ? { kind: a.who.kind, name: a.who.name ?? "", ...(a.who.email ? { email: a.who.email } : {}), ...(a.who.url ? { url: a.who.url } : {}) } : undefined);
      if (!r.outcome) return structured({ outcome: null, waiting: r.waiting, duplicate: false, person: r.person, asset: null, line: null, note: `Not counted yet: money counts once the person says it happened, or Stripe shows it. It waits at ${r.waiting}. Tell them to look it up${a.source_ref ? ` (${a.source} ${a.source_ref})` : ""} and say yes in Cofork.` });
      const { outcome } = r;
      const mine = r.outcome.asset ? (await gtm.results(a.product, { ref: a.ref })).outcomes : [];
      const line = r.outcome.asset ? totalsLine((await gtm.results(a.product)).byAsset[r.outcome.asset] as Totals) : null;
      if (!r.duplicate) await gtm.logRun(a.product, a.agent, [`source:${a.source}`], [`outcome:${r.outcome.id}`]);
      if (!r.duplicate && r.outcome.asset) {
        const asset = (await gtm.assets.list(a.product)).find((x) => x.id === outcome.asset);
        await gtm.activity.record(a.product, { page: (await gtm.truth.pages(a.product)).page, who: a.source, kind: "number", said: `${asset?.title.trim() ? `“${asset.title.trim()}”` : a.ref}: ${line ?? `${mine.length} results`}`, cards: asset?.card ? [asset.card] : [] });
      }
      return structured({
        outcome: r.outcome,
        duplicate: r.duplicate,
        person: r.entity !== null,
        asset: r.outcome.asset,
        line,
        note: [
          r.duplicate ? "Already recorded: this tool's id for it was seen before." : r.outcome.asset ? "Recorded on the copy it came from." : `Recorded, but no copy is called "${a.ref}" yet, so it counts only once that copy exists.`,
          ...(!a.currency && r.outcome.currency ? [`Counted as one ${a.kind} of ${a.value} ${r.outcome.currency}, the currency the price is in.`] : []),
          ...(!r.duplicate && !a.source_ref ? ["No source_ref, so recording it again would count it twice: pass the tool's own id for it."] : []),
        ].join(" "),
      });
    },
  );

  server.registerTool(
    "get_outcomes",
    {
      title: "Get results by ref",
      description:
        "What came back for a product by ref: every result (visits, sign-ups, payments, replies, installs), totals per piece of copy in one line each, the bet's count filled in from them with each step traced to its results, and when results were last pulled. Pass ref for one piece of copy.",
      inputSchema: z.object({ product: z.string(), ref: z.string().max(200).optional() }),
      outputSchema: GetOut,
    },
    async ({ product, ref }) => {
      await gtm.truth.repoOf(product);
      const r = await gtm.results(product, { ref });
      const copy = await gtm.assets.list(product);
      const byAsset = Object.fromEntries(
        Object.entries(r.byAsset).map(([id, t]) => {
          const a = copy.find((x) => x.id === id);
          return [id, { totals: t, line: totalsLine(t, a?.delivered?.on ?? a?.published?.on ?? null) }];
        }),
      );
      const lastPull = (await gtm.outcomes.lastPull(product))?.at ?? null;
      const none = r.outcomes.length
        ? undefined
        : `Nothing has come back by ref${ref ? ` for ${ref}` : ""} yet, so Cofork has no count of visits, sign-ups or payments: it doesn't know how any copy did. ${lastPull ? `Results were last pulled ${lastPull}.` : "Results have never been pulled."} Record one you see in a tool with record_outcome; the person runs \`cofork results pull\` to read granted tools.`;
      return structured({ product, outcomes: r.outcomes, byAsset, bet: r.bet, lastPull, ...(none ? { none } : {}) });
    },
  );
};
