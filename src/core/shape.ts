// How a product is best drawn, worked out from what it is: its pages, the work its AI does, both, or only
// its parts. Every way shows all of it; this only says what stands in front. It says why in a few words,
// and the person's own choice always wins (docs/adr/0068). Pure.

import type { Piece } from "./picture.ts";

export const SHAPES = ["pages", "work", "both", "parts"] as const;
export type ShapeId = (typeof SHAPES)[number];
export interface Shape {
  is: ShapeId;
  // What Cofork would draw, and why, whatever was chosen.
  pick: ShapeId;
  why: string;
  // The person chose it.
  yours: boolean;
}
export const SHAPE_WORDS: Record<ShapeId, { one: string; says: string }> = {
  pages: { one: "Its pages", says: "The pages people see, and what holds them up" },
  work: { one: "The work its AI does", says: "What the AI does, and where a person checks it" },
  both: { one: "Pages and work", says: "The pages, with the AI’s work under them" },
  parts: { one: "Just its parts", says: "Everything it’s made of, one size" },
};

export const isStep = (p: Piece): boolean => Boolean(p.ai) && p.is !== "review";
const few = (n: number, one: string, many = `${one}s`): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export const shapeOf = (pieces: readonly Piece[], seen: { visits: boolean; jobs: boolean } = { visits: false, jobs: false }): { is: ShapeId; why: string } => {
  const pages = pieces.filter((p) => p.is === "page").length;
  const all = pieces.filter(isStep);
  const steps = all.filter((p) => p.ai?.sure);
  const unsure = all.length - steps.length;
  const has = [pages > 0 && few(pages, "page"), steps.length > 0 && few(steps.length, "AI step")].filter(Boolean).join(" and ");
  const maybe = unsure ? `, and ${few(unsure, "part")} that might be AI` : "";
  const why = (s: string): string => `${s} in the code${maybe}${seen.jobs ? ", and jobs are counted" : seen.visits ? ", and visits are counted" : ""}`;
  if (!pages && !steps.length && !seen.jobs) return { is: "parts", why: unsure ? `No pages in the code, and ${few(unsure, "part")} that might be AI` : "No pages or AI steps found in the code" };
  if (!steps.length && !seen.jobs) return { is: "pages", why: why(unsure ? has : `${has} and no AI steps`) };
  if (!pages) return { is: "work", why: why(has || "No pages") };
  // One call to a model, or a few under a great many pages, is a page's helper and not the product.
  const runs = steps.some((p) => p.is !== "call");
  if (!seen.jobs && ((steps.length < 2 && !runs) || steps.length * 5 < pages)) return { is: "pages", why: why(has) };
  return { is: steps.length > pages || (pages <= 2 && runs) ? "work" : "both", why: why(has) };
};
