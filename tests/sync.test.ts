// The board in the file and beside it (docs/explorations/visual-canvas.md, section 1): the layout block,
// writes as ops, the undo history in Postgres (through a restart), and the git merge driver.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore, ownStore } from "../src/shared/store.ts";
import { readDoc, readRaw, writeDoc } from "../src/truth/files.ts";
import { mergeDocs } from "../src/truth/merge.ts";
import { installMergeDriver, MERGE_ATTRIBUTE } from "../src/truth/start.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

const FILE = `tract: 1
product: alpha
name: Alpha
promise: Ship it with a yes
board:
  nodes:
    - id: hero
      kind: named
      value: promise
    - id: agencies
      kind: note
      label: Agencies
      on: hero
      at: [10, 20]
    - id: price
      kind: named
      value: price
layout:
  hero: [400, 0, you]
  price: [0, 300]
`;

const tmp = (name: string) => mkdtempSync(join(tmpdir(), `tract-${name}-`));
const hunks = (a: string, b: string): number => {
  const d = tmp("diff");
  writeFileSync(join(d, "a"), a);
  writeFileSync(join(d, "b"), b);
  const r = spawnSync("git", ["diff", "--no-index", "-U3", join(d, "a"), join(d, "b")], { encoding: "utf8" });
  return (r.stdout.match(/^@@/gm) ?? []).length;
};

describe("the layout block", () => {
  it("folds into each card's position on read, takes an older file's `at` out on write, and round-trips byte for byte", () => {
    const path = join(tmp("layout"), "alpha.tract");
    writeFileSync(path, FILE);
    const d = readDoc(path);
    expect(d.board.nodes.find((n) => n.id === "hero")).toMatchObject({ at: [400, 0], pinned: true });
    expect(d.board.nodes.find((n) => n.id === "agencies")?.at).toEqual([10, 20]);
    writeDoc(path, d);
    const once = readFileSync(path, "utf8");
    // One flow-style line per card, sorted by id; cards sorted by id; no position left on a card.
    expect(once).toContain("layout:\n  agencies: [10, 20]\n  hero: [400, 0, you]\n  price: [0, 300]\n");
    expect(once).not.toMatch(/^\s+at:/m);
    expect(once.indexOf("id: agencies")).toBeLessThan(once.indexOf("id: hero"));
    writeDoc(path, readDoc(path));
    expect(readFileSync(path, "utf8")).toBe(once);
  });
});

describe("the board as ops", () => {
  let gtm: Gtm;
  let dir: string;
  const file = () => join(dir, "strelva.tract");
  beforeEach(async () => {
    dir = tmp("ops");
    cpSync(EXAMPLE, dir, { recursive: true });
    gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
    // Every card placed once, the way the app's first open leaves it.
    await gtm.truth.saveProduction("strelva", await gtm.truth.architecture("strelva"));
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("returns the file's revision with every read of the board", async () => {
    const ws = await gtm.workspace("strelva");
    expect(ws.rev).toMatch(/^[0-9a-f]{16}$/);
    expect(ws.pinned).toEqual([]);
    const r = await gtm.truth.applyOps("strelva", { base: ws.rev, by: "you", why: "", ops: [{ op: "move", card: ws.architecture.nodes[0]?.id ?? "", at: [5000, 5000], pin: true }] });
    expect(r.ok && r.rev).not.toBe(ws.rev);
    const after = await gtm.workspace("strelva");
    expect(after.pinned).toEqual([ws.architecture.nodes[0]?.id]);
    expect(after.cards.find((c) => c.id === ws.architecture.nodes[0]?.id)?.pinned).toBe(true);
  });

  it("makes a Tidy one hunk of the file's diff, under layout", async () => {
    const before = readFileSync(file(), "utf8");
    const board = await gtm.truth.architecture("strelva");
    // Tidy: every card somewhere new, and a frame for a section.
    const tidied = { ...board, nodes: board.nodes.map((n, i) => ({ ...n, at: [(i % 4) * 300, Math.floor(i / 4) * 200] as [number, number] })), frames: [{ id: "lane-0", label: "Market", at: [0, 0] as [number, number], size: [1200, 900] as [number, number] }] };
    await gtm.truth.saveProduction("strelva", tidied, board);
    const after = readFileSync(file(), "utf8");
    expect(hunks(before, after)).toBe(1);
    // And a wording change is a hunk of its own, away from the layout.
    const n = tidied.nodes[2];
    await gtm.truth.saveProduction("strelva", { ...tidied, nodes: tidied.nodes.map((x) => (x.id === n?.id ? { ...x, label: "New words" } : x)) }, tidied);
    expect(hunks(after, readFileSync(file(), "utf8"))).toBe(1);
    expect(readFileSync(file(), "utf8").split("layout:")[1]).toBe(after.split("layout:")[1]);
  });

  it("keeps the person's drags when an agent writes the board it read before them", async () => {
    const read = await gtm.truth.architecture("strelva");
    const [a, b] = read.nodes;
    // The person drags two cards while the agent thinks.
    const ws = await gtm.workspace("strelva");
    await gtm.truth.applyOps("strelva", { base: ws.rev, by: "you", why: "", ops: [{ op: "move", card: a?.id ?? "", at: [3000, 3000], pin: true }, { op: "move", card: b?.id ?? "", at: [3400, 3000], pin: true }] });
    // The agent sends back the whole board as it read it, plus ten new cards, some on top of the drags.
    const adds = Array.from({ length: 10 }, (_, i) => ({ id: `idea-${i}`, kind: "note" as const, label: `Idea ${i}`, on: a?.id ?? "", at: [3000 + (i % 2) * 400, 3000] as [number, number] }));
    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<{ content: { text: string }[] }> }> })._registeredTools;
    const out = JSON.parse((await tools.propose_architecture?.handler({ product: "strelva", description: "Ten ideas", agent: "Codex", architecture: { ...read, nodes: [...read.nodes, ...adds] } }))?.content[0]?.text ?? "{}") as { added: string[]; rev: string };
    expect(out.added).toHaveLength(10);
    expect(out.rev).toMatch(/^[0-9a-f]{16}$/);
    const now = await gtm.truth.architecture("strelva");
    expect(now.nodes.find((n) => n.id === a?.id)).toMatchObject({ at: [3000, 3000], pinned: true });
    expect(now.nodes.find((n) => n.id === b?.id)).toMatchObject({ at: [3400, 3000], pinned: true });
    // None of the agent's cards landed on what the person placed.
    for (const n of now.nodes.filter((x) => x.id.startsWith("idea-"))) expect(Math.abs((n.at?.[1] ?? 0) - 3000)).toBeGreaterThan(100);
    // The agent's batch is one undoable change in its run; undoing it leaves the drags.
    const [change] = await gtm.truth.history("strelva");
    expect(change).toMatchObject({ by: "Codex", added: adds.map((x) => x.id), run: expect.any(String) });
    await gtm.truth.undo("strelva", change?.at ?? "");
    const back = await gtm.truth.architecture("strelva");
    expect(back.nodes.some((n) => n.id.startsWith("idea-"))).toBe(false);
    expect(back.nodes.find((n) => n.id === a?.id)?.at).toEqual([3000, 3000]);
  });

  it("refuses a person's batch on a card that's gone, and writes nothing", async () => {
    const ws = await gtm.workspace("strelva");
    const r = await gtm.truth.applyOps("strelva", { base: ws.rev, by: "you", why: "", ops: [{ op: "words", card: "no-such-card", label: "x" }] });
    expect(r).toEqual({ ok: false, reason: "gone", cards: ["no-such-card"], rev: ws.rev });
  });
});

describe("undo history in Postgres", () => {
  it("moves an old file's history out of the file on first read; undo and keep work as before, after a restart too", async () => {
    const dir = tmp("history");
    cpSync(EXAMPLE, dir, { recursive: true });
    const db = tmp("pg");
    const path = join(dir, "strelva.tract");
    // An older Tract wrote the undo history into the file.
    const d = readDoc(path);
    const before = { nodes: d.board.nodes.slice(0, 3) };
    writeFileSync(
      path,
      `${readFileSync(path, "utf8")}history:\n  - at: "2026-12-01T10:00:00.000Z"\n    by: claude\n    why: Drew the first board\n    added: [${d.board.nodes
        .slice(3)
        .map((n) => n.id)
        .join(", ")}]\n    run: run-1\n    board: ${JSON.stringify(before)}\n`,
    );
    expect(readDoc(path).history).toHaveLength(1);

    let { store } = await ownStore(db);
    let gtm = await createGtm(store);
    await gtm.truth.register(dir);
    expect(readFileSync(path, "utf8")).not.toMatch(/^history:/m);
    const had = await gtm.truth.history("strelva");
    expect(had.find((h) => h.run === "run-1")).toMatchObject({ at: "2026-12-01T10:00:00.000Z", by: "claude", why: "Drew the first board" });
    const board = await gtm.truth.architecture("strelva");
    await gtm.truth.applyByAgent("strelva", { ...board, nodes: [...board.nodes, { id: "pod", kind: "note", label: "Pod", on: board.nodes[0]?.id ?? "" }] }, "claude", "Add a pod", { run: "run-2" });
    const [latest] = await gtm.truth.history("strelva");
    await gtm.truth.keep("strelva", latest?.at ?? "");
    await gtm.close();

    // A restart: a new process on the same store.
    ({ store } = await ownStore(db));
    gtm = await createGtm(store);
    await gtm.truth.register(dir);
    const history = await gtm.truth.history("strelva");
    expect(history).toHaveLength(had.length + 1);
    expect(history[0]).toMatchObject({ why: "Add a pod", settled: true, run: "run-2" });
    expect(history.at(-1)).toMatchObject({ why: "Drew the first board", run: "run-1" });
    expect(history.at(-1)?.settled).toBeUndefined();
    await gtm.undoRun("strelva", "run-1");
    // Undoing the oldest run takes back only that run: the later run's pod and its kept change stay,
    // and so do the person's own cards.
    const after = (await gtm.truth.architecture("strelva")).nodes.map((n) => n.id);
    expect(after).toContain("pod");
    expect(after).toEqual(expect.arrayContaining(before.nodes.map((n) => n.id)));
    const left = (await gtm.truth.history("strelva")).map((h) => h.run);
    expect(left).toContain("run-2");
    expect(left).not.toContain("run-1");
    expect(left).toHaveLength(history.length - 1);
    await gtm.close();
  });
});

// ------------------------------------------------------------------ merge

const BASE = `tract: 1
product: alpha
name: Alpha
promise: Ship it with a yes
pillars:
  - Undo on every change
board:
  nodes:
    - id: hero
      kind: value
      label: Undo anything
    - id: price
      kind: value
      label: Pilot pricing
    - id: who
      kind: value
      label: Agencies
  edges: []
layout:
  hero: [0, 0]
  price: [300, 0]
  who: [600, 0]
`;

describe("tract merge", () => {
  it("merges by id: words clash keeps ours with theirs as a note, layout takes theirs unless only ours moved", () => {
    const base = readRawOf(BASE);
    const ours = readRawOf(BASE.replace("label: Undo anything", "label: Undo in one click").replace("hero: [0, 0]", "hero: [50, 50]").replace("who: [600, 0]", "who: [700, 0]"));
    const theirs = readRawOf(BASE.replace("label: Undo anything", "label: Roll back anything").replace("price: [300, 0]", "price: [300, 400]").replace("who: [600, 0]", "who: [900, 0]").replace("promise: Ship it with a yes", "promise: Ship it safely"));
    const m = mergeDocs(base, ours, theirs, "`pricing-test`") as { promise: string; board: { nodes: { id: string; label: string; on?: string }[] }; layout: Record<string, number[]> };
    expect(m.promise).toBe("Ship it safely");
    expect(m.board.nodes.find((n) => n.id === "hero")?.label).toBe("Undo in one click");
    expect(m.board.nodes.find((n) => n.on === "hero")?.label).toBe("On `pricing-test` this said “Roll back anything”");
    expect(m.layout).toMatchObject({ hero: [50, 50], price: [300, 400], who: [900, 0] });
  });

  it("is git's merge driver: two branches that move and reword the same cards merge to valid YAML with a note on the clash", () => {
    const repo = tmp("merge");
    const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
    git("init", "-q", "-b", "main");
    const path = join(repo, "alpha.tract");
    writeFileSync(path, BASE);
    writeDoc(path, readDoc(path));
    expect(installMergeDriver(repo)).toBe("added");
    expect(readFileSync(join(repo, ".gitattributes"), "utf8")).toContain(MERGE_ATTRIBUTE);
    expect(git("config", "--get", "merge.tract.driver").trim()).toBe("tract merge %O %A %B");
    // The test runs the driver from the sources, since tract may not be on PATH here.
    git("config", "merge.tract.driver", `node ${CLI} merge %O %A %B`);
    git("add", "-A");
    git("commit", "-qm", "base");

    git("checkout", "-qb", "pricing-test");
    let d = readDoc(path);
    d.board.nodes = d.board.nodes.map((n) => (n.id === "hero" ? { ...n, label: "Roll back anything", at: [900, 900] } : n.id === "price" ? { ...n, at: [300, 600] } : n));
    writeDoc(path, d);
    git("commit", "-qam", "theirs");

    git("checkout", "-q", "main");
    d = readDoc(path);
    d.board.nodes = d.board.nodes.map((n) => (n.id === "hero" ? { ...n, label: "Undo in one click", at: [100, 100] } : n.id === "who" ? { ...n, at: [600, 500], pinned: true } : n));
    writeDoc(path, d);
    git("commit", "-qam", "ours");

    git("merge", "-q", "--no-edit", "pricing-test");
    const text = readFileSync(path, "utf8");
    expect(text).not.toMatch(/^(<{7}|={7}|>{7})/m);
    const merged = readDoc(path);
    const node = (id: string) => merged.board.nodes.find((n) => n.id === id);
    expect(node("hero")).toMatchObject({ label: "Undo in one click", at: [900, 900] });
    expect(node("price")?.at).toEqual([300, 600]);
    expect(node("who")).toMatchObject({ at: [600, 500], pinned: true });
    const note = merged.board.nodes.find((n) => n.kind === "note" && n.on === "hero");
    expect(note?.label).toBe("On `pricing-test` this said “Roll back anything”");
    expect(git("status", "--porcelain").trim()).toBe("");
  });
});

const readRawOf = (text: string): Record<string, unknown> => {
  const path = join(tmp("raw"), "x.tract");
  writeFileSync(path, text);
  return readRaw(path) ?? {};
};
