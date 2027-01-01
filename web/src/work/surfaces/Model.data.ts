// The try on top of a model's saved numbers, and reading what's typed. Nothing here needs a browser.

import type { Input, Model } from "../../../../src/core/model.ts";

export const TRY = "try";
export type Numbers = Record<string, number>;

export const savedOf = (m: Model): Numbers => Object.fromEntries(m.inputs.map((x) => [x.id, x.value]));
// Only what differs from what's saved: a try that's back where it was is no try.
export const differs = (m: Model, set: Numbers): Numbers => {
  const saved = savedOf(m);
  return Object.fromEntries(Object.entries(set).filter(([k, v]) => k in saved && saved[k] !== v));
};
export const tryOf = (m: Model): Numbers => differs(m, m.cases?.find((c) => c.id === TRY)?.set ?? {});

// The try as a change to the surface: a version of its own that the saved numbers don't move for. A
// number put back is taken out of it.
export const tryPatch = (m: Model, set: Numbers): Record<string, unknown> => {
  const now = differs(m, set);
  if (!Object.keys(now).length) return { model: { cases: [{ id: TRY, gone: true }] } };
  const was = m.cases?.find((c) => c.id === TRY)?.set ?? {};
  return { model: { cases: [{ id: TRY, name: "Trying", set: { ...Object.fromEntries(Object.keys(was).map((k) => [k, null])), ...now } }] } };
};
export const newId = (prefix: string, taken: readonly string[]): string => {
  for (let i = 1; ; i++) if (!taken.includes(`${prefix}${i}`)) return `${prefix}${i}`;
};
// "$1,200", "3%", "-4.5" as a number; null for anything else.
export const readNumber = (s: string): number | null => {
  const t = s.replace(/[$,%\s]/g, "");
  const n = Number(t);
  return t !== "" && Number.isFinite(n) ? n : null;
};
export const span = (x: Input, at: number, range: { min: number; max: number; step: number }) => ({ min: Math.min(range.min, at), max: Math.max(range.max, at), step: range.step });


// The line and thumb of every slider.
export const RANGE =
  "block h-5 w-full cursor-ew-resize appearance-none bg-transparent outline-none pointer-coarse:h-11 [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-foreground [&::-moz-range-track]:h-0.5 [&::-moz-range-track]:bg-border [&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-border [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground [&::-webkit-slider-thumb]:ring-2 [&::-webkit-slider-thumb]:ring-background focus-visible:[&::-webkit-slider-thumb]:ring-selection pointer-coarse:[&::-webkit-slider-thumb]:-mt-2.5 pointer-coarse:[&::-webkit-slider-thumb]:size-5.5";
