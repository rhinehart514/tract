// What happened, over MCP: one read of the record (src/record) and one way to add what git can't
// see. No tool writes a verdict: they're worked out from the readings, so an agent can't grade itself.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { localDay } from "../core/dates.ts";
import { happenedText } from "../core/record.ts";

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });

export const registerRecordTools = (server: McpServer, gtm: Gtm, d: { who: (agent: string) => string }): void => {
  server.registerTool(
    "what_happened",
    {
      title: "What happened after each change",
      description:
        "Whether past work did anything. Lines up every change (git, prices, posts) with the numbers read about the site since, and says which pages went up, which went down, what is too early or too small to tell, and any day the whole site broke from normal, with where and what changed around it. Read it before deciding what to do next, before repeating something, when asked whether a change worked, or when traffic moved. Each answer is worked out from the numbers against the rest of the site, never claimed. pages narrows it to paths (/events/*) and adds their numbers by week.",
      inputSchema: z.object({
        product: z.string(),
        days: z.number().int().min(7).max(365).default(60).describe("How far back to look at changes."),
        pages: z.array(z.string().startsWith("/")).max(20).optional().describe("Only changes to these paths. A * stands for anything."),
      }),
    },
    async ({ product, days, pages }) => text(happenedText(await gtm.record.happened({ product, days, ...(pages ? { pages } : {}) }))),
  );

  server.registerTool(
    "record_happened",
    {
      title: "Record something done outside the code",
      description: "Something that was done and that git doesn't show: a price changed in Stripe, a post that went up, an email that went out, a listing. Only what already happened, on the day it happened. Code changes are read from git; don't record those. What it did is worked out later from the numbers.",
      inputSchema: z.object({
        product: z.string(),
        did: z.string().trim().min(3).max(300).describe("What was done, in a plain sentence. No people's names."),
        day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("The day it happened; today when left out."),
        pages: z.array(z.string().startsWith("/")).max(20).optional().describe("The paths it was about, when it was about any."),
        agent: z.string().default("agent"),
      }),
    },
    async ({ product, did, day, pages, agent }) => {
      const by = d.who(agent);
      await gtm.record.did(product, { day: day ?? localDay(), says: did, about: pages ?? [], source: by });
      await gtm.activity.record(product, { who: by, kind: "number", said: `Recorded: ${did}`, run: null });
      return text("Kept. what_happened judges it once there are enough days of numbers after it.");
    },
  );
};
