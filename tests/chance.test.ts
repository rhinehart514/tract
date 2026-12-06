// A bet's chance of passing: a Poisson rate with a gamma posterior, checked against fixed cases.

import { describe, expect, it } from "vitest";
import { chanceToGet, likelyRange, oddsWords, sameDates, tooEarly } from "../src/core/chance.ts";
import { paceOf, paceWords } from "../src/core/bet.ts";

describe("the chance of passing", () => {
  it("3 counted in 14 days, 7 more needed in 14: about 1 in 8, not 'on pace for 6'", () => {
    const p = chanceToGet(3, 14, 14, 7);
    // Negative binomial r = 3.5, p = 1/2: P(X >= 7) = 0.12774… (checked by summing the series).
    expect(p).toBeCloseTo(0.1277, 3);
    expect(oddsWords(p)).toBe("about 1 in 8");
    const pace = paceOf({ n: 3, of: 10, start: "2027-01-01", by: "2027-01-29" }, "2027-01-15");
    expect(pace).toMatchObject({ verdict: "behind", projected: 6 });
    expect(paceWords(pace)).toBe("About 1 in 8 chance of reaching 10 by Jan 29. 3 so far, in 14d.");
  });

  it("matches fixed cases", () => {
    // Nothing more needed: certain. No days left: none.
    expect(chanceToGet(5, 10, 10, 0)).toBe(1);
    expect(chanceToGet(5, 10, 0, 1)).toBe(0);
    // Exactly on a straight-line pace, the chance is near even, a bit over: the spread is skewed up.
    expect(chanceToGet(10, 10, 10, 10)).toBeGreaterThan(0.45);
    expect(chanceToGet(10, 10, 10, 10)).toBeLessThan(0.6);
    // Zero in 14 days and 10 needed in 14: almost no chance, but not exactly none.
    const zero = chanceToGet(0, 14, 14, 10);
    expect(zero).toBeGreaterThan(0);
    expect(zero).toBeLessThan(0.01);
    // More counts at the same rate make it surer: 30 in 30 days needing 20 in 30 beats 3 in 3 needing 2 in 3.
    expect(chanceToGet(30, 30, 30, 20)).toBeGreaterThan(chanceToGet(3, 3, 3, 2));
    // Big counts don't underflow.
    expect(chanceToGet(50_000, 30, 30, 40_000)).toBeCloseTo(1, 6);
  });

  it("gives where the count likely ends, the middle 80%", () => {
    const [lo, hi] = likelyRange(3, 14, 14);
    expect(lo).toBeGreaterThanOrEqual(3);
    expect(lo).toBeLessThanOrEqual(5);
    expect(hi).toBeGreaterThanOrEqual(8);
    expect(hi).toBeLessThanOrEqual(10);
    expect(likelyRange(3, 14, 0)).toEqual([3, 3]);
  });

  it("says too early below a minimum of evidence", () => {
    expect(tooEarly(10, 2)).toBe(true);
    expect(tooEarly(2, 6)).toBe(true);
    expect(tooEarly(3, 3)).toBe(false);
    expect(tooEarly(0, 7)).toBe(false);
  });

  it("puts odds in plain words, rough on purpose", () => {
    expect(oddsWords(0.01)).toBe("less than 1 in 50");
    expect(oddsWords(0.05)).toBe("about 1 in 20");
    expect(oddsWords(1 / 21)).toBe("about 1 in 20");
    expect(oddsWords(1 / 13)).toBe("about 1 in 15");
    expect(oddsWords(0.2)).toBe("about 1 in 5");
    expect(oddsWords(0.3)).toBe("about 3 in 10");
    expect(oddsWords(0.5)).toBe("about 1 in 2");
    expect(oddsWords(0.72)).toBe("about 7 in 10");
    expect(oddsWords(0.92)).toBe("about 9 in 10");
    expect(oddsWords(0.96)).toBe("about 19 in 20");
    expect(oddsWords(0.99)).toBe("better than 49 in 50");
  });
});

describe("comparing tests", () => {
  it("only head to head over the same dates", () => {
    expect(sameDates([{ start: "2027-01-01", by: "2027-01-31" }, { start: "2027-01-02", by: "2027-01-31" }])).toBe(true);
    expect(sameDates([{ start: "2027-01-01", by: "2027-01-31" }, { start: "2027-01-20", by: "2027-02-20" }])).toBe(false);
    expect(sameDates([{ start: null, by: "2027-01-31" }, { start: "2027-01-01", by: "2027-01-31" }])).toBe(false);
  });
});
