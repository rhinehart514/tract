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

