import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dayOf, daysLeft, localDay, momentOf, readDate, shortDay, suggestBet } from "../src/core/dates.ts";
import { after } from "../src/core/thread.ts";
import { daysLeftOf } from "../src/core/decide.ts";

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

describe("Today and days left", () => {
  it("is the person's local day, even late in the evening when it's already tomorrow in UTC", () => {
    const evening = new Date(2026, 11, 6, 23, 30); // Dec 6, 11:30pm where the person is
    expect(localDay(evening)).toBe("2026-12-06");
    expect(localDay(evening.getTime())).toBe("2026-12-06");
    expect(localDay(new Date(2026, 11, 7, 0, 10))).toBe("2026-12-07");
  });

  it("counts days left the same at any hour of the day, and the same way the server ranks them", () => {
    // RodentRadar's bet: Feb 15, seen on Dec 6. The CLI said 71 and the app 72; it's 71.
    for (const hour of [0, 9, 18, 23]) expect(daysLeft("2027-02-15", new Date(2026, 11, 6, hour, 59))).toBe(71);
    expect(daysLeft("2027-02-15", new Date(2026, 11, 6, 12))).toBe(daysLeftOf("2027-02-15", "2026-12-06"));
    expect(daysLeft("2026-12-06", new Date(2026, 11, 6, 23))).toBe(0);
    expect(daysLeft("2026-12-01", new Date(2026, 11, 6))).toBe(-5);
    expect(daysLeft("", new Date())).toBeNull();
    expect(daysLeft("not a date", new Date())).toBeNull();
  });
});

// The database stamps UTC with no zone. Read as local, someone found minutes before you wrote to them
// looked like they had answered since, and what went out in the evening was dated tomorrow.
describe("a stored time", () => {
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "America/New_York";
  });
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it("is read as UTC and shown as the person's own day", () => {
    expect(momentOf("2026-12-23 04:55:00")).toBe(Date.UTC(2026, 11, 23, 4, 55));
    expect(dayOf("2026-12-23 04:55:00")).toBe("2026-12-22");
    expect(shortDay("2026-12-23 04:55:00", new Date("2026-12-23T04:56:00Z"))).toBe("Dec 22");
    expect(dayOf("2026-12-23")).toBe("2026-12-23");
    expect(momentOf("soon")).toBeNull();
  });

  it("orders a find in database time against a message in ISO time", () => {
    expect(after({ side: "said", on: "2026-12-23 04:55:00" }, { side: "sent", on: "2026-12-23T04:56:00.000Z" })).toBe(false);
  });
});
