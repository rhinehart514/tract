import { describe, expect, it } from "vitest";
import { readDate, suggestBet } from "../src/core/dates.ts";

describe("Typed dates", () => {
  const now = new Date(2026, 11, 4); // Dec 4, 2026
  it("reads a date with no year as the next time that day comes round", () => {
    expect(readDate("Jan 15", now)).toBe("2027-01-15");
    expect(readDate("Dec 20", now)).toBe("2026-12-20");
    expect(readDate("Dec 4", now)).toBe("2026-12-04");
    expect(readDate("Dec 3", now)).toBe("2027-12-03");
    expect(readDate("1/15", now)).toBe("2027-01-15");
  });
  it("keeps a year that's given, and ISO dates as they are", () => {
    expect(readDate("Jan 15, 2026", now)).toBe("2026-01-15");
    expect(readDate("2027-02-01", now)).toBe("2027-02-01");
  });
  it("is empty when cleared and null when it can't be read", () => {
    expect(readDate("  ", now)).toBe("");
    expect(readDate("next blursday", now)).toBeNull();
    expect(readDate("2027-13-45", now)).toBeNull();
  });
});

describe("A starting bet from the file", () => {
  const now = new Date(2026, 11, 4);
  it("reads the buyer and the price, with a test four weeks out", () => {
    expect(suggestBet({ audiences: [{ who: "Indie founders who sell with Stripe" }], offer: "A weekly revenue email. $12/mo.", pricingTiers: [] }, now)).toEqual({
      says: "Indie founders pay $12/mo",
      test: { by: "2027-01-01", pass: "10 paying indie founders" },
    });
  });
  it("keeps the whole unit of the price", () => {
    expect(suggestBet({ audiences: [{ who: "Landlords" }], offer: "Order the kit for $295 a kit, or $12 a month", pricingTiers: [] }, now)?.says).toBe("Landlords pay $295 a kit");
    expect(suggestBet({ audiences: [{ who: "Founders" }], offer: "$12 a month", pricingTiers: [] }, now)?.says).toBe("Founders pay $12 a month");
  });
  it("says nothing when the file has no buyer or no price yet", () => {
    expect(suggestBet({ audiences: [{ who: "Who pays, in one line: role, size, situation." }], offer: "$9", pricingTiers: [] }, now)).toBeNull();
    expect(suggestBet({ audiences: [{ who: "Landlords" }], offer: "No pricing exists yet.", pricingTiers: [] }, now)).toBeNull();
  });
});
