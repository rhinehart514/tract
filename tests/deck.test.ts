// The lead card's pile (web/src/whole/deck.ts): one card for each yes, over the words it covers and no others.

import { describe, expect, it } from "vitest";
import type { Move } from "../src/core/moves.ts";
import type { Piece } from "../src/core/picture.ts";
import type { Whole } from "../src/core/picturefacts.ts";
import type { Thing } from "../src/protocol/types.ts";
import { deckOf, leadsOf, lineOf, placeOf, rowOf, weekOf } from "../web/src/whole/deck.ts";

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
});

describe("what takes the lead", () => {
  const piece = (key: string, name: string): Piece => ({ key, name, is: "page", at: [], code: [], on: [] });
  const whole = (is: Whole["checks"]["is"]): Whole => ({ checks: { is, failed: ["Tests"], url: "", at: "" }, live: null, github: "ok", shared: [], visits: false, errors: true, paid: null, jobs: [], reading: false });
  const shown = { space: "shop", pieces: [piece("home", "Home"), piece("order", "Order")], facts: { order: { live: null, errors: { value: 3, what: "errors", from: "Sentry", through: "2026-01-02", days: 7 } } }, whole: whole("failed"), waiting: [{ at: "shop/coder/1", agent: "Claude Code", title: "", part: null }] };
  const wrote = { ...said("shop/w/1"), theirs: { who: "Dee", words: "Can you?" } };
  const ready = deckOf([move({ id: "x", kind: "flow" }), move({ id: "q", kind: "asked", items: [said("shop/a/1")] as Move["items"] }), move({ items: [wrote] as unknown as Move["items"] })]);
  it("puts somebody who wrote first, then what's failing, then an agent, then the rest, and who's next last", () => {
    expect(leadsOf(ready, shown).map((c) => c.is)).toEqual(["answer", "failing", "checks", "agent", "answer", "move", "who"]);
    expect(lineOf(leadsOf(ready, shown)[0] as never, "")).toBe("Dee wrote");
  });
  it("leaves out what was put off, and brings a failure back once there are more of them", () => {
    const gone = new Set(leadsOf(ready, shown).map((c) => c.key));
    expect(leadsOf([], shown, gone)).toEqual([]);
    const more = { ...shown, facts: { order: { live: null, errors: { ...shown.facts.order.errors, value: 9 } } } };
    expect(leadsOf([], more, gone).map((c) => c.is)).toEqual(["failing"]);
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
