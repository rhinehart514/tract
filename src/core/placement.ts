// Where an agent's new cards go (docs/explorations/visual-canvas.md, section 4): beside a card, into a
// frame or section, at a point, or in the largest clear spot of what the person is looking at. Every
// card is measured at its real size (sizeOf), nothing lands on a card already there or on another card
// placed in the same call, and no card already on the board ever moves. Pure: the MCP and the tests
// run the same placement.

import { sizeOf, type FrameId, type Point } from "./cards.ts";
import type { Area, ArchNode, Architecture, BoardFrame, NodeKind } from "./types.ts";

export interface Rect {
  at: Point;
  size: Point;
}
// The part of the board in the person's view, in board units.
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Placement = { near: string } | { into: string } | { at: Point } | { view: true };

export interface ToPlace {
  id: string;
  kind: NodeKind;
  // A copy card's frame: it sets the card's size.
  frame?: FrameId;
  place?: Placement;
}

export interface Placed {
  id: string;
  at: Point;
  size: Point;
  // How it was placed, in a few words, when it isn't where it was asked to go.
  note?: string;
}
export interface PlaceResult {
  placed: Placed[];
  skipped: { id: string; why: string }[];
}

// Room kept between cards.
export const GAP = 24;
// Room a section's frame keeps at its top for its heading and its band.
export const SECTION_HEAD = 190;
// A clear spot smaller than this isn't worth naming: no card fits in it.
const MIN_SPOT: Point = [200, 88];

// The board's five sections, in Tidy's order (lane-0 … lane-4), each with the colour (area) that makes
// a frame that section. The app's columns (web/src/views/story/plain.tsx COLUMNS) use the same.
export const SECTION_NAMES = [
  { title: "Market", area: "intelligence" },
  { title: "Product", area: "strategy" },
  { title: "Presence", area: "creative" },
  { title: "Distribution", area: "distribution" },
  { title: "Growth", area: "revenue" },
] as const satisfies readonly { title: string; area: Area }[];

// Which section a frame is, the way the app reads it: one Tidy made (lane-N), one given a section's
// colour, or one named for it. Null for any other frame.
export const sectionOfFrame = (f: BoardFrame): number | null => {
  const lane = f.id.startsWith("lane-") ? Number(f.id.slice(5)) : -1;
  if (Number.isInteger(lane) && lane >= 0 && lane < SECTION_NAMES.length) return lane;
  const byArea = f.area ? SECTION_NAMES.findIndex((s) => s.area === f.area) : -1;
  if (byArea >= 0) return byArea;
  const byName = SECTION_NAMES.findIndex((s) => s.title.toLowerCase() === f.label.trim().toLowerCase());
  return byName >= 0 ? byName : null;
};

// A frame by its id, its label, a section's name, or the start of its label.
export const findFrame = (frames: BoardFrame[], name: string): BoardFrame | null => {
  const t = name.trim().toLowerCase();
  if (!t) return null;
  const named = frames.find((f) => f.id === t || f.label.trim().toLowerCase() === t);
  if (named) return named;
  const col = SECTION_NAMES.findIndex((s) => s.title.toLowerCase() === t);
  if (col >= 0) {
    const held = frames.find((f) => sectionOfFrame(f) === col);
    if (held) return held;
  }
  return frames.find((f) => f.label.trim().toLowerCase().startsWith(t)) ?? null;
};

// ------------------------------------------------------------------ geometry
export const rectOf = (n: Pick<ArchNode, "kind" | "frame" | "at">): Rect => ({ at: n.at ?? [0, 0], size: sizeOf(n) });
const right = (r: Rect) => r.at[0] + r.size[0];
const bottom = (r: Rect) => r.at[1] + r.size[1];

// Two rectangles closer than `gap` on both axes.
export const touches = (a: Rect, b: Rect, gap = GAP): boolean => a.at[0] < right(b) + gap && b.at[0] < right(a) + gap && a.at[1] < bottom(b) + gap && b.at[1] < bottom(a) + gap;
const clearOf = (r: Rect, taken: Rect[]): boolean => !taken.some((t) => touches(r, t));
const inside = (r: Rect, box: Rect): boolean => r.at[0] >= box.at[0] && r.at[1] >= box.at[1] && right(r) <= right(box) && bottom(r) <= bottom(box);
const round = (p: [number, number]): Point => [Math.round(p[0]), Math.round(p[1])];

// Down from a spot until the card is clear of everything.
const downFrom = (at: Point, size: Point, taken: Rect[]): Point => {
  let y = at[1];
  for (let i = 0; i < 400; i++) {
    const r: Rect = { at: [at[0], y], size };
    const hit = taken.filter((t) => touches(r, t));
    if (!hit.length) return round([at[0], y]);
    // Jump just past the lowest thing in the way.
    y = Math.max(...hit.map((t) => bottom(t))) + GAP;
  }
  return round([at[0], y]);
};

// The clear rectangles in a view, largest first: each as wide and tall as it can grow from a corner
// that sits at the view's edge or just past a card. Smaller ones a larger one holds are dropped.
export const freeSpots = (view: ViewBox, taken: Rect[], o: { max?: number; min?: Point } = {}): Rect[] => {
  const min = o.min ?? MIN_SPOT;
  const box: Rect = { at: [view.x, view.y], size: [view.w, view.h] };
  // Obstacles grown by the gap, so a spot keeps its distance from every card.
  const near = taken
    .filter((t) => touches(t, box, 0))
    .map((t): Rect => ({ at: [t.at[0] - GAP, t.at[1] - GAP], size: [t.size[0] + GAP * 2, t.size[1] + GAP * 2] }));
  const xs = [...new Set([view.x, ...near.map(right)].filter((x) => x >= view.x && x < view.x + view.w))];
  const ys = [...new Set([view.y, ...near.map(bottom)].filter((y) => y >= view.y && y < view.y + view.h))];
  const vr = view.x + view.w;
  const vb = view.y + view.h;
  const found: Rect[] = [];
  for (const x of xs)
    for (const y of ys) {
      if (near.some((t) => x >= t.at[0] && x < right(t) && y >= t.at[1] && y < bottom(t))) continue;
      // The bottoms this corner can grow down to: the view's foot, or the top of anything below it.
      const feet = [...new Set([vb, ...near.filter((t) => t.at[1] > y && t.at[0] < vr && right(t) > x).map((t) => t.at[1])])].filter((b) => b <= vb).sort((a, b) => a - b);
      for (const foot of feet) {
        // As wide as the strip [y, foot) allows.
        const walls = near.filter((t) => t.at[1] < foot && bottom(t) > y && right(t) > x).map((t) => t.at[0]);
        const wall = Math.min(vr, ...walls);
        const w = wall - x;
        const h = foot - y;
        if (w >= min[0] && h >= min[1]) found.push({ at: [x, y], size: [w, h] });
      }
    }
  const area = (r: Rect) => r.size[0] * r.size[1];
  const sorted = found.sort((a, b) => area(b) - area(a) || a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  const max = o.max ?? 8;
  const kept: Rect[] = [];
  for (const r of sorted) {
    if (kept.length >= max) break;
    if (!kept.some((k) => inside(r, k))) kept.push(r);
  }
  return kept.map((r) => ({ at: round(r.at), size: round(r.size) }));
};

// Open space to the right of everything on the board (frames too), level with the top.
const openSpace = (taken: Rect[], frames: BoardFrame[], size: Point): Point => {
  const all = [...taken, ...frames.map((f): Rect => ({ at: f.at, size: f.size }))];
  if (!all.length) return [0, 0];
  const x = Math.max(...all.map(right)) + GAP * 4;
  const y = Math.min(...all.map((r) => r.at[1]));
  return downFrom([x, y], size, taken);
};

// Just right of a card, lower down when taken; below it when the right is crowded for long.
const nearCard = (of: Rect, size: Point, taken: Rect[]): Point => {
  const x = right(of) + GAP;
  for (let y = of.at[1], i = 0; i < 6; i++) {
    const r: Rect = { at: [x, y], size };
    const hit = taken.filter((t) => touches(r, t));
    if (!hit.length) return round([x, y]);
    y = Math.max(...hit.map(bottom)) + GAP;
  }
  return downFrom([of.at[0], bottom(of) + GAP], size, taken);
};

// The first clear spot inside a frame, row by row, under a section's heading; below the frame when full.
const intoFrame = (f: BoardFrame, size: Point, taken: Rect[]): Point => {
  const pad = GAP * 2;
  const head = sectionOfFrame(f) !== null ? SECTION_HEAD : 0;
  const box: Rect = { at: f.at, size: f.size };
  for (let y = f.at[1] + pad + head; y + size[1] <= bottom(box); y += GAP)
    for (let x = f.at[0] + pad; x + size[0] <= right(box); x += GAP) {
      const r: Rect = { at: [x, y], size };
      if (clearOf(r, taken)) return round([x, y]);
    }
  return downFrom([f.at[0] + pad, bottom(box) + GAP], size, taken);
};

// In view. The first card goes in the largest clear spot that fits it, as near the middle of the view
// as the spot allows; the cards after it in the same call go as near the first as a clear spot allows,
// so one call's cards land together where the person is looking.
const inView = (view: ViewBox, size: Point, taken: Rect[], toward: Point | null): Point | null => {
  const spots = freeSpots(view, taken, { max: 40, min: size });
  if (!spots.length) return null;
  const target: Point = toward ?? [view.x + view.w / 2, view.y + view.h / 2];
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  // The spot's place for the card nearest the target, and how far its middle is from it.
  const best = (s: Rect): { at: Point; d: number } => {
    const x = clamp(target[0] - size[0] / 2, s.at[0], s.at[0] + s.size[0] - size[0]);
    const y = clamp(target[1] - size[1] / 2, s.at[1], s.at[1] + s.size[1] - size[1]);
    return { at: round([x, y]), d: Math.hypot(x + size[0] / 2 - target[0], y + size[1] / 2 - target[1]) };
  };
  if (!toward) return best(spots[0] as Rect).at;
  return spots.map(best).sort((a, b) => a.d - b.d)[0]?.at ?? null;
};

// Places each new card in turn, clear of the board and of the cards placed before it. Cards already on
// the board, pinned ones included, never move: they're obstacles. A card whose `near` or `into` names
// nothing is skipped with the reason.
export const placeAll = (board: Architecture, cards: ToPlace[], view: ViewBox | null = null, pinned: ReadonlySet<string> = new Set()): PlaceResult => {
  const frames = board.frames ?? [];
  const taken: Rect[] = board.nodes.map(rectOf);
  const at = new Map(board.nodes.map((n) => [n.id, rectOf(n)]));
  const placed: Placed[] = [];
  const skipped: { id: string; why: string }[] = [];
  // The middle of the first card this call put in view: the rest gather around it.
  let gather: Point | null = null;
  for (const c of cards) {
    if (at.has(c.id)) {
      skipped.push({ id: c.id, why: pinned.has(c.id) ? `"${c.id}" is on the board already, where the person pinned it.` : `"${c.id}" is on the board already.` });
      continue;
    }
    const size = sizeOf({ kind: c.kind, frame: c.frame });
    const p = c.place ?? { view: true as const };
    let to: Point;
    let note: string | undefined;
    if ("near" in p) {
      const of = at.get(p.near);
      if (!of) {
        skipped.push({ id: c.id, why: `No card "${p.near}" to place it near.` });
        continue;
      }
      to = nearCard(of, size, taken);
    } else if ("into" in p) {
      const f = findFrame(frames, p.into);
      if (!f) {
        skipped.push({ id: c.id, why: `No frame or section "${p.into}". Frames: ${frames.map((x) => x.label).join(", ") || "none yet"}.` });
        continue;
      }
      to = intoFrame(f, size, taken);
    } else if ("at" in p) {
      to = downFrom(round(p.at), size, taken);
      if (to[1] !== Math.round(p.at[1])) note = "moved down, clear of the cards there";
    } else {
      const spot: Point | null = view ? inView(view, size, taken, gather) : null;
      if (spot) {
        to = spot;
        gather ??= [spot[0] + size[0] / 2, spot[1] + size[1] / 2];
      }
      else {
        to = openSpace(taken, frames, size);
        note = view ? "no clear spot in view; placed right of the board" : "the app isn't open; placed right of the board";
      }
    }
    const r: Rect = { at: to, size };
    taken.push(r);
    at.set(c.id, r);
    placed.push({ id: c.id, at: to, size, ...(note ? { note } : {}) });
  }
  return { placed, skipped };
};
