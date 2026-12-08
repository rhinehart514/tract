// The board's read model (docs/explorations/visual-canvas.md): every stored card resolved into one
// discriminated union. Lens cards (named, copy, fact, number) store only a pointer; their words, fit and
// numbers come from the object they point at, so a changed price or fact can never leave a card saying
// the old thing. Pure: the server, the MCP and the web app resolve the same way.

import { FRAME_SPECS, graphemes, INDEX, xLength, type FrameField, type FrameId } from "./distribution.ts";
import type { GtmOffer } from "./offers.ts";
import { priceMismatch, priceWords, saidPrices, type StripePrice } from "./stripe.ts";
import { renderCitations } from "./claimtext.ts";
import { OUTCOME_KINDS, type OutcomeKind, type Totals } from "./outcomes.ts";
import type { Anchor, ArchNode, Architecture, Area, Asset, Claim, ClaimStatus, NodeKind, Reading, RefKind } from "./types.ts";

export type { FrameId } from "./distribution.ts";
export type Point = [number, number];
export type Author = "you" | "claude";

// A named value: the open GTM's promise, price or offer line, or a fact used as a value ({fact-id}).
export type NamedValueId = "promise" | "price" | "offer" | `fact:${string}`;
export const NAMED_VALUE = /^(promise|price|offer|fact:[a-z0-9_.-]+)$/i;

export type NumberSource =
  | { from: "results"; asset: string; kind?: OutcomeKind } // came back by ref (adr 0005)
  | { from: "reading"; card: string; label: string } // a tool's number on a card
  | { from: "bet" }; // the bet's count

export type CardRef =
  | { to: "named"; value: NamedValueId }
  | { to: "copy"; asset: string; frame: FrameId }
  | { to: "fact"; claim: string }
  | { to: "number"; source: NumberSource };

// One arm of a race: the race's frame, which arm, and the card it was forked from.
export const ARMS = ["A", "B", "C", "D"] as const;
export type Arm = (typeof ARMS)[number];
export interface RaceArm {
  race: string;
  arm: Arm;
  of: string;
}

// A finding pinned to a card by a check someone ran, or by an agent's judgment. Lives in Postgres.
export const FLAG_CHECKS = ["proof", "drift", "price", "coherence", "limit", "hygiene", "trail"] as const;
export type FlagCheck = (typeof FLAG_CHECKS)[number];
export interface Flag {
  id: number;
  card: string;
  level: "fail" | "warn" | "info";
  check: FlagCheck;
  says: string;
  // Card, claim, copy or evidence ids it rests on; never empty.
  cites: string[];
  // "check" for the deterministic pass, else the agent's name.
  by: string;
  run: string | null;
  at: string;
  clearedAt: string | null;
}

// Where a frame cuts copy, counted in the limit's unit.
export interface FrameFit {
  cut: { field: FrameField; limit: string; n: number; max: number; unit: "chars" | "graphemes" | "words" | "items"; over: boolean }[];
  belowFold: FrameField[];
  measured: "browser" | "counted";
}

interface CardBase {
  id: string;
  at: Point;
  // A person put it there: Tidy and agents' placement leave it alone.
  pinned: boolean;
  by: Author;
  area?: Area;
  race?: RaceArm;
  flags: Flag[];
}

export type MapKind = Exclude<NodeKind, "note" | RefKind>;
export interface MapCard extends CardBase {
  kind: MapKind;
  node: ArchNode;
}
export interface NoteCard extends CardBase {
  kind: "note";
  text: string;
  on: string | null;
  act: string | null;
}
export interface NamedCard extends CardBase {
  kind: "named";
  value: NamedValueId;
  label: string;
  reads: string;
  // The open GTM sets it itself, instead of taking the product's.
  own: boolean;
  // Copy ids whose words name it: drawn as faint "uses" lines, never stored.
  usedBy: string[];
  proof: ClaimStatus | null;
}
export interface CopyCard extends CardBase {
  kind: "copy";
  asset: string;
  frame: FrameId;
  title: string;
  shown: { title: string; body: string };
  fit: FrameFit;
  state: "draft" | "suggested" | "approved" | "lapsed" | "out";
}
export interface FactCard extends CardBase {
  kind: "fact";
  claim: string;
  text: string;
  status: ClaimStatus;
  proof: Anchor | null;
  excerpt: string | null;
  // What the proof said when a person last confirmed it: the "before" of a stale fact.
  was: string | null;
  // Why the proof couldn't be read just now (Stripe not connected, a page that didn't answer): the
  // status is the last one known.
  unchecked: string | null;
}
export interface NumberCard extends CardBase {
  kind: "number";
  source: NumberSource;
  label: string;
  value: number | null;
  before: number | null;
  history: number[];
  period: string;
}
// A lens whose object is gone (deleted copy, a dropped fact): it says so instead of guessing.
export interface MissingCard extends CardBase {
  kind: "missing";
  was: RefKind;
  says: string;
}

export type BoardCard = MapCard | NoteCard | NamedCard | CopyCard | FactCard | NumberCard | MissingCard;

// ------------------------------------------------------------------ sizes
// What each card takes on the board, in board units, so placement clears what's really drawn.
export const CARD_SIZE: Record<NodeKind, Point> = {
  audience: [260, 120],
  intent: [260, 120],
  surface: [260, 120],
  value: [260, 120],
  conversion: [260, 120],
  loop: [260, 120],
  partner: [260, 120],
  competitor: [260, 120],
  note: [260, 120],
  named: [220, 96],
  copy: [360, 240],
  fact: [260, 180],
  number: [200, 120],
};
export const FRAME_SIZE: Record<FrameId, Point> = {
  "hero-desktop": [480, 300],
  "hero-mobile": [220, 400],
  "email-inbox": [360, 88],
  "email-open": [360, 320],
  "x-post": [340, 200],
  "bluesky-post": [340, 200],
  listing: [320, 180],
  "search-result": [360, 120],
  "link-card": [320, 240],
};
// How tall a copy card draws on the board: its frame plus the card's own label and foot (measured in the
// running app, 2026-12-07, with a long post). FRAME_SIZE stays the frame's own size; placement, forks and
// get_view measure by this, so nothing placed below a card lands on it.
const ON_BOARD_H: Record<FrameId, number> = {
  "hero-desktop": 400,
  "hero-mobile": 545,
  "email-inbox": 300,
  "email-open": 320,
  "x-post": 300,
  "bluesky-post": 300,
  listing: 180,
  "search-result": 120,
  "link-card": 280,
};
export const sizeOf = (n: Pick<ArchNode, "kind" | "frame">): Point => (n.kind === "copy" && n.frame ? [FRAME_SIZE[n.frame][0], ON_BOARD_H[n.frame]] : CARD_SIZE[n.kind]);

// ------------------------------------------------------------------ fit
const words = (t: string): number => (t.match(/\S+/g) ?? []).length;
const bullets = (t: string): number => t.split("\n").filter((l) => /^\s*[-*•]\s+/.test(l)).length;
const fieldText = (f: FrameField, t: { title: string; body: string }): string => (f === "title" || f === "subject" ? t.title : f === "title+body" ? `${t.title}\n${t.body}` : t.body);

// Where the frame cuts the words, counted (core can't measure type; the app measures pixels).
export const countedFit = (frame: FrameId, shown: { title: string; body: string }): FrameFit => {
  const spec = FRAME_SPECS[frame];
  const limits = INDEX[spec.channel].limits;
  const cut = spec.cuts.flatMap((c) => {
    const l = limits.find((x) => x.id === c.limit);
    if (!l) return [];
    const text = fieldText(c.field, shown);
    const n = c.field === "bullets" ? bullets(text) : l.unit === "words" ? words(text) : l.unit === "items" ? bullets(text) : l.id === "post_len" ? xLength(text) : l.unit === "graphemes" ? graphemes(text) : text.length;
    return [{ field: c.field, limit: l.id, n, max: l.max, unit: l.unit, over: n > l.max }];
  });
  return { cut, belowFold: spec.fold ? cut.filter((c) => c.over && c.unit === "words").map((c) => c.field) : [], measured: "counted" };
};

// ------------------------------------------------------------------ named values
const NAMED_LABEL: Record<"promise" | "price" | "offer", string> = { promise: "Promise", price: "Price", offer: "Offer" };
// The token copy writes for a named value: {price}, {promise}, {fact-id}.
export const tokenOf = (v: NamedValueId): string => (v.startsWith("fact:") ? v.slice(5) : v);
// Copy that names it, as {price} or {price.<gtm>}.
export const names = (text: string, v: NamedValueId): boolean => new RegExp(`\\{${tokenOf(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\.[a-z0-9-]+)?\\}`, "i").test(text);

// The fact a price value rests on in Stripe: a pricing tier (price.*) proven by a stripe:price_… whose
// words name the same amount as the price, else the only such tier. Its status is the price card's proof.
export const priceProofOf = (words: string, claims: Claim[]): Claim | null => {
  const tiers = claims.filter((c) => c.anchor?.kind === "stripe" && c.id.startsWith("price."));
  const amounts = new Set(saidPrices(words).map((p) => p.amount));
  return tiers.find((c) => saidPrices(c.text).some((p) => amounts.has(p.amount))) ?? (tiers.length === 1 ? (tiers[0] ?? null) : null);
};

// What's wrong with a price as words say it, against the Stripe price its fact rests on: the words name a
// different price than Stripe charges, or Stripe's price moved since the fact was confirmed (or is gone).
// `stripe`: what Stripe last returned, by the fact's id. Null when nothing is wrong, or no fact backs it.
// Flags on a price card and on copy that names {price} come from it, and so does the hard check that
// holds back approving copy that names {price} (src/app.ts, verdictWith).
export const priceTrouble = (words: string, claims: Claim[], stripe: Readonly<Record<string, StripePrice>>): { fact: Claim; says: string } | null => {
  const fact = priceProofOf(words, claims);
  if (!fact) return null;
  const sp = stripe[fact.id];
  const wrong = sp ? priceMismatch(words, sp) : null;
  if (wrong) return { fact, says: wrong };
  if (fact.status === "stale") return { fact, says: `Stripe's price behind “${fact.text}” changed since it was confirmed${sp ? `: it charges ${priceWords(sp)} now` : ""}.` };
  if (fact.status === "removed") return { fact, says: `The Stripe price behind “${fact.text}” is gone.` };
  return null;
};

// ------------------------------------------------------------------ resolve
export interface CardsInput {
  board: Architecture;
  // The open GTM's offer.
  offer: GtmOffer;
  // Every claim: facts and the held ones.
  claims: Claim[];
  assets: Asset[];
  readings: Record<string, Reading[]>;
  // What came back by ref, per piece of copy.
  results: Record<string, Totals>;
  bet: { n: number; tally: { on: string; n: number }[] } | null;
  flags?: Flag[];
  // Cards a person placed (layout pins); empty until the layout block lands.
  pinned?: ReadonlySet<string>;
}

// A lapsed approval comes back with `approved` null (src/truth/assets.ts), so `lapsed` is read first.
const copyState = (a: Asset): CopyCard["state"] => (a.delivered || a.published ? "out" : a.lapsed.length ? "lapsed" : a.approved ? "approved" : a.suggested ? "suggested" : "draft");

export const resolveCard = (n: ArchNode, i: CardsInput): BoardCard => {
  const base: CardBase = { id: n.id, at: n.at ?? [0, 0], pinned: i.pinned?.has(n.id) ?? false, by: n.by ?? "you", ...(n.area ? { area: n.area } : {}), ...(n.race ? { race: n.race } : {}), flags: (i.flags ?? []).filter((f) => f.card === n.id && !f.clearedAt) };
  const missing = (was: RefKind, says: string): MissingCard => ({ ...base, kind: "missing", was, says });
  switch (n.kind) {
    case "note":
      return { ...base, kind: "note", text: n.label, on: n.on ?? null, act: n.act ?? null };
    case "named": {
      const v = n.value;
      if (!v) return missing("named", "This value card doesn't say which value it shows.");
      const usedBy = i.assets.filter((a) => names(`${a.title}\n${a.body}`, v)).map((a) => a.id);
      if (v.startsWith("fact:")) {
        const c = i.claims.find((x) => x.id === v.slice(5));
        if (!c) return missing("named", `The fact “${v.slice(5)}” is gone.`);
        return { ...base, kind: "named", value: v, label: c.id, reads: c.text, own: false, usedBy, proof: c.status };
      }
      const k = v as "promise" | "price" | "offer";
      return { ...base, kind: "named", value: v, label: NAMED_LABEL[k], reads: i.offer[k], own: i.offer.own.includes(k), usedBy, proof: k === "price" ? (priceProofOf(i.offer.price, i.claims)?.status ?? null) : null };
    }
    case "copy": {
      const a = i.assets.find((x) => x.id === n.copy);
      if (!a || !n.copy) return missing("copy", "The copy this showed is gone.");
      const frame = n.frame ?? "link-card";
      // Drafted by an agent and not yet accepted: the frame reads the suggestion, filled in, not an empty "Copy".
      if (!a.body.trim() && a.suggested) {
        const values = [...i.claims.map((c) => ({ id: c.id, text: c.text })), { id: "promise", text: i.offer.promise }, { id: "price", text: i.offer.price }, { id: "offer", text: i.offer.offer }];
        const fill = (t: string) => (/\{[a-z0-9_.-]+\}/i.test(t) ? renderCitations(t, values) : t);
        const shown = { title: fill(a.suggested.title), body: fill(a.suggested.body) };
        return { ...base, kind: "copy", asset: a.id, frame, title: a.suggested.title || a.title, shown, fit: countedFit(frame, shown), state: "suggested" };
      }
      return { ...base, kind: "copy", asset: a.id, frame, title: a.title, shown: a.shown, fit: countedFit(frame, a.shown), state: copyState(a) };
    }
    case "fact": {
      const c = i.claims.find((x) => x.id === n.claim);
      if (!c || !n.claim) return missing("fact", "The fact this showed was dropped.");
      return { ...base, kind: "fact", claim: c.id, text: c.text, status: c.status, proof: c.anchor, excerpt: c.currentExcerpt, was: c.confirmedExcerpt, unchecked: c.unchecked ?? null };
    }
    case "number": {
      const s = n.source;
      if (!s) return missing("number", "This number doesn't say where it comes from.");
      if (s.from === "results") {
        const t = i.results[s.asset];
        // No results at all: nothing measures it yet. A 0 among other results is a real 0.
        const value = !t || !t.outcomes ? null : s.kind ? t.n[s.kind] : OUTCOME_KINDS.reduce((sum, k) => sum + t.n[k], 0);
        return { ...base, kind: "number", source: s, label: n.label || (s.kind ? `${s.kind}s` : "results"), value, before: null, history: [], period: "since it went out" };
      }
      if (s.from === "reading") {
        const r = (i.readings[s.card] ?? []).find((x) => x.label === s.label);
        return { ...base, kind: "number", source: s, label: n.label || s.label, value: r?.value ?? null, before: r?.before ?? null, history: r?.history ?? [], period: r?.period ?? "" };
      }
      return { ...base, kind: "number", source: s, label: n.label || "the bet's count", value: i.bet?.n ?? null, before: null, history: i.bet?.tally.map((t) => t.n).slice(-12) ?? [], period: "since the test began" };
    }
    default:
      return { ...base, kind: n.kind, node: n };
  }
};

export const resolveCards = (i: CardsInput): BoardCard[] => i.board.nodes.map((n) => resolveCard(n, i));
