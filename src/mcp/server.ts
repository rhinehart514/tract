// The MCP server agents use. Agents observe and prepare: they read the truth, add
// and tag signals, propose moves, suggest and critique, and log outcomes.
// There is no tool to approve or deliver a move: only your click in the app does that.

import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import type { Gtm } from "../core/service.ts";
import { CHANNELS, ENTITY_KINDS, OUTCOMES, SIGNAL_KINDS, SIGNAL_STATUSES } from "../core/types.ts";
import { runFind } from "../sources/find.ts";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

export const buildServer = (gtm: Gtm): McpServer => {
  const server = new McpServer({ name: "gtm", version: "0.2.0" }, { capabilities: { tools: {} } });

  server.registerTool(
    "gtm_state",
    { title: "Overview", description: "Products, their gtm/ version, open signals and moves by status, plus the installed source and channel plug-ins.", inputSchema: z.object({}) },
    async () => {
      const st = gtm.state();
      return text({ products: st.products, sources: st.sources, channels: st.channels });
    },
  );

  server.registerTool(
    "gtm_truth",
    {
      title: "Read the source of truth",
      description: "A product's message, pillars, buyer, disqualifiers, offer, approved claims, voice rules and plays (lenses). Read this before scoring signals or suggesting words.",
      inputSchema: z.object({ product: z.string() }),
    },
    async ({ product }) => text(gtm.truth(product)),
  );

  server.registerTool(
    "gtm_list_signals",
    {
      title: "List signals",
      description: "Signals for a product, strongest first. Filter by status, kind or theme. Use this to find untagged signals to cluster.",
      inputSchema: z.object({
        product: z.string(),
        status: z.enum(SIGNAL_STATUSES).default("open"),
        kind: z.enum(SIGNAL_KINDS).optional(),
        theme: z.string().optional(),
        untagged: z.boolean().default(false),
        limit: z.number().int().min(1).max(200).default(50),
      }),
    },
    async (a) =>
      text(
        gtm
          .state()
          .signals.filter((x) => x.product === a.product && x.status === a.status && (!a.kind || x.kind === a.kind) && (!a.theme || x.themes.includes(a.theme.toLowerCase())) && (!a.untagged || x.themes.length === 0))
          .slice(0, a.limit),
      ),
  );

  server.registerTool(
    "gtm_get_signal",
    { title: "Get a signal", description: "One signal with its entity, every past touch of that entity across all products, and the moves that answered it.", inputSchema: z.object({ signal_id: z.number().int() }) },
    async ({ signal_id }) => text(gtm.signalDetail(signal_id)),
  );

  server.registerTool(
    "gtm_add_signal",
    {
      title: "Add a signal",
      description:
        "Record something observed in the world that matters to a product. kind: person (someone showing a need), inbound, product (usage), market (competitor change), search (a question where AI or search leaves the product out), community, calendar (a dated window), surface (a directory or list to be on), tool. Score strength 0-100 against gtm.md's buyer and disqualifiers. Add themes so related signals cluster. Duplicates by source_url are ignored.",
      inputSchema: z.object({
        product: z.string(),
        kind: z.enum(SIGNAL_KINDS),
        title: z.string().max(200),
        evidence: z.string().max(4000).default(""),
        why_now: z.string().max(500).default(""),
        source_url: z.url().optional(),
        source_name: z.string().default("agent"),
        play: z.string().optional(),
        strength: z.number().min(0).max(100).default(50),
        observed_at: z.string().optional(),
        themes: z.array(z.string().max(40)).max(6).default([]),
        entity: z.object({ kind: z.enum(ENTITY_KINDS).default("person"), name: z.string(), email: z.email().optional(), org: z.string().optional(), url: z.url().optional() }).optional(),
        agent: z.string().default("agent"),
      }),
    },
    async (a) => {
      const t = gtm.truth(a.product);
      const { signal, created } = gtm.addSignal({
        product: a.product,
        kind: a.kind,
        title: a.title,
        evidence: a.evidence,
        whyNow: a.why_now,
        sourceUrl: a.source_url,
        sourceName: a.source_name,
        play: a.play,
        strength: a.strength,
        observedAt: a.observed_at,
        themes: a.themes,
        entity: a.entity,
      });
      gtm.logRun(a.product, a.agent, [`truth:${t.version}`, `source:${a.source_name}`], created ? [`signal:${signal.id}`] : []);
      return text(created ? { added: signal } : { duplicate: signal });
    },
  );

  server.registerTool(
    "gtm_tag_signals",
    {
      title: "Tag signals with themes",
      description: "Group signals by what they have in common (for example 'agent handover risk'). Themes are how the Field clusters signals, and a cluster's shape suggests the move. Use short lowercase phrases.",
      inputSchema: z.object({ signal_ids: z.array(z.number().int()).min(1).max(200), themes: z.array(z.string().max(40)).min(1).max(6), mode: z.enum(["add", "set"]).default("add"), agent: z.string().default("agent") }),
    },
    async ({ signal_ids, themes, mode, agent }) => {
      const out = gtm.tagSignals(signal_ids, themes, mode);
      const product = out[0]?.product;
      if (product) gtm.logRun(product, agent, [`truth:${gtm.truth(product).version}`, `tag:${themes.join(",")}`], signal_ids.map((x) => `signal:${x}`));
      return text(out.map((x) => ({ id: x.id, themes: x.themes })));
    },
  );

  server.registerTool(
    "gtm_propose_move",
    {
      title: "Propose a move",
      description:
        "Start a draft move answering one or more signals of one product on a channel (email, post, page, listing, note). It lands in the founder's Moves as an empty draft with your rationale attached. You never write the message for them; add a suggestion with gtm_add_note if useful.",
      inputSchema: z.object({ signal_ids: z.array(z.number().int()).min(1).max(50), channel: z.enum(CHANNELS), rationale: z.string().max(1000), agent: z.string().default("agent") }),
    },
    async ({ signal_ids, channel, rationale, agent }) => {
      const d = gtm.createMove(signal_ids, channel, "agent");
      gtm.addNote(d.move.id, "agent", "note", rationale);
      gtm.logRun(d.move.product, agent, [`truth:${gtm.truth(d.move.product).version}`, ...signal_ids.map((x) => `signal:${x}`)], [`move:${d.move.id}`]);
      return text(gtm.moveDetail(d.move.id));
    },
  );

  server.registerTool(
    "gtm_get_move",
    { title: "Get a move", description: "A move with its signals, entity, history, notes and the channel's checks.", inputSchema: z.object({ move_id: z.number().int() }) },
    async ({ move_id }) => text({ ...gtm.moveDetail(move_id), checks: gtm.checks(move_id) }),
  );

  server.registerTool(
    "gtm_add_note",
    {
      title: "Suggest or critique",
      description: "Attach a suggestion (one line the founder may use), a critique of their draft, or a research note to a move. The founder writes; you help.",
      inputSchema: z.object({ move_id: z.number().int(), kind: z.enum(["suggestion", "critique", "note"]), body: z.string().max(2000), agent: z.string().default("agent") }),
    },
    async ({ move_id, kind, body, agent }) => {
      const m = gtm.move(move_id);
      const note = gtm.addNote(move_id, "agent", kind, body);
      gtm.logRun(m.product, agent, [`truth:${gtm.truth(m.product).version}`, `move:${move_id}`], [`note:${note.id}`]);
      return text(note);
    },
  );

  server.registerTool(
    "gtm_record_outcome",
    { title: "Record an outcome", description: "Log what happened after a delivered move: replied, meeting, won, lost, no_reply or live.", inputSchema: z.object({ move_id: z.number().int(), outcome: z.enum(OUTCOMES), note: z.string().max(1000).optional() }) },
    async ({ move_id, outcome, note }) => text(gtm.recordOutcome(move_id, outcome, note).move),
  );

  server.registerTool(
    "gtm_propose_rule",
    { title: "Propose a rule", description: "Propose a voice or targeting rule learned from the founder's edits or dismissals. It only takes effect if they accept it.", inputSchema: z.object({ product: z.string(), text: z.string().max(300) }) },
    async ({ product, text: t }) => text(gtm.proposeRule(product, t, "agent")),
  );

  server.registerTool(
    "gtm_find",
    { title: "Run Find", description: "Run every source plug-in listed in the product's plays and add new signals.", inputSchema: z.object({ product: z.string() }) },
    async ({ product }) => text(await runFind(gtm, product)),
  );

  return server;
};

export const startMcp = (gtm: Gtm): void => {
  serveStdio(() => buildServer(gtm));
};
