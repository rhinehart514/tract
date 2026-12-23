// What the product is and could become, over MCP (docs/adr/0032): one read and one write. An agent saves its
// thinking; the line waits for the person's yes in the app, like a new promise.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { FATES, IDEA_DOES, IDEA_IS, onlyMore } from "../core/becoming.ts";
import { PRODUCT_METHOD } from "../core/productmethod.ts";
import { LineIn, MissionIn } from "../truth/becoming.ts";

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase-with-dashes").max(40);
const words = z.string().trim().min(3).max(300);
const text = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });

export const registerProductTools = (server: McpServer, gtm: Gtm, d: { who: (agent: string) => string; runOf: (product: string, agent: string) => Promise<string>; logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void> }): void => {
  server.registerTool(
    "get_product",
    {
      title: "What the product is and could become",
      description:
        "The mission, where the person says it's going; the one line for what the product does today and what it's becoming, as the person agreed it; its areas now and then; what each deep look found; ideas kept and turned down, with why; which branches try a different version of the product and which only change the buyer or price; and what people have said since the line was agreed. Read it before deciding what to build, what to branch or what the product should be. how: true also returns how to think it through with the person: pass it when they ask what the product could be, what's missing, or whether an idea is good.",
      inputSchema: z.object({ product: z.string(), how: z.boolean().default(false) }),
    },
    async ({ product, how }) => text({ ...(await gtm.becoming.read(product)), ...(how ? { how: PRODUCT_METHOD } : {}) }),
  );

  server.registerTool(
    "propose_product",
    {
      title: "Say what the product could become",
      description:
        "Save thinking about what the product is and could become. mission is where the person says the product is going: only what they declared, in their words, never your idea, and not a \"what if\". line is the one sentence for today and the one for what it turns into: both wait for the person's yes, and a new one replaces one still waiting. The rest is saved at once: areas (parts a user would name, each today and in what it becomes), dive (one area taken all the way down), ideas (kept, or turned down with the reason). Send only what changed; an area or idea you name by id keeps the rest of what it had. Never a list of missing features. No people's names. It backs no copy: only facts do. get_product with how: true says how to think it through.",
      inputSchema: z.object({
        product: z.string(),
        mission: MissionIn.extend({ says: MissionIn.shape.says.describe("What the person declared, in their words."), learned: MissionIn.shape.learned.describe("When there's a mission already: why they're changing it.") }).optional(),
        line: LineIn.extend({
          today: LineIn.shape.today.describe("What it does for someone today, honestly, in one plain sentence."),
          becomes: LineIn.shape.becomes.describe("What it could turn into, in one plain sentence. Not today's product with more features."),
          learned: LineIn.shape.learned.describe("When there's an agreed line: what was learned since that changes it."),
        }).optional(),
        areas: z
          .array(z.object({ id: Id, name: z.string().trim().min(2).max(30).optional().describe("A short plain noun a user would say."), today: words.optional(), becomes: words.optional(), fate: z.enum(FATES).optional(), into: Id.optional().describe("For merges: the area it joins.") }))
          .max(12)
          .optional(),
        drop: z.array(Id).max(9).optional().describe("Areas that turned out not to be part of the product."),
        dive: z
          .object({
            area: Id,
            really: words.describe("What the person is in the middle of when they come here, under the area's name."),
            fullest: words.describe("What happens for that person when it's as good as it can be."),
            changes: words.describe("What it does to the other areas and the line."),
            breaks: words.describe("The strongest reason it could be wrong."),
            signals: z.array(z.number().int()).max(20).optional().describe("The finds (get_signals ids) whose words it rests on."),
          })
          .optional(),
        ideas: z
          .array(z.object({ id: Id.optional().describe("To change one already there."), says: words.optional(), area: Id.optional(), does: z.enum(IDEA_DOES).optional().describe("What it does to the line: fits it, changes it, or fights it."), why: words.optional().describe("Why it's worth keeping, or why it was turned down, in the person's words when they said."), reopen: words.optional().describe("When turned down: what would bring it back."), is: z.enum(IDEA_IS).optional() }))
          .max(12)
          .optional(),
        why: z.string().trim().min(3).max(1000).optional().describe("For a line: why this one, in a plain sentence or two. The person reads it beside the line."),
        agent: z.string().default("agent"),
      }),
    },
    async ({ product, agent, line, mission, why, ...change }) => {
      const by = d.who(agent);
      const saved = [change.areas?.length && `${change.areas.length} ${change.areas.length === 1 ? "area" : "areas"}`, change.dive && `a closer look at ${change.dive.area}`, change.ideas?.length && `${change.ideas.length} ${change.ideas.length === 1 ? "idea" : "ideas"}`, change.drop?.length && `dropped ${change.drop.length}`].filter(Boolean).join(", ");
      const { proposals, now } = await gtm.becoming.change(product, { ...change, ...(line ? { line } : {}), ...(mission ? { mission } : {}) }, why ?? "", by);
      if (saved) await gtm.activity.record(product, { who: by, kind: "proposal", said: `Thought about what the product could be: ${saved}`, run: await d.runOf(product, by) });
      await d.logRun(product, agent, (change.dive?.signals ?? []).map((s) => `signal:${s}`), [...(saved ? ["product:becoming"] : []), ...proposals.map((p) => `proposal:${p}`)]);
      return text({ product: now, next: proposals.length ? `The ${[mission && "mission", line && "line"].filter(Boolean).join(" and the ")} ${proposals.length > 1 ? "wait" : "waits"} for the person's yes in the app. Nothing starts from it until then.${change.areas?.length ? ` ${onlyMore(now.areas) ?? ""}`.trimEnd() : ""}` : now.next });
    },
  );
};
