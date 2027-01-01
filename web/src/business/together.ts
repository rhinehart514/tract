// Every business together, in what's said over them and how the day's agent money moves between them. Pure.

import type { Lineup } from "../../../src/core/lineup.ts";

const and = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

// What broke first, then the ones where the most came in, and the ones nobody reads last.
export const ordered = (l: Pick<Lineup, "businesses">): Lineup["businesses"] =>
  [...l.businesses].sort((a, b) => Number(b.is === "broke") - Number(a.is === "broke") || Number(b.read) - Number(a.read) || (b.in ?? 0) - (a.in ?? 0) || a.name.localeCompare(b.name));

// The one or two things worth saying first about all of them.
export const headline = (l: Pick<Lineup, "businesses">): string => {
  const bs = l.businesses;
  if (bs.length === 1) return bs[0]?.holds ?? "";
  const broke = bs.filter((b) => b.is === "broke");
  const paid = bs.filter((b) => b.in !== null);
  return [
    broke.length > 2 ? `${broke.length} businesses have fallen lately.` : broke.length ? `${and(broke.map((b) => b.name))} fell lately.` : "",
    !paid.length ? "No business counts a payment yet." : paid.length < bs.length ? `${paid.length} of ${bs.length} count what's paid.` : "",
  ].filter(Boolean).join(" ") || "Every business, side by side.";
};

const nickel = (n: number) => Math.round(Math.floor(n * 20 + 1e-6)) / 20;
// Giving one business more of the day: when the others' shares leave no room, they give it up in
// proportion, so what's on screen never adds up to more than the day.
export const rebalance = (shares: Record<string, number>, space: string, usd: number, daily: number): Record<string, number> => {
  const mine = Math.min(daily, Math.max(0, nickel(usd)));
  const others = Object.entries(shares).filter(([s, v]) => s !== space && v > 0);
  const taken = others.reduce((n, [, v]) => n + v, 0);
  const room = daily - mine;
  const keep = taken > room + 1e-9 ? (v: number) => nickel((v * room) / taken) : (v: number) => v;
  return { ...Object.fromEntries(others.map(([s, v]) => [s, keep(v)])), [space]: mine };
};
// What would have to be said to get from one split to another: what's given up first, so there's room.
export const movesBetween = (from: Record<string, number>, to: Record<string, number>): { space: string; usd: number; was: number }[] =>
  [...new Set([...Object.keys(from), ...Object.keys(to)])]
    .map((space) => ({ space, usd: to[space] ?? 0, was: from[space] ?? 0 }))
    .filter((m) => Math.abs(m.usd - m.was) > 1e-9)
    .sort((a, b) => a.usd - a.was - (b.usd - b.was));
