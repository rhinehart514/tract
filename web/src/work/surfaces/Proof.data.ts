// Sorting what's known about a thing into what a page backs, what's only said and what nobody checked.

import type { Thing, Value } from "../../../../src/protocol/types.ts";

// Said by whoever wrote the thing down: a guess until a page says it.
const VIEWS = ["who", "pays", "price", "wrong", "because"];

export interface Backing {
  for: Thing[];
  against: Thing[];
  unchecked: Thing[];
  views: (Value & { value: string | number })[];
  happened: Thing[];
}
export const backingOf = (thing: Thing, inside: Thing[], also: Thing[]): Backing => {
  const all = [...new Map([thing, ...inside, ...also].map((t) => [t.at, t])).values()].filter((t) => t.state?.id !== "away");
  const evidence = all.filter((t) => t.kind === "evidence");
  return {
    for: evidence.filter((t) => t.state?.id === "for"),
    against: evidence.filter((t) => t.state?.id === "against"),
    // Brought, but Cofork hasn't found the words on the page: it counts for nothing yet.
    unchecked: evidence.filter((t) => t.state?.id !== "for" && t.state?.id !== "against"),
    views: (thing.values ?? []).flatMap((v) => (VIEWS.includes(v.id) && v.value !== null && v.value !== "" ? [{ ...v, value: v.value }] : [])),
    happened: all.filter((t) => t.at !== thing.at && (t.kind === "change" || t.kind === "break" || t.kind === "lesson")),
  };
};
