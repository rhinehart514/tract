// Going wide (docs/explorations/go-wide.md, item 3): one angle for every kind of customer. draft_for_customers
// makes a frame per kind of customer and drafts the angle per channel inside each, in one call, as one change
// in the agent's run. Every piece lands as a suggestion the person reads and approves. Cutting a kind of
// customer and doubling down on the leader are the person's alone, in the app; no tool here does either,
// and none approves, keeps or sends anything (docs/adr/0001).

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { MAX_CUSTOMERS, WIDE_FRAMES } from "../core/wide.ts";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

export interface WideDeps {
  who: (agent: string) => string;
  runOf: (product: string, agent: string, request?: number) => Promise<string>;
}

const Words = z.object({ title: z.string().max(300).default(""), body: z.string().min(1).max(5000) });

export const registerWideTools = (server: McpServer, gtm: Gtm, d: WideDeps): void => {
  server.registerTool(
    "draft_for_customers",
    {
      title: "One angle, every kind of customer",
      description:
        "Go wide: the same angle for several kinds of customer, on several channels, in one step. Give the angle in a line, the kinds of customer (a subject's id from get_subjects, or a new name, with what they ask for every day in their own words), and the channels (frames: x-post, linkedin-post, reddit-post, email-open, video-script, bluesky-post; get_channels has each one's limits). Tract makes one frame per kind of customer (its values: who they are and their everyday asks) and a copy card per channel inside it, each its own piece of copy with its own ?ref=, so sign-ups add up per kind of customer. Pass `drafts` keyed \"<subject>/<frame>\" with your own words for any piece; the rest get Tract's plain draft for you to rewrite with suggest_asset. Facts are named as {fact-id} and the promise as {promise}, and are checked like any copy. Everything lands as suggestions in your run: the person reads, approves, keeps or undoes it. Only the person cuts a kind of customer or doubles down on one, in the app.",
      inputSchema: z.object({
        product: z.string(),
        angle: z.string().min(1).max(200).describe("The angle in a line: \"The owner's yes is the slow part\"."),
        customers: z
          .array(z.object({ subject: z.string().max(60).optional(), name: z.string().min(1).max(80), asks: z.string().max(400).describe("What they ask for every day, comma separated: \"change the hours, add a service area, swap the photos\".") }))
          .min(1)
          .max(MAX_CUSTOMERS),
        frames: z.array(z.enum(WIDE_FRAMES)).min(1).max(WIDE_FRAMES.length),
        site: z.string().max(300).optional().describe("The link the copy carries; left out, the link most of the product's copy already uses."),
        drafts: z.record(z.string().max(160), Words).optional(),
        why: z.string().max(600).describe("Why this angle, and what it's grounded in (what buyers said, a fact)."),
        agent: z.string().default("agent"),
        request_id: z.number().int().optional(),
      }),
    },
    async ({ product, angle, customers, frames, site, drafts, why, agent: named, request_id }) => {
      const agent = d.who(named);
      const run = await d.runOf(product, agent, request_id);
      await gtm.baseline(product);
      const r = await gtm.wide.draft(product, { angle, customers, frames, ...(site ? { site } : {}), ...(drafts ? { drafts } : {}) }, { by: named, why, run, settled: await gtm.trusted(product) });
      await gtm.observe(product, agent, { run });
      if (request_id) await gtm.requests.attach(request_id, why || r.said, named);
      return text({
        said: r.said,
        frames: r.plan.frames.map((f) => ({ frame: f.id, label: f.label, subject: f.subject })),
        copy: r.plan.copy.map((c) => ({ copy: c.id, card: c.card, frame: c.frame, subject: c.subject })),
        next: "Each piece is a suggestion waiting for the person. Rewrite any with suggest_asset (asset_id: its copy id), then get_checks. Results come back per piece by its ref and add up per kind of customer.",
      });
    },
  );
};
