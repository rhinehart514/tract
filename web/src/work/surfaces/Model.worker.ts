// The slow sums, off the page's thread so a drag never waits on them: ten thousand versions, what each
// number would have to be, and two against each other.

import { ready, solve, spread, sways, sweep, type Model, type Spread } from "@core/model.ts";

export const RUNS = 10_000;
export const HEAT_STEPS = 9;
export interface Work {
  model: Model;
  set: Record<string, number>;
  a: string | undefined;
  b: string | undefined;
}
export interface Worked {
  of: Work;
  spread: Spread;
  solves: Record<string, number | null>;
  sheet: { a: number[]; b: number[]; at: number[][] } | null;
}
export const work = (w: Work): Worked => {
  const r = ready(w.model);
  const solves: Worked["solves"] = {};
  if (w.model.goal) for (const x of sways(r, w.set)) if (x.low !== x.high) solves[x.id] = solve(r, x.id, w.set);
  return { of: w, spread: spread(r, { runs: RUNS, set: w.set }), solves, sheet: w.a && w.b ? sweep(r, w.a, w.b, { set: w.set, steps: HEAT_STEPS }) : null };
};

if (typeof window === "undefined") {
  self.onmessage = (e: MessageEvent<Work>) => {
    try {
      self.postMessage(work(e.data));
    } catch {
      self.postMessage(null);
    }
  };
}
