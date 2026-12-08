// Frames on the board, cards, a lost file and Claude's first draft.

import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { rebase } from "../src/core/architecture.ts";
import { frameOf } from "../src/core/cards.ts";
import type { Architecture } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";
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
    expect(frameOf({ frames }, [150, 150])?.id).toBe("small");
    expect(frameOf({ frames }, [500, 500])?.id).toBe("big");
    expect(frameOf({ frames }, [2000, 0])).toBeNull();
  });

  it("are left alone by Claude unless it sends its own", async () => {
    const a = await gtm.truth.architecture("strelva");
    await gtm.truth.saveProduction("strelva", { ...a, frames: [{ id: "mine", label: "Mine", at: [0, 0], size: [10, 10] }] }, a);
    await gtm.truth.applyByAgent("strelva", { nodes: [...a.nodes, { id: "c2", kind: "note", label: "x", on: a.nodes[0]?.id ?? "" }] }, "claude", "note");
    expect((await gtm.truth.architecture("strelva")).frames?.map((f) => f.id)).toEqual(["mine"]);
  });
});

describe("Cards", () => {
  it("keeps an unknown kind or key out of the file", async () => {
    const a = await gtm.truth.architecture("strelva");
    await expect(gtm.truth.saveProduction("strelva", { ...a, nodes: [{ ...a.nodes[0], kind: "blob" } as never, ...a.nodes.slice(1)] })).rejects.toThrow();
    expect(readFileSync(file(), "utf8")).not.toContain("blob");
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
    await gtm.truth.saveProduction("strelva", { nodes: [] });
    const change = await gtm.truth.applyByAgent("strelva", { nodes: [{ id: "who", kind: "named", label: "", value: "promise" }] }, "claude", "first board");
    expect(change.settled).toBe(true);
    expect((await gtm.truth.history("strelva"))[0]?.settled).toBe(true);
    await gtm.truth.undo("strelva", change.at);
    expect((await gtm.truth.architecture("strelva")).nodes).toEqual([]);
    // A second change on a board that has cards waits for your keep.
    const next = await gtm.truth.applyByAgent("strelva", { nodes: [{ id: "who", kind: "named", label: "", value: "promise" }] }, "claude", "again");
    expect(next.settled).toBe(true);
    const third = await gtm.truth.applyByAgent("strelva", { nodes: [{ id: "who", kind: "named", label: "", value: "promise" }, { id: "x", kind: "note", label: "x", on: "who" }] }, "claude", "more");
    expect(third.settled).toBeUndefined();
  });
});
