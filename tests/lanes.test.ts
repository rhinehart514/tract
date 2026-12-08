// A card's section: one answer for the wide board and the phone's lanes (core/sections.ts placeOf).
import { describe, expect, it } from "vitest";
import { ALSO_HERE, HEAD_GROUP, ownHostOf, placeOf, type SectionCol } from "../src/core/sections.ts";
import type { ArchNode, BoardFrame } from "../src/core/types.ts";

// The app's five sections (web/src/views/story/plain.tsx COLUMNS), as placing sees them.
const COLS: SectionCol[] = [
  { title: "Market", area: "intelligence", groups: [{ kind: "audience" }, { kind: "intent" }, { kind: "competitor" }] },
  { title: "Product", area: "strategy", groups: [{ kind: "value" }] },
  { title: "Presence", area: "creative", groups: [{ kind: "surface" }] },
  { title: "Distribution", area: "distribution", groups: [{ kind: "partner" }, { kind: "loop" }] },
  { title: "Growth", area: "revenue", groups: [{ kind: "conversion" }] },
];
const PRESENCE = 2;
const DISTRIBUTION = 3;
const GROWTH = 4;
const page = (id: string, url: string, at: [number, number] = [0, 0]): ArchNode => ({ id, label: id, kind: "surface", url, at }) as ArchNode;

describe("where a card sits", () => {
  const nodes = [page("home", "https://strelva.com"), page("check", "https://strelva.com/check"), page("guides", "https://dev.to/strelva"), page("mcp", "https://registry.example.com/strelva")];
  const host = ownHostOf(nodes);
  const at = (n: ArchNode, frames: BoardFrame[] = []) => placeOf(COLS, n, frames, host);

  it("puts the product's own pages in Presence and places elsewhere in Distribution's channels", () => {
    expect(host).toBe("strelva.com");
    expect(at(nodes[0] as ArchNode)).toEqual([PRESENCE, 0]);
    expect(at(nodes[2] as ArchNode)).toEqual([DISTRIBUTION, HEAD_GROUP]);
    expect(at(nodes[3] as ArchNode)).toEqual([DISTRIBUTION, HEAD_GROUP]);
  });

  it("follows the section region a card sits in, under Also here when its kind belongs elsewhere", () => {
    const moved = page("check2", "https://strelva.com/x", [1100, 100]);
    expect(at(moved, [{ id: "lane-4", label: "Growth", at: [1000, 0], size: [400, 400] }])).toEqual([GROWTH, ALSO_HERE]);
    // A region coloured for a section counts as that section, whatever it's called.
    expect(at(moved, [{ id: "f2", label: "Money", area: "revenue", at: [1000, 0], size: [400, 400] }])).toEqual([GROWTH, ALSO_HERE]);
    // A frame that isn't a section doesn't move it.
    expect(at(moved, [{ id: "f1", label: "Ideas", at: [1000, 0], size: [400, 400] }])).toEqual([PRESENCE, 0]);
  });
});
