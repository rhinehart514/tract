// The workspace's cells as pixels, and what a hand on a card means in cells. Pure.

import { layOut, type Surface } from "../../../src/core/workspace.ts";

export const ROW = 84;
export const GAP = 14;
const HEADER = 44;

export interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Twelve across where there's room, six, then one column. `room` is the width there'd be with nothing
// open beside it, so opening the inspector makes cards narrower and never rearranges them.
export const acrossFor = (width: number, room = width): number => (width < 600 ? 1 : room >= 1040 && width >= 700 ? 12 : 6);

// Rows enough for what a surface holds, so one line isn't given a whole screen. Left out: its kind's own room.
export const needOf = (s: Surface, n: number, across = 12): number | null => {
  // Everything about the numbers in sight at once, so nothing that matters is behind a second scrollbar.
  if (s.shows === "model" && s.model) {
    const { inputs, outputs, cases, goal } = s.model;
    const [side, lever, about] = [40 + inputs.length * 74 + Math.max(0, outputs.length - 1) * 28, 32 + Math.min(8, inputs.length) * 32, goal ? 70 + inputs.length * 32 : 0];
    // One column is a thumb's: every row in it is taller.
    const kept = (cases ?? []).filter((c) => c.id !== "try").length;
    const under = 60 + (kept ? 110 + outputs.length * 30 + inputs.length * 28 : 0);
    const tall = across >= 12 && (s.w ?? 12) >= 8 ? Math.max(side + lever + 20, 260 + about + 290) : 370 + side + about + lever + inputs.length * 48 + 480;
    return Math.min(across >= 12 ? 14 : 24, Math.ceil((HEADER + tall + under + GAP) / (ROW + GAP)));
  }
  if (s.shows === "list" && s.as !== "chart" || s.shows === "run") return n === 0 ? 2 : Math.max(2, Math.min(5, Math.ceil((60 + n * 56) / (ROW + GAP))));
  if (s.shows === "canvas") return n + (s.notes?.length ?? 0) === 0 ? 3 : n + (s.notes?.length ?? 0) <= 4 ? 4 : null;
  if (s.shows === "compare" && !s.cells && !s.rows?.length) return 3;
  return null;
};
// A folded card is its name and its line, and a row more for what may not be missed. The folded ones sit
// together under the rest, in their own order.
export const FOLD_MUST = 3;
export const folding = <T extends Surface>(surfaces: T[], folded: ReadonlyMap<string, number>, across: number): T[] => [
  ...surfaces.filter((s) => !folded.has(s.id)),
  ...surfaces.filter((s) => folded.has(s.id)).map((s) => ({ ...s, fold: true, w: across >= 12 ? 4 : 3, h: folded.get(s.id) ? 2 : 1 })),
];
export const boxes = (surfaces: Surface[], width: number, across: number, needs?: ReadonlyMap<string, number>): { boxes: Box[]; height: number } => {
  const { placed, tall } = layOut(surfaces, across, needs);
  const col = (width - GAP * (across - 1)) / across;
  return {
    boxes: placed.map((p) => ({ id: p.id, x: Math.round(p.x * (col + GAP)), y: p.y * (ROW + GAP), w: Math.round(p.w * (col + GAP) - GAP), h: p.h * (ROW + GAP) - GAP })),
    height: Math.max(0, tall * (ROW + GAP) - GAP),
  };
};

// A dragged edge, as the size to keep: of twelve across whatever is on screen, so it reads the same on
// a narrower one.
export const snap = (px: { w: number; h: number }, width: number, across: number): { w: number; h: number } => {
  const col = (width - GAP * (across - 1)) / across;
  const w = Math.round((px.w + GAP) / (col + GAP)) * (12 / across);
  const h = Math.round((px.h + GAP) / (ROW + GAP));
  return { w: Math.max(2, Math.min(12, w)), h: Math.max(2, Math.min(24, h)) };
};

// The card under a point, and which side of it: what a dragged card goes after. Undefined: nothing
// under the hand, so nothing changes.
export const dropAt = (all: Box[], dragged: string, at: { x: number; y: number }): { after: string | null; over: string } | undefined => {
  const others = all.filter((b) => b.id !== dragged);
  const hit = others.find((b) => at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h);
  if (!hit) {
    // Below everything: to the end.
    const bottom = Math.max(0, ...others.map((b) => b.y + b.h));
    const last = others.at(-1);
    return last && at.y > bottom ? { after: last.id, over: "end" } : undefined;
  }
  // A card as wide as the space is read top and bottom; the rest, left and right.
  const wide = others.every((b) => b.x === 0);
  const before = wide ? at.y < hit.y + hit.h / 2 : at.x < hit.x + hit.w / 2;
  const i = others.indexOf(hit);
  const after = before ? (others[i - 1]?.id ?? null) : hit.id;
  return { after, over: `${hit.id}:${before ? "a" : "b"}` };
};

export const moved = <T extends { id: string }>(list: T[], id: string, after: string | null): T[] => {
  const x = list.find((s) => s.id === id);
  if (!x || after === id) return list;
  const rest = list.filter((s) => s.id !== id);
  rest.splice(after === null ? 0 : rest.findIndex((s) => s.id === after) + 1, 0, x);
  return rest;
};
export const afterOf = (list: { id: string }[], id: string): string | null => list[list.findIndex((s) => s.id === id) - 1]?.id ?? null;

// The card an arrow key goes to.
export const beside = (all: Box[], from: string, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown"): string | null => {
  const a = all.find((b) => b.id === from);
  if (!a) return all[0]?.id ?? null;
  const mid = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const m = mid(a);
  const way = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  const flat = key === "ArrowLeft" || key === "ArrowRight";
  const near = all
    .filter((b) => b.id !== from && (flat ? (mid(b).x - m.x) * way > 1 && b.y < a.y + a.h && b.y + b.h > a.y : (mid(b).y - m.y) * way > 1))
    .map((b) => ({ id: b.id, d: flat ? Math.abs(mid(b).x - m.x) : Math.abs(mid(b).y - m.y) + Math.abs(mid(b).x - m.x) / 4 }))
    .sort((x, y) => x.d - y.d);
  return near[0]?.id ?? null;
};
