// The board as a bento: regions sized by what's in them, packed into rows, cards in loose clusters.
import { describe, expect, it } from "vitest";
import { bento, type LayoutNode, type Section } from "../src/core/layout.ts";

const node = (id: string, col: number, y = 0, group = 0, h = 80): LayoutNode => ({ id, col, group, w: 260, h, y });
const inside = (p: [number, number] | undefined, n: LayoutNode, s: Section | undefined) => Boolean(p && s && p[0] >= s.x && p[1] >= s.y && p[0] + n.w <= s.x + s.w && p[1] + n.h <= s.y + s.h);
const overlap = (a: Section, b: Section) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the board as a bento", () => {
  it("keeps every card inside its own region, and no two regions overlap", () => {
    const nodes = [...Array.from({ length: 11 }, (_, i) => node(`m${i}`, 0, i, i % 3)), node("p", 1), ...Array.from({ length: 7 }, (_, i) => node(`s${i}`, 2, i)), node("d", 3), node("g", 4)];
    const { at, sections } = bento(nodes, { groupHead: 30, sectionHead: 40 });
    for (const n of nodes) expect(inside(at[n.id], n, sections.find((s) => s.col === n.col))).toBe(true);
    for (const a of sections) for (const b of sections) if (a !== b) expect(overlap(a, b)).toBe(false);
  });

  it("packs regions into rows that end at the same width, not one long line of columns", () => {
    const nodes = [0, 1, 2, 3, 4].flatMap((col) => Array.from({ length: 6 }, (_, i) => node(`${col}-${i}`, col, i)));
    const { sections } = bento(nodes);
    const rows = new Set(sections.map((s) => s.y));
    expect(rows.size).toBeGreaterThan(1);
    const ends = [...rows].map((y) => Math.max(...sections.filter((s) => s.y === y).map((s) => s.x + s.w)));
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThanOrEqual(2);
  });

  it("clusters a group over a few columns, every other one set lower", () => {
    const nodes = Array.from({ length: 6 }, (_, i) => node(`a${i}`, 0, i));
    const { at } = bento(nodes, { stagger: 28 });
    const xs = [...new Set(Object.values(at).map((p) => p[0]))].sort((a, b) => a - b);
    expect(xs.length).toBeGreaterThan(1);
    expect((at.a1?.[1] ?? 0) - (at.a0?.[1] ?? 0)).toBe(28);
  });

  it("stacks a region's groups in order, with room for each group's heading", () => {
    const { at } = bento([node("a", 0), node("d", 0, 0, 1)], { groupHead: 30, groupGap: 40, pad: 10, cardGap: 10 });
    expect(at.a?.[1]).toBe(10 + 30);
    expect(at.d?.[1]).toBe(10 + 30 + 80 + 40 + 30);
  });
});
