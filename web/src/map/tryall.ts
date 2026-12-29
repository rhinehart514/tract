// Made-up people through every loop at once, and from one into the next where a loop starts another.
// The same walk that tries one drawing (../flow/try.ts), so what's shown is what would run. Nothing is
// real and nothing is kept. Pure.

import { announces } from "../../../src/core/growth.ts";
import type { Flow } from "../../../src/core/flow.ts";
import { PEOPLE, tryFlow, type Tried } from "../flow/try.ts";

// As far as one loop can start another before the engine stops it (docs/specs/growth-map.md).
const HOPS = 6;
export interface TriedAll {
  loops: Map<string, Tried>;
  // How many were handed from one loop to the next.
  sent: { from: string; to: string; n: number; at: number }[];
  // Which step each loop's first frame plays on: a fed loop starts after whoever feeds it.
  from: Map<string, number>;
  length: number;
}
export const tryAll = (loops: { at: string; flow: Flow }[], feeding: { from: string; to: string }[]): TriedAll => {
  const out: TriedAll = { loops: new Map(), sent: [], from: new Map(), length: 0 };
  const flows = new Map(loops.map((l) => [l.at, l.flow]));
  const arriving = new Map<string, { n: number; at: number }>();
  // How many steps from a loop nothing feeds. Loops that only feed each other start as if unfed.
  const depth = new Map<string, number>();
  const fed = new Set(feeding.map((f) => f.to));
  for (const l of loops) if (!fed.has(l.at)) depth.set(l.at, 0);
  if (!depth.size && loops[0]) depth.set(loops[0].at, 0);
  for (let hop = 0; hop < HOPS; hop++)
    for (const f of feeding) if (depth.get(f.from) === hop && !depth.has(f.to)) depth.set(f.to, hop + 1);
  for (const l of [...loops].sort((a, b) => (depth.get(a.at) ?? 0) - (depth.get(b.at) ?? 0))) {
    const came = arriving.get(l.at);
    const fedOnly = fed.has(l.at) && (depth.get(l.at) ?? 0) > 0;
    if (fedOnly && !came?.n) continue;
    const t = tryFlow(l.flow, fedOnly ? (came?.n ?? PEOPLE) : PEOPLE);
    if (!t) continue;
    out.loops.set(l.at, t);
    const start = fedOnly ? (came?.at ?? 0) : 0;
    out.from.set(l.at, start);
    out.length = Math.max(out.length, start + t.frames.length);
    for (const f of feeding.filter((x) => x.from === l.at)) {
      const to = flows.get(f.to);
      const source = l.flow;
      if (!to) continue;
      const boxes = source.boxes.filter((b) => announces(source, b) && to.boxes.some((x) => x.kind === "signal" && x.sort === b.sort));
      const n = boxes.reduce((s, b) => s + (t.reached[b.id] ?? 0), 0);
      if (!n) continue;
      const when = start + Math.max(0, t.frames.findIndex((fr) => boxes.some((b) => fr.at[b.id])));
      out.sent.push({ from: f.from, to: f.to, n, at: when });
      const had = arriving.get(f.to);
      arriving.set(f.to, { n: (had?.n ?? 0) + n, at: Math.max(had?.at ?? 0, when + 1) });
    }
  }
  return out;
};
export const madeUp = (t: TriedAll): number => [...t.from].reduce((n, [at, when]) => n + (when === 0 ? Object.values(t.loops.get(at)?.frames[0]?.at ?? {}).reduce((s, x) => s + x, 0) : 0), 0);
