// Every MCP tool sits on one of Cofork's four primitives (docs/intent.md): read the market, propose a
// change, check it, ask the person. Each tool's title starts with its primitive, its MCP annotations
// come from here, and buildServer refuses a tool that isn't listed, so a new tool has to say which it is.
// The annotations are hints for harnesses (MCP spec, ToolAnnotations): nothing here approves or sends.

export type Primitive = "read" | "propose" | "check" | "ask";

export const PRIMITIVES: Record<Primitive, { title: string; says: string }> = {
  read: { title: "Read", says: "Read the product: main, branches, people's words, copy, results. Changes nothing." },
  propose: { title: "Propose", says: "Propose a change: every write. It lands as a suggestion or a change the person keeps or undoes; nothing goes out." },
  check: { title: "Check", says: "Check it: the go-to-market's checks, like CI. Fix the reds you can." },
  ask: { title: "Ask", says: "Ask the person, and answer what they asked. Only the person approves, confirms, sends, kills or merges." },
};

interface Hints {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

const read: Hints = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
// Additive: a new suggestion, signal, proposal, note or branch. The person keeps or undoes it.
const add: Hints = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
// The same call twice leaves the same state.
const set: Hints = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// Can take away or move what's on the board (undoable by the person, but not additive).
const replace: Hints = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

export const TOOL_PRIMITIVES: Record<string, { primitive: Primitive; hints: Hints }> = {
  // Read the market
  look: { primitive: "read", hints: read },
  get_in_flight: { primitive: "read", hints: read },
  get_branches: { primitive: "read", hints: read },
  get_offer: { primitive: "read", hints: read },
  get_product: { primitive: "read", hints: read },
  get_subjects: { primitive: "read", hints: read },
  get_signals: { primitive: "read", hints: read },
  get_evidence: { primitive: "read", hints: read },
  get_asks: { primitive: "read", hints: read },
  get_shipped: { primitive: "read", hints: read },
  get_channels: { primitive: "read", hints: read },
  get_communities: { primitive: "read", hints: read },
  get_outcomes: { primitive: "read", hints: read },
  get_runs: { primitive: "read", hints: read },
  // Propose a change
  begin_run: { primitive: "propose", hints: add },
  end_run: { primitive: "propose", hints: set },
  start_product: { primitive: "propose", hints: add },
  branch_from_main: { primitive: "propose", hints: add },
  fork_gtm: { primitive: "propose", hints: add },
  add_signal: { primitive: "propose", hints: set },
  suggest_asset: { primitive: "propose", hints: set },
  propose_architecture: { primitive: "propose", hints: replace },
  arrange_board: { primitive: "propose", hints: replace },
  propose_offer_change: { primitive: "propose", hints: add },
  propose_claim_change: { primitive: "propose", hints: add },
  propose_fact_change: { primitive: "propose", hints: add },
  propose_rule: { primitive: "propose", hints: add },
  propose_same_subject: { primitive: "propose", hints: add },
  // Adds what was heard and keeps what was there; only `drop` takes a step out.
  propose_work: { primitive: "propose", hints: { ...add, destructiveHint: true } },
  // Adds to the thinking; only `drop` takes an area out.
  propose_product: { primitive: "propose", hints: { ...add, destructiveHint: true } },
  say: { primitive: "propose", hints: set },
  record_outcome: { primitive: "propose", hints: set },
  record_community_rule: { primitive: "propose", hints: set },
  save_checkpoint: { primitive: "propose", hints: add },
  restore_checkpoint: { primitive: "propose", hints: replace },
  // Check it
  get_checks: { primitive: "check", hints: { ...read, openWorldHint: true } },
  // Ask the person
  resolve_agent_request: { primitive: "ask", hints: set },
};

// A tool's title as the harness shows it ("Read: Get signals"; the annotations don't repeat it), its hints, and its primitive
// in _meta for clients and traces that group by it.
export const onPrimitive = <C extends { title?: string; annotations?: object; _meta?: Record<string, unknown> }>(name: string, config: C): C => {
  const p = TOOL_PRIMITIVES[name];
  if (!p) throw new Error(`MCP tool ${name} sits on no primitive: add it to TOOL_PRIMITIVES in src/mcp/primitives.ts.`);
  const title = `${PRIMITIVES[p.primitive].title}: ${config.title ?? name}`;
  return { ...config, title, annotations: p.hints, _meta: { ...config._meta, "tract/primitive": p.primitive } };
};

// Tools there once were, each with what does its job now, so an agent that remembers one is told
// (src/mcp/server.ts).
export const RETIRED: Record<string, string> = {
  list_products: "Use look with no `at`.",
  get_portfolio: "Use look with no `at`; kind \"waiting\" and kind \"version\" say what waits and how each bet is going.",
  get_architecture: "Use look with kind \"card\".",
  get_assets: "Use look with kind \"copy\"; kind \"waiting\" has suggestions and kind \"check\" what fails.",
  get_coherence_alerts: "Use look with kind \"check\".",
  get_relationships: "Use look with kind \"person\".",
  get_openings: "Use get_asks and look with kind \"fact\".",
  get_activity: "Use look with kind \"change\" (what was done) or \"said\".",
  get_channel: "Use get_channels with a query.",
  get_traces: "Run `cofork traces` in a terminal.",
  get_desire_paths: "Run `cofork paths` in a terminal.",
  list_checkpoints: "restore_checkpoint lists the names when it can't find one.",
  open_board: "Nothing opens a board any more: tell the person to run `cofork open`.",
  link_evidence: "Use add_signal with `card`.",
  record_reading: "Use say: saw, with numbers.",
  write_brief: "Use say: think, about the address it's about.",
  comment_on_board: "Use say: think, about the address it's about.",
  draw_line: "Use say: think; for what should follow something, want draw (a flow).",
  group_notes: "Use say: think, or get_product and propose_product for an idea.",
  show_working: "Nothing to do: your runs and wakes already show what you're on.",
  propose_code_change: "Use say: want the act code, or build-ask for what people asked for.",
};
