// What people really bring in: sheets with a title on top, totals at the foot, two currencies, dates the
// other way round, and pages or cells made (or happening) to be slow to read.

import { describe, expect, it } from "vitest";
import { briefOf, type Told } from "../src/core/brief.ts";
import { broughtSays, MOST_FIELDS, numberIn, sumsOf, takeApart, tellsOf, thread } from "../src/core/brought.ts";
import { pageParts } from "../src/signal/bring.ts";

const sums = (csv: string) => sumsOf(takeApart(csv, "x.csv")).map((s) => [s.label, s.total]);
const days = (csv: string) => takeApart(csv, "x.csv").items.map((i) => i.day);

describe("a real sheet", () => {
  it("has a title and blank lines over its headers, and rows that stop early", () => {
    const b = takeApart("Q3 sales\n\nName,Amt,Note\nAnn,$5\nBo,$7,late\nCy,$9\nDi,$1\n", "q3.csv");
    expect([b.shape, b.items.map((i) => i.name), b.items[0]?.values]).toEqual(["table", ["Ann", "Bo", "Cy", "Di"], { amt: 5 }]);
  });
  it("has a total at its foot, which isn't counted again, with a word beside it or without", () => {
    expect(sums("Name,Amt\nAnn,$100\nBo,$200\nTotal,$300\n")).toEqual([["Amt", 300]]);
    expect(sums("Name,Amt\nAnn,$100\nBo,$200\nCy,$50\n,$350\n")).toEqual([["Amt", 350]]);
    expect(sums("Name,Amt\nTotal Wine,$100\nBo,$200\n")).toEqual([["Amt", 300]]);
  });
  it("has two currencies, which never add up to one number and stay as they were written", () => {
    const b = takeApart("Name,Amt\nAnn,$100\nBo,€100\nCy,£100\n", "x.csv");
    expect([sumsOf(b), b.items.map((i) => i.values.amt)]).toEqual([[], ["$100", "€100", "£100"]]);
  });
  it("has dates written one way all down a column", () => {
    expect(days("Name,When\nA,03/04/2026\nB,25/04/2026\n")).toEqual(["2026-04-03", "2026-04-25"]);
    expect(days("Name,When\nA,03/04/2026\nB,04/25/2026\n")).toEqual(["2026-03-04", "2026-04-25"]);
  });
  it("is said to be only the start when it is", () => {
    const b = takeApart(`Name,Amt\n${Array.from({ length: 8000 }, (_, i) => `n${i},$10`).join("\n")}`, "x.csv");
    expect(tellsOf(b)).toBe("The first 5,000 of 8,000 rows. Amt: $50,000 in those, $10 in the middle.");
    expect(broughtSays({ ...thread("x", [{ by: "a", text: "b" }, { by: "c", text: "d" }]), part: true })).toBe("The first 2 replies.");
  });
});

describe("nothing brought in can hold everything else up", () => {
  it("a long cell, a very long sheet, a very long list", () => {
    const t = Date.now();
    expect(numberIn(`$${" ".repeat(5000)}x`)).toBeNull();
    expect(numberIn(`$${" ".repeat(150)}x`)).toBeNull();
    expect(takeApart(`a,b\n${"1,2\n".repeat(200_000)}`, "x.csv").of).toBe(200_000);
    expect(takeApart("mouse\n".repeat(200_000), "x").of).toBe(200_000);
    expect(Date.now() - t).toBeLessThan(5000);
  });
  it("one very wide row doesn't make every other as wide", () => {
    const b = takeApart(`${"a,".repeat(700_000)}z\n${"1,2\n".repeat(20_000)}`, "x.csv");
    expect([b.fields.length <= MOST_FIELDS, b.of]).toEqual([true, 20_001]);
  });
  it("a page of tags that never close", () => {
    const t = Date.now();
    for (const x of ["<", "<main>", "<table>", "<script>", "<h2>", "<!--", "<meta name=a "]) pageParts(x.repeat(Math.ceil(1_000_000 / x.length)), "x");
    expect(Date.now() - t).toBeLessThan(5000);
  });
});

describe("a last day that's close", () => {
  const today = "2026-12-29";
  const runs = (until: string, tone: string) => {
    const t: Told = { at: "k/flow/1", kind: "flow", name: "Replies", says: "", day: "2026-12-01", state: { id: "on", label: "On", tone }, values: [{ id: "until", label: "Last day", value: until }] };
    return briefOf({ id: "c", shows: "list", name: "C" }, [t], 1, today).must.map((m) => m.says);
  };
  it("stays in sight, however it's written, and only while it's going", () => {
    expect(runs(today, "good")).toEqual(["Replies: ends today"]);
    expect(runs("January 2, 2027", "wait")).toEqual(["Replies: ends 2027-01-02"]);
    expect(runs("2099-01-01", "good")).toEqual([]);
    expect(runs(today, "quiet")).toEqual([]);
  });
});
