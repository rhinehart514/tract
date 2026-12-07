// The board's diagram layout: sections left to right, linked cards level, nothing overlapping.
import { describe, expect, it } from "vitest";
import { layered, type LayoutNode } from "../src/core/layout.ts";

const node = (id: string, col: number, y = 0, group = 0, h = 80): LayoutNode => ({ id, col, group, w: 260, h, y });
const overlaps = (a: [number, number], ah: number, b: [number, number], bh: number) => a[0] === b[0] && a[1] < b[1] + bh && b[1] < a[1] + ah;

describe("the board as a diagram", () => {
  it("puts sections left to right, a section's groups stacked in order in its column", () => {
    const { at, sections } = layered([node("i", 0, 0, 1), node("a", 0, 50), node("p", 2), node("g", 4)], []);
    expect(at.a?.[0]).toBe(at.i?.[0]);
    expect(at.a?.[1]).toBeLessThan(at.i?.[1] ?? 0);
    expect(at.i?.[0]).toBeLessThan(at.p?.[0] ?? 0);
    expect(at.p?.[0]).toBeLessThan(at.g?.[0] ?? 0);
    expect(sections.map((s) => s.col)).toEqual([0, 2, 4]);
  });

  it("lines a card up with what it links to, uncrossing the links", () => {
    // Two audiences and two pages, linked crosswise as they sit: the layout uncrosses them.
    const nodes = [node("a1", 0, 0), node("a2", 0, 200), node("p1", 2, 0), node("p2", 2, 200)];
    const { at } = layered(nodes, [
      { from: "a1", to: "p2" },
      { from: "a2", to: "p1" },
    ]);
    const y = (id: string) => at[id]?.[1] ?? 0;
    // Uncrossed: whichever audience is higher links to the higher page.
    expect(y("a1") < y("a2")).toBe(y("p2") < y("p1"));
    expect(Math.abs(y("a1") - y("p2"))).toBeLessThan(40);
    expect(Math.abs(y("a2") - y("p1"))).toBeLessThan(40);
  });

  it("wraps a tall group into a second column and never stacks two cards on each other", () => {
    const nodes = Array.from({ length: 9 }, (_, i) => node(`s${i}`, 2, i * 100));
    const { at } = layered(nodes, [], { maxRows: 5 });
    expect(new Set(Object.values(at).map((p) => p[0])).size).toBe(2);
    for (const a of nodes) for (const b of nodes) if (a !== b) expect(overlaps(at[a.id] ?? [0, 0], a.h, at[b.id] ?? [0, 0], b.h)).toBe(false);
  });

  it("lines every section up at the same top, as lanes of the same height", () => {
    const { at, sections } = layered([node("a", 0, 0), node("b", 0, 100), node("c", 0, 200), node("p", 2)], []);
    expect(at.p?.[1]).toBe(at.a?.[1]);
    expect(new Set(sections.map((s) => s.y)).size).toBe(1);
    expect(new Set(sections.map((s) => s.h)).size).toBe(1);
  });

  it("leaves room for a heading above each group, only where a section has more than one", () => {
    const { at } = layered([node("a", 0, 0), node("d", 0, 0, 1), node("p", 2)], [], { groupHead: 30, groupGap: 40, rowGap: 10 });
    expect(at.a?.[1]).toBe(30);
    expect(at.d?.[1]).toBe(30 + 80 + 40 + 30);
    expect(at.p?.[1]).toBe(0);
  });

  it("starts at the top", () => {
    const { at } = layered([node("x", 0, 900), node("y", 1, 1200)], [{ from: "x", to: "y" }]);
    expect(Math.min(...Object.values(at).map((p) => p[1]))).toBe(0);
  });
});
