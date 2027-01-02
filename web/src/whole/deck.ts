// What takes the lead, one thing at a time: every move worth making (src/core/moves.ts) as cards, with
// each message and each post its own, because a yes covers the words that were read and no others; and what
// the picture itself shows, something failing or an agent waiting. Somebody who wrote comes first, then
// what's failing, then an agent's question, then the rest as they're ranked, and who to go after last. Pure.

import { brandsIn, type BrandId } from "../../../src/core/brands.ts";
import type { Item, Move, Theirs } from "../../../src/core/moves.ts";
import type { Brought, CaptainData } from "../../../src/core/captainview.ts";
import type { Piece } from "../../../src/core/picture.ts";
import type { Counted, Facts, Whole } from "../../../src/core/picturefacts.ts";
import type { Thing } from "../../../src/protocol/types.ts";

export type Ready =
  | { is: "answer" | "post"; key: string; at: string; space: string; says: string; words: string; move: Move; place?: BrandId | undefined; theirs?: Theirs | undefined; wake?: string | undefined }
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
      if (m.kind === "post" && m.items.length) return m.items.map((i) => ({ is: "post", key: i.at, at: i.at, space: spaceIn(i.at), says: i.says, words: i.shows, move: m, place: i.place, theirs: i.theirs, wake: i.wake ?? i.at }));
      // Each has its own yes, over its own words.
      if (EACH.has(m.kind) && m.items.length && m.items.every((i) => i.press[0]?.is === "answer")) return m.items.map((i) => ({ is: "answer", key: askOf(i), at: i.at, space: spaceIn(i.at), says: i.says, words: i.shows, move: m, place: i.place, theirs: i.theirs, wake: i.wake }));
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
// ---- with what the picture shows

export interface Waiting {
  at: string;
  agent: string;
  title: string;
  part: string | null;
}
export type Lead =
  | Ready
  | { is: "failing"; key: string; space: string; piece: Piece; errors: Counted }
  | { is: "checks"; key: string; space: string; failed: string[]; url: string }
  | { is: "agent"; key: string; space: string; coder: Waiting }
  // What the captain finished, what it's in the middle of, and the offer to turn it on.
  | { is: "brought"; key: string; space: string; move: Brought; waiting: number }
  | { is: "going"; key: string; space: string; title: string; says: string; first: boolean }
  | { is: "offer"; key: string; space: string }
  | { is: "captain"; key: string; space: string; says: string; at: string; answer: boolean }
  | { is: "who"; key: string; space: string };

const turn = (c: Lead): number => {
  // What you asked it is answered first. What it brings by itself goes after somebody who wrote.
  if (c.is === "captain") return c.answer ? -1 : 0.5;
  // Somebody who wrote is waiting, so they go before what it finished.
  if (c.is === "brought") return 0.4;
  if (c.is === "offer") return -0.5;
  // Just turned on, or unable to start: that's what they're looking for. Any other day it stays out of the way.
  if (c.is === "going") return c.first ? -0.5 : 8;
  if (c.is === "answer" || c.is === "post") return c.theirs?.words ? 0 : c.move.kind === "asked" ? 3 : 4;
  if (c.is === "failing" || c.is === "checks") return 1;
  if (c.is === "agent") return 2;
  if (c.is === "who") return 9;
  const k = c.move.kind;
  return k === "money" || k === "waits-on-you" ? 0 : k === "untrue" || k === "fell" ? 1 : k === "asked" || k === "your-ask" ? 3 : 4;
};
export interface Shown {
  space: string;
  pieces: readonly Piece[];
  facts: Readonly<Record<string, Facts>>;
  whole: Whole | null;
  waiting: readonly Waiting[];
  // What the product's captain last said, when there is one.
  captain?: { id: number; says: string; at: string; because: string } | null;
  // How it stands, and whether it's still to be offered.
  led?: CaptainData | null;
  offer?: boolean;
}
export const goingWords = (c: CaptainData): { title: string; says: string } =>
  c.trouble ? { title: "The captain couldn’t start", says: `${c.trouble.replace(/[^.!?]$/, "$&.")} It tries again every couple of minutes.` }
  : c.is === "reading" ? { title: c.read ? "Reading what changed" : "Reading the whole product", says: c.read ? "So what it does next fits the code as it is now." : "Every part of it, what it’s for and what’s missing. Then it starts on the best thing to do." }
  : c.doing ? { title: c.doing.title, says: `${c.doing.says} An agent is on it now, and it comes to you finished.` }
  : c.is === "thinking" ? { title: "Working out what to do next", says: c.next[0] ? `Next on its list: ${c.next[0].title}.` : "From everything it knows about the product." }
  : c.is === "limit" ? { title: "It’s used what you allow in a day", says: c.next[0] ? `Next on its list: ${c.next[0].title}. It starts when there’s money for it again.` : "It goes on as the day’s use runs off." }
  : { title: "Nothing needs you", says: c.next[0] ? `Next on its list: ${c.next[0].title}.` : "The captain is watching, and brings you the next thing when there’s one worth it." };
export const leadsOf = (ready: readonly Ready[], p: Shown | null, gone: ReadonlySet<string> = new Set()): Lead[] => {
  const seen: Lead[] = [...ready];
  if (p) {
    for (const piece of p.pieces) {
      const errors = p.facts[piece.key]?.errors;
      if (errors && errors.value > 0) seen.push({ is: "failing", key: `failing ${piece.key} ${errors.value} ${errors.through}`, space: p.space, piece, errors });
    }
    if (p.whole?.checks.is === "failed") seen.push({ is: "checks", key: `checks ${p.whole.checks.url || p.whole.checks.at}`, space: p.space, failed: p.whole.checks.failed, url: p.whole.checks.url });
    for (const coder of p.waiting) seen.push({ is: "agent", key: `agent ${coder.at} ${coder.title}`, space: p.space, coder });
    if (p.captain) seen.push({ is: "captain", key: `captain ${p.captain.id}`, space: p.space, says: p.captain.says, at: p.captain.at, answer: p.captain.because === "answer" });
    const led = p.led;
    const on = led && led.is !== "off" && led.is !== "paused";
    if (led?.move) seen.push({ is: "brought", key: `move ${led.move.id} ${led.move.says}`, space: p.space, move: led.move, waiting: led.waiting });
    if (led?.is === "off" && p.offer) seen.push({ is: "offer", key: "offer", space: p.space });
    if (on && !led.move) seen.push({ is: "going", key: led.trouble ? "going stuck" : `going ${led.is} ${led.doing?.id ?? ""}`, space: p.space, ...goingWords(led), first: Boolean(led.trouble) || (led.read === null && led.is === "reading") });
    // It looks for who else would want this by itself, so that's only offered where it's off.
    if (!on) seen.push({ is: "who", key: "who", space: p.space });
  }
  return seen.map((c, i) => ({ c, i })).filter((x) => !gone.has(x.c.key)).sort((a, b) => turn(a.c) - turn(b.c) || a.i - b.i).map((x) => x.c);
};
// What a lead says in one line, for the list of all of them.
export const lineOf = (c: Lead, business: string): string =>
  c.is === "failing" ? `${c.piece.name}: ${c.errors.value.toLocaleString("en-US")} ${c.errors.what}`
  : c.is === "checks" ? "Checks failed on the last merge"
  : c.is === "agent" ? `${c.coder.agent} is waiting for you`
  : c.is === "brought" ? c.move.title
  : c.is === "going" ? c.title
  : c.is === "offer" ? "Turn on the captain"
  : c.is === "captain" ? `Captain: ${c.says}`
  : c.is === "who" ? "Who to go after next"
  : (c.is === "answer" || c.is === "post") && c.theirs ? `${c.theirs.who} ${c.is === "post" ? "gets your answer" : "wrote"}`
  : rowOf(c, business).title;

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
