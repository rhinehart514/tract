// Watching a GTM change fast: the feed in words, agents' writes grouped into runs (kept or undone
// as one), the trust switch, checkpoints, and the checks that run on every write.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { diffBoards, sayDiff } from "../src/canvas/activity.ts";
import { createLinkCheck, runChecks, type ChecksInput } from "../src/canvas/gtmchecks.ts";
import type { Architecture, ArchNode } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

let gtm: Gtm;
beforeEach(async () => {
  const dir = mkdtempSync(join(tmpdir(), "tract-watch-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
  // The board as Tract first sees it is where the feed starts.
  await gtm.observe(P, "you");
});
afterEach(async () => {
  await gtm.close();
});

type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[] }> };
const call = async (name: string, args: Record<string, unknown>) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const t = tools[name];
  if (!t) throw new Error(`no tool ${name}`);
  const r = await t.handler(args);
  return JSON.parse(r.content[0]?.text ?? "null") as Record<string, unknown>;
};
// One server for a whole conversation, the way a harness holds one connection.
const session = () => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "null") as Record<string, unknown>;
};
const card = (id: string, label: string, at: [number, number] = [2000, 2000]): ArchNode => ({ id, kind: "audience", label, status: "idea", at });
const withCards = async (...extra: ArchNode[]): Promise<Architecture> => {
  const a = await gtm.truth.architecture(P);
  const ids = new Set(extra.map((n) => n.id));
  return { ...a, nodes: [...a.nodes.filter((n) => !ids.has(n.id)), ...extra] };
};

describe("the feed", () => {
  it("says what changed in words, and which frame new cards went into", async () => {
    const before: Architecture = { nodes: [card("a", "Agency owners", [0, 0])], edges: [], frames: [{ id: "who", label: "Who", at: [-10, -10], size: [800, 800] }] };
    const after: Architecture = { ...before, nodes: [...before.nodes, card("b", "Freelancers", [10, 10]), card("c", "Studios", [20, 20]), card("d", "Shops", [30, 30])] };
    expect(sayDiff(diffBoards(before, after), before, after)).toBe("Added 3 cards to Who");
    const renamed: Architecture = { ...before, nodes: [{ ...card("a", "Agency owners who ship"), at: [0, 0] }] };
    expect(sayDiff(diffBoards(before, renamed), before, renamed)).toBe("Changed “Agency owners who ship”");
  });

  it("records a person's edit as theirs, and a change made outside Tract as the file's", async () => {
    await gtm.truth.saveProduction(P, await withCards(card("pros", "Pest pros")));
    await gtm.observe(P, "you");
    await gtm.truth.saveProduction(P, await withCards(card("pros", "Pest pros"), card("vets", "Vets")));
    await gtm.observe(P, "file", { lead: "The file changed outside Tract" });
    const [last, prev] = await gtm.activity.list(P);
    expect(prev).toMatchObject({ who: "you", said: "Added “Pest pros”", cards: ["pros"] });
    expect(last).toMatchObject({ who: "file", said: "The file changed outside Tract: added “Vets”" });
    // Nothing new to say when nothing changed.
    await gtm.observe(P, "file");
    expect((await gtm.activity.list(P))[0]?.id).toBe(last?.id);
  });
});

describe("runs", () => {
  it("groups an agent's writes under the prompt it began with, and keeps them as one", async () => {
    const mcp = session();
    await mcp("begin_run", { product: P, prompt: "find two new audiences", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "Added pest pros", architecture: await withCards(card("pros", "Pest pros")), agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "Renamed and added vets", architecture: await withCards(card("pros", "Pest control pros"), card("vets", "Vets")), agent: "Codex" });
    const [run] = await gtm.activity.runs(P, (await gtm.truth.history(P)));
    expect(run).toMatchObject({ agent: "Codex", prompt: "find two new audiences", added: ["pros", "vets"], changed: [], settled: false });
    expect(run?.changes).toHaveLength(2);
    await gtm.keepRun(P, run?.id ?? "");
    expect((await gtm.activity.runs(P, (await gtm.truth.history(P))))[0]?.settled).toBe(true);
  });

  it("undoes a run as one, back to the board before it", async () => {
    const before = (await gtm.truth.architecture(P)).nodes.map((n) => n.id).sort();
    const mcp = session();
    await mcp("begin_run", { product: P, prompt: "go wild", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "one", architecture: await withCards(card("x1", "One")), agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "two", architecture: await withCards(card("x1", "One"), card("x2", "Two")), agent: "Codex" });
    await gtm.undoRun(P, (await gtm.activity.runs(P, (await gtm.truth.history(P))))[0]?.id ?? "");
    expect((await gtm.truth.architecture(P)).nodes.map((n) => n.id).sort()).toEqual(before);
  });

  it("puts an agent's unnamed writes in its recent run, and another agent's in their own", async () => {
    await call("propose_architecture", { product: P, description: "a", architecture: await withCards(card("a1", "A")), agent: "Codex" });
    await call("propose_architecture", { product: P, description: "b", architecture: await withCards(card("a1", "A"), card("a2", "B")), agent: "Codex" });
    await call("propose_architecture", { product: P, description: "c", architecture: await withCards(card("a1", "A"), card("a2", "B"), card("a3", "C")), agent: "Claude Code" });
    const runs = await gtm.activity.runs(P, (await gtm.truth.history(P)));
    expect(runs.map((r) => [r.agent, r.added])).toEqual([
      ["Claude Code", ["a3"]],
      ["Codex", ["a1", "a2"]],
    ]);
  });

  it("names a run after the ask it answers, when the app started the agent", async () => {
    const r = await gtm.requests.file(P, [], "Find two more audiences and add them.", "Find two more audiences");
    await call("propose_architecture", { product: P, description: "a", architecture: await withCards(card("q1", "Q1")), agent: "claude", request_id: r.id });
    expect((await gtm.activity.runs(P, (await gtm.truth.history(P))))[0]).toMatchObject({ agent: "Claude Code", prompt: "Find two more audiences", added: ["q1"] });
  });

  it("answers a change with the checks it left, so the agent sees its reds", async () => {
    const r = await call("propose_architecture", { product: P, description: "a", architecture: await withCards(card("a1", "A")), agent: "Codex" });
    expect(r.checks).toMatchObject({ status: expect.stringMatching(/pass|warn|fail/) });
  });
});

describe("the trust switch", () => {
  it("is off until a person turns it on; then agents' board changes land kept", async () => {
    expect(await gtm.trusted(P)).toBe(false);
    await call("propose_architecture", { product: P, description: "a", architecture: await withCards(card("t1", "T1")), agent: "Codex" });
    expect((await gtm.truth.history(P))[0]?.settled).toBeUndefined();
    await gtm.setTrusted(P, true);
    await call("propose_architecture", { product: P, description: "b", architecture: await withCards(card("t1", "T1"), card("t2", "T2")), agent: "Codex" });
    expect((await gtm.truth.history(P))[0]?.settled).toBe(true);
  });

  it("can't be set, and runs can't be kept, by any agent tool", async () => {
    const names = Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, unknown> })._registeredTools);
    expect(names).toEqual(expect.arrayContaining(["begin_run", "get_activity", "get_runs", "get_checks", "save_checkpoint", "list_checkpoints", "restore_checkpoint", "fork_gtm"]));
    expect(names.some((n) => /trust|keep|settle|approve|undo_run/.test(n))).toBe(false);
  });
});

describe("checkpoints", () => {
  it("an agent going back to one takes back agents' cards and never a person's", async () => {
    const mcp = session();
    await mcp("save_checkpoint", { product: P, name: "before the blitz", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "blitz", architecture: await withCards(card("b1", "Blitz")), agent: "Codex" });
    // The person adds a card of their own during the run.
    await gtm.truth.saveProduction(P, await withCards(card("mine", "Mine")));
    const r = await mcp("restore_checkpoint", { product: P, checkpoint: "before the blitz", agent: "Codex" });
    // It says what going back changed.
    expect(r).toMatchObject({ ok: true, removed: ["b1"] });
    expect(r.restored).toMatch(/Blitz/);
    const ids = (await gtm.truth.architecture(P)).nodes.map((n) => n.id);
    expect(ids).toContain("mine");
    expect(ids).not.toContain("b1");
  });

  it("a run that forks part way through is one run: get_runs shows both GTMs' work, keep and undo take all of it", async () => {
    const mcp = session();
    await mcp("begin_run", { product: P, prompt: "try a PTA-first GTM", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "on main", architecture: await withCards(card("m1", "On main")), agent: "Codex" });
    await mcp("fork_gtm", { product: P, name: "PTA first", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "on the fork", architecture: await withCards(card("f1", "On the fork")), agent: "Codex" });
    const runs = (await mcp("get_runs", { product: P })) as unknown as { prompt: string; added: string[]; settled: boolean; pages?: string[]; id: string }[];
    const run = runs.find((r) => r.prompt === "try a PTA-first GTM");
    expect(run?.added).toEqual(expect.arrayContaining(["m1", "f1"]));
    expect(run?.pages).toHaveLength(2);
    expect(run?.settled).toBe(false);
    // Undo takes the run back on both GTMs, and leaves the fork open.
    const fork = (await gtm.truth.pages(P)).page;
    await gtm.undoRun(P, run?.id ?? "");
    expect((await gtm.truth.pages(P)).page).toBe(fork);
    expect((await gtm.truth.architecture(P)).nodes.some((n) => n.id === "f1")).toBe(false);
    await gtm.truth.openPage(P, "main");
    expect((await gtm.truth.architecture(P)).nodes.some((n) => n.id === "m1")).toBe(false);
  });

  it("keeping a run that forked keeps its changes on both GTMs", async () => {
    const mcp = session();
    await mcp("begin_run", { product: P, prompt: "fork and keep", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "on main", architecture: await withCards(card("m2", "On main")), agent: "Codex" });
    await mcp("fork_gtm", { product: P, name: "Keepers", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "on the fork", architecture: await withCards(card("f2", "On the fork")), agent: "Codex" });
    const id = ((await mcp("get_runs", { product: P })) as unknown as { id: string; prompt: string }[]).find((r) => r.prompt === "fork and keep")?.id ?? "";
    await gtm.keepRun(P, id);
    expect(((await mcp("get_runs", { product: P })) as unknown as { id: string; settled: boolean }[]).find((r) => r.id === id)?.settled).toBe(true);
  });

  it("gives a second checkpoint of the same name its own name, so going back by name is never a guess", async () => {
    const mcp = session();
    const a = await mcp("save_checkpoint", { product: P, name: "First draft", agent: "Codex" });
    const b = await mcp("save_checkpoint", { product: P, name: "first draft", agent: "Codex" });
    expect(a.name).toBe("First draft");
    expect(b).toMatchObject({ name: "first draft (2)", note: expect.stringMatching(/already called/) });
  });

  it("a fork copies the GTM and opens it, and the feed says so", async () => {
    const r = await call("fork_gtm", { product: P, name: "Pricing blitz", agent: "Codex" });
    expect((await gtm.truth.pages(P)).page).toBe(r.page);
    expect((await gtm.activity.list(P)).some((l) => l.said === "Forked “Main” into “Pricing blitz”")).toBe(true);
  });
});

describe("checks", () => {
  const base = (): ChecksInput => ({
    bet: { stage: "testing", says: "Agencies pay", test: { by: "2027-01-05", pass: "10 paid" }, primary: "", log: [] },
    board: { nodes: [], edges: [] },
    assets: [],
    outdated: [],
    claims: [],
    readings: {},
    links: () => undefined,
    today: "2026-12-04",
  });

  it("passes a sound GTM", async () => {
    expect(runChecks(base())).toMatchObject({ status: "pass", checks: [] });
  });

  it("fails a bet with no stop rule, and a link that doesn't load, reds first", async () => {
    const i = base();
    i.bet = { stage: "testing", says: "Agencies pay", test: { by: "2027-01-05", pass: "" }, primary: "", log: [] };
    i.board = { nodes: [{ ...card("site", "strelva.com"), url: "https://strelva.example" }], edges: [], frames: [{ id: "f", label: "Empty", at: [5000, 5000], size: [10, 10] }] };
    i.links = () => ({ ok: false, status: 404, at: Date.now() });
    const c = runChecks(i);
    expect(c.status).toBe("fail");
    expect(c.checks.map((x) => [x.level, x.id])).toEqual([
      ["fail", "bet-stop"],
      ["fail", "link-site"],
      ["warn", "frame-f"],
    ]);
    expect(c.checks.find((x) => x.id === "link-site")).toMatchObject({ card: "site", detail: "https://strelva.example answered 404." });
  });

  it("a frame holding the bet's widget isn't empty", async () => {
    const i = base();
    i.board = { nodes: [], edges: [], frames: [{ id: "lane-4", label: "Growth", at: [0, 0], size: [500, 500] }] };
    expect(runChecks(i).checks.map((x) => x.id)).toEqual(["frame-lane-4"]);
    i.widgets = [[40, 60]];
    expect(runChecks(i)).toMatchObject({ status: "pass", checks: [] });
  });

  it("the app counts the bet's widget where Tidy put it", async () => {
    await gtm.setThingsLayout(P, { "w:bet": [40, 60] });
    const a = await gtm.truth.architecture(P);
    await gtm.truth.saveProduction(P, { ...a, frames: [{ id: "lane-4", label: "Growth", at: [0, 0], size: [500, 500] }] });
    expect((await gtm.checks(P)).checks.map((x) => x.id)).not.toContain("frame-lane-4");
  });

  it("warns when the bet missed a checkpoint it set, until a call answers it", async () => {
    const i = base();
    i.bet = { stage: "testing", says: "Agencies pay", test: { by: "2027-01-31", pass: "10 paid" }, primary: "", log: [{ on: "2026-11-20", stage: "testing", why: "" }], checkpoints: [{ by: "2026-12-01", atLeast: 3 }] };
    i.tally = [{ on: "2026-11-25", n: 1 }];
    const c = runChecks(i);
    expect(c).toMatchObject({ status: "warn" });
    expect(c.checks).toEqual([expect.objectContaining({ id: "bet-checkpoint-2026-12-01", level: "warn", title: "Missed the Dec 1 check: 1 of 3. Your rule says stop." })]);
    i.bet.log.push({ on: "2026-12-02", stage: "testing", why: "One more week: the post went out late." });
    expect(runChecks(i).status).toBe("pass");
  });

  describe("every number has a trail", () => {
    const priced = (label: string, notes = ""): ArchNode => ({ ...card("c", label), kind: "surface", notes });
    it("flags a number on a card that no fact, reading, result or offer has", async () => {
      const i = base();
      i.board = { nodes: [priced("Landing page", "Converts 12% of 1,200 visitors a month")], edges: [] };
      const c = runChecks(i);
      expect(c.checks).toEqual([expect.objectContaining({ id: "numbers-trail", level: "warn", title: "A number has no trail", card: "c" })]);
      expect(c.checks[0]?.detail).toBe("12%, 1,200 on “Landing page”. Point each at a fact or a result, or say it's a guess.");
      expect(c.status).toBe("warn");
    });

    it("lets a fact, a reading, a result or a guess be the trail", async () => {
      const i = base();
      i.board = { nodes: [priced("Landing page", "Converts 12% of 1,200 visitors a month")], edges: [] };
      i.claims = [{ id: "conv", text: "12% of visitors start a trial", status: "verified" } as never];
      i.readings = { c: [{ nodeId: "c", label: "Visitors", value: 1200, period: "month", source: "Vercel", at: "", before: null, history: [] }] };
      expect(runChecks(i).checks.map((x) => x.id)).toEqual(["fact-conv"]);
      i.claims = [];
      i.readings = {};
      i.trail = ["Converts 12%", "1200"];
      expect(runChecks(i).checks).toEqual([]);
      i.trail = [];
      i.board = { nodes: [priced("Landing page", "Guess: converts 12% of 1,200 visitors")], edges: [] };
      expect(runChecks(i).checks).toEqual([]);
    });

    it("isn't fooled by names, ordinals and dates", async () => {
      const i = base();
      i.board = { nodes: [priced("Week 2: B2B launch on Web3 forums", "Step 3, 9am Jan 5 2027, 1st post, 24/7")], edges: [] };
      expect(runChecks(i).checks).toEqual([]);
      // A name that starts with digits isn't a figure; a size is.
      i.board = { nodes: [priced("Signup", "Text JOIN needs a short code or a 10DLC number, and 2FA.")], edges: [] };
      expect(runChecks(i).checks).toEqual([]);
      i.board = { nodes: [priced("Signup", "Stores 10GB per site.")], edges: [] };
      expect(runChecks(i).checks.map((x) => x.detail)).toEqual([expect.stringMatching(/^10 on/)]);
      // Who you chose to sell to is a choice, not a claim.
      i.board = { nodes: [{ ...card("a", "Agency owners"), notes: "Run 5-50 client sites." }], edges: [] };
      expect(runChecks(i).checks).toEqual([]);
    });

    it("checks copy too, but not copy already red for the same numbers", async () => {
      const i = base();
      const copy = { id: "post", kind: "post", card: null, title: "Launch", body: "Saves agencies 40 hours a month.", shown: { title: "Launch", body: "Saves agencies 40 hours a month." }, delivered: { via: "copied", on: "2026-12-01", hash: "h" }, failing: [] } as never;
      i.assets = [copy];
      expect(runChecks(i).checks).toEqual([expect.objectContaining({ id: "numbers-trail", asset: "post" })]);
      i.assets = [{ ...(copy as object), delivered: null, failing: ["Numbers backed: 40"] } as never];
      expect(runChecks(i).checks.map((x) => x.id)).toEqual(["copy-post"]);
    });

    it("titles failing copy with which post and why", async () => {
      const i = base();
      const reply = (id: string, replies: number[], failing: string[]) => ({ id, kind: "post", card: null, title: "", body: "Hi", shown: { title: "", body: "Hi" }, delivered: null, replies, to: null, failing }) as never;
      i.signals = [
        { id: 1, sourceUrl: "https://bsky.app/profile/thedeletorofall.bsky.social/post/3abc" },
        { id: 2, sourceUrl: "https://www.reddit.com/r/pestcontrol/comments/xyz/mice/" },
      ];
      i.assets = [
        reply("a", [1], ["The branch's prediction: Mice has no prediction yet: write the prediction first"]),
        reply("b", [2], ["r/pestcontrol's rules: Tract hasn't read r/pestcontrol's rules yet", "Links: 2"]),
        reply("c", [], ["Suggested words, r/selfhosted's rules: Tract hasn't read r/selfhosted's rules yet"]),
        { id: "d", kind: "hero", card: null, title: "Know which of your products will sell before you build more", body: "", shown: { title: "", body: "" }, delivered: null, replies: [], to: null, failing: ["Facts confirmed: 1 not confirmed"] } as never,
      ];
      const titles = runChecks(i).checks.filter((c) => c.id.startsWith("copy-")).map((c) => c.title);
      expect(titles).toEqual([
        "Reply to thedeletorofall on Bluesky: needs the prediction",
        "Post on r/pestcontrol: their rules aren't read yet (+1 more)",
        "Post on r/selfhosted: their rules aren't read yet",
        "Homepage hero “Know which of your products will sell before you build…”: a fact isn't confirmed",
      ]);
      for (const t of titles) expect(t.length).toBeLessThanOrEqual(96);
    });
  });

  it("checks a link once in a while, not on every read", async () => {
    let calls = 0;
    const links = createLinkCheck((async () => {
      calls += 1;
      return new Response("", { status: 200 });
    }) as typeof fetch);
    await links.settle(["https://a.example"]);
    await links.settle(["https://a.example"]);
    expect(links.get("https://a.example")).toMatchObject({ ok: true, status: 200 });
    expect(calls).toBe(1);
  });
});

describe("parallel threads (adr 0025)", () => {
  const as = (thread: string) => {
    const tools = (buildServer(gtm, { thread }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "null") as Record<string, unknown>;
  };

  it("each thread sees what the others are on, and one branch has one thread at a time", async () => {
    const a = as("t3:aaaaaaaa-1111");
    const b = as("claude:bbbbbbbb-2222");
    const flight = (await a("get_in_flight", { product: P })) as { branches: { id: string; name: string; workedBy: unknown }[] };
    const main = flight.branches[0];
    if (!main) throw new Error("no branch");
    expect(main.workedBy).toBeNull();

    await a("begin_run", { product: P, prompt: "find landlords", agent: "Claude Code", branch: main.id });
    const seen = (await b("get_in_flight", { product: P })) as { branches: { id: string; workedBy: { thread: string; asked: string; yours: boolean } | null }[] };
    expect(seen.branches.find((x) => x.id === main.id)?.workedBy).toMatchObject({ thread: "T3 Code thread aaaaaaaa", asked: "find landlords", yours: false });

    await expect(b("begin_run", { product: P, prompt: "rewrite the promise", agent: "Claude Code", branch: main.id })).rejects.toThrow(/T3 Code thread aaaaaaaa is working/);
    // The same thread can begin its next run there.
    await a("begin_run", { product: P, prompt: "draft first touches", agent: "Claude Code", branch: main.id });

    await a("end_run", { product: P });
    const free = (await b("begin_run", { product: P, prompt: "rewrite the promise", agent: "Claude Code", branch: main.id })) as { branch: string };
    expect(free.branch).toBe(main.name);
  });

  it("two threads of the same agent never share a run", async () => {
    const one = await gtm.activity.run(P, "Claude Code", null, "t3:one");
    const two = await gtm.activity.run(P, "Claude Code", null, "t3:two");
    expect(one).not.toBe(two);
    expect(await gtm.activity.run(P, "Claude Code", null, "t3:one")).toBe(one);
    const runs = await gtm.activity.open(P);
    expect(runs.map((r) => r.thread).sort()).toEqual(["t3:one", "t3:two"]);
  });
});
