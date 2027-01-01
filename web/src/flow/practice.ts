// A practice run as something to watch: the boxes in the order things get to them, what each one does
// there, and how many go on along each line. What happened is worked out first (try.ts); this only says
// in which order to show it. Pure.

import { boxAt, goesBack, linkKey, outs, type Box, type Flow } from "../../../src/core/flow.ts";
import type { Tried } from "./try.ts";

export interface Move {
  key: string;
  to: string;
  n: number;
}
export interface Stage {
  // The boxes at work at once: two prices being tried run side by side.
  boxes: string[];
  // The ones that stop here until the person says yes.
  asks: string[];
  moves: Move[];
}
export const stopsFor = (b: Box): boolean => b.kind === "yes" || (b.kind === "agent" && b.asks !== false);

export const stagesOf = (f: Flow, t: Tried): Stage[] => {
  const back = goesBack(f);
  const depth = new Map(f.boxes.filter((b) => t.reached[b.id]).map((b) => [b.id, 0]));
  for (let i = 0; i < depth.size; i++) {
    let moved = false;
    for (const l of f.links) {
      const to = depth.get(l.b);
      const from = depth.get(l.a);
      if (l.tie || back.has(l) || to === undefined || from === undefined || to > from) continue;
      depth.set(l.b, from + 1);
      moved = true;
    }
    if (!moved) break;
  }
  const out: Stage[] = [];
  for (const [id, d] of depth) {
    const b = boxAt(f, id);
    if (!b) continue;
    const s = (out[d] ??= { boxes: [], asks: [], moves: [] });
    s.boxes.push(id);
    if (stopsFor(b)) s.asks.push(id);
    s.moves.push(...outs(f, id).flatMap((l) => ((n) => (n ? [{ key: linkKey(l), to: l.b, n }] : []))(t.crossed[linkKey(l)] ?? 0)));
  }
  return out.filter(Boolean);
};
// Two drawings with the same boxes and lines: only their numbers or words differ, so what a run showed
// can follow along instead of starting over.
export const shapeOfRun = (f: Flow): string => JSON.stringify([f.boxes.map((b) => [b.id, b.kind]), f.links.map((l) => [l.a, l.b, l.tie])]);
