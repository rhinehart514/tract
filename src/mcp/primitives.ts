// Every MCP tool sits on one of Tract's four primitives (docs/intent.md): read the market, propose a
// change, check it, ask the person. Each tool's title starts with its primitive, its MCP annotations
// come from here, and buildServer refuses a tool that isn't listed, so a new tool has to say which it is.
// The annotations are hints for harnesses (MCP spec, ToolAnnotations): nothing here approves or sends.

export type Primitive = "read" | "propose" | "check" | "ask";

export const PRIMITIVES: Record<Primitive, { title: string; says: string }> = {
  read: { title: "Read", says: "Read the market: main, branches, the board, people's words, copy, results. Changes nothing." },
  propose: { title: "Propose", says: "Propose a change: every write. It lands as a suggestion or a change the person keeps or undoes; nothing goes out." },
  check: { title: "Check", says: "Check it: the go-to-market's checks, like CI. Fix the reds you can." },
  ask: { title: "Ask", says: "Ask the person: a link to the board, a comment or advice on a card, what you're doing. Only the person approves, confirms, sends, kills or merges." },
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
  list_products: { primitive: "read", hints: read },
  get_portfolio: { primitive: "read", hints: read },
  get_in_flight: { primitive: "read", hints: read },
  get_branches: { primitive: "read", hints: read },
  get_offer: { primitive: "read", hints: read },
  get_search_research: { primitive: "read", hints: read },
  get_product: { primitive: "read", hints: read },
  get_subjects: { primitive: "read", hints: read },
  get_architecture: { primitive: "read", hints: read },
  get_signals: { primitive: "read", hints: read },
  get_evidence: { primitive: "read", hints: read },
  get_relationships: { primitive: "read", hints: read },
  get_asks: { primitive: "read", hints: read },
  get_assets: { primitive: "read", hints: read },
  get_shipped: { primitive: "read", hints: read },
  get_channels: { primitive: "read", hints: read },
  get_channel: { primitive: "read", hints: read },
  get_communities: { primitive: "read", hints: read },
  get_outcomes: { primitive: "read", hints: read },
  get_openings: { primitive: "read", hints: read },
  get_activity: { primitive: "read", hints: read },
  get_runs: { primitive: "read", hints: read },
  get_traces: { primitive: "read", hints: read },
  get_desire_paths: { primitive: "read", hints: read },
  list_checkpoints: { primitive: "read", hints: read },
  // Propose a change
  begin_run: { primitive: "propose", hints: add },
  end_run: { primitive: "propose", hints: set },
  start_product: { primitive: "propose", hints: add },
  branch_from_main: { primitive: "propose", hints: add },
  fork_gtm: { primitive: "propose", hints: add },
  add_signal: { primitive: "propose", hints: set },
  link_evidence: { primitive: "propose", hints: set },
  suggest_asset: { primitive: "propose", hints: set },
  propose_architecture: { primitive: "propose", hints: replace },
  arrange_board: { primitive: "propose", hints: replace },
  draw_line: { primitive: "propose", hints: add },
  group_notes: { primitive: "propose", hints: add },
  propose_offer_change: { primitive: "propose", hints: add },
  propose_claim_change: { primitive: "propose", hints: add },
  propose_fact_change: { primitive: "propose", hints: add },
  propose_rule: { primitive: "propose", hints: add },
  propose_same_subject: { primitive: "propose", hints: add },
  // Adds what was heard and keeps what was there; only `drop` takes a step out.
  propose_work: { primitive: "propose", hints: { ...add, destructiveHint: true } },
  // Adds to the thinking; only `drop` takes an area out.
  propose_product: { primitive: "propose", hints: { ...add, destructiveHint: true } },
  propose_code_change: { primitive: "propose", hints: add },
  record_search_observation: { primitive: "propose", hints: set },
  propose_search_change: { primitive: "propose", hints: set },
  record_outcome: { primitive: "propose", hints: set },
  record_reading: { primitive: "propose", hints: add },
  record_community_rule: { primitive: "propose", hints: set },
  save_checkpoint: { primitive: "propose", hints: add },
  restore_checkpoint: { primitive: "propose", hints: replace },
  // Check it
  get_checks: { primitive: "check", hints: { ...read, openWorldHint: true } },
  get_coherence_alerts: { primitive: "check", hints: read },
  // Ask the person
  open_board: { primitive: "ask", hints: set },
  comment_on_board: { primitive: "ask", hints: add },
  write_brief: { primitive: "ask", hints: set },
  show_working: { primitive: "ask", hints: set },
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
