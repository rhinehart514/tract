// How buyers work over MCP (docs/adr/0031). Reading it is get_subjects, on the group of buyers; this is the
// one write. An agent says what it heard and how; which version leads is worked out, not chosen.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { HOW, PAGES, PARTS } from "../core/work.ts";

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase-with-dashes").max(40);
const SourceIn = z.object({
  how: z.enum(HOW).describe("did: someone who does this work, about a real time. usually: someone in the business, about how it normally goes. told: the person you work for said it, from knowing the trade. written: a page. guess: your own idea; fine to start with, it gives way to anything better."),
  by: z.enum(PAGES).optional().describe("For written: whose page. Anyone selling to these buyers is seller, even quoting one."),
  signal: z.number().int().optional().describe("The find holding their exact words (add_signal). Needed for did and usually."),
  url: z.url({ protocol: /^https?$/ }).optional().describe("For written: the page."),
});
const words = z.string().max(160).optional();

export const registerWorkTools = (server: McpServer, gtm: Gtm, d: { who: (agent: string) => string; runOf: (product: string, agent: string) => Promise<string>; logRun: (product: string, agent: string, inputs: string[], outputs: string[]) => Promise<void> }): void => {
  server.registerTool(
    "propose_work",
    {
      title: "Say how buyers work",
      description:
        "Add what you learned about how a group of buyers does one job, step by step, who matters in it, and your view of where to enter. Call it whenever someone's words, a reply or a page says something about their work. Start one with job and buyers (your guesses are fine: mark them guess), then add to it with work. Each step or role comes with one source, and says only what that source said. When a second person describes the same step, send that step's id again as its own entry with their source; never fold two people into one entry, because where they differ is worth knowing. Another way of doing a step is the same step, not a new one. Leave out what you don't know: a missing detail becomes the next thing to ask. Use a detail's exact words again to back it; different words are kept beside it, and the best supported version leads. view is your opinion of the step to enter at: have one early, say what would prove it wrong (unless), and revise it as you hear more (learned). Roles, never people's names. Returns the job as it now stands, with what's most useful to find out next. It backs no copy: only facts do.",
      inputSchema: z.object({
        product: z.string(),
        work: z.string().max(60).optional().describe("The job's id (get_subjects), to add to one."),
        job: z.string().min(5).max(120).optional().describe("A new job, start to finish: \"A repair, from first call to paid\"."),
        buyers: z.string().max(60).optional().describe("For a new job: the group of buyers' id."),
        steps: z
          .array(z.object({ id: Id, after: Id.optional().describe("For a new step: the step before it. Left out, it goes last."), does: words, who: words.describe("The role that does it, in words."), with: words.describe("The tool, form or person they use."), wrong: words.describe("What goes wrong, waits or costs."), often: words.describe("How often this step comes up."), source: SourceIn }))
          .max(30)
          .optional(),
        roles: z.array(z.object({ id: Id, name: z.string().min(1).max(80).optional(), part: z.enum(PARTS), subject: z.string().max(60).optional().describe("A partner or other subject it is, if Cofork knows it."), source: SourceIn })).max(20).optional(),
        drop: z.array(Id).max(10).optional().describe("Steps that turned out not to be part of the job."),
        view: z.object({ enter: Id.describe("The step to enter at."), says: z.string().min(5).max(240), why: z.string().min(5).max(400), unless: z.string().min(5).max(240).describe("What you'd have to hear to drop this view."), learned: z.string().max(300).optional().describe("When there's a view already: what you heard since that changes or confirms it.") }).optional(),
        agent: z.string().default("agent"),
      }),
    },
    async ({ product, agent, ...change }) => {
      const by = d.who(agent);
      const { work, made } = await gtm.work.change(product, change, by);
      const parts = [change.steps?.length && `${change.steps.length} ${change.steps.length === 1 ? "step" : "steps"}`, change.roles?.length && `${change.roles.length} ${change.roles.length === 1 ? "role" : "roles"}`, change.view && "where to enter", change.drop?.length && `dropped ${change.drop.length}`].filter(Boolean).join(", ");
      await gtm.activity.record(product, { who: by, kind: "proposal", said: `${made ? "Started" : "Added to"} how they work: “${work.job}”${parts ? ` (${parts})` : ""}`, run: await d.runOf(product, by) });
      await d.logRun(product, agent, (change.steps ?? []).flatMap((s) => (s.source.signal ? [`signal:${s.source.signal}`] : [])), [`work:${work.id}`]);
      const next = work.view?.since ? "More is known than when the view was written: revise it, or say it still holds." : work.view ? "A first touch or a reply can ask about the first gap: one question about the last real time it happened." : "Give your view of where to enter, even an early one.";
      return { content: [{ type: "text" as const, text: JSON.stringify({ work, next }, null, 2) }] };
    },
  );
};
