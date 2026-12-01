// The GTM environment's objects. Like Pen's frames, everything people and agents
// touch is one of these. Free of Node imports so the web app shares them.
//
//   Signal   something observed in the world, with evidence
//   Entity   who or what a signal is about: a person, company, surface or query
//   Move     what you do about one or more signals, on some channel
//   Outcome  what happened after a move
//   Truth    the repo's gtm/ files

export const SIGNAL_KINDS = ["person", "inbound", "product", "market", "search", "community", "calendar", "surface", "tool"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

export const SIGNAL_STATUSES = ["open", "answered", "dismissed"] as const;
export type SignalStatus = (typeof SIGNAL_STATUSES)[number];

export const ENTITY_KINDS = ["person", "company", "surface", "query"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const CHANNELS = ["email", "post", "page", "listing", "note"] as const;
export type ChannelId = (typeof CHANNELS)[number];

export const MOVE_STATUSES = ["draft", "approved", "sent", "closed"] as const;
export type MoveStatus = (typeof MOVE_STATUSES)[number];

export const OUTCOMES = ["replied", "meeting", "won", "lost", "no_reply", "live"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const DISMISS_REASONS = ["Not our buyer", "Too small", "Bad timing", "Already a customer", "Noise"] as const;

export interface Claim {
  key: string;
  text: string;
  source: string;
}

export interface LensSource {
  type: string;
  query: string;
}

// A play is a lens: a saved view over signals plus the move it usually calls for.
export interface Play {
  id: string;
  name: string;
  trigger: string;
  cta: string;
  move: ChannelId;
  sources: LensSource[];
  body: string;
}

export interface Truth {
  product: string;
  name: string;
  message: string;
  pillars: string[];
  buyer: string;
  disqualifiers: string[];
  offer: string;
  kill: { minSends: number; minReplyRate: number };
  claims: Claim[];
  voice: { rules: string[]; avoid: string[] };
  plays: Play[];
  version: string;
  dir: string;
}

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

export interface Move {
  id: number;
  product: string;
  channel: ChannelId;
  status: MoveStatus;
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
  truthVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: number;
  moveId: number;
  author: "agent" | "you";
  kind: "suggestion" | "critique" | "note";
  body: string;
  createdAt: string;
}

export interface Rule {
  id: number;
  product: string;
  text: string;
  origin: "click" | "edit" | "agent";
  status: "proposed" | "accepted" | "rejected";
  createdAt: string;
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

export interface Touch {
  id: number;
  entityId: number;
  product: string;
  moveId: number | null;
  channel: ChannelId;
  sentAt: string;
}

export interface SignalDetail {
  signal: Signal;
  entity: Entity | null;
  history: Touch[];
  moves: Move[];
  stale: boolean;
}

export interface MoveDetail {
  move: Move;
  signals: Signal[];
  entity: Entity | null;
  history: Touch[];
  notes: Note[];
  stale: boolean;
}

export interface ProductSummary {
  id: string;
  name: string;
  dir: string;
  truthVersion: string;
  open: number;
  moves: Record<MoveStatus, number>;
}

export interface ChannelInfo {
  id: ChannelId;
  label: string;
  oneToOne: boolean;
  verb: string;
}

export interface SourceInfo {
  type: string;
  label: string;
  produces: SignalKind;
}

export interface State {
  products: ProductSummary[];
  signals: Signal[];
  entities: Entity[];
  moves: Move[];
  rules: Rule[];
  runs: Run[];
  channels: ChannelInfo[];
  sources: SourceInfo[];
}
