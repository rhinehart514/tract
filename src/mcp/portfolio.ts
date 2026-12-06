// The portfolio over MCP, typed like the channel tools (src/mcp/channels.ts): every product as the
// weekly review sees it, and the ranked list of what waits on the person across all of them, the
// same list and order the app's home, its Inbox and `tract status` show. Read-only: an agent sees
// what to decide; only the person decides it, in the app (docs/adr/0001).

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import type { Decision } from "../core/decide.ts";
import { GATE_KINDS, STAGES, type PortfolioRow, type You } from "../core/types.ts";
import { boardLink } from "../server/launch.ts";
import { readYou } from "../truth/portfolio.ts";

const day = z.string();
const BetSchema = z.object({
  stage: z.enum(STAGES),
  says: z.string(),
  test: z.object({ by: z.string(), pass: z.string() }).nullable(),
  primary: z.string(),
  count: z.object({ n: z.number(), on: day }).nullable().optional(),
  tally: z.array(z.object({ on: day, n: z.number() })).optional(),
  log: z.array(z.object({ on: day, stage: z.enum(STAGES), why: z.string(), n: z.number().optional() })),
  checkpoints: z.array(z.object({ by: day, atLeast: z.number() })).optional(),
});

const RowSchema = z.object({
  product: z.string(),
  name: z.string(),
  bet: BetSchema.nullable(),
  daysLeft: z.number().nullable(),
  primary: z.object({ label: z.string(), value: z.number(), before: z.number().nullable(), period: z.string() }).nullable(),
  counted: z.object({ n: z.number(), says: z.string() }).nullable(),
  pace: z.object({ verdict: z.enum(["passed", "ahead", "on-pace", "behind", "early", "over", "unknown"]), says: z.string(), chance: z.number().nullable() }).nullable(),
  checkpoint: z.object({ by: day, atLeast: z.number(), n: z.number().nullable(), state: z.enum(["later", "missed"]), says: z.string() }).nullable(),
  factsToCheck: z.number(),
  due: z.string().nullable(),
  uncounted: z.boolean().describe("Nothing has ever counted the bet: no chance of passing can be shown yet."),
  results: z.string().nullable().describe("Everything that came back by ref, in a line; null when nothing has."),
  pulled: z.string().nullable().describe("When results were last pulled; null when never."),
  waiting: z.number().describe("How many decisions wait on the person for this product."),
  next: z.string().nullable().describe("The first of them."),
  people: z.string().nullable().describe("Where people stand with it, counts only: \"3 asked · 1 paid\". get_relationships has who."),
}) satisfies z.ZodType<PortfolioRow>;

const DecisionSchema = z.object({
  rank: z.number().int().describe("1 is the first thing to decide."),
  product: z.string(),
  name: z.string(),
  id: z.string(),
  kind: z.enum(GATE_KINDS),
  title: z.string(),
  sub: z.string(),
  ref: z.object({ asset: z.string().optional(), claim: z.string().optional(), signal: z.number().optional(), signals: z.array(z.number()).optional(), theme: z.string().optional(), proposal: z.number().optional(), card: z.string().optional() }).nullable(),
  places: z.number().optional(),
  score: z.number().describe("What it unblocks plus how soon its bet ends; higher goes first."),
  link: z.string().describe("Where the person decides it: the product's board in the app."),
});

const YouSchema = z.object({ name: z.string(), buyer: z.string(), channels: z.array(z.string()), communities: z.array(z.string()), voice: z.array(z.string()) }) satisfies z.ZodType<You>;

export const PortfolioOut = z.object({ you: YouSchema, decisions: z.array(DecisionSchema), products: z.array(RowSchema) });

export const decisionsOut = (decisions: Decision[]) => decisions.map((d, i) => ({ rank: i + 1, ...d, link: boardLink(d.product) }));

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });

export const registerPortfolioTools = (server: McpServer, gtm: Gtm): void => {
  server.registerTool(
    "get_portfolio",
    {
      title: "Get the portfolio",
      description:
        "You across every product: the one buyer they share, the channels and communities you post in, your voice. Then decisions: everything waiting on the person across every product, ranked by what each unblocks and how soon its bet ends (the same list and order as the app's home and Inbox, and `tract status`); each has a link to where the person decides it. Then for each product its stage (testing, holding, scaling, killed), its bet, the test date and what passing means, its primary number, whether it has ever been counted (uncounted), its chance of passing by the date (pace.says, pace.chance; \"too early to tell\" below a minimum of evidence), its next checkpoint, results by ref and when they were last pulled, facts to confirm, and what's due. Use it for the weekly keep/kill/scale review and for where to post a ship. You can't make these decisions; tell the person which comes first.",
      inputSchema: z.object({}),
      outputSchema: PortfolioOut,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const { products, decisions } = await gtm.home();
      return structured({ you: readYou(), decisions: decisionsOut(decisions), products });
    },
  );
};
