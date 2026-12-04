// GTMs as pages of one file, frames on the board, and how a card picks its shape.

import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { rebase } from "../src/core/architecture.ts";
import { areaOf, frameOf, shapeOf } from "../src/core/shapes.ts";
import type { Architecture } from "../src/core/types.ts";
import { openDb } from "../src/shared/db.ts";
import { readDoc, updateDoc } from "../src/truth/files.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

let gtm: Gtm;
let dir: string;
const file = () => join(dir, "strelva.tract");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tract-pages-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  gtm = createGtm(openDb(":memory:"));
  gtm.truth.register(dir);
});

describe("GTMs as pages", () => {
  it("starts with one page, the board that was already there", () => {
    const { pages, page } = gtm.truth.pages("strelva");
    expect(page).toBe("main");
    expect(pages).toEqual([{ id: "main", name: "Main", cards: gtm.truth.architecture("strelva").nodes.length }]);
  });

  it("opens a new blank GTM, and switching back brings the old board back untouched", () => {
    const before = gtm.truth.architecture("strelva");
    const id = gtm.truth.addPage("strelva", "Pest pros, packs of 40", false);
    expect(id).toBe("pest-pros-packs-of-40");
    expect(gtm.truth.pages("strelva").page).toBe(id);
    expect(gtm.truth.architecture("strelva").nodes).toEqual([]);
    // Edits land on the open page only.
    gtm.truth.saveProduction("strelva", { nodes: [{ id: "pros", kind: "audience", label: "Pest pros", status: "idea", at: [0, 0] }], edges: [] });
    gtm.truth.openPage("strelva", "main");
    expect(gtm.truth.architecture("strelva").nodes.map((n) => n.id)).toEqual(before.nodes.map((n) => n.id));
    gtm.truth.openPage("strelva", id);
    expect(gtm.truth.architecture("strelva").nodes.map((n) => n.id)).toEqual(["pros"]);
    expect(gtm.truth.pages("strelva").pages.map((p) => [p.id, p.cards])).toEqual([
      ["main", before.nodes.length],
      [id, 1],
    ]);
  });

  it("copies the open GTM without Claude's changes to undo, and keeps each page's own undo", () => {
    const had = gtm.truth.history("strelva").length;
    gtm.truth.applyByAgent("strelva", { ...gtm.truth.architecture("strelva"), nodes: [...gtm.truth.architecture("strelva").nodes, { id: "c1", kind: "note", label: "From Claude", status: "idea" }] }, "claude", "a note");
    expect(gtm.truth.history("strelva")).toHaveLength(had + 1);
    gtm.truth.addPage("strelva", "Copy", true);
    expect(gtm.truth.history("strelva")).toHaveLength(0);
    expect(gtm.truth.architecture("strelva").nodes.some((n) => n.id === "c1")).toBe(true);
    gtm.truth.openPage("strelva", "main");
    expect(gtm.truth.history("strelva")).toHaveLength(had + 1);
  });

  it("renames and removes pages, but never the last one", () => {
    const id = gtm.truth.addPage("strelva", "Second", false);
    gtm.truth.renamePage("strelva", id, "Agents first");
    expect(gtm.truth.pages("strelva").pages.find((p) => p.id === id)?.name).toBe("Agents first");
    gtm.truth.removePage("strelva", id);
    expect(gtm.truth.pages("strelva")).toMatchObject({ page: "main", pages: [{ id: "main" }] });
    expect(() => gtm.truth.removePage("strelva", "main")).toThrow(/at least one/);
  });

  it("writes the open page's board as the file's board, and the closed ones under pages", () => {
    gtm.truth.addPage("strelva", "Second", false);
    const text = readFileSync(file(), "utf8");
    expect(text).toMatch(/^page: second$/m);
    expect(text).toMatch(/- id: main\n\s+name: Main\n\s+board:/);
    expect(text).not.toMatch(/- id: second\n\s+name: Second\n\s+board:/);
  });

  it("turns a version a person made into a GTM of its own when the file is brought forward", () => {
    const board = gtm.truth.architecture("strelva");
    updateDoc(file(), (d) => {
      d.versions = { "agents-first": { description: "Agents first. Make agents the front door.", by: "you", board: { ...board, nodes: board.nodes.slice(0, 2) } } };
    });
    gtm.truth.register(dir);
    expect(readDoc(file()).versions).toEqual({});
    expect(gtm.truth.pages("strelva").pages.map((p) => [p.id, p.name, p.cards])).toEqual([
      ["main", "Main", board.nodes.length],
      ["agents-first", "Agents first", 2],
    ]);
  });
});

describe("Frames", () => {
  it("are saved with the board and survive a rebase that didn't touch them", () => {
    const a = gtm.truth.architecture("strelva");
    const framed: Architecture = { ...a, frames: [{ id: "who", label: "Who pays", at: [-20, -20], size: [300, 400] }] };
    gtm.truth.saveProduction("strelva", framed, a);
    expect(gtm.truth.architecture("strelva").frames).toEqual(framed.frames);
    // An edit made on a board without the frame doesn't remove it; one that removes it does.
    const moved = { ...a, nodes: a.nodes.map((n, i) => (i === 0 ? { ...n, at: [5, 5] as [number, number] } : n)) };
    expect(rebase(framed, a, moved).frames).toEqual(framed.frames);
    expect(rebase(framed, framed, { ...framed, frames: [] }).frames).toBeUndefined();
  });

  it("hold the cards whose corner sits inside them, the smallest frame winning", () => {
    const frames = [
      { id: "big", label: "Big", at: [0, 0] as [number, number], size: [1000, 1000] as [number, number] },
      { id: "small", label: "Small", at: [100, 100] as [number, number], size: [200, 200] as [number, number] },
    ];
    expect(frameOf([150, 150], frames)?.id).toBe("small");
    expect(frameOf([500, 500], frames)?.id).toBe("big");
    expect(frameOf([2000, 0], frames)).toBeNull();
  });

  it("are left alone by Claude unless it sends its own", () => {
    const a = gtm.truth.architecture("strelva");
    gtm.truth.saveProduction("strelva", { ...a, frames: [{ id: "mine", label: "Mine", at: [0, 0], size: [10, 10] }] }, a);
    gtm.truth.applyByAgent("strelva", { nodes: [...a.nodes, { id: "c2", kind: "note", label: "x", status: "idea" }], edges: a.edges }, "claude", "note");
    expect(gtm.truth.architecture("strelva").frames?.map((f) => f.id)).toEqual(["mine"]);
  });
});

describe("Shapes", () => {
  const card = (over: Partial<Parameters<typeof shapeOf>[0]> & { kind: Parameters<typeof shapeOf>[0]["kind"] }) => ({ label: "x", ...over });
  it("follows the words first: a link is a page, quotes are a quote, a leading number is a number", () => {
    expect(shapeOf(card({ kind: "surface", label: "Home", url: "https://x.example" }))).toBe("page");
    expect(shapeOf(card({ kind: "intent", label: "“Where are they getting in?”" }))).toBe("quote");
    expect(shapeOf(card({ kind: "conversion", label: "$295 kit" }))).toBe("metric");
    expect(shapeOf(card({ kind: "value", label: "4.2% visit to checkout" }))).toBe("metric");
  });
  it("then the kind, and a shape the person picked beats both", () => {
    expect(shapeOf(card({ kind: "audience", label: "Landlords" }))).toBe("entity");
    expect(shapeOf(card({ kind: "loop", label: "Refurbished kits" }))).toBe("stage");
    expect(shapeOf(card({ kind: "audience", label: "$295", shape: "bet" }))).toBe("bet");
    expect(areaOf({ kind: "conversion" })).toBe("revenue");
    expect(areaOf({ kind: "conversion", area: "experiments" })).toBe("experiments");
    expect(areaOf({ kind: "note" })).toBeNull();
  });
  it("keeps an unknown shape out of the file", () => {
    const a = gtm.truth.architecture("strelva");
    expect(() => gtm.truth.saveProduction("strelva", { ...a, nodes: [{ ...a.nodes[0], shape: "blob" } as never, ...a.nodes.slice(1)] })).toThrow();
    expect(readFileSync(file(), "utf8")).not.toContain("blob");
  });
});
