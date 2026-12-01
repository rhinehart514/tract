// The MCP server agents use. It can find, brief, suggest, critique and log.
// It has no tool to approve or send: only your click in the app does that.

import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import type { Gtm } from "../core/service.ts";
import { LANES, OUTCOMES } from "../core/types.ts";
import { runFind } from "../sources/find.ts";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

export const buildServer = (gtm: Gtm): McpServer => {
  const server = new McpServer({ name: "gtm", version: "0.1.0" }, { capabilities: { tools: {} } });

  server.registerTool(
    "gtm_state",
    { title: "Overview", description: "Products, their truth version and how many cards sit in each lane.", inputSchema: z.object({}) },
    async () => text(gtm.products()),
  );

  server.registerTool(
    "gtm_truth",
    {
      title: "Read the source of truth",
      description: "A product's message, pillars, buyer, disqualifiers, offer, approved claims, voice rules and plays. Read this before writing anything for the product.",
      inputSchema: z.object({ product: z.string() }),
    },
    async ({ product }) => text(gtm.truth(product)),
  );

  server.registerTool(
    "gtm_list_cards",
    {
      title: "List cards",
      description: "Cards for a product, best first. Filter by lane.",
      inputSchema: z.object({ product: z.string(), lane: z.enum(LANES).optional(), limit: z.number().int().min(1).max(100).default(20) }),
    },
    async ({ product, lane, limit }) =>
      text(
        gtm
          .state()
          .cards.filter((c) => c.product === product && (!lane || c.lane === lane))
          .slice(0, limit),
      ),
  );

  server.registerTool(
    "gtm_get_brief",
    {
      title: "Get a card's brief",
      description: "Everything about one card: the signal, the person, every past touch across all products, notes, the draft and the message checks.",
      inputSchema: z.object({ card_id: z.number().int() }),
    },
    async ({ card_id }) => text({ ...gtm.detail(card_id), checks: gtm.checks(card_id) }),
  );

  server.registerTool(
    "gtm_add_signal",
    {
      title: "Add a signal",
      description:
        "Add something worth acting on: a person or company showing a buying signal (kind signal), a directory or list to be on (surface), a question AI answers without naming the product (gap), or a tool worth plugging in (tool). Duplicates by source_url are ignored. Score fit and urgency 0-100 against the product's buyer and disqualifiers.",
      inputSchema: z.object({
        product: z.string(),
        kind: z.enum(["signal", "surface", "gap", "tool"]).default("signal"),
        title: z.string().max(200),
        summary: z.string().max(2000).default(""),
        why_now: z.string().max(500).default(""),
        source_url: z.url().optional(),
        source_name: z.string().default("agent"),
        play: z.string().optional(),
        fit: z.number().min(0).max(100).default(50),
        urgency: z.number().min(0).max(100).default(50),
        person: z.object({ name: z.string(), email: z.email().optional(), org: z.string().optional(), url: z.url().optional() }).optional(),
        agent: z.string().default("agent"),
      }),
    },
    async (a) => {
      const t = gtm.truth(a.product);
      const { card, created } = gtm.addSignal({
        product: a.product,
        kind: a.kind,
        title: a.title,
        summary: a.summary,
        whyNow: a.why_now,
        sourceUrl: a.source_url,
        sourceName: a.source_name,
        play: a.play,
        fit: a.fit,
        urgency: a.urgency,
        person: a.person,
      });
      gtm.logRun(a.product, a.agent, [`truth:${t.version}`, `source:${a.source_name}`], created ? [`card:${card.id}`] : []);
      return text(created ? { added: card } : { duplicate: card });
    },
  );

  server.registerTool(
    "gtm_add_note",
    {
      title: "Suggest or critique",
      description:
        "Attach a suggestion (one line the founder may use), a critique of their draft, or a research note to a card. The founder writes the message; never write the whole email unless they asked for it on the card.",
      inputSchema: z.object({ card_id: z.number().int(), kind: z.enum(["suggestion", "critique", "note"]), body: z.string().max(2000), agent: z.string().default("agent") }),
    },
    async ({ card_id, kind, body, agent }) => {
      const card = gtm.card(card_id);
      const note = gtm.addNote(card_id, "agent", kind, body);
      gtm.logRun(card.product, agent, [`truth:${gtm.truth(card.product).version}`, `card:${card_id}`], [`note:${note.id}`]);
      return text(note);
    },
  );

  server.registerTool(
    "gtm_record_outcome",
    {
      title: "Record an outcome",
      description: "Log what happened after a send: replied, meeting, won, lost or no_reply.",
      inputSchema: z.object({ card_id: z.number().int(), outcome: z.enum(OUTCOMES), note: z.string().max(1000).optional() }),
    },
    async ({ card_id, outcome, note }) => text(gtm.recordOutcome(card_id, outcome, note).card),
  );

  server.registerTool(
    "gtm_propose_rule",
    {
      title: "Propose a rule",
      description: "Propose a voice or targeting rule learned from the founder's edits or rejections. It only takes effect if the founder accepts it in the app.",
      inputSchema: z.object({ product: z.string(), text: z.string().max(300) }),
    },
    async ({ product, text: t }) => text(gtm.proposeRule(product, t, "agent")),
  );

  server.registerTool(
    "gtm_find",
    {
      title: "Run Find",
      description: "Run every source listed in the product's plays and add new cards.",
      inputSchema: z.object({ product: z.string() }),
    },
    async ({ product }) => text(await runFind(gtm, product)),
  );

  return server;
};

export const startMcp = (gtm: Gtm): void => {
  serveStdio(() => buildServer(gtm));
};
