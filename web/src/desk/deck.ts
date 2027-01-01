// What's ready for the person, one at a time: every move worth making (src/core/moves.ts) as cards, with
// each message and each post its own, because a yes covers the words that were read and no others. Pure.

import { brandsIn, type BrandId } from "../../../src/core/brands.ts";
import type { Item, Move } from "../../../src/core/moves.ts";
import type { Thing } from "../../../src/protocol/types.ts";

export type Ready =
  | { is: "answer" | "post"; key: string; at: string; space: string; says: string; words: string; move: Move; place?: BrandId | undefined }
  | { is: "change"; key: string; space: string; move: Move; change: NonNullable<Move["change"]> }
  | { is: "move"; key: string; space: string; move: Move };

const spaceIn = (at: string): string => at.split("/")[0] ?? "";
// A yes to something already waiting. Written again, it's another one.
const askOf = (i: Item): string => ((p) => (p?.is === "answer" ? `${p.to} ${p.digest}` : i.at))(i.press[0]);

const EACH = new Set<Move["kind"]>(["read", "asked", "words", "changes"]);

export const deckOf = (moves: readonly Move[], gone: ReadonlySet<string> = new Set()): Ready[] =>
  moves
    .flatMap((m): Ready[] => {
      if (m.change) return [{ is: "change", key: `${m.id} ${m.change.id} ${m.change.was}`, space: m.space, move: m, change: m.change }];
      if (m.kind === "post" && m.items.length) return m.items.map((i) => ({ is: "post", key: i.at, at: i.at, space: spaceIn(i.at), says: i.says, words: i.shows, move: m, place: i.place }));
      // Each has its own yes, over its own words.
      if (EACH.has(m.kind) && m.items.length && m.items.every((i) => i.press[0]?.is === "answer")) return m.items.map((i) => ({ is: "answer", key: askOf(i), at: i.at, space: spaceIn(i.at), says: i.says, words: i.shows, move: m, place: i.place }));
      return [{ is: "move", key: m.id, space: m.space, move: m }];
    })
    .filter((c) => !gone.has(c.key));

// How a card reads as one row of the list: who or what it is, then the words themselves or the count
// behind it. The business is told beside it, so it's never in the name as well.
export const rowOf = (c: Ready, business: string): { title: string; sub: string } => {
  if (c.is === "change" || c.is === "move") return { title: c.move.move, sub: c.move.why };
  const says = business && c.says.startsWith(`${business}: `) ? c.says.slice(business.length + 2) : c.says;
  const to = /^(To .+?): “(.+?)”?$/s.exec(says);
  if (to) return { title: to[1] ?? says, sub: (to[2] ?? "").replace(/\s+/g, " ") };
  const words = c.words.replace(/\s+/g, " ").trim();
  return { title: says, sub: words && words !== says ? words : c.move.why };
};
// The outside place a row is about: where who it's for came from, or the tool a move names.
export const placeOf = (c: Ready, row: { title: string; sub: string }): BrandId | null => ((c.is === "answer" || c.is === "post") && c.place) || (brandsIn(c.is === "move" ? `${row.title}. ${row.sub}` : row.title)[0] ?? null);
// The list in runs of the same kind, in the order they're ranked.
const RUN = { change: "Changes", answer: "To read", post: "To send", move: "Next" } as const;
export const runsOf = (deck: readonly Ready[]): { says: string; cards: Ready[] }[] =>
  deck.reduce<{ says: string; cards: Ready[] }[]>((runs, c) => {
    const last = runs.at(-1);
    if (last?.says === RUN[c.is]) last.cards.push(c);
    else runs.push({ says: RUN[c.is], cards: [c] });
    return runs;
  }, []);

export const numberOf = (t: Thing, id: string): number => ((v) => (typeof v === "number" ? v : 0))(t.values?.find((v) => v.id === id)?.value);
export const wordsOf = (t: Thing, id: string): string => ((v) => (typeof v === "string" ? v : ""))(t.values?.find((v) => v.id === id)?.value);

// What came of the last week, in one line: money if there was any, else the best that happened.
export const weekOf = (flows: readonly Thing[]): string => {
  const sums = new Map<string, number>();
  for (const f of flows) {
    const v = f.values?.find((x) => x.id === "amount:7");
    if (typeof v?.value === "number" && v.value > 0) sums.set(v.unit ?? "$", (sums.get(v.unit ?? "$") ?? 0) + v.value);
  }
  const money = [...sums].sort((a, b) => b[1] - a[1]).map(([unit, n]) => ((x) => (unit === "$" ? `$${x}` : `${x} ${unit}`))(Math.round(n).toLocaleString("en-US")));
  if (money.length) return `${money.join(" and ")} came in this week`;
  const count = (n: number, did: string) => `${n === 1 ? "1 person" : `${n} people`} ${did} this week`;
  const replied = flows.filter((f) => wordsOf(f, "won-as") === "replied").reduce((n, f) => n + numberOf(f, "won:7"), 0);
  if (replied) return count(replied, "replied");
  const people = flows.reduce((n, f) => n + numberOf(f, "in:7"), 0);
  return people ? count(people, "came in") : "";
};
