// A card's section: one answer for the wide board and the phone's lanes.
import { describe, expect, it } from "vitest";
import type { ArchNode, BoardFrame } from "../src/core/types.ts";
import { ALSO_HERE, DISTRIBUTION, HEAD_GROUP, ownHostOf, placeOf } from "../web/src/views/board/lanes.ts";
import { COLUMNS, kindWord } from "../web/src/views/story/plain.tsx";

describe("what an open card is called", () => {
  it("uses the words Add uses, not the shape it's drawn as", () => {
    expect(kindWord("audience")).toBe("Group of people");
    expect(kindWord("competitor")).toBe("Alternative");
    expect(kindWord("note")).toBe("Note");
  });
});

const col = (title: string) => COLUMNS.findIndex((c) => c.title === title);
const page = (id: string, url: string, at: [number, number] = [0, 0]): ArchNode => ({ id, label: id, kind: "surface", url, at }) as ArchNode;

describe("where a card sits", () => {
  const nodes = [page("home", "https://strelva.com"), page("check", "https://strelva.com/check"), page("guides", "https://dev.to/strelva"), page("mcp", "https://registry.example.com/strelva")];
  const host = ownHostOf(nodes);

  it("puts the product's own pages in Presence and places elsewhere in Distribution's channels", () => {
    expect(host).toBe("strelva.com");
    expect(placeOf(nodes[0] as ArchNode, [], host)).toEqual([col("Presence"), 0]);
    expect(placeOf(nodes[2] as ArchNode, [], host)).toEqual([DISTRIBUTION, HEAD_GROUP]);
    expect(placeOf(nodes[3] as ArchNode, [], host)).toEqual([DISTRIBUTION, HEAD_GROUP]);
  });

  it("follows the section region a card sits in, under Also here when its kind belongs elsewhere", () => {
    const growth: BoardFrame = { id: "lane-4", label: "Growth", at: [1000, 0], size: [400, 400] };
    const moved = page("check2", "https://strelva.com/x", [1100, 100]);
    expect(placeOf(moved, [growth], host)).toEqual([col("Growth"), ALSO_HERE]);
    // A frame that isn't a section doesn't move it.
    const plain: BoardFrame = { id: "f1", label: "Ideas", at: [1000, 0], size: [400, 400] };
    expect(placeOf(moved, [plain], host)).toEqual([col("Presence"), 0]);
  });
});
