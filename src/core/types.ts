// Shared shapes for the core, the HTTP API, the MCP server and the web app.
// Kept free of Node imports so the web app can import it too.

export const LANES = ["found", "writing", "approved", "sent", "replied", "closed"] as const;
export type Lane = (typeof LANES)[number];

export const CARD_KINDS = ["signal", "surface", "gap", "tool", "reply"] as const;
export type CardKind = (typeof CARD_KINDS)[number];

export const NOT_A_FIT_REASONS = ["Too small", "Wrong buyer", "Bad timing", "Already a customer"] as const;

export const OUTCOMES = ["replied", "meeting", "won", "lost", "no_reply"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface Claim {
  key: string;
  text: string;
  source: string;
}

export interface PlaySource {
  type: "hn" | "github" | "mcp_registry";
  query: string;
}

export interface Play {
  id: string;
  name: string;
  trigger: string;
  cta: string;
  sources: PlaySource[];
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

export interface Person {
  id: number;
  name: string;
  email: string | null;
  org: string | null;
  url: string | null;
  ownerProduct: string;
}

export interface Card {
  id: number;
  product: string;
  kind: CardKind;
  lane: Lane;
  title: string;
  summary: string;
  whyNow: string;
  sourceUrl: string | null;
  sourceName: string;
  play: string | null;
  fit: number;
  urgency: number;
  personId: number | null;
  truthVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface Draft {
  cardId: number;
  to: string;
  subject: string;
  body: string;
  approvedHash: string | null;
  approvedAt: string | null;
  sentAt: string | null;
}

export interface Note {
  id: number;
  cardId: number;
  author: "agent" | "you";
  kind: "suggestion" | "critique" | "note" | "outcome";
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
  personId: number;
  product: string;
  cardId: number | null;
  sentAt: string;
}

export interface CardDetail {
  card: Card;
  person: Person | null;
  draft: Draft | null;
  notes: Note[];
  history: Touch[];
  stale: boolean;
}

export interface ProductSummary {
  id: string;
  name: string;
  dir: string;
  truthVersion: string;
  counts: Record<Lane, number>;
}

export interface State {
  products: ProductSummary[];
  cards: Card[];
  rules: Rule[];
  runs: Run[];
}
