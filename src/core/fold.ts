// Older boards fold into the five primitives on read (docs/adr/0023). A board written before the fold
// holds map cards (audiences, intents, pages, loops), loose notes and hand-drawn lines; this turns each
// into the nearest primitive and keeps every word. Ids are kept, so readings and evidence linked to a card
// still find it. Pure: the file reader runs it, and the first save writes the folded board.

import { CARD_SIZE, frameOf, type NamedValueId, type NumberSource, type Point } from "./cards.ts";
import type { ArchNode, Architecture, BoardFrame, NodeKind } from "./types.ts";

export const LEGACY_KINDS = ["audience", "intent", "surface", "value", "conversion", "loop", "partner", "competitor"] as const;
export type LegacyKind = (typeof LEGACY_KINDS)[number];
export const isLegacyKind = (k: string): k is LegacyKind => (LEGACY_KINDS as readonly string[]).includes(k);

// A card as an older file may hold it: today's fields, plus the map card's own.
export interface LegacyNode {
  id: string;
  kind: NodeKind | LegacyKind;
  label: string;
  by?: "you" | "claude";
  at?: Point;
  on?: string;
  act?: string;
  value?: NamedValueId;
  copy?: string;
  frame?: ArchNode["frame"];
  claim?: string;
  source?: NumberSource;
  race?: ArchNode["race"];
  pinned?: true;
  subject?: string;
  url?: string;
  notes?: string;
  perception?: string;
}
export interface LegacyEdge {
  from: string;
  to: string;
  label?: string;
  says?: string;
}
export interface LegacyBoard {
  nodes: LegacyNode[];
  edges?: LegacyEdge[];
  frames?: BoardFrame[];
}

// The frame made for comments that sat outside every frame on a board with no card to hang them on.
export const LEFTOVER_FRAME = "from-the-old-board";
const SUBJECT_KINDS: readonly LegacyKind[] = ["audience", "competitor", "partner"];
const NUMBER_KINDS: readonly LegacyKind[] = ["conversion", "loop"];
const LINE_WORD: Record<string, string> = { conflicts: "Conflicts with", opening: "An opening for", backs: "Backs", because: "Because of" };

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "") || "note";

// A map card's words as one comment: its label, its notes, what it should make people believe, its address.
// Each part's own closing full stop goes, so the joins never read "change.. https://".
const wordsOf = (n: LegacyNode): string => [n.label.trim(), n.notes?.trim(), n.perception?.trim(), n.url].filter((x): x is string => Boolean(x)).map((x, i, all) => (i < all.length - 1 ? x.replace(/\.+$/, "") : x)).join(". ");

// A card that already is one of the primitives, without the fields the fold drops.
const primitive = (n: LegacyNode, kind: NodeKind): ArchNode => {
  // A comment keeps its words and a number its name; every other card's words come from its object.
  const out: ArchNode = { id: n.id, kind, label: kind === "note" || kind === "number" ? n.label : "" };
  if (n.by) out.by = n.by;
  if (n.at) out.at = n.at;
  if (n.on) out.on = n.on;
  if (n.act) out.act = n.act;
  if (n.value) out.value = n.value;
  if (n.copy) out.copy = n.copy;
  if (n.frame) out.frame = n.frame;
  if (n.claim) out.claim = n.claim;
  if (n.source) out.source = n.source;
  if (n.race) out.race = n.race;
  if (n.pinned) out.pinned = n.pinned;
  return out;
};

const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

// True when the board needs folding: map cards, lines, a comment on nothing, or a card's own notes.
export const isLegacy = (b: LegacyBoard): boolean => Boolean(b.edges?.length) || b.nodes.some((n) => isLegacyKind(n.kind) || (n.kind === "note" && !n.on) || (n.kind !== "note" && Boolean(n.notes?.trim() || (n.kind !== "number" && n.label.trim()))));

export const foldBoard = (b: LegacyBoard): Architecture => {
  const frames: BoardFrame[] = [...(b.frames ?? [])];
  const out: ArchNode[] = [];
  // Comments still looking for what they're on, with where they sit.
  const loose: ArchNode[] = [];
  const taken = new Set(b.nodes.map((n) => n.id));
  const fresh = (base: string): string => {
    let id = slug(base);
    for (let i = 2; taken.has(id); i++) id = `${slug(base).slice(0, 56)}-${i}`;
    taken.add(id);
    return id;
  };

  for (const n of b.nodes) {
    if (isLegacyKind(n.kind)) {
      if (SUBJECT_KINDS.includes(n.kind) && n.subject) {
        out.push({ ...primitive(n, "named"), value: `subject:${n.subject}` });
        continue;
      }
      if (NUMBER_KINDS.includes(n.kind)) {
        out.push({ ...primitive(n, "number"), label: n.label.trim(), source: { from: "reading", card: n.id } });
        continue;
      }
      const words = wordsOf(n);
      if (!words) continue;
      loose.push({ ...primitive(n, "note"), label: words });
      continue;
    }
    if (n.kind === "note") {
      if (!n.label.trim()) continue;
      (n.on ? out : loose).push(primitive(n, "note"));
      continue;
    }
    const card = primitive(n, n.kind);
    out.push(card);
    // A lens card's own words or notes, which a lens no longer holds, become a comment on it.
    const own = [n.kind === "number" ? "" : n.label.trim(), n.notes?.trim()].filter((x): x is string => Boolean(x)).join(". ");
    if (own) out.push({ id: fresh(`${n.id}-note`), kind: "note", label: own, on: n.id, ...(n.at ? { at: [n.at[0], n.at[1] - 40] as Point } : {}), ...(n.by ? { by: n.by } : {}) });
  }

  // Hand-drawn lines with words become a comment on their first card; lines without words go.
  const nameOf = (id: string): string => {
    const n = b.nodes.find((x) => x.id === id);
    return n?.label.trim() || n?.subject || id;
  };
  const kept = new Set([...out, ...loose].map((n) => n.id));
  for (const e of b.edges ?? []) {
    if (!e.says?.trim() || !kept.has(e.from)) continue;
    const from = b.nodes.find((x) => x.id === e.from);
    const word = LINE_WORD[e.label ?? ""] ?? (e.label?.trim() ? `${e.label.trim()}:` : "About");
    out.push({ id: fresh(`line-${e.from}-${e.to}`), kind: "note", label: `${word} “${nameOf(e.to)}”: ${e.says.trim()}`, on: e.from, ...(from?.at ? { at: [from.at[0], from.at[1] - 40] as Point } : {}), ...(from?.by ? { by: from.by } : {}) });
  }

  // A comment on nothing goes on the frame it sits in, else the nearest card, else a frame made for it.
  const cards = out.filter((n) => n.kind !== "note");
  const orphans: ArchNode[] = [];
  for (const c of loose) {
    const at = c.at;
    const f = at ? frameOf({ frames }, at) : null;
    if (f) {
      out.push({ ...c, on: f.id });
      continue;
    }
    const near = at ? cards.filter((x) => x.at).sort((x, y) => dist(x.at as Point, at) - dist(y.at as Point, at))[0] : cards[0];
    if (near) {
      out.push({ ...c, on: near.id });
      continue;
    }
    orphans.push(c);
  }
  if (orphans.length) {
    const [w, h] = CARD_SIZE.note;
    const placed = orphans.map((c, i) => ({ ...c, at: c.at ?? ([40 + (i % 4) * (w + 24), 80 + Math.floor(i / 4) * (h + 24)] as Point) }));
    const xs = placed.map((c) => c.at[0]);
    const ys = placed.map((c) => c.at[1]);
    const at: Point = [Math.min(...xs) - 24, Math.min(...ys) - 56];
    const size: Point = [Math.max(...xs) + w + 24 - at[0], Math.max(...ys) + h + 24 - at[1]];
    const id = frames.some((f) => f.id === LEFTOVER_FRAME) ? fresh(LEFTOVER_FRAME) : LEFTOVER_FRAME;
    frames.push({ id, label: "From the old board", at, size });
    for (const c of placed) out.push({ ...c, on: id });
  }

  return { nodes: out, ...(frames.length ? { frames } : {}) };
};
