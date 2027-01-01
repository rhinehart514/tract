// What's tried, on a scale, and where on the way something can be tried. Pure.

import type { Model } from "../../../src/core/operating.ts";
import type { StepData, Test } from "../../../src/core/path.ts";

export const inHundred = (share: number): string => {
  const v = share * 100;
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
};
// Far enough to hold the highest share anything on it expects, got or has now.
export const axisOf = (ts: Pick<Test, "high" | "came">[], now: number | null): number => {
  const top = Math.max(now ?? 0, ...ts.flatMap((t) => [t.high, t.came?.value ?? 0]));
  return [0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1].find((n) => n >= top * 1.15) ?? 1;
};
export const stepBefore = (m: Pick<Model, "path">, id: string): StepData | null => {
  const at = m.path.steps.findIndex((s) => s.id === id);
  const [b, a] = [m.path.steps[at], m.path.steps[at - 1]];
  return a && b && a.route === b.route ? a : null;
};
// A share can only be expected of a step that has one before it.
export const testable = (m: Pick<Model, "path">, steps: StepData[]): StepData | null => steps.find((s) => stepBefore(m, s.id) !== null) ?? null;
