// Communities a first touch goes into, over MCP (docs/done.md steps 5 and 7). The find agent records a
// community's self-promotion rule as it read it, quoted with the day; anyone reads which communities
// have rules and which are paused. Writing down what a rule says approves nothing and sends nothing.
// Resuming a paused community is a person's action, in the app and the CLI only: no tool here does it.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { COMMUNITY_RULES, type CommunityRule } from "../core/distribution.ts";
import { FIRST_TOUCH_CAP, PAUSE_KINDS } from "../core/firsttouch.ts";
import { resolveCommunity } from "../signal/communities.ts";

const RuleSchema = z.object({ community: z.string(), label: z.string(), quote: z.string(), source: z.string(), checkedAt: z.string() }) satisfies z.ZodType<CommunityRule>;
const GetOut = z.object({
  rules: z.array(RuleSchema.extend({ from: z.enum(["index", "read"]) })),
  paused: z.array(z.object({ community: z.string(), label: z.string(), kind: z.enum(PAUSE_KINDS), on: z.string() })),
  cap: z.number().int(),
});
const RecordOut = z.object({ rule: RuleSchema, note: z.string() });

const structured = <T extends object>(v: T) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v });

export const registerCommunityTools = (server: McpServer, gtm: Gtm, who: (agent: string) => string): void => {
  server.registerTool(
    "get_communities",
    {
      title: "Get communities' rules and pauses",
      description: `What a first touch into a community is checked against. rules: each community's self-promotion rule, quoted with the day it was read (from Tract's index, or recorded with record_community_rule). paused: communities this product can't send a first touch into until the person resumes them, because a post was removed, flagged, or someone asked "is this a bot?". cap: first touches per community per day. A first touch is a reply to someone nobody has told anything yet: their words or a pointer to them, and one question, with no link, pitch or ref.`,
      inputSchema: z.object({ product: z.string() }),
      outputSchema: GetOut,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ product }) => {
      const read = await gtm.communities.rules();
      const rules = [...read.map((r) => ({ ...r, from: "read" as const })), ...COMMUNITY_RULES.filter((r) => !read.some((x) => x.community === r.community)).map((r) => ({ ...r, from: "index" as const }))];
      const paused = (await gtm.pausedCommunities(product)).map((p) => ({ community: p.community, label: p.label, kind: p.kind, on: p.on }));
      return structured({ rules, paused, cap: FIRST_TOUCH_CAP });
    },
  );

  server.registerTool(
    "record_community_rule",
    {
      title: "Record a community's rule you read",
      description:
        "Write down a community's rule on self-promotion after reading it yourself: a subreddit's sidebar or wiki, a GitHub repo's CONTRIBUTING or discussion rules, a Discord server's rules channel, a forum's guidelines. community is a link into it (https://www.reddit.com/r/selfhosted, https://github.com/acme/widget) or r/name. quote is the rule word for word, never a summary; source is the link where it's written; read_on the day you read it. A first touch into that community then shows the quote, so the person reads it before saying yes. When the community has no rule on self-promotion, quote its general rule about posting or links. Recording a rule approves nothing and sends nothing.",
      inputSchema: z.object({
        community: z.string().min(3).max(300),
        quote: z.string().min(10).max(2000),
        source: z.url(),
        read_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        agent: z.string().default("agent"),
      }),
      outputSchema: RecordOut,
      annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (a) => {
      const rule = await gtm.communities.recordRule({ community: a.community, quote: a.quote, source: a.source, readOn: a.read_on, by: who(a.agent) });
      const at = resolveCommunity(a.community);
      return structured({ rule, note: `Recorded for ${at?.label ?? rule.community}. First touches there now show this rule.` });
    },
  );
};
