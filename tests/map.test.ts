// The parts of the map with no screen: what it reads off `look`, where things sit, who gets a dot, and
// what made-up people do from one loop into the next.
import { describe, expect, it } from "vitest";
import { readFlow } from "../src/core/flow.ts";
import type { Thing } from "../src/protocol/types.ts";
import { feedsOf, fixOf, readBusiness, readLoop, readPerson, readWaits } from "../web/src/map/model.ts";
import { arrange, canvasView, detailOf, inside, mapView, PHONE, remember, spots, steady, WIDE } from "../web/src/map/place.ts";
import { madeUp, tryAll } from "../web/src/map/tryall.ts";

const FIRST = `flowchart LR
  s(["signal: Someone signs up / waitlist"])
  w[["agent: Writer / Write a first hello / as they come / asks first"]]
  h(["signal: Warm lead / demo.example/warm"])
  s --> w
  w --> h`;
const SECOND = `flowchart LR
  s(["signal: Warm lead / demo.example/warm"])
  y["yes: Call them"]
  s --> y`;

const v = (id: string, value: string | number) => ({ id, label: id, value });
const thing = (at: string, over: Partial<Thing> = {}): Thing => ({ at, kind: "flow", name: at, says: "", version: "1", ...over });
const loop = (at: string, text: string, values: Thing["values"] = [], over: Partial<Thing> = {}) => readLoop(thing(at, { state: { id: "on", label: "On", tone: "good" }, values: [v("drawing", text), ...(values ?? [])], ...over }));

describe("what the map reads", () => {
  it("takes the server's counts, its leak and its race, and makes none up", () => {
    const l = loop("a/flow/one", FIRST, [v("in", 40), v("won", 3), v("won-as", "paid"), v("in:7", 9), v("won:7", 1), v("leak", "w"), v("leak-says", "30 of 40 stop at “Writer”"), v("race:w", "Too early")]);
    expect(l).toMatchObject({ in: 40, won: 3, wonAs: "paid", leak: { box: "w", says: "30 of 40 stop at “Writer”" }, races: { w: "Too early" } });
    expect(l.lately[7]).toEqual({ in: 9, won: 1 });
    // "Too early" comes as words with no box: no mark.
    expect(loop("a/flow/two", FIRST, [v("leak-says", "Too early: 5 of the 20 it takes")]).leak).toBeNull();
  });

  it("joins loops that start each other, from the drawings and from what really went through", () => {
    const loops = [loop("a/flow/one", FIRST, [v("started:two", 4)], { links: [{ as: "starts", to: "a/flow/two", name: "Two" }] }), loop("a/flow/two", SECOND)];
    expect(feedsOf(loops)).toEqual([{ from: "a/flow/one", to: "a/flow/two", n: 4 }]);
    // Another business's loop on the same word is not joined.
    const apart = [loop("a/flow/one", FIRST), loop("b/flow/two", SECOND)];
    expect(feedsOf(apart)).toEqual([]);
  });

  it("reads a business, a person on the way, and what waits on the owner", () => {
    expect(readBusiness(thing("a", { name: "A", values: [{ id: "earned USD", label: "", value: 1200, unit: "$" }] }))).toEqual({ space: "a", name: "A", earned: "$1,200" });
    expect(readPerson(thing("a/step/7", { values: [v("flow", "one"), v("box", "w")], links: [{ as: "about", to: "a/signal/1", name: "x" }] }))).toMatchObject({ id: "7", loop: "a/flow/one", box: "w", signal: "a/signal/1" });
    const yes = thing("a/want/1", { asks: { act: "go-on", on: "a/flow/one", input: { item: 7 } }, waits: {} as never });
    const post = thing("a/wake/2", { state: { id: "post", label: "", tone: "wait" }, links: [{ as: "in", to: "a/flow/one", name: "" }, { as: "step", to: "a/step/8", name: "" }] });
    expect(readWaits([yes, post, thing("a/want/3")]).map((w) => [w.item, w.post])).toEqual([["7", false], ["8", true]]);
  });

  it("puts the server's one fix at the top, and never makes a yes a button that says yes", () => {
    const waits = readWaits([thing("a/want/1", { asks: { act: "go-on", on: "a/flow/one", input: { item: 7 } }, waits: {} as never })]);
    const money = thing("a/next/top", { name: "Somebody who paid waits", values: [v("fix", "money")], links: [{ as: "answer", to: "a/want/1", name: "Ada" }] });
    expect(fixOf(money, waits)).toMatchObject({ button: "Answer", person: "7", loop: "a/flow/one", can: null });
    expect(fixOf(null, waits)).toMatchObject({ says: "1 waiting for you", person: "7" });
    expect(fixOf(null, [])).toBeNull();
  });
});

describe("where things sit", () => {
  const spaces = ["a", "b", "c", "d", "e"];
  const loops = [{ at: "a/flow/one", space: "a" }, { at: "b/flow/one", space: "b" }, { at: "e/flow/one", space: "e" }];

  it("is the same every time, and a new loop moves no other", () => {
    const before = arrange(spaces, loops, {}, WIDE);
    expect(arrange(spaces, loops, {}, WIDE)).toEqual(before);
    const after = arrange(spaces, [...loops, { at: "b/flow/new", space: "b" }], {}, WIDE);
    for (const l of loops) expect(after.cells.get(l.at)).toEqual(before.cells.get(l.at));
    // A third loop opens a row: only what's under that business in its column makes way.
    const grown = arrange(spaces, [...loops, { at: "a/flow/two", space: "a" }, { at: "a/flow/three", space: "a" }], {}, WIDE);
    expect(grown.cells.get("b/flow/one")).toEqual(before.cells.get("b/flow/one"));
  });

  it("keeps its first order, and a business dragged by hand stays put", () => {
    const first = steady([], [{ key: "y", day: "2026-02-01" }, { key: "x", day: "2026-01-01" }]);
    expect(first).toEqual(["x", "y"]);
    expect(steady(first, [{ key: "w", day: "2020-01-01" }, { key: "y", day: "" }, { key: "x", day: "" }])).toEqual(["x", "y", "w"]);
    expect(remember(first, ["x", "w"])).toEqual(["x", "y", "w"]);
    const moved = arrange(spaces, loops, { a: { x: -999, y: 5 } }, WIDE);
    expect(moved.areas.get("a")).toMatchObject({ x: -999, y: 5 });
    expect(moved.areas.get("e")).toEqual(arrange(spaces, loops, {}, WIDE).areas.get("e"));
  });

  it("on a phone is one business wide, side by side", () => {
    const p = arrange(spaces, loops, {}, PHONE);
    expect(new Set([...p.areas.values()].map((a) => a.y))).toEqual(new Set([0]));
  });

  it("goes into a loop's canvas and back without moving", () => {
    const cell = arrange(["a"], loops, {}, WIDE).cells.get("a/flow/one") ?? { x: NaN, y: NaN, w: 1, h: 1 };
    const i = inside(readFlow(FIRST), FIRST, cell);
    const view = { x: 12, y: -30, z: 0.7 };
    const back = mapView(canvasView(view, cell, i), cell, i);
    for (const k of ["x", "y", "z"] as const) expect(back[k]).toBeCloseTo(view[k]);
  });

  it("draws more the closer it is, and never a dot for nobody", () => {
    expect([40, 100, 300, 500].map((w) => detailOf(w))).toEqual(["mark", "name", "card", "boxes"]);
    const people = Array.from({ length: 83 }, (_, n) => ({ at: `p${n}`, box: "w" }));
    const got = spots(people, { x: 0, y: 0, w: 100, h: 70 }, { s: 1, dx: 0, dy: 0, dir: "LR", at: {} }, 1);
    expect(got.spots.length + (got.more[0]?.n ?? 0)).toBe(83);
    expect(new Set(got.spots.map((s) => s.person)).size).toBe(got.spots.length);
    expect(spots([], { x: 0, y: 0, w: 400, h: 200 }, { s: 1, dx: 0, dy: 0, dir: "LR", at: {} }, 1).spots).toEqual([]);
  });
});

describe("trying all of it", () => {
  it("sends made-up people from one loop into the next, and keeps nothing real", () => {
    const loops = [{ at: "two", flow: readFlow(SECOND) }, { at: "one", flow: readFlow(FIRST) }];
    const t = tryAll(loops, [{ from: "one", to: "two" }]);
    expect(t.sent).toEqual([{ from: "one", to: "two", n: expect.any(Number), at: expect.any(Number) }]);
    expect(t.from.get("one")).toBe(0);
    expect(t.from.get("two")).toBeGreaterThan(0);
    expect(madeUp(t)).toBeGreaterThan(0);
  });

  it("stops where two loops only start each other", () => {
    const back = `flowchart LR\n  s(["signal: Warm lead / demo.example/warm"])\n  h(["signal: Someone signs up / waitlist"])\n  s --> h`;
    const t = tryAll([{ at: "one", flow: readFlow(FIRST) }, { at: "two", flow: readFlow(back) }], [{ from: "one", to: "two" }, { from: "two", to: "one" }]);
    expect(t.length).toBeLessThan(100);
    expect(t.loops.size).toBe(2);
  });
});
