// The instrument's geometry and what it draws from a system (web/src/lab/system). Made-up numbers.

import { describe, expect, it } from "vitest";
import { shortDay } from "../src/core/dates.ts";
import { systemOf, type SystemFacts } from "../src/core/systemread.ts";
import { bandPath, decades, draggedShare, edgePath, nudged, thick, tearPath } from "../web/src/lab/system/geometry.ts";
import { readable, viewOf, weeksIn } from "../web/src/lab/system/model.ts";

const today = "2026-12-31";
const day = (back: number) => new Date(Date.parse(today) - back * 86_400_000).toISOString().slice(0, 10);
const series = (metric: string, per: number) => ({ source: "Google search", metric, days: Array.from({ length: 56 }, (_, i) => [day(56 - i), per] as [string, number]), through: day(1) });
const facts = (over: Partial<SystemFacts> = {}): SystemFacts => ({
  space: "x", name: "X", today,
  words: { offer: "A kit, $100", price: "$100", promise: "", audiences: ["people"], claims: [] },
  cards: [], series: [series("views", 1000), series("clicks", 25)], results: [], reach: null, fell: [], acting: {},
  sets: [], aims: [{ says: "10 kits sold", date: "2027-02-15", by: "you", person: true, day: today }], assumptions: [], experiments: [],
  ...over,
});

describe("thickness", () => {
  it("grows with the count on a log scale and never runs off", () => {
    expect(thick(0, 1000, 200)).toBeLessThan(thick(1, 1000, 200));
    expect(thick(10, 1000, 200)).toBeLessThan(thick(100, 1000, 200));
    expect(thick(1000, 1000, 200)).toBeCloseTo(200, 0);
    expect(thick(10 ** 9, 1000, 200)).toBeLessThanOrEqual(232);
  });
  it("says the powers of ten it holds", () => expect(decades(50_000)).toEqual([10, 100, 10_000]));
});

describe("paths", () => {
  const f = { c: 100, vertical: false };
  const a = { s: 0, t: 40 };
  const b = { s: 200, t: 10 };
  it("closes a band between the two sides", () => {
    const d = bandPath(f, a, b);
    expect(d.startsWith("M 0 120")).toBe(true);
    expect(d).toContain("L 200 95");
    expect(d.endsWith("Z")).toBe(true);
    expect(d).not.toMatch(/NaN|undefined/);
  });
  it("runs top to bottom by swapping the axes", () => expect(edgePath({ c: 50, vertical: true }, a, b, 1).startsWith("M 70 0")).toBe(true));
  it("narrows to less than either end where it's held back", () => expect(bandPath(f, a, b, 0.5)).not.toBe(bandPath(f, a, b)));
  it("tears across the whole height", () => expect(tearPath(f, 10, 40).split("L").length).toBe(7));
});

describe("dragging a share", () => {
  it("goes up with the hand and stays a share", () => {
    expect(draggedShare(0.1, 110)).toBeCloseTo(1, 5);
    expect(draggedShare(0.1, -110)).toBeCloseTo(0.01, 5);
    expect(draggedShare(0.5, 9999)).toBe(1);
    expect(draggedShare(0.5, -9999)).toBe(0.001);
    expect(nudged(0.1, 1)).toBeCloseTo(0.11, 5);
    expect(nudged(1, 1)).toBe(1);
  });
});

describe("what's drawn", () => {
  const data = systemOf(facts());
  it("keeps measured solid, the rest dark, and needs the aim of the dark ones", () => {
    const v = viewOf(data);
    expect(v.stations.map((s) => s.is)).toEqual(["measured", "measured", "dark"]);
    expect(v.stations[0]?.number).toBe("28,000");
    expect(v.links[1]?.from).toBe("measured");
    expect(v.links[2]).toMatchObject({ from: "needed", drag: true });
    expect(v.stations[2]?.needSays).toBe(String(Math.round(((10 * 30.4) / 46) * 10) / 10));
  });
  it("draws a dragged share as a guess, without rescaling", () => {
    const before = viewOf(data);
    const after = viewOf(data, { set: { pay: 0.2 } });
    expect(after.stations[2]).toMatchObject({ is: "assumed", number: "≈ 140" });
    expect(after.domain).toBe(before.domain);
  });
  it("is the channel as it was in a past week, with nothing it didn't keep", () => {
    const week = weeksIn(data).at(-1)?.from ?? "";
    const v = viewOf(data, { week });
    expect(v.stations[0]?.number).toBe("7,000");
    expect(v.stations[2]).toMatchObject({ is: "unkept", number: null });
    expect(v.back).toBeNull();
  });
  it("never fills the channel with nine of something", () => expect(viewOf(systemOf(facts({ series: [], results: [{ kind: "payment", value: 9, currency: null, day: day(2), source: "you", event: null }] }))).domain).toBe(1000));
  it("says days and big numbers inside others' words", () => expect(readable("Fell on 2026-12-23 from 1200 to 150")).toBe(`Fell on ${shortDay("2026-12-23")} from 1,200 to 150`));
  it("keeps a year a year", () => expect(readable("Fell on 1999-12-23 from 1200 to 150")).toBe("Fell on Dec 23, 1999 from 1,200 to 150"));
});
