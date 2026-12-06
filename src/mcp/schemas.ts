// What the typed MCP tools answer with (outputSchema, so harnesses get structuredContent back):
// the distribution index, the offer with every claim, results by ref, and evidence.

import { z } from "zod";
import type { ChannelRecord } from "../core/distribution.ts";
import { EVIDENCE_KINDS, type Evidence } from "../core/evidence.ts";
import { OUTCOME_KINDS, type Totals } from "../core/outcomes.ts";
import { CHANNELS, CLAIM_KINDS, CLAIM_STATUSES, CONFIDENCES, RULE_KINDS, STAGES, type Claim } from "../core/types.ts";

// ---- The distribution index (docs/adr/0016)

const sourced = { source: z.url(), checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) };
const basis = z.enum(["platform", "convention"]);

export const ChannelRecordSchema = z.object({
  id: z.enum(CHANNELS),
  version: z.number().int(),
  label: z.string(),
  summary: z.string(),
  aka: z.array(z.string()),
  formats: z.array(z.string()),
  limits: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      measures: z.enum(["subject", "title", "body", "title+body", "bullets"]),
      max: z.number(),
      unit: z.enum(["chars", "graphemes", "words", "items"]),
      basis,
      hard: z.boolean(),
      where: z.string().optional(),
      hint: z.string(),
      ...sourced,
    }),
  ),
  delivery: z.array(z.object({ label: z.string(), link: z.string().nullable(), fitsLimit: z.string().optional(), source: z.url().optional(), checkedAt: z.string().optional() })),
  rules: z.array(z.object({ id: z.string(), text: z.string(), basis, ...sourced })),
  bindings: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(["mcp", "cli", "api"]),
      does: z.enum(["drafts", "posts", "measures"]),
      scopes: z.array(z.string()),
      rateLimit: z.string(),
      unitCost: z.string(),
      ...sourced,
    }),
  ),
}) satisfies z.ZodType<ChannelRecord>;

export const ChannelsOut = z.object({ version: z.string(), channels: z.array(ChannelRecordSchema) });
export const ChannelOut = z.object({ version: z.string(), channel: ChannelRecordSchema });

// ---- Claims (docs/adr/0012)

const AnchorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("file"), raw: z.string(), path: z.string() }),
  z.object({ kind: z.literal("lines"), raw: z.string(), path: z.string(), from: z.number().int(), to: z.number().int() }),
  z.object({ kind: z.literal("phrase"), raw: z.string(), path: z.string(), phrase: z.string() }),
  z.object({ kind: z.literal("url"), raw: z.string(), url: z.string() }),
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
  anchor: AnchorSchema.nullable(),
  confirmedExcerpt: z.string().nullable(),
  currentExcerpt: z.string().nullable(),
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
  audiences: z.array(z.object({ id: z.string(), who: z.string() })),
  offer: z.string(),
  disqualifiers: z.array(z.string()),
  claims: z.array(ClaimSchema).describe("Facts: what copy may say. Only verified ones can ship."),
  pricingTiers: z.array(ClaimSchema),
  held: z.array(ClaimSchema).describe("Beliefs about buyers, numbers to plan with, and decisions."),
  rules: z.array(RuleSchema),
  bet: BetSchema.nullable(),
  version: z.string(),
  dir: z.string(),
});

// ---- Results by ref (docs/adr/0005, 0014)

export const OutcomeKindSchema = z.enum(OUTCOME_KINDS);
const OutcomeSchema = z.object({
  id: z.number().int(),
  product: z.string(),
  ref: z.string(),
  asset: z.string().nullable(),
  kind: OutcomeKindSchema,
  value: z.number(),
  currency: z.string().nullable(),
  observedAt: z.string(),
  source: z.string(),
  sourceRef: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
});
const TotalsSchema = z.object({
  n: z.object({ visit: z.number(), signup: z.number(), payment: z.number(), reply: z.number(), install: z.number(), other: z.number() }),
  money: z.record(z.string(), z.number()),
  first: z.string().nullable(),
  last: z.string().nullable(),
  outcomes: z.number().int(),
}) satisfies z.ZodType<Totals>;
const BetCountSchema = z.object({
  n: z.number(),
  on: z.string(),
  from: z.enum(["you", "results"]),
  measure: z.object({ kind: OutcomeKindSchema, money: z.boolean() }),
  tally: z.array(z.object({ on: z.string(), n: z.number(), from: z.enum(["you", "results"]), outcomes: z.array(z.number().int()) })),
  since: z.number(),
  outcomes: z.array(z.number().int()),
  says: z.string(),
});

export const RecordOutcomeOut = z.object({ outcome: OutcomeSchema, duplicate: z.boolean(), asset: z.string().nullable(), line: z.string().nullable(), note: z.string() });
export const GetOutcomesOut = z.object({
  product: z.string(),
  outcomes: z.array(OutcomeSchema),
  byAsset: z.record(z.string(), z.object({ totals: TotalsSchema, line: z.string().nullable() })),
  bet: BetCountSchema.nullable(),
  lastPull: z.string().nullable(),
});

// ---- Evidence, read-only

// Long pages are cut for agents; the record itself keeps everything.
const MAX_CONTENT = 20_000;
export const MAX_DIFF_LINES = 400;

const RecordOut = z.object({
  id: z.number().int(),
  hash: z.string(),
  kind: z.enum(EVIDENCE_KINDS),
  source: z.string(),
  capturedAt: z.string(),
  summary: z.string(),
  meta: z.record(z.string(), z.string().nullable()),
  content: z.string(),
  truncated: z.boolean(),
  untrusted: z.boolean(),
  product: z.string(),
});

const VersionOut = z.object({ id: z.number().int(), hash: z.string(), seenAt: z.string(), capturedAt: z.string(), summary: z.string() });

export const EvidenceOut = z.object({
  untrusted: z.string(),
  record: RecordOut.nullable(),
  url: z.string().nullable(),
  // Newest first.
  history: z.array(VersionOut),
  lastChecked: z.object({ at: z.string().nullable(), ok: z.boolean(), error: z.string().nullable() }).nullable(),
  diff: z
    .object({
      from: z.number().int(),
      to: z.number().int(),
      added: z.number().int(),
      removed: z.number().int(),
      // Only the lines that changed, in page order.
      lines: z.array(z.object({ op: z.enum(["add", "del"]), text: z.string() })),
      truncated: z.boolean(),
    })
    .nullable(),
});
export type EvidenceOut = z.infer<typeof EvidenceOut>;

export const recordOut = (e: Evidence): z.infer<typeof RecordOut> => ({
  id: e.id,
  hash: e.hash,
  kind: e.kind,
  source: e.source,
  capturedAt: e.capturedAt,
  summary: e.summary,
  meta: e.meta,
  content: e.content.slice(0, MAX_CONTENT),
  truncated: e.content.length > MAX_CONTENT,
  untrusted: e.untrusted,
  product: e.product,
});
