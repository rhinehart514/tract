// Relationships over MCP (docs/adr/0014): where each person or company stands with a product, derived
// from what happened and never typed. People data: `tract mcp` runs on the person's own machine over
// stdio, so this reaches only an agent running here. It reads; nothing about a stage can be written.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { countsOf, peopleLine, RELATIONSHIP_STAGES, type Relationship } from "../core/relationships.ts";
import { ENTITY_KINDS } from "../core/types.ts";
import type { PeopleScope } from "./scope.ts";

const Stage = z.enum(RELATIONSHIP_STAGES);
const Ref = z.object({ signal: z.number().int().optional(), asset: z.string().optional(), item: z.string().optional(), outcome: z.number().int().optional() });
const RelationshipSchema = z.object({
  entity: z.object({ id: z.number().int(), kind: z.enum(ENTITY_KINDS), name: z.string(), email: z.string().nullable(), org: z.string().nullable(), url: z.string().nullable() }),
  product: z.string(),
  stage: Stage,
  quiet: z.boolean().describe("Nothing new for 30 days."),
  since: z.string().describe("When they reached this stage."),
  last: z.string().describe("The latest evidence of any kind."),
  steps: z.array(z.object({ stage: Stage, on: z.string(), what: z.string(), ref: Ref })).describe("The evidence behind each stage, oldest first."),
  asks: z.array(z.object({ signal: z.number().int(), on: z.string(), themes: z.array(z.string()) })),
  thread: z
    .array(z.object({ side: z.enum(["said", "sent", "back"]), on: z.string(), what: z.string(), link: z.string().nullable(), ref: Ref }))
    .describe("Their one thread across every channel, oldest first: said (what they said, a find, with its link), sent (copy that went to them), back (a result tied to them: a reply, a call, a payment)."),
  promises: z.array(z.object({ says: z.string(), due: z.string(), made: z.string(), late: z.boolean(), ref: z.object({ asset: z.string(), item: z.string().optional() }) })).describe("What copy that went to them promised, with the day it's due, while nothing else has gone to them since."),
  waiting: z
    .object({ on: z.enum(["you", "them"]), since: z.string() })
    .nullable()
    .describe("Who the thread waits on: you (they answered and nobody answered them yet) or them (no answer in 24 hours or more)."),
}) satisfies z.ZodType<Relationship>;

const Counts = z.object({ asked: z.number(), told: z.number(), tried: z.number(), paid: z.number(), left: z.number(), quiet: z.number() });
const GetOut = z.object({ product: z.string(), line: z.string().nullable(), counts: Counts, relationships: z.array(RelationshipSchema), note: z.string() });

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });

export const registerRelationshipTools = (server: McpServer, gtm: Gtm, scope?: PeopleScope): void => {
  server.registerTool(
    "get_relationships",
    {
      title: "Get relationships",
      description:
        "Where each person or company stands with a product: asked (they said something), told (copy went to them, or a reply to what they said), tried (a sign-up or install tied to them), paid, left (cancelled after their last payment), and quiet (nothing for 30 days). Derived from signals, copy that went out and results tied to a person; never typed, so there is nothing here to set. Each stage lists the evidence behind it. This is people data and stays on this machine: use names and addresses only to fill in a template's items (suggest_asset items), never in a .tract file, a commit, copy's own words or anything sent elsewhere. Pass stage to list one stage.",
      inputSchema: z.object({ product: z.string(), stage: Stage.optional(), quiet: z.boolean().optional().describe("Only those gone quiet.") }),
      outputSchema: GetOut,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ product, stage, quiet }) => {
      await gtm.truth.repoOf(product);
      await scope?.check(product);
      const all = await gtm.relationships(product);
      const counts = countsOf(all);
      const relationships = all.filter((r) => (!stage || r.stage === stage) && (quiet === undefined || r.quiet === quiet));
      return structured({ product, line: peopleLine(counts), counts, relationships, note: "People data: for this machine only. Never write it into a file or copy's words." });
    },
  );
};
