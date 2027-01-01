// Where each box goes when nobody has put it anywhere: columns that follow the links, left to right
// (or top to bottom), with an agent that looks after a box sitting beside it. Pure.

import { goesBack, outs, type Flow } from "../../../src/core/flow.ts";
import type { Places } from "./places.ts";

export interface Size {
  w: number;
  h: number;
}
export const WIDTH = 224;
const HEIGHT = 130;
// Seen all at once, every box is a tile this big with its name beside it.
export const TILE = 84;
export interface Gaps {
  along: number;
  across: number;
}
const CARDS: Gaps = { along: 88, across: 28 };
export const tileGaps = (dir: Flow["dir"]): Gaps => (dir === "LR" ? { along: 60, across: 84 } : { along: 36, across: 200 });

export const layout = (f: Flow, sizes: Record<string, Size>, dir: Flow["dir"], places: Places, { along: ALONG, across: ACROSS }: Gaps = CARDS): Places => {
  const size = (id: string): Size => sizes[id] ?? { w: WIDTH, h: HEIGHT };
  const main = dir === "LR" ? (s: Size) => s.w : (s: Size) => s.h;
  const cross = dir === "LR" ? (s: Size) => s.h : (s: Size) => s.w;
  const back = goesBack(f);
  const tied = new Map(f.links.filter((l) => l.tie).map((l) => [l.a, l.b]));
  const boxes = f.boxes.filter((b) => !tied.has(b.id));

  // How far along: one past the furthest box that leads here.
  const rank = new Map(boxes.map((b) => [b.id, 0]));
  for (let i = 0; i < boxes.length; i++) {
    let moved = false;
    for (const l of f.links) {
      if (l.tie || back.has(l) || tied.has(l.a) || tied.has(l.b)) continue;
      const to = (rank.get(l.a) ?? 0) + 1;
      if (to <= (rank.get(l.b) ?? 0)) continue;
      rank.set(l.b, to);
      moved = true;
    }
    if (!moved) break;
  }
  const ranks: string[][] = [];
  for (const b of boxes) (ranks[rank.get(b.id) ?? 0] ??= []).push(b.id);

  const out: Places = {};
  let along = 0;
  const centre = new Map<string, number>();
  for (const ids of ranks) {
    if (!ids) continue;
    // Each near what leads to it, so lines cross as little as they can.
    const near = (id: string): number => {
      const from = f.links.filter((l) => l.b === id && !l.tie && !back.has(l) && centre.has(l.a));
      if (!from.length) return 0;
      return from.reduce((n, l) => n + (centre.get(l.a) ?? 0) + outs(f, l.a).findIndex((x) => x.b === id), 0) / from.length;
    };
    const order = [...ids].sort((a, b) => near(a) - near(b));
    const total = order.reduce((n, id) => n + cross(size(id)), 0) + ACROSS * (order.length - 1);
    let across = -total / 2;
    for (const id of order) {
      out[id] = dir === "LR" ? { x: along, y: across } : { x: across, y: along };
      centre.set(id, across + cross(size(id)) / 2);
      across += cross(size(id)) + ACROSS;
    }
    along += Math.max(...order.map((id) => main(size(id)))) + ALONG;
  }
  // The ones that look after a box sit before it, off the path.
  for (const [a, b] of tied) {
    const at = out[b] ?? { x: 0, y: 0 };
    out[a] = dir === "LR" ? { x: at.x, y: at.y - size(a).h - ACROSS * 2 } : { x: at.x - size(a).w - ACROSS * 2, y: at.y };
  }
  for (const b of f.boxes) {
    const own = Object.hasOwn(places, b.id) ? places[b.id] : undefined;
    if (own) out[b.id] = own;
    else out[b.id] ??= { x: 0, y: 0 };
  }
  return out;
};
