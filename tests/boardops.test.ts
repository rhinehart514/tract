// Writes to the board as ops against a revision (src/core/boardops.ts): replays, refusals, pins and authorship.

import { describe, expect, it } from "vitest";
import { applyOps, diffOps, layoutOf, withLayout, type OpBatch } from "../src/core/boardops.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";

const card = (id: string, at: [number, number], o: Partial<ArchNode> = {}): ArchNode => ({ id, kind: "value", label: id, status: "idea", at, by: "you", ...o });
const board = (): Architecture => ({
  nodes: [card("promise", [0, 0]), card("hero", [400, 0], { by: "claude" }), card("pricing", [0, 300], { kind: "surface", surface: "owned" })],
  edges: [{ from: "promise", to: "hero" }],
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
    const newer = ok(applyOps(old, undefined, batch("claude", [{ op: "add", card: { id: "quote", kind: "note", label: "They asked for undo", status: "idea" }, place: { near: "hero" } }])));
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
    const agent = ok(applyOps(dragged.board, dragged.layout, batch("claude", [{ op: "move", card: "hero", at: [0, 0], pin: false }, { op: "add", card: { id: "angle", kind: "value", label: "Angle", status: "idea" }, place: { at: [600, 600] } }])));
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
    expect(r.board.nodes.map((n) => n.id)).toEqual(["promise", "hero", "pricing"]);
  });

  it("gives an added card a free id when its id was taken meanwhile, and later ops follow it", () => {
    const r = ok(applyOps(board(), undefined, batch("you", [{ op: "add", card: { id: "hero", kind: "note", label: "Mine", status: "idea" }, place: { at: [0, 900] } }, { op: "link", from: "promise", to: "hero" }])));
    expect(r.added).toEqual(["hero-2"]);
    expect(r.board.edges).toContainEqual({ from: "promise", to: "hero-2" });
  });

  it("binds a card to what it shows, and an agent only rewrites a line that means something", () => {
    const b = board();
    const bound = ok(applyOps(b, undefined, batch("claude", [{ op: "bind", card: "hero", to: { to: "copy", asset: "hero-v1", frame: "hero-desktop" } }])));
    expect(bound.board.nodes.find((n) => n.id === "hero")).toMatchObject({ kind: "copy", copy: "hero-v1", frame: "hero-desktop" });
    const plain = ok(applyOps(b, undefined, batch("claude", [{ op: "link", from: "promise", to: "hero", label: "backs" }])));
    expect(plain.lines).toEqual([]);
    const meaning = ok(applyOps({ ...b, edges: [{ from: "promise", to: "hero", label: "because" }] }, undefined, batch("claude", [{ op: "link", from: "promise", to: "hero", label: "backs", says: "x" }])));
    expect(meaning.lines).toEqual(["promise->hero"]);
  });

  it("turns any edit into ops that rebuild it", () => {
    const from = board();
    const to: Architecture = {
      nodes: [{ ...card("promise", [10, 10]), label: "Changed", notes: "why" }, card("hero", [400, 0], { by: "claude", status: "live" }), card("new", [900, 0], { kind: "note" })],
      edges: [{ from: "new", to: "hero", label: "backs" }],
      frames: [{ id: "lane-0", label: "Market", at: [0, 0], size: [800, 600] }],
    };
    const r = ok(applyOps(from, undefined, batch("you", diffOps(from, to))));
    const strip = (a: Architecture) => ({ ...a, nodes: a.nodes.map((n) => ({ ...n, by: undefined })).sort((x, y) => x.id.localeCompare(y.id)) });
    expect(strip(r.board)).toEqual(strip(to));
  });

  it("keeps positions in a layout block, sorted by id, with `you` on a pinned card", () => {
    const b: Architecture = { nodes: [card("z", [1, 2]), card("a", [3, 4], { pinned: true })], edges: [] };
    expect(Object.entries(layoutOf(b))).toEqual([
      ["a", [3, 4, "you"]],
      ["z", [1, 2]],
    ]);
    expect(withLayout({ nodes: [card("a", [0, 0])] }, { a: [5, 6, "you"] }).nodes[0]).toMatchObject({ at: [5, 6], pinned: true });
  });
});
