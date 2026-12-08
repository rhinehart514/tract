// Shipping a frame (docs/adr/0023, docs/canvas.md): the contract between the board, the server and the
// diff drawer. A frame is shipped only by a person's click, after the drawer showed exactly what changes.
// No MCP tool ships (docs/adr/0001).
//
// HTTP (src/server/http.ts):
//   POST /api/products/:product/frames/:frame/ship  { base: Rev, dry: true }
//     -> ShipDiff: what shipping would change. Writes nothing.
//   POST /api/products/:product/frames/:frame/ship  { base: Rev, dry?: false, how: ShipHow, holds: string[] }
//     -> ShipResult. `holds`: the hold ids the person saw in the diff they're answering; a ship whose
//        holds changed since is refused with the new diff, never shipped on an older picture.
//   POST /api/products/:product/frames/:frame/fork  { base: Rev, value?: { id: FrameValue; to: string } }
//     -> FrameFork: the frame copied beside itself, its copy forked, and (when given) one value set on
//        the copy only.
//
// Pure helpers live here once the ship track builds them; the server reads the store and the file.

import type { Rev } from "./boardops.ts";
import type { FlagCheck } from "./cards.ts";
import type { FrameId } from "./distribution.ts";
import type { FrameValue } from "./types.ts";

export const SHIP_HOWS = ["apply", "pr"] as const;
// apply: write the main GTM in the .tract file now. pr: write it on a new branch and open a pull request
// through the person's own gh (src/truth/pullrequest.ts); merging is their yes.
export type ShipHow = (typeof SHIP_HOWS)[number];

// One file the ship writes, before and after, whole (the drawer renders the diff).
export interface ShipFileDiff {
  path: string;
  before: string;
  after: string;
}

// One piece of copy in the frame, as the main GTM reads it now and after the ship.
export interface ShipCopyDiff {
  asset: string;
  card: string;
  frame: FrameId;
  was: { title: string; body: string };
  now: { title: string; body: string };
  // approved: ships as approved. needs-approval: a person must approve it first (a draft, a suggestion).
  // lapses: approved now, and the ship takes its approval back until a person reads it again.
  approval: "approved" | "needs-approval" | "lapses";
}

// A value the frame sets that the main GTM will read after the ship.
export interface ShipValueDiff {
  id: FrameValue;
  was: string;
  now: string;
}

// What the ship means for billing, read-only: Tract never changes Stripe. A price the copy will say
// against the Stripe price behind it.
export interface ShipBillingDiff {
  // The fact the price rests on (a stripe: proof), or null when no fact backs the price.
  fact: string | null;
  price: string | null;
  says: string;
  stripe: string | null;
  matches: boolean;
}

// Something that holds the ship until it's dealt with: a failing check on a card in the frame, the price
// gate, copy nobody approved, a stale base. Each has a stable id, so the person answers what they saw.
export interface ShipHold {
  id: string;
  card: string | null;
  check: FlagCheck | "approval" | "stale";
  says: string;
}

export interface ShipDiff {
  frame: string;
  base: Rev;
  values: ShipValueDiff[];
  copy: ShipCopyDiff[];
  billing: ShipBillingDiff[];
  files: ShipFileDiff[];
  holds: ShipHold[];
  // True when nothing holds it: the drawer's Ship buttons are live.
  ready: boolean;
}

export type ShipResult =
  | { ok: true; rev: Rev; how: ShipHow; pr: string | null }
  | { ok: false; reason: "held" | "stale" | "changed"; diff: ShipDiff };

export interface FrameFork {
  rev: Rev;
  frame: string;
  // Card ids in the new frame, by the card they were copied from.
  cards: Record<string, string>;
  value: { id: FrameValue; to: string } | null;
}
