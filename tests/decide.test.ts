// The one ranked list of decisions (src/core/decide.ts): what each unblocks, and how soon its bet ends.

import { describe, expect, it } from "vitest";
import { daysLeftOf, rankDecisions, rankItems, scoreOf, type DecisionSource } from "../src/core/decide.ts";
import type { GateItem } from "../src/core/types.ts";

const item = (id: string, kind: GateItem["kind"], o: Partial<GateItem> = {}): GateItem => ({ id, kind, title: id, sub: "", ref: null, ...o });

// The portfolio on Dec 6, 2026, as the design drew it: three products, every bet uncounted.
const portfolio: DecisionSource[] = [
  { product: "tract", name: "Cofork", daysLeft: 57, items: [item("ship", "ship"), item("count", "count")] },
  {
    product: "rodentradar",
    name: "RodentRadar",
    daysLeft: 71,
    items: [item("copy-changelog", "copy", { title: "Read Claude's words for the changelog", sub: "Second pass", ref: { asset: "changelog" } }), item("fact-sensors", "fact", { ref: { claim: "sensors" }, places: 1 }), item("fact-review", "fact", { ref: { claim: "review" }, places: 4 }), item("count", "count")],
  },
  { product: "buffalo-projects", name: "Buffalo Projects", daysLeft: 56, items: [item("fact-refresh", "fact", { ref: { claim: "refresh" } }), item("setup-commit-check", "setup"), item("count", "count")] },
];

describe("ranking decisions", () => {
  it("puts a bet that has never been counted and ends first at the top", () => {
    const ranked = rankDecisions(portfolio);
    expect(ranked[0]).toMatchObject({ product: "buffalo-projects", id: "count" });
    // Every never-counted bet comes before anything smaller, soonest end first.
    expect(ranked.slice(0, 3).map((d) => d.product)).toEqual(["buffalo-projects", "tract", "rodentradar"]);
    expect(ranked.slice(0, 3).every((d) => d.kind === "count")).toBe(true);
  });

  it("ranks a fact only you can vouch for higher the more places state it", () => {
    const ranked = rankDecisions(portfolio);
    const at = (id: string) => ranked.findIndex((d) => d.id === id);
    expect(at("fact-review")).toBeLessThan(at("copy-changelog"));
    expect(at("fact-review")).toBeLessThan(at("fact-sensors"));
    expect(at("fact-review")).toBe(3);
    // The cap: more than four places weighs the same as four.
    expect(scoreOf(item("a", "fact", { places: 9 }), null)).toBe(scoreOf(item("a", "fact", { places: 4 }), null));
  });

  it("puts what unblocks the most first, whatever the date: an ended test beats a fact on a bet ending today", () => {
    const ranked = rankDecisions([
      { product: "a", name: "A", daysLeft: 0, items: [item("fact-x", "fact")] },
      { product: "b", name: "B", daysLeft: 90, items: [item("call", "call")] },
    ]);
    expect(ranked.map((d) => d.id)).toEqual(["call", "fact-x"]);
  });

  it("breaks a tie by how soon the bet ends, then keeps the order it came in", () => {
    const ranked = rankDecisions([
      { product: "late", name: "Late", daysLeft: 80, items: [item("ship", "ship")] },
      { product: "none", name: "No date", daysLeft: null, items: [item("ship", "ship")] },
      { product: "soon", name: "Soon", daysLeft: 5, items: [item("ship", "ship")] },
      { product: "over", name: "Over", daysLeft: -3, items: [item("ship", "ship")] },
    ]);
    expect(ranked.map((d) => d.product)).toEqual(["over", "soon", "late", "none"]);
    const same = rankDecisions([{ product: "p", name: "P", daysLeft: 10, items: [item("find-1", "find"), item("find-2", "find"), item("find-3", "find")] }]);
    expect(same.map((d) => d.id)).toEqual(["find-1", "find-2", "find-3"]);
  });

  it("orders one product's own list exactly as the portfolio does, so the Inbox and the home agree", () => {
    const ranked = rankDecisions(portfolio);
    for (const s of portfolio) {
      expect(rankItems(s.items, s.daysLeft).map((t) => t.id)).toEqual(ranked.filter((d) => d.product === s.product).map((d) => d.id));
    }
    // One count everywhere: every item is in the ranked list once.
    expect(ranked).toHaveLength(portfolio.reduce((n, s) => n + s.items.length, 0));
  });

  it("puts approved words waiting to go out before words waiting to be read", () => {
    const ranked = rankItems([item("copy-read", "copy", { sub: "Claude's why" }), item("copy-send", "copy", { sub: "Approved" })], null);
    expect(ranked.map((t) => t.id)).toEqual(["copy-send", "copy-read"]);
  });

  it("counts days left from a date, and none without one", () => {
    expect(daysLeftOf("2027-01-31", "2026-12-06")).toBe(56);
    expect(daysLeftOf("2026-12-01", "2026-12-06")).toBe(-5);
    expect(daysLeftOf("", "2026-12-06")).toBeNull();
    expect(daysLeftOf(undefined, "2026-12-06")).toBeNull();
    expect(daysLeftOf("soon", "2026-12-06")).toBeNull();
  });
});
