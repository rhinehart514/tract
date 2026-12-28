// Which idea is ahead, and where each stands on the one scale (src/core/standing.ts).
import { describe, expect, it } from "vitest";
import { buyFor, byStanding, leadOf, leftOf, placeOf, rangeOf, scaleOf, tierOf, valueAt, wantedAMonth, type Stand } from "../src/core/standing.ts";

const s = (f: number, a: number, left: number | null): Stand => ({ for: f, against: a, sums: left === null ? null : { people: 100, buy: 10, price: 100, cost: 1000 - left } });
const order = (...xs: Stand[]) => [...xs].sort(byStanding);

describe("which idea is ahead", () => {
  it("goes by pages first, then money", () => {
    const [backed, rich, poor, against] = [s(2, 1, 100), s(0, 0, 900), s(0, 0, 200), s(1, 2, 950)];
    expect(order(against, poor, rich, backed)).toEqual([backed, rich, poor, against]);
  });
  it("puts one that loses money behind, whatever pages say, and one with no numbers after those with some", () => {
    const [losing, unknown, some] = [s(3, 0, -50), s(0, 0, null), s(0, 0, 10)];
    expect(order(losing, unknown, some)).toEqual([some, unknown, losing]);
    expect(tierOf(losing)).toBe("behind");
  });
  it("only calls one strongest when pages put it there", () => {
    expect(leadOf(order(s(2, 1, 100), s(0, 0, 900)))).toBe("pages");
    expect(leadOf(order(s(0, 0, 100), s(0, 0, 900)))).toBe("guesses");
    expect(leadOf([s(0, 0, 100)])).toBe("alone");
    expect(leadOf([])).toBeNull();
    expect(leadOf(order(s(0, 0, null), s(0, 0, null)))).toBeNull();
    expect(leadOf(order(s(0, 0, 100), s(0, 0, 100)))).toBeNull();
    expect(leadOf(order(s(0, 2, 900), s(0, 0, -5)))).toBeNull();
  });
});

describe("what was wanted", () => {
  it.each([["Earn $500 a month from people in a city", 500], ["I want to make about $1,250.50 per month on the side", 1250.5], ["get to $3k/mo by spring", 3000]])("reads %s", (goal, n) => expect(wantedAMonth(goal)).toBe(n));
  it.each(["Earn $2,000 this winter clearing driveways", "Find out if shops would pay $90 a month", "Make something shops want, they pay $90 a month", "Sell beans"])("leaves %s alone", (goal) => expect(wantedAMonth(goal)).toBeNull());
});

describe("the scale", () => {
  it("holds everything, with nothing on it and room to lose", () => {
    const x = scaleOf([580, 280, 1180]);
    expect(x.from).toBeLessThan(0);
    expect(x.ticks).toContain(0);
    expect(placeOf(x, 1180)).toBeLessThan(100);
    for (const v of [-50, 0, 580]) expect(valueAt(x, placeOf(x, v))).toBeCloseTo(v);
  });
  it("bends when one idea dwarfs the rest, and still reads back", () => {
    const x = scaleOf([50, 80, 60, 40, 90000]);
    expect(x.unit).toBe(60);
    expect(placeOf(x, 80) - placeOf(x, 40)).toBeGreaterThan(3);
    expect(valueAt(x, placeOf(x, 80))).toBeCloseTo(80);
  });
  it("is fine with nothing to show", () => expect(placeOf(scaleOf([]), 0)).toBeGreaterThan(0));
  it("says how many have to buy to stand somewhere", () => {
    const sums = { people: 40, buy: 25, price: 60, cost: 20 };
    expect(buyFor(sums, 580)).toBe(25);
    expect(buyFor(sums, 1e9)).toBe(100);
    expect(buyFor(sums, -1e9)).toBe(0);
    expect(buyFor({ ...sums, price: 0 }, 5)).toBeNull();
    expect(rangeOf({ for: 0, against: 0, sums })).toEqual([280, 1180]);
    expect(leftOf({ for: 0, against: 0, sums: null })).toBeNull();
  });
});
