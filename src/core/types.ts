// The published language of gtm's four contexts. Pure types, no Node imports,
// so the server, the MCP and the web app all speak exactly the same shapes.
// See GLOSSARY.md for what each term means.

// ---------------------------------------------------------------- Product Truth

export const CLAIM_STATUSES = ["verified", "stale", "removed", "unverified"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export type Anchor =
  | { kind: "file"; raw: string; path: string }
  | { kind: "lines"; raw: string; path: string; from: number; to: number }
  | { kind: "phrase"; raw: string; path: string; phrase: string }
  | { kind: "url"; raw: string; url: string };

export interface Claim {
  id: string;
  text: string;
  anchor: Anchor | null;
  status: ClaimStatus;
  // What the anchor said when a person last confirmed it, and what it says now.
  confirmedExcerpt: string | null;
  currentExcerpt: string | null;
}

export interface Audience {
  id: string;
  who: string;
}

export const RULE_KINDS = ["avoid", "max_words", "max_items", "note"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
export type RuleScope = "global" | `audience:${string}` | `channel:${string}`;

export interface StrategyRule {
  id: string;
  scope: RuleScope;
  kind: RuleKind;
  value: string;
  source: "human" | "signal";
  version: number;
}

export interface Safety {
  emailPerDay: number;
  cooldownDays: number;
  hours: [number, number];
}

export const CHANNELS = ["email", "post", "page", "listing", "hero", "note"] as const;
export type ChannelId = (typeof CHANNELS)[number];

export interface Play {
  id: string;
  name: string;
  trigger: string;
  cta: string;
  move: ChannelId;
  sources: { type: string; query: string }[];
  body: string;
}

// The aggregate root of Product Truth: what you sell and who it's for.
export interface Offer {
  product: string;
  name: string;
  primaryPromise: string;
  pillars: string[];
  audiences: Audience[];
  offer: string;
  disqualifiers: string[];
  claims: Claim[];
  pricingTiers: Claim[];
  rules: StrategyRule[];
  plays: Play[];
  safety: Safety;
  market: string[];
  kill: { minSends: number; minReplyRate: number };
  version: string;
  dir: string;
}

export interface Proposal {
  id: number;
  product: string;
  kind: "rule" | "offer";
  payload: Record<string, unknown>;
  rationale: string;
  proposedBy: string;
  status: "open" | "accepted" | "rejected";
  createdAt: string;
}

// ------------------------------------------------------------------ Live Signal

export const SIGNAL_KINDS = ["person", "inbound", "product", "market", "search", "community", "calendar", "surface", "tool"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];
export type SignalStatus = "open" | "answered" | "dismissed";

export const ENTITY_KINDS = ["person", "company", "surface", "query"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

// Plain reasons a person gives when a find isn't worth acting on.
export const DISMISS_REASONS = ["Not our buyer", "Too small", "Bad timing", "Already a customer", "Noise"] as const;

export interface Entity {
  id: number;
  kind: EntityKind;
  name: string;
  email: string | null;
  org: string | null;
  url: string | null;
  ownerProduct: string;
}

export interface Signal {
  id: number;
  product: string;
  kind: SignalKind;
  title: string;
  evidence: string;
  whyNow: string;
  sourceName: string;
  sourceUrl: string | null;
  play: string | null;
  strength: number;
  observedAt: string;
  themes: string[];
  entityId: number | null;
  status: SignalStatus;
  truthVersion: string;
  createdAt: string;
}

export const OBJECTIONS = ["price", "trust", "missing_feature", "unclear", "timing", "other"] as const;
export type Objection = (typeof OBJECTIONS)[number];

export interface BuyerSignal {
  id: number;
  product: string;
  entityId: number | null;
  frameId: number | null;
  source: "email_reply" | "sales_call" | "churn_reason" | "manual";
  quote: string;
  category: Objection;
  offerVersion: string;
  at: string;
}

export interface SnapshotChange {
  field: "title" | "headline" | "description" | "prices" | "claims";
  before: string;
  after: string;
}

export interface MarketSnapshot {
  id: number;
  product: string;
  url: string;
  capturedAt: string;
  title: string;
  headline: string;
  description: string;
  prices: string[];
  claims: string[];
  diff: SnapshotChange[];
}

export const RESULT_KINDS = ["visit", "reply", "call", "signup", "paid"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];

export interface Result {
  id: number;
  ref: string;
  frameId: number | null;
  product: string;
  kind: ResultKind;
  value: number;
  source: string;
  at: string;
}

// How one frame performs: bound to the frame and the offer version it was made under.
export interface FunnelStep {
  frameId: number;
  product: string;
  offerVersion: string;
  visits: number;
  replies: number;
  calls: number;
  conversions: number;
  revenue: number;
  dropOffRate: number | null;
}

// --------------------------------------------------------------- Strategy Canvas

export const FRAME_STATUSES = ["draft", "staged", "live", "archived"] as const;
export type FrameStatus = (typeof FRAME_STATUSES)[number];

export const OUTCOMES = ["replied", "meeting", "won", "lost", "no_reply", "live"] as const;
export type Outcome = (typeof OUTCOMES)[number];

// A unit of channel content answering one or more signals, from draft to live.
export interface Frame {
  id: number;
  ref: string;
  product: string;
  channel: ChannelId;
  audience: string;
  status: FrameStatus;
  title: string;
  to: string;
  subject: string;
  body: string;
  signalIds: number[];
  entityId: number | null;
  approvedHash: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  outcome: Outcome | null;
  overrideReason: string | null;
  truthVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface Check {
  id: string;
  label: string;
  value: string;
  ok: boolean;
  hint: string;
  // A hard check blocks staging unless a person overrides it with a reason.
  hard: boolean;
}

export interface ClaimUse {
  claimId: string;
  status: ClaimStatus;
  how: "cited" | "matched";
}

export interface Note {
  id: number;
  frameId: number;
  author: "agent" | "you";
  kind: "suggestion" | "critique" | "note";
  body: string;
  createdAt: string;
}

export const ALERT_KINDS = ["claim_changed", "promise_vs_product", "cross_channel_drift", "category_overlap", "objection_spike", "conversion_drop", "competitor_shift"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface CoherenceAlert {
  id: number;
  product: string;
  kind: AlertKind;
  severity: "info" | "warn" | "block";
  message: string;
  refs: string[];
  at: string;
  resolvedAt: string | null;
}

// --------------------------------------------------------- Execution & Safety

export const ACCOUNT_STATUSES = ["cold", "active_sequence", "replied", "customer", "do_not_contact"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface Account {
  entityId: number;
  domain: string | null;
  status: AccountStatus;
  lastTouchedAt: string | null;
  cooldownUntil: string | null;
  lockedByFrame: number | null;
  repliedProduct: string | null;
}

export type Clearance = { ok: true } | { ok: false; code: "excluded" | "customer" | "in_conversation" | "cooldown" | "locked" | "outside_hours" | "daily_cap"; reason: string };

export interface Touch {
  id: number;
  entityId: number;
  product: string;
  frameId: number | null;
  channel: ChannelId;
  sentAt: string;
}

export interface Exclusion {
  id: number;
  pattern: string;
  reason: string;
  createdAt: string;
}

export interface TimelineItem {
  at: string;
  kind: "signal" | "frame" | "touch" | "result" | "buyer_signal";
  product: string;
  text: string;
}

export const BATCH_STATES = ["dry_run", "pending_human", "approved", "executed", "aborted"] as const;
export type BatchState = (typeof BATCH_STATES)[number];

export interface BatchItem {
  frameId: number;
  state: "pending" | "sent" | "blocked" | "aborted";
  reason: string | null;
}

export interface ActionBatch {
  id: number;
  product: string;
  channel: ChannelId;
  state: BatchState;
  risk: "low" | "medium" | "high";
  createdBy: string;
  createdAt: string;
  approvedAt: string | null;
  executedAt: string | null;
  abortedReason: string | null;
  items: BatchItem[];
}


// ------------------------------------------------------- Distribution architecture
// How the product reaches people, as a graph committed in gtm/architecture.yaml.
// Production is what exists; branches are possible futures.

export const NODE_KINDS = ["audience", "intent", "surface", "value", "conversion", "loop", "partner", "competitor"] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

export const SURFACE_TYPES = ["owned", "programmatic", "external", "machine", "embedded", "generated", "human", "emergent"] as const;
export type SurfaceType = (typeof SURFACE_TYPES)[number];

export const NODE_STATUSES = ["live", "building", "idea"] as const;
export type NodeStatus = (typeof NODE_STATUSES)[number];

export interface ArchNode {
  id: string;
  kind: NodeKind;
  label: string;
  status: NodeStatus;
  surface?: SurfaceType;
  url?: string;
  audience?: string;
  // What someone should believe after meeting it.
  perception?: string;
  // Agents and machines can find and use it (MCP, API, structured data).
  agentReadable?: boolean;
  notes?: string;
  at?: [number, number];
}

export interface ArchEdge {
  from: string;
  to: string;
  label?: string;
}

export interface Architecture {
  nodes: ArchNode[];
  edges: ArchEdge[];
}

export interface Branch {
  name: string;
  description: string;
  createdBy: string;
  architecture: Architecture;
  // What production held when the branch was made, so later additions to
  // production never read as the branch removing them.
  since?: BranchBase;
}

export interface BranchBase {
  nodes: string[];
  edges: string[];
}

export interface ArchDiff {
  added: ArchNode[];
  removed: ArchNode[];
  changed: { before: ArchNode; after: ArchNode; fields: string[] }[];
  edgesAdded: ArchEdge[];
  edgesRemoved: ArchEdge[];
}

export interface ArchMetrics {
  surfaces: number;
  liveSurfaces: number;
  agentReadable: number;
  loops: number;
  audiencesReached: number;
  audiences: number;
  withEvidence: number;
  orphans: number;
  ideas: number;
}

export interface SurfacePreview {
  url: string;
  title: string;
  description: string;
  image: string | null;
  fetchedAt: string;
}

export interface AgentRequest {
  id: number;
  product: string;
  branch: string;
  selection: string[];
  instruction: string;
  // open: waiting for any agent. running: an agent gtm started is on it.
  status: "open" | "running" | "done" | "failed";
  // What the agent is doing right now, in plain words, while it runs.
  progress: string;
  // Every step it took, in order.
  steps: string[];
  // Who answered: the agent that resolved it, or the one gtm started.
  agent: string;
  response: string;
  createdAt: string;
}

export interface Workspace {
  product: string;
  branch: string;
  architecture: Architecture;
  branches: Omit<Branch, "architecture">[];
  evidence: Record<string, number[]>;
  previews: SurfacePreview[];
  requests: AgentRequest[];
  // The latest numbers per node, one per label, from connected tools.
  readings: Record<string, Reading[]>;
  // The local agent gtm can start for a request, or null when only MCP agents answer.
  runner: string | null;
}

// A number from a connected tool that measures one node: visits to a page last week.
export interface Reading {
  nodeId: string;
  label: string;
  value: number;
  period: string;
  source: string;
  at: string;
  // The value this label had the time before over the same period, to show which way it moved.
  before: number | null;
}

export const CONNECTOR_STATUSES = ["connected", "needs-auth", "failed"] as const;

// A tool connected to Claude Code (Vercel, Gmail, Stripe…) that agents may read for a product.
export interface Connector {
  name: string;
  label: string;
  status: (typeof CONNECTOR_STATUSES)[number];
  // How many of its tools only read. Zero means it can't be limited to reading.
  reads: number;
  tools: number;
  on: boolean;
}

export interface EvidenceLink {
  product: string;
  nodeId: string;
  signalId: number;
}

// --------------------------------------------------------------- Domain events

export type DomainEvent =
  | { type: "CodeClaimChanged"; product: string; claimId: string; status: ClaimStatus }
  | { type: "HumanRuleUpdated"; product: string; ruleId: string; version: number }
  | { type: "ProspectReplied"; product: string; entityId: number; frameId: number | null; quote: string | null }
  | { type: "ObjectionSpiked"; product: string; category: Objection; count: number }
  | { type: "ConversionDropped"; product: string; frameId: number; before: number; after: number; diagnosis: "copy" | "offer" }
  | { type: "CompetitorShifted"; product: string; url: string; snapshotId: number; changes: number }
  | { type: "FrameLive"; product: string; frameId: number; entityId: number | null; channel: ChannelId }
  | { type: "BatchAborted"; product: string; batchId: number; reason: string }
  | { type: "SignalsDismissed"; product: string; reason: string; count: number }
  | { type: "ArchitectureMerged"; product: string; branch: string; by: string };

// ----------------------------------------------------------------- Read models

export interface FrameDetail {
  frame: Frame;
  signals: Signal[];
  entity: Entity | null;
  account: Account | null;
  timeline: TimelineItem[];
  notes: Note[];
  checks: Check[];
  claims: ClaimUse[];
  clearance: Clearance;
  funnel: FunnelStep;
  stale: boolean;
}

export interface SignalDetail {
  signal: Signal;
  entity: Entity | null;
  account: Account | null;
  timeline: TimelineItem[];
  frames: Frame[];
  stale: boolean;
}

export interface ProductSummary {
  id: string;
  name: string;
  dir: string;
  truthVersion: string;
  open: number;
  claims: Record<ClaimStatus, number>;
}

export interface ChannelInfo {
  id: ChannelId;
  label: string;
  verb: string;
  oneToOne: boolean;
}

export interface SourceInfo {
  type: string;
  label: string;
  produces: SignalKind;
}

export interface TerritoryResult {
  territory: string;
  sent: number;
  replies: number;
  calls: number;
  signups: number;
  revenue: number;
}

export interface State {
  products: ProductSummary[];
  signals: Signal[];
  entities: Entity[];
  accounts: Account[];
  frames: Frame[];
  batches: ActionBatch[];
  alerts: CoherenceAlert[];
  proposals: Proposal[];
  snapshots: MarketSnapshot[];
  results: TerritoryResult[];
  runs: Run[];
  channels: ChannelInfo[];
  sources: SourceInfo[];
}

export interface Run {
  id: number;
  product: string;
  agent: string;
  inputs: string[];
  outputs: string[];
  truthVersion: string;
  createdAt: string;
}
