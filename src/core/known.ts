// What's known about one part of a business (docs/adr/0061): what was tried on it, what people said about
// it, what was paid and what changed. Everything learned is kept as it was said or counted, and put with
// the part it's about when somebody looks, so nobody files anything. Words are matched, not understood:
// what's here mentions the part, and it's shown as somebody's words. Pure.

import { stem, wordsOf } from "./intent.ts";
import { cash, type BusinessFacts, type Model, type Part, type TryFact } from "./operating.ts";
import type { StepData, Test } from "./path.ts";

export interface Saying {
  at: string;
  who: string;
  says: string;
  day: string;
}
export interface Known {
  steps: StepData[];
  tests: Test[];
  tries: TryFact[];
  said: Saying[];
  // What was paid, each amount apart, biggest number of sales first.
  paid: { amount: number; n: number; last: string }[];
  changes: { day: string; says: string }[];
}

const MONEY = /[$€£]\s?\d|\b(pric\w*|costs?|expensive|pricey|cheap\w*|afford\w*|charg\w*|worth (it|the)|budget|too much|per month|a month|discounts?|fees?|quotes?|pay(ing)? (for|that|this|more|less))\b/i;
const AFTER = /\b(refunds?|late|arriv\w*|broke\w*|broken|deliver\w*|quality|fell apart|stale|damaged|missing|wrong (one|size|order)|came back|cancel\w*|loved? it|works? (great|perfectly)|waited)\b/i;
// A word this common in what's sold says nothing about which part somebody means.
const PLAIN = new Set(["business", "people", "person", "customer", "service", "product", "thing", "about", "every", "other", "their", "there", "where", "which", "would", "could", "should", "with", "from", "that", "this", "your", "have", "need", "want", "make", "more", "than", "when", "what", "they", "them", "month", "week", "year"].map(stem));
const wordsIn = (s: string): Set<string> => new Set(wordsOf(s).filter((w) => w.length > 3).map(stem).filter((w) => !PLAIN.has(w)));

// Whether words are about a part. Two of an offer's own words, or one of a name's.
export const isAbout = (p: Pick<Part, "kind" | "name" | "says">, words: string): boolean => {
  const shared = (of: string) => ((mine) => [...wordsIn(words)].filter((w) => mine.has(w)).length)(wordsIn(of));
  switch (p.kind) {
    case "price":
      return MONEY.test(words);
    case "make":
      return AFTER.test(words);
    case "offer":
      return shared(`${p.name} ${p.says}`) >= 2;
    case "who":
    case "way":
    case "loop":
    case "limit":
    case "needs":
      return shared(p.name) >= 1;
    case "money":
      return false;
  }
};
const PARTS_OF: Partial<Record<Part["kind"], string>> = { price: "price", who: "buyer", offer: "promise" };

export const knownOf = (m: Model, f: Pick<BusinessFacts, "took" | "changes">, p: Part, said: Saying[]): Known => {
  const changed = PARTS_OF[p.kind];
  const by = Map.groupBy(f.took, (t) => t.value);
  return {
    steps: m.path.steps.filter((s) => p.steps.includes(s.id)),
    tests: m.path.tests.filter((t) => p.tests.includes(t.at)),
    tries: changed ? m.tries.filter((t) => t.changes.some((c) => c.part === changed)) : [],
    said: said.filter((s) => isAbout(p, s.says)).sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 12),
    paid: p.kind === "price" || p.kind === "money" ? [...by].map(([amount, ts]) => ({ amount, n: ts.length, last: ts.map((t) => t.day).sort().at(-1) ?? "" })).sort((a, b) => b.n - a.n).slice(0, 8) : [],
    changes: f.changes.filter((c) => (p.kind === "price" ? MONEY.test(c.says) : p.kind === "money" ? false : isAbout(p, c.says))).sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 6),
  };
};
export const knownWords = (k: Known, unit: string): string[] => [
  ...k.steps.map((s) => `Counted, “${s.label}”: ${s.number ? `${s.number.value} (${s.number.source})` : (s.missing ?? "not measured")}`),
  ...k.tests.map((t) => `Tried: ${t.what}. ${t.cameSays}${t.ended ? ` ${t.ended.keep ? "Kept" : "Stopped"} by ${t.ended.by}.` : ""}`),
  ...k.tries.map((t) => `Beside it, “${t.name}” (${t.life}): ${t.got || "nothing yet"}`),
  ...k.paid.map((x) => `Paid ${cash(x.amount, unit)}: ${x.n} ${x.n === 1 ? "time" : "times"}, last on ${x.last}`),
  ...k.said.map((s) => `${s.who}, ${s.day}: ${s.says}`),
  ...k.changes.map((c) => `Changed on ${c.day}: ${c.says}`),
];
