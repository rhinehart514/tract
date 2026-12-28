// An idea as the table needs it: what stands for and against it, what it could earn and what it costs,
// read off the values every client gets. Nothing here is kept, and the order is src/core/ideas.ts's.

import { useMemo } from "react";
import { setBack, strongerFirst, whyFirst, workOut, type Standing, type Sums } from "@core/ideas.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { useOnce } from "@/lib/protocol";

export interface Idea extends Standing {
  at: Address;
  thing: Thing;
  sums: Sums | null;
  // The price in a few words, when it starts with one: "$60 a person".
  price: string;
  back: boolean;
  away: boolean;
  // The piece of work an agent is on it in.
  work: Address | null;
  goal: Address | null;
}

export const said = (t: Thing, id: string): string => ((v) => (typeof v === "string" ? v : ""))(t.values?.find((v) => v.id === id)?.value);
const num = (t: Thing, id: string): number | null => ((v) => (typeof v === "number" ? v : null))(t.values?.find((v) => v.id === id)?.value);
export const linkTo = (t: Thing, as: string): Address | null => t.links?.find((l) => l.as === as)?.to ?? null;
export const workOn = (t: Thing): Address | null => linkTo(t, "an agent is on it");

const PRICE = /^(?:about |around |from |~)?[$£€]\s?[\d.,]*\d(?:\s*[-–]\s*[$£€]?[\d.,]*\d)?(?:\s+(?:an?|per|each)(?:\s+[\p{L}-]+)?)?/iu;
export const readIdea = (t: Thing): Idea => {
  const [people, buy, price, cost] = ["people", "buy", "price", "cost"].map((k) => num(t, `sum-${k}`));
  const sums = people !== null && people !== undefined && buy != null && price != null && cost != null ? { people, buy, price, cost } : null;
  const standing: Standing = { for: num(t, "for") ?? 0, against: num(t, "against") ?? 0, left: sums ? workOut(sums).left : null };
  return { ...standing, at: t.at, thing: t, sums, price: PRICE.exec(said(t, "price"))?.[0] ?? "", back: setBack(standing), away: t.state?.id === "away", work: workOn(t), goal: linkTo(t, "for") };
};

export interface Ranked {
  ideas: Idea[];
  away: Idea[];
  // Why the first is first, in words; null when nothing sets it apart, and then none is drawn bigger.
  why: string | null;
}
export const rank = (things: Thing[]): Ranked => {
  const all = things.map(readIdea);
  const ideas = all.filter((i) => !i.away).sort(strongerFirst);
  return { ideas, away: all.filter((i) => i.away), why: whyFirst(ideas) };
};

// What pages say, by the idea it's about: each page once, and only where Tract found the words, which is
// how they're counted.
export interface Slips {
  for: Thing[];
  against: Thing[];
}
export const NO_SLIPS: Slips = { for: [], against: [] };
export const pageOf = (t: Thing): string => t.open?.url.replace(/#.*$/, "") ?? t.at;
export const slipsOf = (things: Thing[]): Slips => {
  const pages = (way: string) => [...Map.groupBy(things.filter((t) => t.state?.id === way), pageOf).values()].flatMap((ts) => ts.slice(0, 1));
  return { for: pages("for"), against: pages("against") };
};
// Every page quoted in a space (or everywhere), looked at again when what's on screen changes.
export const useSlips = (space: string | null, tick: number): Map<Address, Slips> => {
  const { seen } = useOnce(space === null ? null : { ...(space ? { at: space } : {}), kind: "evidence", limit: 200 }, tick);
  return useMemo(() => new Map([...Map.groupBy(seen?.groups.flatMap((g) => g.things) ?? [], (t) => linkTo(t, "about") ?? "")].map(([at, ts]) => [at, slipsOf(ts)])), [seen]);
};
