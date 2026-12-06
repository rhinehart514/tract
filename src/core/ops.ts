// The six runtime operations (docs/architecture.md, "Runtime operations"). Contracts
// only: no runtime yet. Each takes and returns today's objects, can read the
// distribution index, and splits in two. Code owns the deterministic half (cache,
// spend cap, diffs, citations); an agent owns the judgment half. Deciding and
// publishing are never operations: a person does them (docs/adr/0010).

import type { ChannelRecord } from "./distribution.ts";
import type { Architecture, ArchNode, Asset, Bet, Check, Claim, ClaimStatus, Offer, Signal } from "./types.ts";

// What every operation records about itself: who ran it and what it cost.
export interface OpRun {
  product: string;
  agent: string;
  // Spend cap in US cents for the judgment half; code refuses work past it.
  capCents: number;
  spentCents?: number;
}

// Discover. Code: cache lookup, spend cap, storing raw evidence.
// Agent: choosing angles and sources, filtering noise.
export interface DiscoverInput extends OpRun {
  ask: string;
  sources?: string[];
  channels?: ChannelRecord["id"][];
}
export interface DiscoverOutput {
  found: Signal[];
  // Served from cache instead of fetched again.
  cached: number;
}

// Expand. Code: following links, deduplicating by stable id.
// Agent: finding adjacent rivals, audiences, channels.
export interface ExpandInput extends OpRun {
  from: ArchNode["id"];
  board: Architecture;
}
export interface ExpandOutput {
  nodes: ArchNode[];
  // Ids already on the board, dropped as duplicates.
  skipped: string[];
}

// Compare. Code: aligning fields, numeric diffs, unit math.
// Agent: naming the gaps and trade-offs.
export interface CompareInput extends OpRun {
  left: Offer | Bet | Asset;
  right: Offer | Bet | Asset;
}
export interface CompareOutput {
  fields: { field: string; left: string; right: string; diff?: number }[];
  gaps: string[];
}

// Verify. Code: proof freshness, code parity, receipt links.
// Agent: hunting for contradicting evidence.
export interface VerifyInput extends OpRun {
  claims: Claim[];
  asset?: Asset;
}
export interface VerifyOutput {
  claims: { id: string; status: ClaimStatus; against: Signal["id"][] }[];
  checks: Check[];
}

// Monitor. Code: scheduled fetch, diffing, routing.
// Agent: judging whether a change matters.
export interface MonitorInput extends OpRun {
  url: string;
  everyHours: number;
  lastSeen?: string;
}
export interface MonitorOutput {
  changed: boolean;
  diff: string;
  matters?: { why: string; signal: Signal };
}

// Synthesize. Code: keeping every citation on every output.
// Agent: forming a thesis, an angle, a bet, copy.
export interface SynthesizeInput extends OpRun {
  from: (Signal | Claim)[];
  make: "thesis" | "angle" | "bet" | "copy";
  channel?: ChannelRecord["id"];
}
export interface SynthesizeOutput {
  text: string;
  // Every claim id and signal id the text rests on; code refuses output without them.
  cites: { claims: Claim["id"][]; signals: Signal["id"][] };
}

export interface Ops {
  discover(i: DiscoverInput): Promise<DiscoverOutput>;
  expand(i: ExpandInput): Promise<ExpandOutput>;
  compare(i: CompareInput): Promise<CompareOutput>;
  verify(i: VerifyInput): Promise<VerifyOutput>;
  monitor(i: MonitorInput): Promise<MonitorOutput>;
  synthesize(i: SynthesizeInput): Promise<SynthesizeOutput>;
}
