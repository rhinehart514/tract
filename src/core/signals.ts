// What kinds of thing happen, and how much each one says. Whatever it cost someone to send is how much
// it means: money, then words, then a click. Pure, for the app and the server.

import { OUTCOME_KINDS, type OutcomeKind } from "./outcomes.ts";

export type Cost = "money" | "words" | "click" | "number";
export interface Sort {
  // As a flow writes it, in a person's words: "Someone pays".
  says: string;
  cost: Cost;
  // Days until acting on it is too late to matter.
  fresh: number;
}
// Tract's own, each with its own way in and its own proof. Anyone can file any other word as an event.
export const SORTS: Record<string, Sort> = {
  found: { says: "Someone says they have the problem", cost: "words", fresh: 14 },
  fell: { says: "A number falls", cost: "number", fresh: 14 },
  rose: { says: "A number rises", cost: "number", fresh: 14 },
  payment: { says: "Someone pays", cost: "money", fresh: 30 },
  donation: { says: "Someone donates", cost: "money", fresh: 30 },
  reply: { says: "Someone replies", cost: "words", fresh: 3 },
  call: { says: "Someone gets on a call", cost: "words", fresh: 7 },
  booking: { says: "Someone books", cost: "words", fresh: 7 },
  listing: { says: "Someone lists something", cost: "words", fresh: 7 },
  cancel: { says: "Someone cancels", cost: "words", fresh: 7 },
  signup: { says: "Someone signs up", cost: "words", fresh: 7 },
  subscriber: { says: "Someone subscribes", cost: "click", fresh: 7 },
  install: { says: "Someone installs it", cost: "click", fresh: 7 },
  // Somebody on a list a flow was given: there to be worked through, however long ago it was written.
  row: { says: "Someone on your list", cost: "number", fresh: 3650 },
  day: { says: "A new day", cost: "number", fresh: 1 },
  week: { says: "A new week", cost: "number", fresh: 7 },
  visit: { says: "Someone visits", cost: "click", fresh: 2 },
};
const OTHER: Omit<Sort, "says"> = { cost: "words", fresh: 7 };
export const sortOf = (sort: string): Sort => (Object.hasOwn(SORTS, sort) ? SORTS[sort] : undefined) ?? { ...OTHER, says: sort.split("/").pop()?.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) ?? sort };
// The clock, not anything anyone did: worked out as each pass needs it, never kept or listed.
export const isClock = (sort: string): sort is "day" | "week" => sort === "day" || sort === "week";
export const isResult = (sort: string): sort is OutcomeKind => (OUTCOME_KINDS as readonly string[]).includes(sort);
export const isTracts = (sort: string): boolean => Object.hasOwn(SORTS, sort) || isResult(sort);
export const SORT = /^(?:[a-z][a-z0-9-]{0,39}|[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[a-z0-9-]{1,60})$/;
