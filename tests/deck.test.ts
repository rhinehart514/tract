// Home's pile (web/src/desk/deck.ts): one card for each yes, over the words it covers and no others.

import { describe, expect, it } from "vitest";
import type { Move } from "../src/core/moves.ts";
import type { Thing } from "../src/protocol/types.ts";
import { deckOf, placeOf, rowOf, runsOf, weekOf } from "../web/src/desk/deck.ts";

const move = (m: Partial<Move>): Move => ({ id: "m", space: "shop", kind: "read", move: "", why: "", label: "", press: [], open: null, items: [], cost: { usd: 0, says: "" }, ...m }) as unknown as Move;
const said = (at: string, digest = "d1") => ({ at, shows: "", says: `Words at ${at}`, press: [{ is: "answer", to: at, digest }] });
const flow = (values: [string, number | string, string?][]): Thing => ({ at: "shop/flow/f", kind: "flow", name: "f", values: values.map(([id, value, unit]) => ({ id, name: id, value, ...(unit ? { unit } : {}) })) }) as unknown as Thing;

describe("what's ready", () => {
  it("gives each message its own card, in the business it belongs to", () => {
    const deck = deckOf([move({ items: [said("shop/wake/1"), said("bakery/wake/2")] as Move["items"] })]);
    expect(deck.map((c) => [c.is, c.space])).toEqual([["answer", "shop"], ["answer", "bakery"]]);
  });

  it("keeps an answered card away, and brings it back when the words are written again", () => {
    const was = [move({ items: [said("shop/wake/1")] as Move["items"] })];
    const gone = new Set(deckOf(was).map((c) => c.key));
    expect(deckOf(was, gone)).toEqual([]);
    expect(deckOf([move({ items: [said("shop/wake/1", "d2")] as Move["items"] })], gone)).toHaveLength(1);
  });

  it("gives a change one card, and another once the drawing under it moved", () => {
    const change = (was: string) => move({ kind: "flow", change: { id: "nudge", at: "shop/flow/f", was } as unknown as NonNullable<Move["change"]> });
    const gone = new Set(deckOf([change("a")]).map((c) => c.key));
    expect(deckOf([change("a")], gone)).toEqual([]);
    expect(deckOf([change("b")], gone)).toMatchObject([{ is: "change" }]);
  });

  it("says the place a row is about: where they came from, or the tool a move names", () => {
    const place = (m: Move) => deckOf([m]).map((c) => placeOf(c, rowOf(c, "")));
    expect(place(move({ items: [{ ...said("shop/wake/1"), place: "reddit" }] as Move["items"] }))).toEqual(["reddit"]);
    expect(place(move({ items: [said("shop/wake/1")] as Move["items"] }))).toEqual([null]);
    expect(place(move({ kind: "missing", move: "Write the price", why: "Stripe is in it, and no price could be found." }))).toEqual(["stripe"]);
  });

  it("keeps posts apart, and everything else as one move", () => {
    const deck = deckOf([move({ id: "p", kind: "post", items: [{ at: "shop/post/1", says: "A", press: [] }, { at: "shop/post/2", says: "B", press: [] }] as unknown as Move["items"] }), move({ id: "x", kind: "flow" })]);
    expect(deck.map((c) => c.is)).toEqual(["post", "post", "move"]);
  });
});

describe("how a card reads as a row", () => {
  const row = (says: string, shows = "", business = "Demo Shop") => rowOf(deckOf([move({ why: "They're written.", items: [{ at: "shop/wake/1", says, shows, press: [{ is: "answer", to: "shop/wake/1", digest: "d" }] }] as unknown as Move["items"] })])[0] as never, business);
  it("says who it's for, then the words, and never the business twice", () => {
    expect(row("Demo Shop: To Dee P.: “Yes, you can\n\nclaim it.”")).toEqual({ title: "To Dee P.", sub: "Yes, you can claim it." });
    expect(row("To Dee P.: “Yes.”")).toEqual({ title: "To Dee P.", sub: "Yes." });
    expect(row("Post to Nia H.", "Hi, lovely\nto meet you.")).toEqual({ title: "Post to Nia H.", sub: "Hi, lovely to meet you." });
    expect(row("New words: “Cakes”")).toEqual({ title: "New words: “Cakes”", sub: "They're written." });
  });
  it("keeps the order they're ranked in, under a heading for each run", () => {
    const deck = deckOf([move({ items: [said("a/w/1"), said("a/w/2")] as Move["items"] }), move({ id: "x", kind: "flow" }), move({ id: "y", items: [said("a/w/3")] as Move["items"] })]);
    expect(runsOf(deck).map((r) => [r.says, r.cards.length])).toEqual([["To read", 2], ["Next", 1], ["To read", 1]]);
  });
});

describe("what came of the week", () => {
  it("says money first, each kind on its own, then replies, then who came in, and nothing when there's nothing", () => {
    expect(weekOf([flow([["amount:7", 1200, "$"], ["won:7", 3]]), flow([["amount:7", 38.4, "$"]])])).toBe("$1,238 came in this week");
    expect(weekOf([flow([["amount:7", 10, "$"]]), flow([["amount:7", 90, "EUR"]])])).toBe("90 EUR and $10 came in this week");
    expect(weekOf([flow([["won:7", 1], ["won-as", "replied"], ["in:7", 9]])])).toBe("1 person replied this week");
    expect(weekOf([flow([["in:7", 9]])])).toBe("9 people came in this week");
    expect(weekOf([])).toBe("");
  });
});
