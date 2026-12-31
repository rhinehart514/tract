// What's being tried, on one scale (docs/specs/business-lab.md, "Experiments"): each bet on a step's
// share, beside what that share is now; and each version or idea, by how far the world has taken it.
// Pure: the numbers are the system's and the fork's own, and none is made here.

import type { Node } from "../../../../src/core/forks.ts";
import type { Experiment, StepData, SystemData } from "../../../../src/core/systemread.ts";

export interface Group {
  step: StepData;
  before: StepData | null;
  // The share into it today, when it's counted well enough.
  now: number | null;
  open: Experiment[];
  over: Experiment[];
}
export const stepsWithBets = (s: SystemData): Group[] =>
  s.steps.flatMap((step, i): Group[] => {
    const bets = s.experiments.filter((x) => x.step === step.id);
    if (!bets.length) return [];
    const before = i > 0 && s.steps[i - 1]?.route === step.route ? (s.steps[i - 1] as StepData) : null;
    return [{ step, before, now: step.rate?.enough ? step.rate.value : null, open: bets.filter((x) => !x.ended || x.ended.keep), over: bets.filter((x) => x.ended && !x.ended.keep) }];
  });

// The steps a bet can be on: every one that has a step before it on its route.
export const bettable = (s: SystemData): StepData[] => s.steps.filter((step, i) => i > 0 && s.steps[i - 1]?.route === step.route);
// Where the first bet belongs: the step that holds it back, or the one after it when nothing comes before.
export const stepToStart = (s: SystemData, asked: string | null): string => {
  const can = bettable(s);
  if (asked && can.some((x) => x.id === asked)) return asked;
  const at = s.steps.findIndex((x) => x.id === s.constraint.step);
  return (can.find((x) => s.steps.indexOf(x) >= at) ?? can[0])?.id ?? "";
};

// One axis for a group: far enough to hold the highest share anything on it expects or got.
export const axisOf = (g: Pick<Group, "now" | "open" | "over">): number => {
  const top = Math.max(g.now ?? 0, ...[...g.open, ...g.over].flatMap((x) => [x.high, x.came?.value ?? 0]));
  const nice = [0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1];
  return nice.find((n) => n >= top * 1.15) ?? 1;
};

// Versions and ideas still going, or ended; what the business is now isn't one of them.
export const forksIn = (nodes: Node[]): Node[] => nodes.filter((n) => n.kind === "fork" && n.name !== "What it is now");

export const inHundred = (share: number): string => {
  const v = share * 100;
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
};
