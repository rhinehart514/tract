// Writes to the board as ops against a revision (src/core/boardops.ts): replays, refusals, pins and authorship.

import { describe, expect, it } from "vitest";
import { applyOps, diffOps, layoutOf, withLayout, type OpBatch } from "../src/core/boardops.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";

// A comment by default: its words are its own. Lens cards carry only their pointer.
const card = (id: string, at: [number, number], o: Partial<ArchNode> = {}): ArchNode => ({ id, kind: "note", label: id, on: "price", at, by: "you", ...o });
const board = (): Architecture => ({
  nodes: [{ id: "price", kind: "named", label: "", value: "price", at: [0, 600], by: "you" }, card("promise", [0, 0]), card("hero", [400, 0], { by: "claude" }), card("pricing", [0, 300], { kind: "fact", label: "", claim: "pricing", on: undefined })],
});
const batch = (by: string, ops: OpBatch["ops"]): OpBatch => ({ base: "0000000000000000", by, why: "test", ops });
const ok = (r: ReturnType<typeof applyOps>) => {
  if (!r.ok) throw new Error(`refused: ${r.gone.join(", ")}`);
  return r;
};

describe("applyOps", () => {
  it("replays a batch made on an older board onto the newer one: nothing the newer one has is lost", () => {
    const old = board();
    // The person reworded the promise on the board they had...
    const mine = batch("you", diffOps(old, { ...old, nodes: old.nodes.map((n) => (n.id === "promise" ? { ...n, label: "Ship with a yes" } : n)) }));
    // ...while an agent added a card and the person's other window moved the hero.
    const newer = ok(applyOps(old, undefined, batch("claude", [{ op: "add", card: { id: "quote", kind: "note", label: "They asked for undo", on: "hero" }, place: { near: "hero" } }])));
    const moved = ok(applyOps(newer.board, newer.layout, batch("you", [{ op: "move", card: "hero", at: [800, 40], pin: true }])));
    const r = ok(applyOps(moved.board, moved.layout, mine));
    expect(r.changed).toEqual(["promise"]);
    expect(r.board.nodes.find((n) => n.id === "promise")).toMatchObject({ label: "Ship with a yes", by: "you" });
    expect(r.board.nodes.find((n) => n.id === "quote")).toBeTruthy();
    expect(r.board.nodes.find((n) => n.id === "hero")).toMatchObject({ at: [800, 40], pinned: true });
  });

  it("refuses a batch whose card is gone, and applies none of it", () => {
    const r = applyOps(board(), undefined, batch("you", [{ op: "words", card: "promise", label: "New words" }, { op: "move", card: "deleted", at: [1, 1], pin: true }]));
    expect(r).toEqual({ ok: false, gone: ["deleted"] });
    // Removing a card that's already gone isn't a refusal: what it wanted is so.
    expect(ok(applyOps(board(), undefined, batch("you", [{ op: "remove", card: "deleted" }]))).removed).toEqual([]);
  });

  it("pins a person's drag; an agent can't move a pinned card, and its new cards land clear of it", () => {
    const dragged = ok(applyOps(board(), undefined, batch("you", [{ op: "move", card: "hero", at: [600, 600], pin: true }])));
    expect(dragged.layout.hero).toEqual([600, 600, "you"]);
    expect(dragged.moved).toEqual(["hero"]);
    const agent = ok(applyOps(dragged.board, dragged.layout, batch("claude", [{ op: "move", card: "hero", at: [0, 0], pin: false }, { op: "add", card: { id: "angle", kind: "named", label: "", value: "offer" }, place: { at: [600, 600] } }])));
    expect(agent.kept).toEqual(["hero"]);
    expect(agent.board.nodes.find((n) => n.id === "hero")?.at).toEqual([600, 600]);
    const angle = agent.placed.angle;
    expect(angle?.[0]).toBe(600);
    expect(angle?.[1]).toBeGreaterThan(600 + 100);
  });

  it("keeps a person's card from an agent's words, edits and removal, and reports it as kept", () => {
    const r = ok(applyOps(board(), undefined, batch("claude", [{ op: "words", card: "promise", label: "Claude's words" }, { op: "remove", card: "pricing" }, { op: "words", card: "hero", label: "Claude's hero" }])));
    expect(r.kept.sort()).toEqual(["pricing", "promise"]);
    expect(r.changed).toEqual(["hero"]);
    expect(r.board.nodes.map((n) => n.id)).toEqual(["price", "promise", "hero", "pricing"]);
  });

  it("gives an added card a free id when its id was taken meanwhile, and later ops follow it", () => {
    const r = ok(applyOps(board(), undefined, batch("you", [{ op: "add", card: { id: "hero", kind: "note", label: "Mine", on: "price" }, place: { at: [0, 900] } }, { op: "words", card: "hero", label: "Mine, reworded" }])));
    expect(r.added).toEqual(["hero-2"]);
    expect(r.board.nodes.find((n) => n.id === "hero-2")?.label).toBe("Mine, reworded");
    expect(r.board.nodes.find((n) => n.id === "hero")?.label).toBe("hero");
  });

  it("binds a card to what it shows", () => {
    const bound = ok(applyOps(board(), undefined, batch("claude", [{ op: "bind", card: "hero", to: { to: "copy", asset: "hero-v1", frame: "hero-desktop" } }])));
    expect(bound.board.nodes.find((n) => n.id === "hero")).toMatchObject({ kind: "copy", copy: "hero-v1", frame: "hero-desktop" });
  });

  it("takes a card's comments with it, and a frame's with the frame", () => {
    const b: Architecture = { ...board(), frames: [{ id: "proof", label: "Proof", at: [0, 0], size: [800, 800] }] };
    b.nodes.push(card("on-frame", [10, 10], { on: "proof" }), card("reply", [10, 50], { on: "promise" }));
    const gone = ok(applyOps(b, undefined, batch("you", [{ op: "remove", card: "price" }])));
    // promise and hero were on price; reply was on promise.
    expect(gone.removed.sort()).toEqual(["hero", "price", "promise", "reply"]);
    const framed = ok(applyOps(b, undefined, batch("you", [{ op: "frame", frame: { id: "proof", remove: true } }])));
    expect(framed.removed).toEqual(["on-frame"]);
    expect(framed.board.frames).toBeUndefined();
  });

  it("turns any edit into ops that rebuild it", () => {
    const from = board();
    const to: Architecture = {
      nodes: [{ id: "price", kind: "named", label: "", value: "offer", at: [0, 600], by: "you" }, { ...card("promise", [10, 10]), label: "Changed" }, card("hero", [400, 0], { by: "claude", act: "Say it" }), card("new", [900, 0], { on: "hero" })],
      frames: [{ id: "market", label: "Market", at: [0, 0], size: [800, 600], values: { price: "$29" } }],
    };
    const r = ok(applyOps(from, undefined, batch("you", diffOps(from, to))));
    const strip = (a: Architecture) => ({ ...a, nodes: a.nodes.map((n) => ({ ...n, by: undefined })).sort((x, y) => x.id.localeCompare(y.id)) });
    expect(strip(r.board)).toEqual(strip(to));
  });

  it("keeps positions in a layout block, sorted by id, with `you` on a pinned card", () => {
    const b: Architecture = { nodes: [card("z", [1, 2]), card("a", [3, 4], { pinned: true })] };
    expect(Object.entries(layoutOf(b))).toEqual([
      ["a", [3, 4, "you"]],
      ["z", [1, 2]],
    ]);
    expect(withLayout({ nodes: [card("a", [0, 0])] }, { a: [5, 6, "you"] }).nodes[0]).toMatchObject({ at: [5, 6], pinned: true });
  });
});
