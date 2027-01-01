// What somebody said lands on the part it's about, however they said it.

import { describe, expect, it } from "vitest";
import { isAbout } from "../src/core/known.ts";

const price = { kind: "price", name: "$49 a box", says: "Paid once" } as const;
const make = { kind: "make", name: "Making it", says: "What one costs you" } as const;
const offer = { kind: "offer", name: "Bike repair kit", says: "Fix a puncture at the roadside in five minutes" } as const;
const who = { kind: "who", name: "Commuters", says: "Who it's for" } as const;

describe("what people said is put with its part", () => {
  it.each(["That's $40 more than the other one", "Honestly it's too expensive for us", "We can't afford that right now", "Is there a discount if I take ten?", "I'd pay for that tomorrow", "It's not in the budget this year", "Worth it, I'd buy again"])("about the price: %s", (s) => expect(isAbout(price, s)).toBe(true));
  it.each(["It arrived two days late", "The clip broke on day one", "I want a refund", "Loved it, thank you", "You sent the wrong size", "Still waited a week for delivery"])("about what they got: %s", (s) => expect(isAbout(make, s)).toBe(true));
  it.each(["I had a puncture at the roadside", "Does the repair kit fit a small bike?", "Took five minutes to fix"])("about the promise: %s", (s) => expect(isAbout(offer, s)).toBe(true));
  it("finds who it's for by their name, in one or many", () => {
    for (const s of ["As a commuter I'd use this daily", "My team are all commuters"]) expect(isAbout(who, s)).toBe(true);
  });
  it.each(["Thanks, talk next week", "Can you call me on Monday?", "Who should I speak to?", "Looks nice", "Please take me off the list"])("about none of them: %s", (s) => {
    for (const p of [price, make, offer, who]) expect(isAbout(p, s)).toBe(false);
  });
});
