// Claims over MCP (docs/adr/0012): the offer with every claim's kind, since and by, and one
// proposal for any change to a claim. An agent proposes; only a person accepts, confirms a fact
// or locks a decision (docs/adr/0001). Typed outputSchema, so harnesses get structuredContent back.

import { proposalChanges } from "../core/ripple.ts";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { CLAIM_KINDS, CLAIM_STATUSES, CONFIDENCES, RULE_KINDS, STAGES, type Claim, type Offer } from "../core/types.ts";
import { ClaimChange } from "../truth/index.ts";

const AnchorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("file"), raw: z.string(), path: z.string() }),
  z.object({ kind: z.literal("lines"), raw: z.string(), path: z.string(), from: z.number().int(), to: z.number().int() }),
  z.object({ kind: z.literal("phrase"), raw: z.string(), path: z.string(), phrase: z.string() }),
  z.object({ kind: z.literal("url"), raw: z.string(), url: z.string() }),
  z.object({ kind: z.literal("route"), raw: z.string(), route: z.string(), file: z.string().describe("The page's file in the repo, where the route resolved; empty when no page serves it.") }),
  z.object({ kind: z.literal("stripe"), raw: z.string(), price: z.string() }),
  z.object({ kind: z.literal("event"), raw: z.string(), event: z.string(), file: z.string().describe("Where the product's code sends the event; file:line, empty when no code sends it.") }),
]);

export const ClaimSchema = z.object({
  id: z.string(),
  text: z.string(),
  kind: z.enum(CLAIM_KINDS),
  status: z.enum(CLAIM_STATUSES),
  since: z.string().describe("When this version started (YYYY-MM-DD)."),
  by: z.string().describe('Who made this version: "you" (the person) or an agent\'s name.'),
  versions: z.number().int().describe("How many earlier versions it has (tract facts --history <id>)."),
  confidence: z.enum(CONFIDENCES).optional(),
  evidence: z.array(z.number().int()).optional().describe("A belief's evidence ids (get_evidence)."),
  value: z.number().optional(),
  unit: z.string().optional(),
  subject: z.string().optional().describe("The subject it's about (get_subjects), by id."),
  anchor: AnchorSchema.nullable(),
  confirmedExcerpt: z.string().nullable(),
  currentExcerpt: z.string().nullable(),
  confirmedOn: z.string().optional().describe("When a person (or the code check) last said yes."),
  unchecked: z.string().optional(),
}) satisfies z.ZodType<Claim>;

const RuleSchema = z.object({ id: z.string(), scope: z.string(), kind: z.enum(RULE_KINDS), value: z.string(), source: z.enum(["human", "signal"]), version: z.number().int() });
const BetSchema = z.object({
  stage: z.enum(STAGES),
  says: z.string(),
  test: z.object({ by: z.string(), pass: z.string() }).nullable(),
  primary: z.string(),
  count: z.object({ n: z.number(), on: z.string() }).nullable().optional(),
  tally: z.array(z.object({ on: z.string(), n: z.number() })).optional(),
  log: z.array(z.object({ on: z.string(), stage: z.enum(STAGES), why: z.string(), n: z.number().optional() })),
});

export const OfferSchema = z.object({
  product: z.string(),
  name: z.string(),
  primaryPromise: z.string(),
  pillars: z.array(z.string()),
  audiences: z.array(z.object({ id: z.string().describe("The audience's subject id (get_subjects); rules scope it as audience:<id>."), who: z.string() })),
  offer: z.string(),
  price: z.string().describe("What it costs, in words. Copy names it as {price}."),
  disqualifiers: z.array(z.string()),
  gtms: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        promise: z.string(),
        offer: z.string(),
        price: z.string(),
        audiences: z.array(z.object({ id: z.string(), who: z.string() })),
        own: z.array(z.enum(["promise", "audiences", "price", "offer"])),
      }),
    )
    .describe("Each GTM's offer, the product's filled in where it sets nothing (`own`: what it sets itself). Copy on a GTM is checked against its offer; name another GTM's line as {price.<id>}."),
  claims: z.array(ClaimSchema).describe("Facts: what copy may say. Only verified ones can ship."),
  pricingTiers: z.array(ClaimSchema),
  held: z.array(ClaimSchema).describe("Beliefs about buyers, numbers to plan with, and decisions."),
  rules: z.array(RuleSchema),
  bet: BetSchema.nullable(),
  version: z.string(),
  dir: z.string(),
});

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v as unknown as Record<string, unknown> });

// Every claim with its kind, since and by filled in, so the output matches its schema.
const typed = (o: Offer): z.output<typeof OfferSchema> => {
  const fill = (c: Claim) => ({ ...c, kind: c.kind ?? "fact", since: c.since ?? "", by: c.by ?? "you", versions: c.versions ?? 0 });
  return { ...o, claims: o.claims.map(fill), pricingTiers: o.pricingTiers.map(fill), held: o.held.map(fill) };
};

export const registerClaimTools = (server: McpServer, gtm: Gtm, o: { who: (agent: string) => string; logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void>; runOf?: (product: string, agent: string, request?: number) => Promise<string> }): void => {
  server.registerTool(
    "get_offer",
    {
      title: "Get the offer",
      description:
        "Product Truth for one product: the one primary promise, audiences, offer, claims with status (verified, stale, removed, unverified) and their code anchors, pricing tiers and strategy rules. Each audience's id is its subject id (get_subjects), the same id cards and audience:<id> rules use. Every claim says its kind (fact, belief, assumption, decision), since when it has said this and who made it. `claims` are the facts; `held` are beliefs about buyers, numbers to plan with and decisions. Drafts state facts in plain words, the way the claim says them; only verified claims can ship.",
      inputSchema: z.object({ product: z.string() }),
      outputSchema: OfferSchema,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ product }) => structured(typed(await gtm.truth.offer(product))),
  );

  server.registerTool(
    "propose_claim_change",
    {
      title: "Propose a change to a claim",
      description:
        "Propose any change to a claim, or a new one. Kinds: fact (proven by the code: proof is path#phrase, like src/billing.ts#PRO_PRICE; or route:/pricing for a page of the app; or stripe:price_… for a price in the person's Stripe; or event:signup_completed for an event the product's code sends), belief (about buyers or the market: evidence is ids from get_evidence or get_signals), assumption (a number used in math: value and unit), decision (a call for the person to lock). Give the claim id from get_offer with new text, proof, evidence, value/unit, confidence or the subject it's about (get_subjects), or drop: true; for a new claim give a new id (lowercase, dots or dashes) with its kind. A person accepts it; then the old version ends and the new one starts, with the old kept as history. Only a person confirms a fact or locks a decision. It's checked now, so a proof that isn't in the code or evidence that doesn't exist is refused. Say in rationale, in one plain sentence first, why.",
      inputSchema: z.object({
        product: z.string(),
        claim: z.string().min(1).max(80),
        kind: z.enum(CLAIM_KINDS).optional().describe("Needed for a new claim; leave out to change one."),
        text: z.string().max(300).optional(),
        proof: z.string().max(300).optional().describe("A fact's proof: path#phrase from the code, route:/path for a page of the app, stripe:price_… for a Stripe price, or event:name for an event the product's code sends."),
        evidence: z.array(z.number().int()).max(20).optional().describe("A belief's evidence ids."),
        value: z.number().optional(),
        unit: z.string().max(40).optional(),
        confidence: z.enum(CONFIDENCES).optional(),
        subject: z.string().max(40).optional().describe("The subject the claim is about: an audience, rival or partner id from get_subjects."),
        drop: z.literal(true).optional(),
        rationale: z.string().min(1).max(1000),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
    },
    async ({ product, claim, kind, text, proof, evidence, value, unit, confidence, subject, drop, rationale, agent, request_id }) => {
      const change = ClaimChange.parse({ claim, kind, text, proof, evidence, value, unit, confidence, subject, drop });
      const by = o.who(agent);
      const p = await gtm.truth.propose(product, "claim", change, rationale, by, o.runOf ? { run: await o.runOf(product, by, request_id) } : {});
      if (request_id) await gtm.requests.attach(request_id, drop ? `Suggested dropping it: ${rationale}` : `Suggested a change: ${rationale}`, agent);
      await o.logRun(product, agent, [`claim:${change.claim}`], [`proposal:${p.id}`]);
      const ripple = await gtm.ripples(product, proposalChanges("claim", p.payload));
      return { content: [{ type: "text" as const, text: JSON.stringify({ proposed: p, ripple, next: "A person accepts or rejects it in the app." }, null, 2) }] };
    },
  );
};
