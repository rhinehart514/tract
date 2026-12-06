// The numbers strip only flags a drop that's more than a small count's wobble.
import { describe, expect, it } from "vitest";
import { chanceOfDrop, halfBinomialCdf, realDrop } from "../src/core/noise.ts";
import { quoted, unquote } from "../src/core/claimtext.ts";

describe("noise check on a falling number", () => {
  it("computes the binomial tail exactly for small counts", () => {
    // 5 then 4: P(X <= 4 | n = 9, p = 1/2) = 256 / 512.
    expect(halfBinomialCdf(4, 9)).toBeCloseTo(0.5, 10);
    // 10 then 5: (1 + 15 + 105 + 455 + 1365 + 3003) / 2^15.
    expect(chanceOfDrop(10, 5)).toBeCloseTo(4944 / 32768, 10);
    expect(halfBinomialCdf(-1, 4)).toBe(0);
    expect(halfBinomialCdf(4, 4)).toBe(1);
  });

  it("agrees with the normal curve for large counts", () => {
    // Just under the switch (exact sum) and just over it (normal curve), the same fall reads the same.
    const exact = halfBinomialCdf(2450, 5000);
    expect(exact).toBeCloseTo(0.0807, 3);
    expect(Math.abs(halfBinomialCdf(2451, 5002) - exact)).toBeLessThan(0.002);
  });

  it("calls a small count's dip noise and a big fall real", () => {
    expect(realDrop(5, 4)).toBeNull();
    expect(realDrop(10, 5)).toBeNull();
    expect(realDrop(41, 22)).toBe(46);
    expect(realDrop(200, 150)).toBe(25);
    // Under a fifth is never shown, however sure.
    expect(realDrop(10_000, 8_500)).toBeNull();
  });

  it("uses the plain fifth for numbers that aren't counts, and ignores rises", () => {
    expect(realDrop(5.5, 4.2)).toBe(24);
    expect(realDrop(4, 5)).toBeNull();
    expect(realDrop(0, 0)).toBeNull();
    expect(realDrop(null, 3)).toBeNull();
  });
});

describe("quote marks", () => {
  it("never doubles a label's own quote marks", () => {
    expect(unquote('"Who\'s hiring?"')).toBe("Who's hiring?");
    expect(unquote("“Who's hiring?”")).toBe("Who's hiring?");
    expect(quoted('"Who\'s hiring?"')).toBe("“Who's hiring?”");
    expect(unquote("Agencies' clients")).toBe("Agencies' clients");
  });
});
