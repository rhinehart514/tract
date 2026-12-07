import { describe, expect, it } from "vitest";
import { clip, oneLine, slugify } from "../src/core/text.ts";

describe("Shared string helpers", () => {
  it("makes one line", () => {
    expect(oneLine("  a\n\n b\t c ")).toBe("a b c");
  });

  it("clips at a word", () => {
    expect(clip("short", 10)).toBe("short");
    expect(clip("the quick brown fox", 12)).toBe("the quick…");
  });

  it("slugs words, cut at the limit", () => {
    expect(slugify("  Hello, World!  ")).toBe("hello-world");
    expect(slugify("!!!")).toBe("");
    expect(slugify("ab cd", 3)).toBe("ab-");
    expect(slugify("a".repeat(60))).toHaveLength(40);
    expect(slugify("a".repeat(60), Infinity)).toHaveLength(60);
  });
});
