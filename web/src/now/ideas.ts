// What the front page reads off an idea and its evidence. All of it comes with the things themselves.

import type { Address, Thing } from "@protocol/types.ts";
import { stronger, type Standing } from "@core/standing.ts";

const num = (t: Thing, id: string): number | null => {
  const v = t.values?.find((x) => x.id === id)?.value;
  return typeof v === "number" ? v : null;
};
export const standingOf = (t: Thing): Standing => ({ for: num(t, "for") ?? 0, against: num(t, "against") ?? 0, left: num(t, "left") });
export const buyOf = (t: Thing): number | null => num(t, "sum-buy");
export const isAway = (t: Thing): boolean => t.state?.id === "away";
export const strongestFirst = (ideas: Thing[]): Thing[] => ideas.filter((t) => !isAway(t)).sort((a, b) => stronger(standingOf(a), standingOf(b)));
export const whyAway = (t: Thing): string => String(t.values?.find((v) => v.id === "away")?.value ?? "");

// A name up to its first comma, colon or bracket is the headline, and the rest of it the line under.
export const headline = (name: string): { head: string; rest: string } => {
  const m = /^(.{8,}?)(?:[,:;]\s+|\s+(?=\())(.{3,})$/s.exec(name);
  return m ? { head: m[1] ?? name, rest: m[2] ?? "" } : { head: name, rest: "" };
};

// One page, and everything on it that was quoted. A page counts once however much of it is quoted.
export interface Page {
  url: string;
  site: string;
  quotes: Thing[];
}
export interface Case {
  for: Page[];
  against: Page[];
  // Brought, and not counted: not looked at yet, not on the page, unreadable, or put away.
  rest: Thing[];
}
// Words that name a price or a number are read first, then the shortest.
const telling = (t: Thing) => (/[$£€]\s?\d/.test(t.says) ? 0 : /\d/.test(t.says) ? 1 : 2) * 1000 + t.says.length;
export const caseOf = (evidence: Thing[]): Case => {
  const side = (way: string): Page[] => {
    const by = Map.groupBy(evidence.filter((e) => e.state?.id === way), (e) => (e.open?.url ?? e.at).replace(/#.*$/, ""));
    return [...by].map(([url, quotes]) => ({ url, site: String(quotes[0]?.values?.find((v) => v.id === "site")?.value ?? ""), quotes: quotes.sort((a, b) => telling(a) - telling(b)) })).sort((a, b) => telling(a.quotes[0] as Thing) - telling(b.quotes[0] as Thing));
  };
  return { for: side("for"), against: side("against"), rest: evidence.filter((e) => e.state?.id !== "for" && e.state?.id !== "against") };
};
export const evidenceBy = (evidence: Thing[]): Map<Address, Thing[]> => Map.groupBy(evidence, (e) => e.links?.find((l) => l.as === "about")?.to ?? "");
// The page's words without the marks the thing wraps them in: they're set with their own.
export const wordsOf = (e: Thing): string => e.says.replace(/^“|”$/g, "").trim();
