// Racing a group of cards on one board (docs/explorations/visual-canvas.md, Fork and race): forking
// places the arms clear of everything, gives each arm's copy its own id, copies links per arm, and
// undoes as one; keeping an arm is the person's and undoes with its copy; the compare says too early,
// close, or who leads, the same way every time.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { sizeOf } from "../src/core/cards.ts";
import { chanceBest, compareArms, forkPlan, verdictWords } from "../src/core/race.ts";
import type { ArchNode, Architecture } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc, updateDoc } from "../src/truth/files.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

describe("compareArms", () => {
  it("says too early until every arm has the minimum sample, and how far the shortest got", () => {
    const c = compareArms(
      [
        { arm: "A", n: 3, of: 40 },
        { arm: "B", n: 9, of: 120 },
      ],
      { minSample: 100 },
    );
    expect(c.verdict).toEqual({ says: "too early", short: 40 });
    // The two read the same so far: there's no gap to size, so it says how far from the least it takes.
    expect(verdictWords(c)).toBe("Too few visits to call: 40 of 100 visits");
    expect(c.arms.map((a) => a.rate)).toEqual([3 / 40, 9 / 120]);
  });

  it("calls it close when no arm is past 95%", () => {
    const c = compareArms([
      { arm: "A", n: 10, of: 200 },
      { arm: "B", n: 12, of: 200 },
    ]);
    expect(c.verdict.says).toBe("close");
    // Honest about small traffic: 5% against 6% takes about 8,100 visits a version to call.
    expect(verdictWords(c)).toBe("Too few visits to call: about 16,000 more needed");
  });

  it("names a leader only past 95%", () => {
    const c = compareArms([
      { arm: "A", n: 10, of: 400 },
      { arm: "B", n: 40, of: 400 },
    ]);
    expect(c.verdict).toEqual({ says: "leads", leader: "B" });
    expect(c.arms[1]?.best).toBeGreaterThan(0.999);
    expect(verdictWords(c)).toBe("B leads, 99%");
  });

  it("gives the same numbers every time, and the right ones", () => {
    const arms = [
      { arm: "A" as const, n: 30, of: 500 },
      { arm: "B" as const, n: 41, of: 500 },
      { arm: "C" as const, n: 33, of: 480 },
    ];
    expect(compareArms(arms)).toEqual(compareArms(arms));
    const best = chanceBest(arms);
    expect(best.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9);
    // Beta(2,1) against Beta(1,2): P(B > A) is 5/6 exactly.
    expect(chanceBest([{ n: 0, of: 1 }, { n: 1, of: 1 }])[1]).toBeCloseTo(5 / 6, 3);
    // Two arms with the same counts are a coin toss.
    expect(chanceBest([{ n: 7, of: 90 }, { n: 7, of: 90 }])[0]).toBeCloseTo(0.5, 6);
  });
});

describe("forkPlan", () => {
  const board: Architecture = {
    nodes: [
      { id: "hero-card", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [0, 0] },
      { id: "hero-visits", kind: "number", label: "", source: { from: "results", asset: "hero", kind: "visit" }, at: [0, 440] },
      // Right where the first arm would go.
      { id: "in-the-way", kind: "note", label: "In the way", on: "hero-card", at: [560, 100] },
    ],
  };

  it("places each arm right of the group, clear of every card", () => {
    const p = forkPlan(board, { cards: ["hero-card", "hero-visits"] }, { arms: 2, name: "Hero", assets: ["hero"] });
    const rect = (n: ArchNode) => [...(n.at ?? [0, 0]), ...sizeOf(n)] as [number, number, number, number];
    const overlap = (a: number[], b: number[]) => (a[0] ?? 0) < (b[0] ?? 0) + (b[2] ?? 0) && (b[0] ?? 0) < (a[0] ?? 0) + (a[2] ?? 0) && (a[1] ?? 0) < (b[1] ?? 0) + (b[3] ?? 0) && (b[1] ?? 0) < (a[1] ?? 0) + (a[3] ?? 0);
    const fresh = p.board.nodes.filter((n) => n.race && n.race.arm !== "A");
    expect(fresh).toHaveLength(4);
    for (const n of fresh) for (const m of p.board.nodes.filter((x) => x.id !== n.id)) expect(overlap(rect(n), rect(m)), `${n.id} on ${m.id}`).toBe(false);
    const b = p.board.nodes.find((n) => n.id === "hero-card-b");
    const c = p.board.nodes.find((n) => n.id === "hero-card-c");
    expect(b?.at?.[0]).toBeGreaterThan(480);
    expect(c?.at?.[0]).toBeGreaterThan((b?.at?.[0] ?? 0) + 480);
    expect(b?.at?.[1]).toBe(c?.at?.[1]);
    expect(p.board.frames?.find((f) => f.id === p.race)?.label).toBe("Hero: A / B / C");
  });
});

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };

describe("forkCards", () => {
  let gtm: Gtm;
  let file: string;
  let t: Record<string, Tool>;
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await t[name]?.handler({ product: "alpha", agent: "claude", ...args });
    if (!r || r.isError) throw new Error(r?.content[0]?.text ?? `no tool ${name}`);
    return JSON.parse(r.content[0]?.text ?? "null");
  };
  const board = () => gtm.truth.architecture("alpha");
  const card = async (id: string) => (await board()).nodes.find((n) => n.id === id);

  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    const dir = mkdtempSync(join(tmpdir(), "races-"));
    cpSync(FIXTURE, dir, { recursive: true });
    file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: alpha"));
    await gtm.truth.register(dir);
    t = (buildServer(gtm, { product: "alpha" }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    await gtm.assets.save("alpha", "hero", { kind: "hero", title: "Check any site", body: "Strelva reads your site the way a buyer does. https://strelva.com" });
    const base = await board();
    const next = structuredClone(base);
    const right = Math.max(...base.nodes.map((n) => (n.at?.[0] ?? 0) + 300));
    next.nodes.push(
      { id: "hero-card", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [right, 0] },
      { id: "hero-visits", kind: "number", label: "", source: { from: "results", asset: "hero", kind: "visit" }, at: [right, 340] },
      { id: "in-the-way", kind: "note", label: "In the way", on: "hero-card", at: [right + 560, 0] },
    );
    await gtm.truth.saveProduction("alpha", next, base);
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("is a tool whose name approves, keeps or sends nothing", () => {
    expect(Object.keys(t)).toContain("fork_cards");
    expect(Object.keys(t).some((x) => /keep|approve|override|commit|confirm|send|execute|deliver/.test(x))).toBe(false);
  });

  it("forks into a new arm with its own copy, its line, and a number reading its own results; undo takes it all back", async () => {
    const before = await board();
    const r = await call("fork_cards", { cards: ["hero-card", "hero-visits"], name: "Hero", why: "Try a promise-led headline." });
    expect(r.race).toBe("race-hero");
    expect(r.arms).toHaveLength(1);
    const arm = r.arms[0];
    expect(arm.arm).toBe("B");
    const copy = arm.copy.hero as string;
    expect(copy).toBe("hero-b");
    const b = await board();
    expect(b.frames?.find((f) => f.id === "race-hero")?.label).toBe("Hero: A / B");
    expect(await card("hero-card")).toMatchObject({ race: { race: "race-hero", arm: "A", of: "hero-card" } });
    expect(await card(arm.cards["hero-card"])).toMatchObject({ kind: "copy", copy, frame: "hero-desktop", by: "claude", race: { race: "race-hero", arm: "B", of: "hero-card" } });
    expect((await card(arm.cards["hero-visits"]))?.source).toEqual({ from: "results", asset: copy, kind: "visit" });
    // The board draws the arm's own line: its number counts its own copy.
    expect((await gtm.workspace("alpha")).wires).toContainEqual({ from: arm.cards["hero-card"], to: arm.cards["hero-visits"], kind: "counts" });
    // The new copy carries the original's words, as a suggestion waiting for the agent's rewrite.
    const a = (await gtm.assets.list("alpha")).find((x) => x.id === copy);
    expect(a).toMatchObject({ title: "Check any site", approved: null, published: null, suggested: { by: "claude", title: "Check any site" } });
    // Clear of the card in the way.
    const way = await card("in-the-way");
    const bx = (await card(arm.cards["hero-card"]))?.at ?? [0, 0];
    expect(Math.abs(bx[1] - (way?.at?.[1] ?? 0)) >= 120 + 24 || Math.abs(bx[0] - (way?.at?.[0] ?? 0)) >= 480 + 24).toBe(true);
    // One change in the run: undo takes the arm, the frame, the copy and the race marks back.
    const last = (await gtm.truth.history("alpha"))[0];
    expect(last?.added.sort()).toEqual(Object.values(arm.cards as Record<string, string>).sort());
    await gtm.truth.undo("alpha", last?.at ?? "");
    const after = await board();
    const same = (a: Architecture) => a.nodes.map((n) => ({ ...n, by: undefined })).sort((x, y) => x.id.localeCompare(y.id));
    expect(same(after)).toEqual(same(before));
    expect(after.frames ?? []).toEqual(before.frames ?? []);
    expect((await gtm.assets.list("alpha")).some((x) => x.id === copy)).toBe(false);
  });

  it("adds arms to a race the cards already sit in, up to four", async () => {
    await call("fork_cards", { cards: ["hero-card", "hero-visits"], name: "Hero", why: "B" });
    const r = await call("fork_cards", { cards: { frame: "race-hero" }, arms: 2, name: "ignored", why: "C and D" });
    expect(r.arms.map((a: { arm: string }) => a.arm)).toEqual(["C", "D"]);
    expect((await board()).frames?.find((f) => f.id === "race-hero")?.label).toBe("Hero: A / B / C / D");
    await expect(call("fork_cards", { cards: ["hero-card"], name: "Hero", why: "E" })).rejects.toThrow(/at most four arms/);
  });

  it("counts each arm's results by its own ref, and says who leads", async () => {
    await gtm.races.fork("alpha", { what: { cards: ["hero-card", "hero-visits"] }, arms: 1, name: "Hero", by: "you", why: "" });
    const success = (await gtm.workspace("alpha")).races?.[0]?.success[0] ?? "signup";
    const rec = (ref: string, kind: "visit" | typeof success, value: number) => gtm.recordOutcome({ product: "alpha", ref, kind, value, observedAt: "2026-12-05", source: "Vercel", sourceRef: `${ref}-${kind}-${value}`, createdBy: "claude" });
    await rec("hero", "visit", 40);
    await rec("hero-b", "visit", 120);
    let race = (await gtm.workspace("alpha")).races?.[0];
    expect(race?.says).toBe("Too few visits to call: 40 of 100 visits");
    await rec("hero", "visit", 360);
    await rec("hero-b", "visit", 280);
    await rec("hero", success, 8);
    await rec("hero-b", success, 40);
    race = (await gtm.workspace("alpha")).races?.[0];
    expect(race?.arms.map((a) => [a.arm, a.n, a.of])).toEqual([
      ["A", 8, 400],
      ["B", 40, 400],
    ]);
    expect(race?.verdict).toEqual({ says: "leads", leader: "B" });
    expect(race?.says).toMatch(/^B leads, 9\d%$/);
  });

  it("keeps an arm for the person: the others' cards and copy go; undo brings them back", async () => {
    const f = await gtm.races.fork("alpha", { what: { cards: ["hero-card", "hero-visits"] }, arms: 1, name: "Hero", by: "you", why: "" });
    const bCard = f.arms[0]?.cards["hero-card"] ?? "";
    expect((await card(bCard))?.by).toBe("you");
    const forked = (await gtm.assets.list("alpha")).find((a) => a.id === "hero-b");
    expect(forked).toMatchObject({ title: "Check any site", suggested: null });
    const k = await gtm.races.keep("alpha", "race-hero", "B");
    expect(k.said).toBe("Kept B in Hero");
    expect(await card("hero-card")).toBeUndefined();
    expect(await card("hero-visits")).toBeUndefined();
    expect((await card(bCard))?.race).toBeUndefined();
    expect((await board()).frames ?? []).toEqual([]);
    expect((await gtm.assets.list("alpha")).map((a) => a.id)).not.toContain("hero");
    await gtm.races.undo("alpha", k.step);
    expect(await card("hero-card")).toMatchObject({ race: { arm: "A" } });
    expect((await card(bCard))?.race).toMatchObject({ arm: "B" });
    expect((await board()).frames?.find((x) => x.id === "race-hero")?.label).toBe("Hero: A / B");
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "hero")?.title).toBe("Check any site");
    await expect(gtm.races.undo("alpha", k.step)).rejects.toThrow(/already undone/);
    // Undoing the fork itself takes arm B and its copy away.
    await gtm.races.undo("alpha", f.step);
    expect(await card(bCard)).toBeUndefined();
    expect(await card("hero-card")).toMatchObject({ id: "hero-card" });
    expect((await card("hero-card"))?.race).toBeUndefined();
    expect((await gtm.assets.list("alpha")).map((a) => a.id)).not.toContain("hero-b");
  });

  it("won't drop an arm whose copy is already out, and says why", async () => {
    await gtm.races.fork("alpha", { what: { cards: ["hero-card"] }, arms: 1, name: "Hero", by: "you", why: "" });
    updateDoc(file, (d) => {
      const a = d.assets.hero;
      if (a) a.published = { hash: "x", on: "2026-12-01", file: "content/hero.md" };
    });
    await expect(gtm.races.keep("alpha", "race-hero", "B")).rejects.toThrow("Arm A can't be dropped: “Check any site” is published, so it's already out.");
    expect(readDoc(file).board.nodes.some((n) => n.id === "hero-card")).toBe(true);
  });
});
