// GTM pages fold into frames on read (docs/adr/0024): one board, ids kept, words kept, a page's own
// offer lines on its frame. The fixture is shaped like the one real file that held pages (RodentRadar):
// the main page open, a second page with a frame, an audience card and a note on it, a third page empty.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import { createGtm, type Gtm } from "../src/app.ts";
import { frameOf, offerIn } from "../src/core/cards.ts";
import { foldPages } from "../src/core/foldpages.ts";
import type { Architecture } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc } from "../src/truth/files.ts";

const lines = { promise: "Find where the mice get in.", price: "$295", offer: "Eight sensors and a person reviewing it." };
const main: Architecture = {
  nodes: [
    { id: "homeowners", kind: "named", label: "", value: "subject:homeowners", at: [351, -954] },
    { id: "promise", kind: "named", label: "", value: "promise", at: [0, 0] },
  ],
  frames: [{ id: "lane-0", label: "Who", at: [0, 0], size: [1374, 887] }],
};
// "New GTM": a frame, a group of buyers and a note on it, as RodentRadar's second page holds them.
const second: Architecture = {
  nodes: [
    { id: "new-group-of-people", kind: "named", label: "", value: "subject:new-group-of-people", at: [-608, -259] },
    { id: "note", kind: "note", label: "Note", on: "new-group-of-people", at: [-15, -670] },
    // An id the main board already uses.
    { id: "promise", kind: "named", label: "", value: "promise", at: [-400, -400] },
  ],
  frames: [
    { id: "frame-1", label: "Frame 1", at: [-31, -689], size: [300, 120] },
    { id: "frame-2", label: "Frame 2", at: [-628, -279], size: [300, 89] },
  ],
};
const groups = [{ id: "pest-pros", name: "Pest control companies" }];

describe("foldPages", () => {
  const folded = foldPages({
    board: main,
    page: "main",
    pages: [
      { id: "main", name: "Main" },
      { id: "new-gtm", name: "New GTM", board: second, offer: { price: "$95 per install", audiences: ["pest-pros"] }, bet: { says: "Pest pros pay per install", test: { by: "2027-02-15", pass: "5 installs" } } },
      { id: "new-gtm-2", name: "New GTM", board: { nodes: [] } },
    ],
    lines,
    groups,
  });
  const frame = folded.board.frames?.find((f) => f.id === "new-gtm");

  it("keeps the open page as the board and makes each other page with something on it a frame", () => {
    expect(folded.board.nodes.filter((n) => main.nodes.some((m) => m.id === n.id && m.at === n.at))).toHaveLength(2);
    expect(frame).toMatchObject({ label: "New GTM", values: { price: "$95 per install" } });
    // The empty page goes: nothing on it, nothing of its own.
    expect(folded.board.frames?.some((f) => f.id.startsWith("new-gtm-2"))).toBe(false);
    expect(folded.lines).toEqual(lines);
  });

  it("keeps ids, renames only a clash, and moves comments with their cards", () => {
    const ids = folded.board.nodes.map((n) => n.id);
    expect(ids).toContain("new-group-of-people");
    expect(ids).toContain("note");
    expect(ids).toContain("promise-new-gtm");
    expect(new Set(ids).size).toBe(ids.length);
    expect(folded.board.nodes.find((n) => n.id === "note")).toMatchObject({ label: "Note", on: "new-group-of-people" });
    // The page's own frames come along, inside its frame, reading its price too.
    for (const id of ["frame-1", "frame-2"]) expect(folded.board.frames?.find((f) => f.id === id)?.values).toEqual({ price: "$95 per install" });
  });

  it("puts the page's cards inside its frame, right of the board, clear of it", () => {
    if (!frame) throw new Error("no frame");
    expect(frame.at[0]).toBeGreaterThan(1374);
    for (const id of ["new-group-of-people", "promise-new-gtm"]) {
      const n = folded.board.nodes.find((x) => x.id === id);
      expect(n?.at && frameOf(folded.board, [n.at[0], n.at[1]])?.id).toMatch(/^(new-gtm|frame-1|frame-2)$/);
    }
    // Copy inside the frame reads the page's price.
    expect(offerIn({ ...lines, audiences: [] }, frame).price).toBe("$95 per install");
  });

  it("keeps what a frame can't hold as comments on it: the page's own buyers and its bet", () => {
    const said = folded.board.nodes.filter((n) => n.kind === "note" && n.on === "new-gtm").map((n) => n.label);
    expect(said).toEqual(["Groups of buyers for “New GTM”: Pest control companies.", "The bet for “New GTM”: Pest pros pay per install. Passes at 5 installs by 2027-02-15."]);
  });

  it("an open page's own lines become the product's; the pages that followed the product's keep them on their frame", () => {
    const f = foldPages({ board: main, page: "solo", pages: [{ id: "main", name: "Main", board: second }, { id: "solo", name: "Solo", offer: { price: "$49 a month" } }], lines, groups });
    expect(f.lines.price).toBe("$49 a month");
    expect(f.board.frames?.find((x) => x.id === "main")?.values).toEqual({ price: "$295" });
  });
});

describe("an older file with pages", () => {
  const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
  let gtm: Gtm;
  let dir: string;
  const file = () => join(dir, "strelva.tract");
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "tract-foldpages-"));
    cpSync(FIXTURE, dir, { recursive: true });
    gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("reads as one board and writes no pages on its next save", async () => {
    const raw = parse(readFileSync(file(), "utf8")) as Record<string, unknown>;
    raw.page = "main";
    raw.pages = [
      { id: "main", name: "Main" },
      { id: "new-gtm", name: "New GTM", offer: { price: "$95 per install" }, board: { frames: [{ id: "frame-1", label: "Frame 1", at: [-31, -689], size: [300, 120] }], nodes: [{ id: "a-note", kind: "note", label: "Try pest pros", status: "idea", at: [-15, -670], by: "you" }] } },
      { id: "new-gtm-2", name: "New GTM", board: { nodes: [], edges: [] } },
    ];
    writeFileSync(file(), stringify(raw));
    const board = await gtm.truth.architecture("strelva");
    expect(board.frames?.find((f) => f.id === "new-gtm")).toMatchObject({ label: "New GTM", values: { price: "$95 per install" } });
    expect(board.nodes.find((n) => n.id === "a-note")).toMatchObject({ kind: "note", label: "Try pest pros", on: "frame-1" });
    await gtm.truth.setOffer("strelva", { price: "$295" });
    const text = readFileSync(file(), "utf8");
    expect(text).not.toMatch(/^pages:|^page:/m);
    expect(readDoc(file()).board.frames?.some((f) => f.id === "new-gtm")).toBe(true);
  });
});
