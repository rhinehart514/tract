// The pure parts of the workspace's canvas, document, list and comparison.
import { describe, expect, it } from "vitest";
import { arrangeCanvas, fitView, WIDE, type Node } from "../web/src/work/surfaces/canvasLayout.ts";
import { allSame, bestIn, idFrom, moved, numberIn, tableOf, typed } from "../web/src/work/surfaces/compareData.ts";
import { asking, blocksOf, caretIn, nextMarker, patchText, spansOf, tableRows, ticked } from "../web/src/work/surfaces/documentBlocks.ts";
import { columnsOf, inSight, matching, sorted } from "../web/src/work/surfaces/listData.ts";
import type { Thing, Value } from "../src/protocol/types.ts";

const node = (id: string, parent?: string): Node => ({ id, h: 40, parent });
const thing = (at: string, values: Value[] = [], more: Partial<Thing> = {}): Thing => ({ at, kind: "idea", name: at, says: "", values, version: "1", ...more });
const val = (id: string, value: string | number, unit?: string): Value => ({ id, label: id, value, ...(unit ? { unit } : {}) });
const apart = (at: Record<string, [number, number]>) => {
  const all = Object.values(at);
  return all.every(([x, y], i) => all.every(([a, b], j) => i === j || Math.abs(x - a) >= WIDE || Math.abs(y - b) >= 40));
};

describe("canvas layout", () => {
  const nodes = [node("g"), node("a", "g"), node("b", "g"), node("a1", "a"), node("lone")];
  it("lays a tree left to right with nothing on top of anything", () => {
    const at = arrangeCanvas(nodes, {});
    expect(at.a?.[0]).toBeGreaterThan(at.g?.[0] ?? 0);
    expect(at.a1?.[0]).toBeGreaterThan(at.a?.[0] ?? 0);
    expect(apart(at)).toBe(true);
  });
  it("never moves what was placed, and moving one card leaves its neighbours alone", () => {
    const free = arrangeCanvas(nodes, {});
    const at = arrangeCanvas(nodes, { b: [900, 900] });
    expect(at.b).toEqual([900, 900]);
    expect(at.a).toEqual(free.a);
    expect(at.lone).toEqual(free.lone);
  });
  it("puts a new child beside a parent somebody moved", () => {
    const at = arrangeCanvas(nodes, { a: [1000, 1000] });
    expect(at.a1?.[0]).toBeGreaterThan(1000);
    expect(Math.abs((at.a1?.[1] ?? 0) - 1000)).toBeLessThan(60);
  });
  it("copes with a ring, and with 300", () => {
    expect(Object.keys(arrangeCanvas([node("x", "y"), node("y", "x")], {}))).toHaveLength(2);
    const many = [node("g"), ...Array.from({ length: 300 }, (_, i) => node(`n${i}`, i < 8 ? "g" : `n${i % 8}`))];
    expect(apart(arrangeCanvas(many, {}))).toBe(true);
  });
  it("fits no bigger than life", () => {
    expect(fitView([{ x: 0, y: 0, w: 100, h: 40 }], { w: 1000, h: 600 }, 0.2).z).toBe(1);
  });
});

describe("document blocks", () => {
  const text = "# Title\n\nOne paragraph.\n\n- [ ] a\n- b\n\nLast.";
  it("splits into blocks", () => {
    expect(blocksOf(text).map((b) => b.kind)).toEqual(["heading", "paragraph", "item", "item", "paragraph"]);
    expect(blocksOf("```\n\n- not a list\n```\n| a |\n|---|").map((b) => b.kind)).toEqual(["code", "table"]);
  });
  it("keeps another person's change to another block", () => {
    const theirs = text.replace("Last.", "Theirs.");
    const out = patchText(theirs, { base: "One paragraph.", mine: "Mine.", line: 2, after: "# Title" });
    expect(out.text).toBe("# Title\n\nMine.\n\n- [ ] a\n- b\n\nTheirs.");
  });
  it("keeps both when the same block changed under you", () => {
    const theirs = text.replace("One paragraph.", "Rewritten.");
    const out = patchText(theirs, { base: "One paragraph.", mine: "Mine.", line: 2, after: "# Title" });
    expect(out.text).toContain("Mine.");
    expect(out.text).toContain("Rewritten.");
  });
  it("adds, takes away, and saves a block that became two", () => {
    expect(patchText("", { base: "", mine: "Hello", line: 0, after: null }).text).toBe("Hello");
    expect(patchText("- a", { base: "", mine: "- b", line: 1, after: "- a" }).text).toBe("- a\n- b");
    expect(patchText("a\n\nb\n\nc", { base: "b", mine: "", line: 2, after: "a" }).text).toBe("a\n\nc");
    const two = patchText("a\n\nb", { base: "a", mine: "a\n\nmore", line: 0, after: null }).text;
    expect(patchText(two, { base: "a\n\nmore", mine: "a\n\nmore!", line: 0, after: null }).text).toBe("a\n\nmore!\n\nb");
  });
  it("tells two alike blocks apart by where they were", () => {
    expect(patchText("x\n\nx", { base: "x", mine: "y", line: 2, after: "x" }).text).toBe("x\n\ny");
  });
  it("makes no HTML and follows only safe links", () => {
    expect(spansOf("<img onerror=1>")).toEqual([{ is: "text", text: "<img onerror=1>" }]);
    expect(spansOf("[x](javascript:alert(1))")[0]?.is).toBe("text");
    expect(spansOf("see [[acme/idea/12]] **now**").map((s) => s.is)).toEqual(["text", "thing", "text", "strong"]);
    expect(spansOf("https://a.com/x.").map((s) => s.is)).toEqual(["link", "text"]);
    expect(spansOf("snake_case_name")).toHaveLength(1);
  });
  it("finds the caret, the next item and an asked-for thing", () => {
    expect(caretIn("**bold** words", "bold words", 4)).toBe(6);
    expect(nextMarker("  3. three")).toBe("  4. ");
    expect(nextMarker("- [x] done")).toBe("- [ ] ");
    expect(ticked("- [ ] a")).toBe("- [x] a");
    expect(tableRows("| a | b |\n|---|---|\n| 1 | 2 |")).toEqual([["a", "b"], ["1", "2"]]);
    expect(asking("see /pri", 8)).toEqual({ from: 4, find: "pri" });
    expect(asking("see [[Pri", 9)).toEqual({ from: 4, find: "pri" });
    expect(asking("a/b", 3)).toBeNull();
  });
});

describe("list", () => {
  const things = [thing("a", [val("left", 5, "$"), val("who", "x")], { day: "2026-01-02" }), thing("b", [val("left", 50, "$")]), thing("c")];
  it("filters by any word it shows", () => expect(matching(things, "b").map((t) => t.at)).toEqual(["b"]));
  it("sorts by a value, unsaid last both ways", () => {
    expect(sorted(things, { by: "left" }).map((t) => t.at)).toEqual(["b", "a", "c"]);
    expect(sorted(things, { by: "left", up: true }).map((t) => t.at)).toEqual(["a", "b", "c"]);
  });
  it("picks the values that matter", () => expect(columnsOf(things).map((c) => c.id)).toEqual(["left", "who"]));
  it("draws only what's in sight", () => expect(inSight(4000, 400, 40, 1000, 2)).toEqual({ from: 98, to: 112 }));
});

describe("compare", () => {
  const things = [thing("acme/idea/1", [val("price", 10, "$"), val("who", "x")]), thing("acme/idea/2", [val("price", 20, "$"), val("who", "x")])];
  it("makes rows from what the things share, and lets the surface add and override", () => {
    const t = tableOf({ rows: [{ id: "price", name: "Price", good: "down" }, { id: "reach", name: "Reach" }], cells: { "acme/idea/1.reach": { value: "ads" } }, options: [{ id: "diy", name: "Do nothing" }] }, things);
    expect(t.cols.map((c) => c.name)).toEqual(["Do nothing", "acme/idea/1", "acme/idea/2"]);
    expect(t.rows.map((r) => r.id)).toEqual(["price", "reach", "who"]);
    const [price, , who] = t.rows;
    if (!price || !who) throw new Error("rows");
    expect([...bestIn(t, price)]).toEqual(["acme/idea/1"]);
    expect(allSame(t, who)).toBe(false);
    expect(allSame(tableOf({}, things), who)).toBe(true);
  });
  it("reads typed numbers and keeps ids apart", () => {
    expect(numberIn("$1,200")).toBe(1200);
    expect(numberIn("$49 a month")).toBeNull();
    expect(typed("1,200")).toBe(1200);
    expect(typed("about 5")).toBe("about 5");
    expect(idFrom("How we reach them", ["how-we-reach-them"])).toBe("how-we-reach-them-2");
    expect(moved([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
  });
});
