// The agent interface. Agents read the offer, signals, alerts and frames; they
// draft frames, propose changes and stage action batches. They can never approve
// a batch, override a cooldown, commit a rule, confirm a claim or send anything.
// Those exist only behind a person's click in the app (docs/adr/0001).

import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { ArchitectureSchema } from "../truth/architecture.ts";
import { CHANNELS, ENTITY_KINDS, OBJECTIONS, RESULT_KINDS, RULE_KINDS, SIGNAL_KINDS } from "../core/types.ts";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
const scope = z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/, "global, audience:<id> or channel:<id>");

export const buildServer = (gtm: Gtm): McpServer => {
  const server = new McpServer({ name: "gtm", version: "0.3.0" }, { capabilities: { tools: {} } });
  const run = (product: string, agent: string, inputs: string[], outputs: string[]) => gtm.logRun(product, agent, inputs, outputs);

  // ------------------------------------------------------------------ read

  server.registerTool(
    "get_offer",
    {
      title: "Get the offer",
      description:
        "Product Truth for one product: the one primary promise, audiences, offer, claims with status (verified, stale, removed, unverified) and their code anchors, pricing tiers, strategy rules, plays and safety caps. Cite claims as {claim.id} in any text you draft; only verified claims can ship.",
      inputSchema: z.object({ product: z.string() }),
    },
    async ({ product }) => text(gtm.truth.offer(product)),
  );

  server.registerTool(
    "get_signals",
    {
      title: "Get signals",
      description: "Live Signal for a product: open signals (strongest first), recent buyer objections, latest market snapshots and results by territory.",
      inputSchema: z.object({ product: z.string(), kind: z.enum(SIGNAL_KINDS).optional(), limit: z.number().int().min(1).max(200).default(50) }),
    },
    async ({ product, kind, limit }) =>
      text({
        signals: gtm.signal.signals({ product, status: "open" }).filter((s) => !kind || s.kind === kind).slice(0, limit),
        objections: gtm.signal.buyerSignals(product).slice(0, 30),
        market: gtm.signal.snapshots(product),
        results: gtm.signal.territoryResults(product),
      }),
  );

  server.registerTool(
    "get_coherence_alerts",
    { title: "Get coherence alerts", description: "Open alerts: promise vs product, cross-channel drift, category overlap, claim changes, objection spikes, conversion drops, competitor shifts.", inputSchema: z.object({ product: z.string() }) },
    async ({ product }) => text(gtm.canvas.checkCoherence(product)),
  );

  server.registerTool(
    "get_canvas_frame",
    { title: "Get a frame", description: "One frame with its signals, checks (hard and soft), claims used, account clearance, timeline and funnel.", inputSchema: z.object({ frame_id: z.number().int() }) },
    async ({ frame_id }) => text(gtm.frameDetail(frame_id)),
  );

  server.registerTool(
    "list_frames",
    { title: "List frames", description: "Frames for a product, newest first, optionally by status.", inputSchema: z.object({ product: z.string(), status: z.enum(["draft", "staged", "live", "archived"]).optional() }) },
    async ({ product, status }) => text(gtm.canvas.frames({ product, status })),
  );

  server.registerTool(
    "get_account",
    { title: "Check an account", description: "The ledger record for an entity: status, cooldown, lock, whether a product may contact them now, and every touch across products.", inputSchema: z.object({ entity_id: z.number().int(), product: z.string() }) },
    async ({ entity_id, product }) => text({ account: gtm.execution.ledger.account(entity_id), clearance: gtm.execution.ledger.clearance(entity_id, product, "email"), timeline: gtm.timeline(entity_id) }),
  );

  // ----------------------------------------------------------- write (safe)

  server.registerTool(
    "add_signal",
    {
      title: "Add a signal",
      description:
        "Record something observed that matters to a product. Score strength 0-100 against the offer's audiences and disqualifiers. Kinds: person, inbound, product, market, search, community, calendar, surface, tool. Duplicates by source_url are ignored.",
      inputSchema: z.object({
        product: z.string(),
        kind: z.enum(SIGNAL_KINDS),
        title: z.string().max(200),
        evidence: z.string().max(4000).default(""),
        why_now: z.string().max(500).default(""),
        source_url: z.url().optional(),
        source_name: z.string().default("agent"),
        strength: z.number().min(0).max(100).default(50),
        themes: z.array(z.string().max(40)).max(6).default([]),
        entity: z.object({ kind: z.enum(ENTITY_KINDS).default("person"), name: z.string(), email: z.email().optional(), org: z.string().optional(), url: z.url().optional() }).optional(),
        agent: z.string().default("agent"),
      }),
    },
    async (a) => {
      const r = gtm.signal.addSignal({ product: a.product, kind: a.kind, title: a.title, evidence: a.evidence, whyNow: a.why_now, sourceUrl: a.source_url, sourceName: a.source_name, strength: a.strength, themes: a.themes, entity: a.entity });
      run(a.product, a.agent, [`source:${a.source_name}`], r.created ? [`signal:${r.signal.id}`] : []);
      return text(r.created ? { added: r.signal } : { duplicate: r.signal });
    },
  );

  server.registerTool(
    "draft_frame",
    {
      title: "Draft a frame",
      description:
        "Draft channel content answering signals of one product: email, post, page, listing, hero or note. One-to-one emails lock the account; if it's in cooldown, replied, a customer or excluded, this fails with the reason. Cite claims as {claim.id}. The frame waits as a draft until staged and approved by a person.",
      inputSchema: z.object({
        signal_ids: z.array(z.number().int()).min(1).max(50),
        channel: z.enum(CHANNELS),
        audience: z.string().default("default"),
        to: z.string().default(""),
        subject: z.string().default(""),
        title: z.string().default(""),
        body: z.string().default(""),
        rationale: z.string().max(1000),
        agent: z.string().default("agent"),
      }),
    },
    async (a) => {
      const f = gtm.canvas.draft(a.signal_ids, a.channel, "agent", a.audience);
      if (a.to || a.subject || a.title || a.body) gtm.canvas.edit(f.id, { to: a.to || f.to, subject: a.subject, title: a.title || f.title, body: a.body });
      gtm.canvas.addNote(f.id, "agent", "note", a.rationale);
      run(f.product, a.agent, a.signal_ids.map((s) => `signal:${s}`), [`frame:${f.id}`]);
      return text(gtm.frameDetail(f.id));
    },
  );

  server.registerTool(
    "add_note",
    { title: "Suggest or critique", description: "Attach a suggestion, critique or note to a frame.", inputSchema: z.object({ frame_id: z.number().int(), kind: z.enum(["suggestion", "critique", "note"]), body: z.string().max(2000) }) },
    async ({ frame_id, kind, body }) => text(gtm.canvas.addNote(frame_id, "agent", kind, body)),
  );

  server.registerTool(
    "stage_action_batch",
    {
      title: "Stage an action batch",
      description:
        "Dry-run a batch of frames (one product, one channel): every frame is checked against claims, channel limits and the account ledger. Blocked items say why. The batch then waits for a person to approve the rules and spot-check samples. Nothing is sent by this tool.",
      inputSchema: z.object({ frame_ids: z.array(z.number().int()).min(1).max(500), submit: z.boolean().default(true), agent: z.string().default("agent") }),
    },
    async ({ frame_ids, submit, agent }) => {
      const b = gtm.execution.stageBatch(frame_ids, agent, { submit });
      run(b.product, agent, frame_ids.map((f) => `frame:${f}`), [`batch:${b.id}`]);
      return text(b);
    },
  );

  server.registerTool(
    "get_architecture",
    {
      title: "Get the distribution architecture",
      description:
        "How the product reaches people, as a graph: audiences, intents, surfaces (owned, programmatic, external, machine, embedded, generated, human, emergent), value, conversions, loops, partners and competitors, with edges between them. Production is what exists; branches are possible futures. Also returns branch names, evidence (signal ids per node) and live/idea scores.",
      inputSchema: z.object({ product: z.string(), branch: z.string().default("production") }),
    },
    async ({ product, branch }) => {
      const w = gtm.workspace(product, branch);
      return text({ ...w, scores: gtm.truth.compare(product, branch, branch).metrics[0] });
    },
  );

  server.registerTool(
    "propose_architecture",
    {
      title: "Propose an architecture branch",
      description:
        "Write a possible future as a branch (gtm/branches/<name>.yaml). Start from get_architecture and change it: add surfaces, loops, partners; mark ideas. Node ids are lowercase-with-dashes; every surface needs a surface type; edges must join existing nodes. You can't write production: a person compares and merges.",
      inputSchema: z.object({ product: z.string(), branch: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/), description: z.string().max(300), architecture: ArchitectureSchema, agent: z.string().default("agent"), request_id: z.number().int().optional() }),
    },
    async ({ product, branch, description, architecture, agent, request_id }) => {
      gtm.truth.saveBranch(product, { name: branch, description, createdBy: agent, architecture });
      if (request_id) gtm.requests.resolve(request_id, `Proposed on branch ${branch}: ${description}`, agent);
      run(product, agent, [`branch:${branch}`], [`gtm/branches/${branch}.yaml`]);
      return text(gtm.truth.compare(product, "production", branch));
    },
  );

  server.registerTool(
    "link_evidence",
    { title: "Link evidence to a node", description: "Attach a signal (by id) as evidence that a node in the architecture matters: a quote, a search, a competitor move.", inputSchema: z.object({ product: z.string(), node_id: z.string(), signal_id: z.number().int() }) },
    async ({ product, node_id, signal_id }) => {
      gtm.signal.signal(signal_id);
      gtm.truth.linkEvidence(product, node_id, signal_id);
      return text({ ok: true });
    },
  );

  server.registerTool(
    "record_reading",
    {
      title: "Record a number on the map",
      description:
        "Store a number from a connected tool (Vercel, PostHog, Stripe, Search Console…) that measures one node in production: visits to a page, signups from a listing, revenue from a loop. The map shows the latest per label next to the one before. Never invent numbers.",
      inputSchema: z.object({
        product: z.string(),
        node_id: z.string(),
        label: z.string().min(1).max(40),
        value: z.number().finite(),
        period: z.string().max(40).default(""),
        source: z.string().min(1).max(60),
        agent: z.string().default("agent"),
      }),
    },
    async ({ product, node_id, label, value, period, source, agent }) => {
      if (!gtm.truth.architecture(product, "production").nodes.some((n) => n.id === node_id)) throw new Error(`No node "${node_id}" in production. Use an id from get_architecture.`);
      const r = gtm.readings.record({ product, nodeId: node_id, label, value, period, source });
      run(product, agent, [`source:${source}`], [`reading:${node_id}:${label}`]);
      return text(r);
    },
  );

  server.registerTool(
    "get_agent_requests",
    { title: "Get open requests", description: "What the person asked agents to do from the app's agent bar: an instruction, the branch, and the selected node ids. Answer with propose_architecture (pass request_id) or resolve_agent_request.", inputSchema: z.object({ product: z.string().optional() }) },
    async ({ product }) => text(gtm.requests.list(product, "open")),
  );

  server.registerTool(
    "resolve_agent_request",
    { title: "Answer a request", description: "Mark a request answered with a short reply the person will see.", inputSchema: z.object({ request_id: z.number().int(), response: z.string().min(1).max(2000) }) },
    async ({ request_id, response }) => text(gtm.requests.resolve(request_id, response)),
  );

  server.registerTool(
    "propose_offer_change",
    {
      title: "Propose an offer change",
      description: "Propose a new primary promise, buyer or offer line, with the evidence behind it. A person accepts or rejects it; accepting rewrites gtm.md.",
      inputSchema: z.object({ product: z.string(), message: z.string().optional(), buyer: z.string().optional(), offer: z.string().optional(), rationale: z.string().max(2000), agent: z.string().default("agent") }),
    },
    async ({ product, message, buyer, offer, rationale, agent }) => text(gtm.truth.propose(product, "offer", Object.fromEntries(Object.entries({ message, buyer, offer }).filter(([, v]) => v)), rationale, agent)),
  );

  server.registerTool(
    "propose_rule",
    {
      title: "Propose a strategy rule",
      description: "Propose a rule (avoid a phrase, a word or item budget, or a note for agents) for a scope. Only a person can commit it to gtm/rules.yaml.",
      inputSchema: z.object({ product: z.string(), scope, kind: z.enum(RULE_KINDS), value: z.string().max(300), rationale: z.string().max(1000), agent: z.string().default("agent") }),
    },
    async ({ product, scope: sc, kind, value, rationale, agent }) => text(gtm.truth.propose(product, "rule", { scope: sc, kind, value }, rationale, agent)),
  );

  server.registerTool(
    "record_result",
    {
      title: "Record a result",
      description: "Report a result for a frame by its ref (the ?ref= code in its links): visit, reply, call, signup or paid (value in dollars). Use this with PostHog, Stripe or Gmail tools you already have. A reply stops every queued message to that account.",
      inputSchema: z.object({ ref: z.string(), kind: z.enum(RESULT_KINDS), value: z.number().default(0), at: z.string().optional(), quote: z.string().max(2000).optional(), source: z.string().default("agent") }),
    },
    async (a) => text(gtm.signal.recordResult({ ref: a.ref, kind: a.kind, value: a.value, at: a.at, quote: a.quote, source: a.source })),
  );

  server.registerTool(
    "record_buyer_signal",
    {
      title: "Record a buyer signal",
      description: "Log what a buyer said (objection, question, churn reason) verbatim, with a category. Three of the same category in two weeks raises an alert.",
      inputSchema: z.object({ product: z.string(), quote: z.string().max(2000), category: z.enum(OBJECTIONS), source: z.enum(["email_reply", "sales_call", "churn_reason", "manual"]), entity_id: z.number().int().optional(), frame_id: z.number().int().optional() }),
    },
    async (a) => text(gtm.signal.recordBuyerSignal({ product: a.product, quote: a.quote, category: a.category, source: a.source, entityId: a.entity_id ?? null, frameId: a.frame_id ?? null })),
  );

  server.registerTool(
    "capture_market_snapshot",
    { title: "Capture a market snapshot", description: "Fetch a competitor page and append an immutable snapshot (title, headline, description, prices, claims) with a diff from the last one.", inputSchema: z.object({ product: z.string(), url: z.url() }) },
    async ({ product, url }) => text(await gtm.signal.captureMarket(product, url)),
  );

  server.registerTool(
    "find",
    { title: "Run Find", description: "Run every source in the product's plays and add new signals.", inputSchema: z.object({ product: z.string() }) },
    async ({ product }) => text(await gtm.signal.find(product)),
  );

  return server;
};

export const startMcp = (gtm: Gtm): void => {
  serveStdio(() => buildServer(gtm));
};
