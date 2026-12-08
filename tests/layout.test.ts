// Tidy (docs/adr/0023): each frame's cards packed inside it by their real size, pinned cards left where
// they are, cards outside every frame packed to the right of the frames.
import { describe, expect, it } from "vitest";
import { sizeOf, type Point } from "../src/core/cards.ts";
import { tidy } from "../src/core/layout.ts";
import type { ArchNode, Architecture, BoardFrame } from "../src/core/types.ts";

const fact = (id: string, at: Point): ArchNode => ({ id, kind: "fact", label: "", claim: id, at });
const copy = (id: string, at: Point): ArchNode => ({ id, kind: "copy", label: "", copy: id, frame: "x-post", at });
const box = (n: ArchNode, at: Point) => ({ x: at[0], y: at[1], w: sizeOf(n)[0], h: sizeOf(n)[1] });
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const insideFrame = (n: ArchNode, at: Point, f: BoardFrame) => at[0] >= f.at[0] && at[1] >= f.at[1] && at[0] + sizeOf(n)[0] <= f.at[0] + f.size[0] && at[1] + sizeOf(n)[1] <= f.at[1] + f.size[1];

describe("Tidy", () => {
  const frame: BoardFrame = { id: "proof", label: "Proof", at: [0, 0], size: [900, 300] };
  const board: Architecture = {
    nodes: [fact("a", [10, 10]), fact("b", [50, 200]), copy("c", [400, 20]), fact("d", [60, 60]), fact("loose", [2000, 900]), { id: "note-a", kind: "note", label: "Why?", on: "a", at: [30, 40] }],
    frames: [frame],
  };

  it("packs a frame's cards inside it, none on another, growing the frame when they need the room", () => {
    const { at, frames } = tidy(board);
    const f = frames.find((x) => x.id === "proof") as BoardFrame;
    const mine = board.nodes.filter((n) => n.id !== "loose");
    for (const n of mine) expect(insideFrame(n, at[n.id] as Point, f)).toBe(true);
    for (const a of mine) for (const b of mine) if (a !== b) expect(overlap(box(a, at[a.id] as Point), box(b, at[b.id] as Point))).toBe(false);
    expect(f.size[1]).toBeGreaterThanOrEqual(300);
    expect(f.at).toEqual([0, 0]);
  });

  it("puts a comment right after the card it's on", () => {
    const { at } = tidy(board);
    const order = ["a", "note-a"].map((id) => at[id] as Point);
    expect(order[1]?.[1]).toBe(order[0]?.[1]);
    expect((order[1]?.[0] ?? 0) > (order[0]?.[0] ?? 0)).toBe(true);
  });

  it("packs cards outside every frame to the right of the frames", () => {
    const { at, frames } = tidy(board);
    const right = Math.max(...frames.map((f) => f.at[0] + f.size[0]));
    expect((at.loose as Point)[0]).toBeGreaterThan(right);
  });

  it("leaves a pinned card where it is and packs the rest around it", () => {
    const { at } = tidy(board, new Set(["d"]));
    expect(at.d).toBeUndefined();
    const pinned = box(board.nodes.find((n) => n.id === "d") as ArchNode, [60, 60]);
    for (const n of board.nodes.filter((x) => x.id !== "d" && at[x.id])) expect(overlap(box(n, at[n.id] as Point), pinned)).toBe(false);
  });
});
