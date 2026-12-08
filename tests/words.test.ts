import { describe, expect, it } from "vitest";
import { findWords } from "../web/src/lib/words.ts";

describe("taking you to the words a check names", () => {
  const hero = { title: "Ship a static site to your own $5 box", body: "One command. HTTPS by Caddy, from $50 a year." };

  it("finds a number in the headline before the body, as a whole number", () => {
    expect(findWords(hero, "$5")).toEqual({ field: "title", from: 31, to: 33 });
    expect(findWords({ title: "", body: hero.body }, "$5")).toBeNull();
  });

  it("finds a name in the body, ignoring case", () => {
    expect(findWords(hero, "caddy")).toEqual({ field: "body", from: 22, to: 27 });
  });

  it("finds nothing for words that aren't there", () => {
    expect(findWords(hero, "Vercel")).toBeNull();
    expect(findWords(hero, "")).toBeNull();
  });
});
