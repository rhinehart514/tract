// The board's geometry, pure: where links run, where a dragged card snaps, how Tidy lays out
// the lanes, the frame around a selection. No React.

import type { ArchEdge, BoardFrame, NodeKind } from "@core/types.ts";

export type FreeItem = { id: string; label: string; kind: NodeKind; at: [number, number] };
export type View = { x: number; y: number; k: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

export const CARD_W = 260;
// Tidy's lane width, and the room around cards inside a frame.
const COL = CARD_W + 72;
const FRAME_PAD = 20;

export const clampK = (k: number): number => Math.min(2, Math.max(0.25, k));
export const edgeKey = (e: ArchEdge): string => `${e.from}->${e.to}`;
export const sameEdge = (a: ArchEdge, b: ArchEdge): boolean => a.from === b.from && a.to === b.to;
export const lerp = (a: View, b: View, t: number): View => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, k: a.k + (b.k - a.k) * t });

export const boundsOf = (rs: Rect[]): Box => ({ x0: Math.min(...rs.map((r) => r.x)), y0: Math.min(...rs.map((r) => r.y)), x1: Math.max(...rs.map((r) => r.x + r.w)), y1: Math.max(...rs.map((r) => r.y + r.h)) });
export const touches = (r: Rect, b: Box): boolean => r.x < b.x1 && r.x + r.w > b.x0 && r.y < b.y1 && r.y + r.h > b.y0;
export const boxOf = (x0: number, y0: number, x1: number, y1: number): Box => ({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });

// Links leave a card's right edge and enter the next one's left edge; backwards ones arc over.
// mx, my: the link's middle, where its label sits.
export function linkPath(a: Rect, b: Rect): { d: string; mx: number; my: number } {
  const ay = a.y + Math.min(28, a.h / 2);
  const by = b.y + Math.min(28, b.h / 2);
  // Two cards in the same lane: the link bows out to the right of them, never through the stack.
  if (Math.abs(b.x - a.x) < a.w) {
    const sx = Math.max(a.x, b.x) + a.w;
    const out = 28 + Math.min(40, Math.abs(by - ay) / 8);
    return { d: `M${a.x + a.w},${ay} C${sx + out},${ay} ${sx + out},${by} ${b.x + b.w},${by}`, mx: sx + out * 0.75, my: (ay + by) / 2 };
  }
  if (b.x >= a.x + a.w) {
    const sx = a.x + a.w;
    const dx = Math.max(40, (b.x - sx) / 2);
    return { d: `M${sx},${ay} C${sx + dx},${ay} ${b.x - dx},${by} ${b.x},${by}`, mx: (sx + b.x) / 2, my: (ay + by) / 2 };
  }
  const sx = a.x + a.w / 2;
  const tx = b.x + b.w / 2;
  const top = Math.min(a.y, b.y) - 48;
  return { d: `M${sx},${a.y} C${sx},${top} ${tx},${top} ${tx},${b.y}`, mx: (sx + tx) / 2, my: top + 12 };
}

// Tidy: every card back in its lane, stacked by its real height, in the order it sits now. Each
// lane gets a frame named for it; frames you drew yourself stay as they are.
export type Lanes = { laneOf: (k: NodeKind) => [number, number]; laneTitle: (col: number) => string };
export function tidyLayout(items: FreeItem[], heightOf: (id: string) => number, { laneOf, laneTitle }: Lanes, frames: BoardFrame[]): { frames: BoardFrame[]; moves: Record<string, [number, number]> } {
  const moves: Record<string, [number, number]> = {};
  const lanes = new Map<number, FreeItem[]>();
  for (const it of items) lanes.set(laneOf(it.kind)[0], [...(lanes.get(laneOf(it.kind)[0]) ?? []), it]);
  const made: BoardFrame[] = [];
  for (const [col, list] of lanes) {
    let y = 0;
    let group = -1;
    for (const it of [...list].sort((a, b) => laneOf(a.kind)[1] - laneOf(b.kind)[1] || a.at[1] - b.at[1])) {
      // A new group in the lane starts after a wider gap.
      if (group !== -1 && laneOf(it.kind)[1] !== group) y += 28;
      group = laneOf(it.kind)[1];
      moves[it.id] = [col * COL, y];
      y += heightOf(it.id) + 14;
    }
    made.push({ id: `lane-${col}`, label: laneTitle(col) || "Lane", at: [col * COL - FRAME_PAD, -FRAME_PAD], size: [CARD_W + FRAME_PAD * 2, y - 14 + FRAME_PAD * 2] });
  }
  return { frames: [...frames.filter((f) => !f.id.startsWith("lane-")), ...made], moves };
}

// A new frame around these cards, named so it can be renamed.
export function frameAround(rs: Rect[], frames: BoardFrame[]): BoardFrame {
  const b = boundsOf(rs);
  let n = frames.length + 1;
  while (frames.some((f) => f.id === `frame-${n}`)) n++;
  return { id: `frame-${n}`, label: `Frame ${n}`, at: [Math.round(b.x0 - FRAME_PAD), Math.round(b.y0 - FRAME_PAD)], size: [Math.round(b.x1 - b.x0 + FRAME_PAD * 2), Math.round(b.y1 - b.y0 + FRAME_PAD * 2)] };
}

// Where arrow keys move: one step (Shift for 10) along the arrow.
export const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
