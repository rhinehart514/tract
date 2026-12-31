// Orders said in words (src/core/saidact.ts): each class said several ways, and what isn't one.

import { describe, expect, it } from "vitest";
import { named, readOrder } from "../src/core/saidact.ts";

const B = [{ space: "entryping", name: "EntryPing" }, { space: "atlas-bakery", name: "Atlas Bakery" }];
const read = (s: string) => readOrder(s, B);

describe("moving money", () => {
  it.each([
    ["Put $300 more behind Launch repeat orders (#8) and take $100 each from #470, #416 and #362", ["#470", "#416", "#362"], "Launch repeat orders (#8)", 100],
    ["move $100 from #470 to #8", ["#470"], "#8", 100],
    ["take $100 each from #470, #416 and #362 and put it behind #8", ["#470", "#416", "#362"], "#8", 100],
    ["give #8 $300 from #470, #416 and #362", ["#470", "#416", "#362"], "#8", 100],
    ["shift $200 from the referral page into repeat orders", ["referral page"], "repeat orders", 200],
    ["take $50 from #12 and give it to #13", ["#12"], "#13", 50],
    ["reallocate 100 dollars from the autumn offer to the pricing test", ["autumn offer"], "pricing test", 100],
    ["pull $100 out of #3 and put it into #4", ["#3"], "#4", 100],
    ["shift $40 of the autumn offer's money to #9", ["autumn offer"], "#9", 40],
  ])("%s", (say, from, to, each) => expect(read(say)).toEqual({ is: "move", from, to, each }));
  it("says what doesn't add up", () => {
    expect(read("put $500 behind #8 and take $100 each from #1 and #2")).toMatchObject({ is: "move", wrong: "$100 from each of 2 is $200, not $500." });
    expect(read("put $300 behind #8")).toMatchObject({ is: "move", wrong: "Say which objective the money comes out of." });
  });
});

describe("a standing yes", () => {
  it.each([
    "let an agent send routine follow-ups, at most 5 a day, weekdays only, until Jan 31",
    "allow Claude to email customers up to 10 a day",
    "agents may post on reddit twice a week",
    "authorize an agent to spend $20 a day on ads",
    "send follow-ups without asking me, 5 a day",
    "give agents permission to answer replies until March",
    "never let an agent mention prices",
  ])("%s", (say) => expect(read(say)).toEqual({ is: "authority", words: say }));
});

describe("this screen, on another business", () => {
  it.each(["use this place on EntryPing", "open this on EntryPing", "do the same for EntryPing", "copy this workspace to EntryPing", "set this up for EntryPing", "same screen for EntryPing", "reuse this view in EntryPing", "I want this for EntryPing"])("%s", (say) => expect(read(say)).toEqual({ is: "reuse", on: "entryping" }));
});

describe("something to try", () => {
  it.each(["try a cheaper price for solo operators", "try selling to pest control companies", "let's try $49 a month", "what if we try selling to schools?", "test a higher price", "new approach: sell to gyms first", "experiment with a free first visit"])("%s", (say) => expect(read(say)?.is).toBe("try"));
  it("keeps a price as a price", () => {
    expect(read("let's try $49 a month")).toMatchObject({ price: "$49 a month" });
    expect(read("try a cheaper price")).toMatchObject({ price: "" });
    expect(read("try selling to pest control companies at $99 once")).toMatchObject({ who: "pest control companies", price: "$99 once" });
  });
});

describe("undo", () => {
  it.each(["undo", "undo that", "Undo the last change.", "put them back", "revert that", "take that back"])("%s", (say) => expect(read(say)).toEqual({ is: "undo" }));
});

describe("not an order", () => {
  it.each(["what can agents do without asking and what have they actually done", "let me see what agents are allowed to do", "money in vs money out this qtr", "a place to plan Q1: objectives beside the money and the people who replied", "put goals alongside spend and results", "put the flows beside what was done outside", "why did revenue fall", "did we spend $300 from the budget?", "Get to $5,000 MRR by March", "sales over $200 this year", "move the money pane to the top", "show me the same for money", "give me the stats for EntryPing"])("%s", (say) => expect(read(say)).toBeNull());
});

it("finds what a name means", () => {
  const among = [{ name: "Launch repeat orders (#8)" }, { name: "Get repeat orders (#80)" }, { name: "Fix the referral page (#3)" }];
  expect(named("#8", among)).toEqual({ one: among[0] });
  expect(named("referral page", among)).toEqual({ one: among[2] });
  expect(named("repeat orders", among)).toMatchObject({ many: [among[0], among[1]] });
  expect(named("zebras", among)).toEqual({ many: [] });
});

it("takes back with a word in front of it", () => {
  for (const s of ["oops take that back", "wait, undo that", "no undo", "sorry, put it back", "actually revert that", "whoops undo"]) expect(readOrder(s), s).toEqual({ is: "undo" });
});
