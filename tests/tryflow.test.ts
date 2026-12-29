// The canvas's own logic: trying a drawing on made-up people, keeping where boxes were put inside the
// text, the changes a person makes, and saying each one without losing anybody's work.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { outs, readFlow, troubles } from "../src/core/flow.ts";
import { STARTERS } from "../src/core/starters.ts";
import { addBox, changed, join, newBox, removeBox, removeLink, sameRun } from "../web/src/flow/edit.ts";
import { layout } from "../web/src/flow/layout.ts";
import { readPlaces, writePlaces } from "../web/src/flow/places.ts";
import { Drawing, type Held, type Saved } from "../web/src/flow/sync.ts";
import { PEOPLE, summary, troubleAt, tryFlow } from "../web/src/flow/try.ts";

const flow = (...lines: string[]) => readFlow(["flowchart LR", ...lines].join("\n"));
const asked = (first: string, ...rules: string[]) => flow(first, 'q{"if: What came back?"}', 'a["note: A"]', 'b["note: B"]', "s --> q", ...rules);
const START = 's(["signal: Someone signs up / signup"])';

describe("trying a drawing on made-up people", () => {
  it("walks all twelve to an end, the same way every time", () => {
    const f = asked(START, 'q -->|"replied, 50%"| a', 'q -->|"otherwise"| b');
    const t = tryFlow(f);
    expect(t).toEqual(tryFlow(f));
    expect(t?.reached["s"]).toBe(PEOPLE);
    expect((t?.reached["a"] ?? 0) + (t?.reached["b"] ?? 0)).toBe(PEOPLE);
    expect(t?.reached["a"]).toBeGreaterThan(0);
    expect(t?.reached["b"]).toBeGreaterThan(0);
  });

  it("says where people are stuck when no rule fits them", () => {
    const f = asked(START, 'q -->|"paid, 30%"| a');
    const t = tryFlow(f);
    expect(t).not.toBeNull();
    if (!t) return;
    expect(troubleAt(t, "q")).toMatch(/^\d+ stuck: no rule fits them$/);
    expect(summary(f, t)).toContain("Add an “otherwise”");
  });

  it("says who is going in circles", () => {
    const f = flow(START, 'w["wait: Again, 1"]', 'x["note: Once more"]', "s --> w", "w --> x", "x --> w");
    const t = tryFlow(f);
    expect(t && (troubleAt(t, "w") || troubleAt(t, "x"))).toContain("going in circles");
  });

  it("goes through waits, agents, a yes and a judgement without anyone being left behind", () => {
    for (const s of STARTERS) {
      const f = readFlow(s.text);
      expect(troubles(f).filter((x) => x.stops), s.id).toEqual([]);
      const t = tryFlow(f);
      expect(t, s.id).not.toBeNull();
      const ended = Object.values(t?.ended ?? {}).flatMap((e) => Object.entries(e));
      expect(ended.reduce((n, [, x]) => n + x, 0), s.id).toBe(PEOPLE);
      expect(ended.map(([why]) => why), s.id).not.toContain("no rule fits");
      expect(t?.frames.at(-1) && Object.values(t.frames.at(-1)?.at ?? {}).reduce((n, x) => n + x, 0), s.id).toBe(PEOPLE);
    }
  });

  it("splits a test both ways and loses the share nobody follows", () => {
    const split = tryFlow(flow(START, 'x["split: Two openings, 50"]', 'a["note: A"]', 'b["note: B"]', "s --> x", "x --> a", "x --> b"));
    expect(split?.reached["a"]).toBe(6);
    expect(split?.reached["b"]).toBe(6);
    const some = tryFlow(flow(START, 'a["note: A"]', "s -->|25%| a"));
    expect(some?.reached["a"]).toBe(3);
    expect(some?.ended["s"]).toEqual({ left: 9 });
  });

  it("has nothing to try with no line drawn", () => {
    expect(tryFlow(flow(START))).toBeNull();
  });
});

describe("where boxes were put", () => {
  const text = 'flowchart LR\n  a["note: A"]\n  b["note: B"]\n  a --> b';

  it("is kept in comment lines that reading the drawing skips", () => {
    const put = writePlaces(text, { a: { x: 10.4, y: -20 }, gone: { x: 1, y: 1 } }, ["a", "b"]);
    expect(put).toBe(`${text}\n  %% at a 10 -20`);
    expect(readPlaces(put)).toEqual({ a: { x: 10, y: -20 } });
    expect(readFlow(put)).toEqual(readFlow(text));
    expect(writePlaces(put, {}, ["a", "b"])).toBe(text);
  });

  it("stays through an edit, goes with its box, and doesn't count as a change to what runs", () => {
    const put = writePlaces(text, { a: { x: 5, y: 5 }, b: { x: 9, y: 9 } }, ["a", "b"]);
    const without = changed(put, (f) => removeBox(f, "b"));
    expect(readPlaces(without)).toEqual({ a: { x: 5, y: 5 } });
    expect(sameRun(put, text)).toBe(true);
    expect(sameRun(without, text)).toBe(false);
  });

  it("is what's used in place of the automatic layout, which follows the links", () => {
    const f = readFlow(text);
    const auto = layout(f, {}, "LR", {});
    expect(auto["b"]?.x).toBeGreaterThan(auto["a"]?.x ?? 0);
    expect(layout(f, {}, "TD", {})["b"]?.y).toBeGreaterThan(layout(f, {}, "TD", {})["a"]?.y ?? 0);
    expect(layout(f, {}, "LR", { a: { x: 700, y: 3 } })["a"]).toEqual({ x: 700, y: 3 });
  });
});

describe("changing a drawing", () => {
  it("gives a new box an id of its own and joins it after the one it follows", () => {
    let f = flow(START);
    f = addBox(f, newBox(f, "agent"), "s");
    f = addBox(f, newBox(f, "agent"), "agent");
    expect(f.boxes.map((b) => b.id)).toEqual(["s", "agent", "agent2"]);
    expect(f.links.map((l) => [l.a, l.b])).toEqual([["s", "agent"], ["agent", "agent2"]]);
  });

  it("asks a rule of each line out of an if, and shares out a second line from a plain box", () => {
    let f = flow(START, 'q{"if: Which?"}', 'a["note: A"]', 'b["note: B"]', "s --> q");
    f = join(join(f, "q", "a"), "q", "b");
    expect(outs(f, "q").map((l) => l.rule)).toEqual(["otherwise", "they replied"]);
    f = join(f, "s", "a");
    expect(outs(f, "s").map((l) => [l.rate, l.guess])).toEqual([[50, true], [50, true]]);
    const one = outs(f, "s")[1];
    expect(one && outs(removeLink(f, one), "s").map((l) => l.rate)).toEqual([100]);
  });

  it("never joins a box to itself or twice", () => {
    const f = join(flow(START, 'a["note: A"]'), "s", "a");
    expect(join(f, "s", "a")).toBe(f);
    expect(join(f, "a", "a")).toBe(f);
  });
});

describe("saying each change", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const make = (answer: (text: string, read: string | undefined) => Saved) => {
    const said: [string, string | undefined][] = [];
    const d = new Drawing({ text: "one", version: "v1" }, async (text, read) => {
      said.push([text, read]);
      return answer(text, read);
    });
    return { d, said };
  };
  const done = (text: string): Saved => ({ was: "done", now: { text, version: `after ${text}` } });
  const soon = () => vi.advanceTimersByTimeAsync(700);

  it("says one draw for edits that come close together, over what was read", async () => {
    const { d, said } = make(done);
    d.edit("two", "title");
    d.edit("three", "title");
    expect(d.get().unsaved).toBe(true);
    await soon();
    expect(said).toEqual([["three", "v1"]]);
    expect(d.get()).toMatchObject({ text: "three", unsaved: false, error: null });
    // Typing was one step back, and undoing it is another draw.
    d.undo();
    await soon();
    expect(said.at(-1)).toEqual(["one", "after three"]);
    d.redo();
    expect(d.get().text).toBe("three");
  });

  it("says it again when only the numbers moved on", async () => {
    const { d, said } = make((text, read) => (read === "v1" ? { was: "stale", now: { text: "one", version: "v2" } } : done(text)));
    d.edit("two");
    await soon();
    expect(said).toEqual([["two", "v1"], ["two", "v2"]]);
    expect(d.get()).toMatchObject({ text: "two", unsaved: false, mine: null });
  });

  it("takes in another's drawing and keeps yours to put back", async () => {
    let held: Held = { text: "theirs", version: "v2" };
    const { d } = make((text, read) => {
      if (read !== held.version) return { was: "stale", now: held };
      held = { text, version: `after ${text}` };
      return done(text);
    });
    d.edit("mine");
    await soon();
    expect(d.get()).toMatchObject({ text: "theirs", mine: "mine", unsaved: false });
    d.edit(d.get().mine ?? "");
    await soon();
    expect(held.text).toBe("mine");
    expect(d.get().mine).toBeNull();
  });

  it("takes in a redraw heard while nothing of yours is waiting, and ignores an echo of its own", async () => {
    const { d } = make(done);
    d.edit("two");
    await soon();
    d.edit("three");
    await soon();
    d.heard({ text: "two", version: "v-old" });
    expect(d.get().text).toBe("three");
    d.heard({ text: "theirs", version: "v9" });
    expect(d.get()).toMatchObject({ text: "theirs", mine: "three" });
    d.undo();
    expect(d.get().text).toBe("three");
  });

  it("keeps what's on screen when it can't be saved, and saves it on another try", async () => {
    let up = false;
    const { d } = make((text) => (up ? done(text) : { was: "refused", says: "No." }));
    d.edit("two");
    await soon();
    expect(d.get()).toMatchObject({ text: "two", unsaved: true, error: "Not saved. No." });
    up = true;
    await d.flush();
    expect(d.get()).toMatchObject({ unsaved: false, error: null });
  });
});
