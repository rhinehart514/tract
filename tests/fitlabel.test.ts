import { describe, expect, it } from "vitest";
import { INDEX, limitLabel, limitSays, limitOf } from "../src/core/distribution.ts";

describe("a limit's label says whether the words fit", () => {
  const x = limitOf("post", "post_len");
  it("says Doesn't fit X when over, and Fits X when under", () => {
    expect(limitSays(x, 304)).toBe("Doesn't fit X: 304/280");
    expect(limitSays(x, 200)).toBe("Fits X: 200/280");
    expect(limitLabel(x, 281)).toBe("Doesn't fit X");
    expect(limitLabel(x, 280)).toBe("Fits X");
  });
  it("turns a fits in the middle of a label too, and keeps the unit on other limits", () => {
    expect(limitLabel(limitOf("email", "subject_len"), 999)).toBe("Subject doesn't fit a phone");
    const headline = INDEX.hero.limits.find((l) => l.id === "headline_words");
    if (!headline) throw new Error("no headline limit");
    expect(limitSays(headline, 12)).toBe("Headline: 12/10 words");
  });
});
