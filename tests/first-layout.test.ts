// A board with no frames opens grouped into the frames its cards belong in, with the promise first.
import { describe, expect, it } from "vitest";
import { frameOf, sizeOf } from "../src/core/cards.ts";
import { firstLayout } from "../src/core/layout.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";

const board: Architecture = {
  nodes: [
    { id: "agency-owners", kind: "named", label: "", value: "subject:agency-owners" },
    { id: "freelancers", kind: "named", label: "", value: "subject:freelancers" },
    { id: "webflow", kind: "named", label: "", value: "subject:webflow" },
    { id: "quote", kind: "note", label: "Is my client's site broken?", on: "agency-owners" },
    { id: "waitlist", kind: "number", label: "Waitlist", source: { from: "reading", card: "waitlist" } },
    { id: "idea", kind: "note", label: "Website check as a tool", on: "waitlist", by: "claude" },
  ] as ArchNode[],
};
const kinds: Record<string, string> = { "agency-owners": "audience", freelancers: "audience", webflow: "rival" };

describe("firstLayout", () => {
  it("puts every card in its frame, adds the promise, and nothing overlaps", () => {
    const r = firstLayout(board, (id) => kinds[id], { promise: true });
    expect(r.frames.map((f) => f.label)).toEqual(["What we promise", "Who buys", "Alternatives and partners", "What we count"]);
    expect(r.added).toHaveLength(1);
    expect(r.added[0]).toMatchObject({ kind: "named", value: "promise" });
    const all = [...r.added, ...board.nodes];
    const inFrame = (id: string) => {
      const at = r.at[id];
      if (!at) throw new Error(`no place for ${id}`);
      return frameOf({ frames: r.frames }, at)?.label;
    };
    expect(inFrame(r.added[0]?.id ?? "")).toBe("What we promise");
    expect(inFrame("agency-owners")).toBe("Who buys");
    expect(inFrame("quote")).toBe("Who buys"); // a comment goes with what it's on
    expect(inFrame("webflow")).toBe("Alternatives and partners");
    expect(inFrame("idea")).toBe("What we count");
    // No two cards overlap.
    const boxes = all.map((n) => ({ id: n.id, x: r.at[n.id]?.[0] ?? 0, y: r.at[n.id]?.[1] ?? 0, w: sizeOf(n)[0], h: sizeOf(n)[1] }));
    for (const a of boxes) for (const b of boxes) if (a.id < b.id) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
    // Frames sit side by side and don't overlap.
    for (let i = 1; i < r.frames.length; i++) expect(r.frames[i]?.at[0]).toBeGreaterThan((r.frames[i - 1]?.at[0] ?? 0) + (r.frames[i - 1]?.size[0] ?? 0));
  });

  it("adds no promise card when the file has no promise or the board has one", () => {
    expect(firstLayout(board, (id) => kinds[id]).added).toEqual([]);
    const withPromise = { nodes: [...board.nodes, { id: "p", kind: "named", label: "", value: "promise" } as ArchNode] };
    expect(firstLayout(withPromise, (id) => kinds[id], { promise: true }).added).toEqual([]);
  });
});
