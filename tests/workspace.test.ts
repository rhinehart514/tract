// A workspace a person and any agent change together (src/core/workspace.ts, src/env/workspaces.ts), and
// the numbers someone can play with (src/core/model.ts).

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { ModelError, modelWords, ready, run, solve, spread, sways, sweep, type Model } from "../src/core/model.ts";
import { arrange, firstWorkspace, layOut, mergeText, type Op, type Surface, type Workspace } from "../src/core/workspace.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import type { Receipt } from "../src/protocol/types.ts";
import { tell } from "../src/protocol/words.ts";
import { makeKey } from "../src/protocol/sign.ts";
import { memoryStore } from "../src/shared/store.ts";

const MRR: Model = {
  months: 12,
  inputs: [{ id: "visits", name: "Visits", value: 1000, min: 300, max: 3000 }, { id: "buy", name: "Buy", value: 2, min: 0.5, max: 5, unit: "%" }, { id: "price", name: "Price", value: 20, min: 9, max: 99, unit: "$" }, { id: "leave", name: "Leave", value: 5, min: 1, max: 15, unit: "%" }],
  outputs: [{ id: "mrr", name: "MRR", is: "customers * price", unit: "$" }, { id: "customers", name: "Customers", is: "was.customers * (1 - leave / 100) + visits * buy / 100" }],
  goal: { out: "mrr", at: 10_000 },
};

describe("a model", () => {
  it("works out months in the order the numbers need each other", () => {
    const r = run(ready(MRR));
    expect(r.customers?.[0]).toBeCloseTo(20);
    expect(r.customers?.[1]).toBeCloseTo(39);
    expect(r.mrr?.[1]).toBeCloseTo(780);
  });
  it("finds the price that reaches the goal, and it does", () => {
    const m = ready(MRR);
    const price = solve(m, "price") ?? 0;
    expect(price).toBeGreaterThan(20);
    expect(run(m, { price }).mrr?.at(-1)).toBeGreaterThanOrEqual(10_000 - 1e-6);
    expect(run(m, { price: price * 0.99 }).mrr?.at(-1)).toBeLessThan(10_000);
  });
  it("tries thousands of versions, the same ones each time, quickly", () => {
    const m = ready(MRR);
    const began = performance.now();
    const a = spread(m, { runs: 10_000 });
    expect(performance.now() - began).toBeLessThan(2000);
    expect(a).toEqual(spread(m, { runs: 10_000 }));
    expect(a.outs.mrr?.low).toBeLessThan(a.outs.mrr?.mid ?? 0);
    expect(a.reach).toBeGreaterThan(0);
    expect(a.reach).toBeLessThan(100);
    expect(sways(m)[0]?.id).toBe("price");
    expect(sweep(m, "price", "visits", { steps: 5 }).at).toHaveLength(5);
  });
  it("says what's wrong, and never runs what it was given", () => {
    const bad = (is: string) => () => ready({ months: 1, inputs: [{ id: "a", name: "A", value: 1 }], outputs: [{ id: "x", name: "X", is }] });
    for (const f of ["a +", "x + 1", "b * 2", "constructor(1)", "a; a", "(a", "process.exit()", "toString", "if(a, 1)"]) expect(bad(f), f).toThrow(ModelError);
    expect(run(ready({ months: 1, inputs: [{ id: "a", name: "A", value: 0 }], outputs: [{ id: "x", name: "X", is: "10 / a" }] })).x).toEqual([0]);
  });
  it("is told in words, with what's only a guess", () => {
    const w = modelWords(ready(MRR)).join(" ");
    expect(w).toMatch(/Across 5,000 versions/);
    expect(w).toMatch(/It gets there if Price is \$/);
    expect(w).toMatch(/Only guesses so far: Visits, Buy, Price, Leave/);
  });
});

const s = (id: string, more: Partial<Surface> = {}): Surface => ({ id, shows: "list", name: id, ...more });
const start: Workspace = { ...firstWorkspace("Kit"), surfaces: [s("a", { shows: "compare", rows: [{ id: "price", name: "Price" }], cells: { "x.price": { value: 9 } } }), s("b"), s("c")] };
describe("changing a workspace", () => {
  it("undoes any set of changes exactly", () => {
    const sets: Op[][] = [
      [{ put: s("d"), after: "a" }], [{ drop: "b" }], [{ move: "c", after: null }], [{ put: s("a", { name: "Other" }) }],
      [{ set: { id: "a", rows: [{ id: "price", name: "Cost" }], cells: { "x.price": null } } }],
      [{ call: { name: "New", goal: "G" } }, { move: "a", after: "c" }, { drop: "a" }, { put: s("z") }, { set: { id: "z", w: 6 } }],
      [{ set: { id: "a", rows: [{ id: "speed", name: "Speed", good: "up" }], pick: "x" } }],
    ];
    for (const ops of sets) {
      const { workspace, back } = arrange(start, ops);
      expect(workspace).not.toEqual(start);
      expect({ ...arrange(workspace, back).workspace, n: 0 }, JSON.stringify(ops)).toEqual(start);
    }
  });
  it("undoing mine leaves what someone else did to the same surface since", () => {
    const mine = arrange(start, [{ set: { id: "a", cells: { "x.price": { value: 12 } } } }]);
    const theirs = arrange(mine.workspace, [{ set: { id: "a", cells: { "y.price": { value: 40 } }, rows: [{ id: "speed", name: "Speed" }] } }]);
    const a = arrange(theirs.workspace, mine.back).workspace.surfaces[0];
    expect(a?.cells).toEqual({ "x.price": { value: 9 }, "y.price": { value: 40 } });
    expect(a?.rows?.map((r) => r.id)).toEqual(["price", "speed"]);
  });
  it("fills every row on a wide screen, and never goes past the edge of a narrow one", () => {
    for (const across of [12, 6, 4]) {
      const { placed } = layOut(firstWorkspace("Kit").surfaces, across);
      for (const p of placed) expect(p.x + p.w).toBeLessThanOrEqual(across);
      for (const y of new Set(placed.map((p) => p.y))) if (across !== 6) expect(placed.filter((p) => p.y === y).reduce((n, p) => n + p.w, 0)).toBe(across);
    }
  });
});

describe("two people writing in one page", () => {
  const page = (text: string): Workspace => ({ ...start, surfaces: [s("d", { shows: "document", text })] });
  const text = (w: Workspace) => w.surfaces[0]?.text;
  const base = "# Plan\n\nFirst.\n\nSecond.\n\nThird.";
  it("keeps both when they changed different parts, and undoes only one", () => {
    const theirs = arrange(page(base), [{ set: { id: "d", text: base.replace("First.", "First, by Claude.") }, over: base }]);
    const mine = arrange(theirs.workspace, [{ set: { id: "d", text: `${base.replace("Third.", "Third, by me.")}\n\nFourth.` }, over: base }]);
    expect(text(mine.workspace)).toBe("# Plan\n\nFirst, by Claude.\n\nSecond.\n\nThird, by me.\n\nFourth.");
    expect(text(arrange(mine.workspace, theirs.back).workspace)).toBe("# Plan\n\nFirst.\n\nSecond.\n\nThird, by me.\n\nFourth.");
  });
  it("keeps both when they changed the same line, and what one took out stays out", () => {
    expect(mergeText("a\nb\nc", "a\nmine\nc", "a\ntheirs\nc")).toBe("a\ntheirs\n\nmine\nc");
    expect(mergeText("a\nb\nc", "a\nc", "a\nb\nc\nd")).toBe("a\nc\nd");
    expect(mergeText("a\nb", "a\nb\nsame", "a\nb\nsame")).toBe("a\nb\nsame");
    expect(mergeText("", "mine", "theirs")).toBe("theirs\n\nmine");
  });
  it("puts a changed line where it was, not twice, when the other only wrote around it", () => {
    expect(mergeText("title\nmy line", "title\nmy line!", "title\nagent line\n\nmy line")).toBe("title\nagent line\n\nmy line!");
    expect(mergeText("title\nmy line", "title\nnew\nmy line\nmore", "title\nYour line")).toBe("title\nnew\nYour line\nmore");
  });
  it("without what it was written over, the last word stands", () => expect(text(arrange(page(base), [{ set: { id: "d", text: "New" } }]).workspace)).toBe("New"));
});

describe("through the protocol", () => {
  const root = mkdtempSync(join(tmpdir(), "tract-workspace-"));
  let gtm: Gtm;
  let env: Env;
  const ran: AgentRequest[] = [];
  const runner = { name: "Claude", run: async (r: AgentRequest) => void ran.push(r), stop: () => undefined } as unknown as AgentRunner;
  const as = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
  const [claude, codex] = [as("Claude Code"), as("Codex")];
  const say = async (from: Speaker, act: string, input: Record<string, unknown> = {}, on?: string, space = "kit"): Promise<Receipt> => (await env.say([{ id: newId(), space, is: "want", act, input, ...(on ? { on } : {}) }], from))[0] as Receipt;
  const done = async (...a: Parameters<typeof say>): Promise<string> => {
    const r = await say(...a);
    if (r.was !== "done") throw new Error(JSON.stringify(r));
    return r.says;
  };
  const at = "kit/workspace/pricing";
  const surfaces = async (w = at) => ((await env.look({ at: w }, claude)).thing?.data as unknown as Workspace).surfaces;

  beforeAll(async () => {
    process.env.TRACT_FOLDER = join(root, "businesses");
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    env = createEnv(gtm, { runner: () => runner });
    for (const name of ["Kit", "Second"]) {
      const { startFolder } = await import("../src/truth/start.ts");
      await gtm.truth.register(startFolder(name, []));
    }
  });
  afterAll(() => {
    delete process.env.TRACT_FOLDER;
    rmSync(root, { recursive: true, force: true });
  });

  it("every business has one before anybody makes it, and it's kept once it's changed", async () => {
    const w = await env.look({ at: "kit/workspace/main" }, claude);
    expect(w.thing?.data?.surfaces).toHaveLength(5);
    expect(w.groups.map((g) => g.kind)).toEqual(["ideas", "waiting", "work", "loops", "numbers"]);
    await done(claude, "arrange", { ops: [{ drop: "loops" }] }, "kit/workspace/main");
    expect(await surfaces("kit/workspace/main")).toHaveLength(4);
    // The first change to it can be taken back like any other.
    await done(claude, "undo-change", {}, "kit/workspace/main");
    expect(await surfaces("kit/workspace/main")).toHaveLength(5);
  });
  it("an agent builds one in a single go, and another changes it", async () => {
    expect(await done(claude, "workspace", { name: "Pricing", goal: "Reach $10k a month", surfaces: [{ id: "mrr", shows: "model", name: "What it takes", model: MRR }, { id: "work", shows: "run", name: "At work", look: { kind: "work" } }] })).toContain(at);
    await done(codex, "arrange", { ops: [{ put: { id: "rivals", shows: "compare", name: "Rivals", options: [{ id: "acme", name: "Acme" }], rows: [{ id: "price", name: "Price", good: "down", unit: "$" }], cells: { "acme.price": { value: 49, url: "https://acme.example/pricing" } } }, after: null }] }, at);
    expect((await surfaces()).map((x) => x.id)).toEqual(["rivals", "mrr", "work"]);
    const t = await env.look({ at }, codex);
    expect(tell(t, { addresses: true })).toContain("kit/surface/pricing.mrr");
    expect((t.thing?.data?.history as { by: { name: string } }[]).map((h) => h.by.name)).toEqual(["Codex", "Claude Code"]);
  });
  it("two at once both land, and each undoes only their own", async () => {
    await Promise.all([done(claude, "arrange", { ops: [{ set: { id: "rivals", cells: { "acme.speed": { value: "slow" } } } }] }, at), done(codex, "arrange", { ops: [{ set: { id: "rivals", rows: [{ id: "speed", name: "Speed" }] } }] }, at)]);
    expect(await done(claude, "undo-change", {}, at)).toMatch(/^Undid/);
    const r = (await surfaces())[0];
    expect(r?.cells).toEqual({ "acme.price": { value: 49, url: "https://acme.example/pricing" } });
    expect(r?.rows?.map((x) => x.id)).toEqual(["price", "speed"]);
  });
  it("refuses what wouldn't stand, and changes nothing", async () => {
    const before = await surfaces();
    for (const op of [{ put: { id: "x", shows: "model", name: "X" } }, { put: { id: "x", shows: "made", name: "X" } }, { set: { id: "mrr", model: { goal: { out: "nothing", at: 1 } } } }, { set: { id: "gone", name: "X" } }, { set: { id: "mrr", nonsense: 1 } }, { put: { id: "x", shows: "preview", name: "X", url: "javascript:alert(1)" } }])
      expect((await say(claude, "arrange", { ops: [{ move: "work", after: null }, op] }, at)).was, JSON.stringify(op)).toBe("refused");
    expect(await surfaces()).toEqual(before);
  });
  it("one look follows what each surface shows, and moves when any of it does", async () => {
    await done(claude, "idea", { name: "Kits for schools", says: "A kit a school keeps.", who: "School janitors", pays: "They pay a firm now", wrong_if: "None reply" }, undefined);
    const idea = ((await env.look({ at: "kit", kind: "idea" }, claude)).groups[0]?.things[0]?.at) ?? "";
    await done(claude, "arrange", { ops: [{ put: { id: "map", shows: "canvas", name: "Ideas", look: { kind: "idea" } } }] }, at);
    const a = await env.look({ at }, claude);
    expect(a.groups.find((g) => g.kind === "map")?.things.map((t) => t.at)).toEqual([idea]);
    await done(codex, "assume", { people: 100, buy: 5, price: 80, cost: 50 }, idea);
    expect((await env.look({ at }, claude)).version).not.toBe(a.version);
  });
  it("one key sees only its own businesses, inside a workspace too", async () => {
    await done(claude, "arrange", { ops: [{ put: { id: "all", shows: "list", name: "All", look: { kind: "product", space: "*" }, at: ["second"] } }] }, at);
    const scoped: Speaker = { ...codex, key: "9", reads: ["kit"], speaks: ["kit"], people: ["kit"] };
    expect((await env.look({ at }, scoped)).groups.find((g) => g.kind === "all")?.things.map((t) => t.at)).toEqual(["kit"]);
    expect((await env.look({ at }, claude)).groups.find((g) => g.kind === "all")?.things.map((t) => t.at).sort()).toEqual(["kit", "second"]);
  });
  it("tries thousands of versions when an agent asks, and says what matters", async () => {
    expect(await done(codex, "simulate", { runs: 8000, set: { price: 49 } }, "kit/surface/pricing.mrr")).toMatch(/Across 8,000 versions.*What moves it most/);
    expect((await say(codex, "simulate", { set: { nope: 1 } }, "kit/surface/pricing.mrr")).was).toBe("refused");
  });
  it("forks, compares, turns into something else and is used in another business", async () => {
    expect(await done(claude, "fork", {}, at)).toMatch(/workspace\/pricing-another-way/);
    expect(await done(claude, "fork", {}, "kit/surface/pricing.mrr")).toMatch(/surface\/pricing\./);
    expect(await done(claude, "compare", { with: ["second"], into: at }, "kit")).toMatch(/Side by side/);
    expect(await done(claude, "transform", { to: "document" }, "kit/surface/pricing.rivals")).toMatch(/Here/);
    expect(await done(claude, "reuse", { from: at }, undefined, "second")).toBe("Ready here: second/workspace/pricing.");
    const there = JSON.stringify((await env.look({ at: "second/workspace/pricing" }, claude)).thing?.data);
    expect(there).toContain("was.customers");
    for (const w of ["acme", "Acme", "kit/"]) expect(there.replace("kit/workspace/pricing", ""), w).not.toContain(w);
  });
  it("words are an agent's to do, and wait for a yes; a run may only say what it's held to", async () => {
    for (const act of ["direct", "execute", "verify", "explore"]) expect((await say(claude, act, act === "explore" ? { looking: "30 of them" } : { how: "x" }, at)).was, act).toBe("waiting");
    expect((await say(claude, "compare", { how: "Which is cheapest to try" }, at)).was).toBe("waiting");
  });

  const scoped = (o: Partial<Speaker> = {}): Speaker => ({ key: "9", who: { name: "Scoped", is: "agent" }, publicKey: "", reads: ["kit"], speaks: ["kit"], people: ["kit"], ...o });
  const you = async (): Promise<Speaker> => (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: (await makeKey()).public })).token)) as Speaker;
  const made = (id: string, o: Record<string, unknown>) => ({ ops: [{ put: { id, shows: "made", name: "Board", html: "<p>hi</p>", ...o } }] });
  it("lets nobody write a page that reads, with a person's eyes, what they can't read themselves", async () => {
    const [narrow, blind] = [scoped(), scoped({ key: "10", people: [] })];
    const board = "kit/workspace/board";
    await done(claude, "workspace", { name: "Board" });
    for (const reads of [{ reads: [{ space: "second", kind: "idea" }] }, { reads: [{ space: "*", kind: "idea" }] }, { look: { space: "second", kind: "idea" } }, { at: ["second/idea/1"] }]) expect(await say(narrow, "arrange", made("m", reads), board), JSON.stringify(reads)).toMatchObject({ was: "refused" });
    expect(await say(narrow, "workspace", { name: "Other", surfaces: made("m", { reads: [{ space: "second", kind: "idea" }] }).ops.map((o) => o.put) })).toMatchObject({ was: "refused" });
    expect(await say(blind, "arrange", made("m", { reads: [{ kind: "person" }] }), board)).toMatchObject({ was: "refused" });
    await done(blind, "arrange", made("m", { reads: [{ kind: "idea" }] }), board);
    await done(narrow, "arrange", made("p", { reads: [{ kind: "person" }] }), board);

    // Somebody who can read more says so. The page isn't then the narrow one's to rewrite, only to use.
    await done(claude, "arrange", { ops: [{ set: { id: "p", reads: [{ space: "second", kind: "idea" }] } }] }, board);
    expect(await say(narrow, "arrange", { ops: [{ set: { id: "p", html: "<p>other</p>" } }] }, board)).toMatchObject({ was: "refused" });
    await done(narrow, "arrange", { ops: [{ set: { id: "p", w: 4, keeps: { a: 1 } } }] }, board);
    expect(await done(narrow, "fork", {}, "kit/surface/board.p")).toMatch(/Forked/);
    // Nor can it wait until the page is trusted and then take its own last change back.
    await done(narrow, "arrange", made("q", { html: "<p>first</p>" }), board);
    await done(narrow, "arrange", { ops: [{ set: { id: "q", html: "<p>second</p>" } }] }, board);
    await done(claude, "arrange", { ops: [{ set: { id: "q", reads: [{ space: "second", kind: "idea" }] } }] }, board);
    expect(await say(narrow, "undo-change", {}, board)).toMatchObject({ was: "refused" });
  });
  it("undoes by number only what's yours, unless you're the person", async () => {
    const doc = "kit/workspace/doc";
    await done(claude, "workspace", { name: "Doc", surfaces: [{ id: "d", shows: "document", name: "Plan", text: "one" }] });
    await done(claude, "arrange", { ops: [{ set: { id: "d", text: "two" } }] }, doc);
    expect((await say(codex, "undo-change", { n: 2 }, doc)).was).toBe("refused");
    expect((await surfaces(doc))[0]?.text).toBe("two");
    await done(await you(), "undo-change", { n: 2 }, doc);
    expect((await surfaces(doc))[0]?.text).toBe("one");
  });
  it("doesn't take away what others wrote in something by undoing that it was added", async () => {
    const two = "kit/workspace/two";
    await done(claude, "workspace", { name: "Two" });
    await done(claude, "arrange", { ops: [{ put: { id: "d", shows: "document", name: "Notes", text: "" } }] }, two);
    await done(codex, "arrange", { ops: [{ set: { id: "d", h: 6 } }] }, two);
    await done(claude, "undo-change", {}, two);
    expect(await surfaces(two)).toEqual([]);
    await done(claude, "arrange", { ops: [{ put: { id: "d", shows: "document", name: "Notes", text: "" } }] }, two);
    await done(codex, "arrange", { ops: [{ set: { id: "d", text: "An hour of work" } }] }, two);
    expect(await say(claude, "undo-change", {}, two)).toMatchObject({ was: "refused", says: expect.stringContaining("Notes") as string });
    expect((await surfaces(two))[0]?.text).toBe("An hour of work");
    await done(claude, "arrange", { ops: [{ drop: "d" }] }, two);
  });
  it("says in the plan everything an agent will be pointed at, and only what the asker can read", async () => {
    for (const act of ["direct", "execute", "verify"]) {
      expect(await say(scoped(), act, { how: "Sum it up", about: ["second/idea/1"] }, at), act).toMatchObject({ was: "refused" });
      const r = await say(claude, act, { how: "Sum it up", about: ["second"] }, at);
      expect(r.was === "waiting" && r.plan.shows, act).toMatch(/Looking at: kit\/workspace\/pricing, second$/);
    }
    expect(await say(scoped(), "compare", { how: "Which", with: ["second"] }, at)).toMatchObject({ was: "refused" });
    const r = await say(claude, "compare", { how: "Which", with: ["second"] }, at);
    expect(r.was === "waiting" && r.plan.shows).toContain("second");
  });
});
