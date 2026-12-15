// GTMs as pages of one file, frames on the board, and how a card picks its shape.

import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { rebase } from "../src/core/architecture.ts";
import { areaOf, frameOf, shapeOf } from "../src/core/shapes.ts";
import type { Architecture } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc, updateDoc } from "../src/truth/files.ts";
import { findLost, restoreLost } from "../src/truth/lost.ts";
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

let gtm: Gtm;
let dir: string;
const file = () => join(dir, "strelva.tract");

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "tract-pages-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("GTMs as pages", () => {
  it("starts with one page, the board that was already there", async () => {
    const { pages, page } = await gtm.truth.pages("strelva");
    expect(page).toBe("main");
    expect(pages).toMatchObject([{ id: "main", name: "Main", cards: (await gtm.truth.architecture("strelva")).nodes.length, bet: null, offer: { own: [], price: "" } }]);
  });

  it("opens a new blank GTM, and switching back brings the old board back untouched", async () => {
    const before = await gtm.truth.architecture("strelva");
    const id = await gtm.truth.addPage("strelva", "Pest pros, packs of 40", false);
    expect(id).toBe("pest-pros-packs-of-40");
    expect((await gtm.truth.pages("strelva")).page).toBe(id);
    expect((await gtm.truth.architecture("strelva")).nodes).toEqual([]);
    // Edits land on the open page only.
    await gtm.truth.saveProduction("strelva", { nodes: [{ id: "pros", kind: "audience", label: "Pest pros", status: "idea", at: [0, 0] }], edges: [] });
    await gtm.truth.openPage("strelva", "main");
    expect((await gtm.truth.architecture("strelva")).nodes.map((n) => n.id)).toEqual(before.nodes.map((n) => n.id));
    await gtm.truth.openPage("strelva", id);
    expect((await gtm.truth.architecture("strelva")).nodes.map((n) => n.id)).toEqual(["pros"]);
    expect((await gtm.truth.pages("strelva")).pages.map((p) => [p.id, p.cards])).toEqual([
      ["main", before.nodes.length],
      [id, 1],
    ]);
  });

  it("copies the open GTM without Claude's changes to undo, and keeps each page's own undo", async () => {
    const had = (await gtm.truth.history("strelva")).length;
    await gtm.truth.applyByAgent("strelva", { ...(await gtm.truth.architecture("strelva")), nodes: [...(await gtm.truth.architecture("strelva")).nodes, { id: "c1", kind: "note", label: "From Claude", status: "idea" }] }, "claude", "a note");
    expect(await gtm.truth.history("strelva")).toHaveLength(had + 1);
    await gtm.truth.addPage("strelva", "Copy", true);
    expect(await gtm.truth.history("strelva")).toHaveLength(0);
    expect((await gtm.truth.architecture("strelva")).nodes.some((n) => n.id === "c1")).toBe(true);
    await gtm.truth.openPage("strelva", "main");
    expect(await gtm.truth.history("strelva")).toHaveLength(had + 1);
  });

  it("names a second new GTM apart from the first", async () => {
    await gtm.truth.addPage("strelva", "New GTM", false);
    await gtm.truth.addPage("strelva", "New GTM", false);
    await gtm.truth.addPage("strelva", "New GTM", false);
    expect((await gtm.truth.pages("strelva")).pages.map((p) => p.name)).toEqual(["Main", "New GTM", "New GTM 2", "New GTM 3"]);
  });

  it("renames and removes pages, but never the last one", async () => {
    const id = await gtm.truth.addPage("strelva", "Second", false);
    await gtm.truth.renamePage("strelva", id, "Agents first");
    expect((await gtm.truth.pages("strelva")).pages.find((p) => p.id === id)?.name).toBe("Agents first");
    await gtm.truth.removePage("strelva", id);
    expect(await gtm.truth.pages("strelva")).toMatchObject({ page: "main", pages: [{ id: "main" }] });
    await expect(gtm.truth.removePage("strelva", "main")).rejects.toThrow(/at least one/);
  });

  it("writes the open page's board as the file's board, and the closed ones under pages", async () => {
    await gtm.truth.addPage("strelva", "Second", false);
    const text = readFileSync(file(), "utf8");
    expect(text).toMatch(/^page: second$/m);
    expect(text).toMatch(/- id: main\n\s+name: Main\n\s+board:/);
    expect(text).not.toMatch(/- id: second\n\s+name: Second\n\s+board:/);
  });

  it("turns a version a person made into a GTM of its own when the file is brought forward", async () => {
    const board = await gtm.truth.architecture("strelva");
    updateDoc(file(), (d) => {
      d.versions = { "agents-first": { description: "Agents first. Make agents the front door.", by: "you", board: { ...board, nodes: board.nodes.slice(0, 2) } } };
    });
    await gtm.truth.register(dir);
    expect(readDoc(file()).versions).toEqual({});
    expect((await gtm.truth.pages("strelva")).pages.map((p) => [p.id, p.name, p.cards])).toEqual([
      ["main", "Main", board.nodes.length],
      ["agents-first", "Agents first", 2],
    ]);
  });
});

describe("Frames", () => {
  it("are saved with the board and survive a rebase that didn't touch them", async () => {
    const a = await gtm.truth.architecture("strelva");
    const framed: Architecture = { ...a, frames: [{ id: "who", label: "Who pays", at: [-20, -20], size: [300, 400] }] };
    await gtm.truth.saveProduction("strelva", framed, a);
    expect((await gtm.truth.architecture("strelva")).frames).toEqual(framed.frames);
    // An edit made on a board without the frame doesn't remove it; one that removes it does.
    const moved = { ...a, nodes: a.nodes.map((n, i) => (i === 0 ? { ...n, at: [5, 5] as [number, number] } : n)) };
    expect(rebase(framed, a, moved).frames).toEqual(framed.frames);
    expect(rebase(framed, framed, { ...framed, frames: [] }).frames).toBeUndefined();
  });

  it("hold the cards whose corner sits inside them, the smallest frame winning", async () => {
    const frames = [
      { id: "big", label: "Big", at: [0, 0] as [number, number], size: [1000, 1000] as [number, number] },
      { id: "small", label: "Small", at: [100, 100] as [number, number], size: [200, 200] as [number, number] },
    ];
    expect(frameOf([150, 150], frames)?.id).toBe("small");
    expect(frameOf([500, 500], frames)?.id).toBe("big");
    expect(frameOf([2000, 0], frames)).toBeNull();
  });

  it("are left alone by Claude unless it sends its own", async () => {
    const a = await gtm.truth.architecture("strelva");
    await gtm.truth.saveProduction("strelva", { ...a, frames: [{ id: "mine", label: "Mine", at: [0, 0], size: [10, 10] }] }, a);
    await gtm.truth.applyByAgent("strelva", { nodes: [...a.nodes, { id: "c2", kind: "note", label: "x", status: "idea" }], edges: a.edges }, "claude", "note");
    expect((await gtm.truth.architecture("strelva")).frames?.map((f) => f.id)).toEqual(["mine"]);
  });
});

describe("Shapes", () => {
  const card = (over: Partial<Parameters<typeof shapeOf>[0]> & { kind: Parameters<typeof shapeOf>[0]["kind"] }) => ({ label: "x", ...over });
  it("follows the words first: a link is a page, quotes are a quote, a leading number is a number", async () => {
    expect(shapeOf(card({ kind: "surface", label: "Home", url: "https://x.example" }))).toBe("page");
    expect(shapeOf(card({ kind: "intent", label: "“Where are they getting in?”" }))).toBe("quote");
    expect(shapeOf(card({ kind: "conversion", label: "$295 kit" }))).toBe("metric");
    expect(shapeOf(card({ kind: "value", label: "4.2% visit to checkout" }))).toBe("metric");
  });
  it("then the kind, and a shape the person picked beats both", async () => {
    expect(shapeOf(card({ kind: "audience", label: "Landlords" }))).toBe("entity");
    expect(shapeOf(card({ kind: "loop", label: "Refurbished kits" }))).toBe("stage");
    expect(shapeOf(card({ kind: "audience", label: "$295", shape: "bet" }))).toBe("bet");
    expect(areaOf({ kind: "conversion" })).toBe("revenue");
    expect(areaOf({ kind: "conversion", area: "experiments" })).toBe("experiments");
    expect(areaOf({ kind: "note" })).toBeNull();
  });
  it("keeps an unknown shape out of the file", async () => {
    const a = await gtm.truth.architecture("strelva");
    await expect(gtm.truth.saveProduction("strelva", { ...a, nodes: [{ ...a.nodes[0], shape: "blob" } as never, ...a.nodes.slice(1)] })).rejects.toThrow();
    expect(readFileSync(file(), "utf8")).not.toContain("blob");
  });
});

describe("Each GTM has its own bet", () => {
  const bet = { stage: "testing" as const, says: "Agencies pay $49/mo", test: { by: "2027-01-05", pass: "10 paying agencies" }, primary: "", count: { n: 3, on: "2026-12-01" }, log: [] };
  it("travels with its page, and a copy starts from the same bet with the count cleared", async () => {
    await gtm.truth.setBet("strelva", bet);
    expect((await gtm.truth.pages("strelva")).pages[0]?.bet).toMatchObject({ says: "Agencies pay $49/mo", n: 3, of: 10, by: "2027-01-05", pass: "10 paying agencies" });
    await gtm.truth.addPage("strelva", "Blank", false);
    expect((await gtm.truth.offer("strelva")).bet).toBeNull();
    await gtm.truth.openPage("strelva", "main");
    expect((await gtm.truth.offer("strelva")).bet?.count?.n).toBe(3);
    await gtm.truth.addPage("strelva", "Copy", true);
    expect((await gtm.truth.offer("strelva")).bet).toMatchObject({ says: "Agencies pay $49/mo", count: null });
    expect((await gtm.truth.pages("strelva")).pages.map((p) => p.bet?.n ?? null)).toEqual([3, null, null]);
  });
});

describe("A product that lost its file", () => {
  it("finds the commit that deleted it and brings it back as it was", async () => {
    const g = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
    g("init", "-q");
    g("-c", "user.email=t@t", "-c", "user.name=t", "add", ".");
    g("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "start");
    const before = readFileSync(file(), "utf8");
    rmSync(file());
    g("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qam", "Move notes into docs");
    const lost = findLost(dir);
    expect(lost).toMatchObject({ subject: "Move notes into docs", file: "strelva.tract" });
    expect(lost?.cards).toBeGreaterThan(0);
    expect((await gtm.state()).products.find((p) => p.id === "strelva")).toMatchObject({ missing: true, lost: { file: "strelva.tract" } });
    restoreLost(dir);
    expect(existsSync(file())).toBe(true);
    expect(readFileSync(file(), "utf8")).toBe(before);
    expect(() => restoreLost(dir)).toThrow();
  });
  it("is gone from the list once forgotten; its repo is left alone", async () => {
    await gtm.truth.forget("strelva");
    expect((await gtm.truth.list()).some((p) => p.id === "strelva")).toBe(false);
    expect(existsSync(file())).toBe(true);
  });
});

describe("Claude's first draft", () => {
  it("is kept as it lands on an empty board, and still undoes", async () => {
    await gtm.truth.addPage("strelva", "Blank", false);
    const change = await gtm.truth.applyByAgent("strelva", { nodes: [{ id: "who", kind: "audience", label: "Founders", status: "idea" }], edges: [] }, "claude", "first board");
    expect(change.settled).toBe(true);
    expect((await gtm.truth.history("strelva"))[0]?.settled).toBe(true);
    await gtm.truth.undo("strelva", change.at);
    expect((await gtm.truth.architecture("strelva")).nodes).toEqual([]);
    // A second change on a board that has cards waits for your keep.
    const next = await gtm.truth.applyByAgent("strelva", { nodes: [{ id: "who", kind: "audience", label: "Founders", status: "idea" }], edges: [] }, "claude", "again");
    expect(next.settled).toBe(true);
    const third = await gtm.truth.applyByAgent("strelva", { nodes: [{ id: "who", kind: "audience", label: "Founders", status: "idea" }, { id: "x", kind: "note", label: "x", status: "idea" }], edges: [] }, "claude", "more");
    expect(third.settled).toBeUndefined();
  });
});
