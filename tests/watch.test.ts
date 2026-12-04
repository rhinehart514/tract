// Watching a GTM change fast: the feed in words, agents' writes grouped into runs (kept or undone
// as one), the trust switch, checkpoints, and the checks that run on every write.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { diffBoards, sayDiff } from "../src/canvas/activity.ts";
import { createLinkCheck, runChecks, type ChecksInput } from "../src/canvas/gtmchecks.ts";
import type { Architecture, ArchNode } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { openDb } from "../src/shared/db.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

let gtm: Gtm;
beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), "tract-watch-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  gtm = createGtm(openDb(":memory:"));
  gtm.truth.register(dir);
  // The board as Tract first sees it is where the feed starts.
  gtm.observe(P, "you");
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
const withCards = (...extra: ArchNode[]): Architecture => {
  const a = gtm.truth.architecture(P);
  const ids = new Set(extra.map((n) => n.id));
  return { ...a, nodes: [...a.nodes.filter((n) => !ids.has(n.id)), ...extra] };
};

describe("the feed", () => {
  it("says what changed in words, and which frame new cards went into", () => {
    const before: Architecture = { nodes: [card("a", "Agency owners", [0, 0])], edges: [], frames: [{ id: "who", label: "Who", at: [-10, -10], size: [800, 800] }] };
    const after: Architecture = { ...before, nodes: [...before.nodes, card("b", "Freelancers", [10, 10]), card("c", "Studios", [20, 20]), card("d", "Shops", [30, 30])] };
    expect(sayDiff(diffBoards(before, after), before, after)).toBe("Added 3 cards to Who");
    const renamed: Architecture = { ...before, nodes: [{ ...card("a", "Agency owners who ship"), at: [0, 0] }] };
    expect(sayDiff(diffBoards(before, renamed), before, renamed)).toBe("Changed “Agency owners who ship”");
  });

  it("records a person's edit as theirs, and a change made outside Tract as the file's", () => {
    gtm.truth.saveProduction(P, withCards(card("pros", "Pest pros")));
    gtm.observe(P, "you");
    gtm.truth.saveProduction(P, withCards(card("pros", "Pest pros"), card("vets", "Vets")));
    gtm.observe(P, "file", { lead: "The file changed outside Tract" });
    const [last, prev] = gtm.activity.list(P);
    expect(prev).toMatchObject({ who: "you", said: "Added “Pest pros”", cards: ["pros"] });
    expect(last).toMatchObject({ who: "file", said: "The file changed outside Tract: added “Vets”" });
    // Nothing new to say when nothing changed.
    gtm.observe(P, "file");
    expect(gtm.activity.list(P)[0]?.id).toBe(last?.id);
  });
});

describe("runs", () => {
  it("groups an agent's writes under the prompt it began with, and keeps them as one", async () => {
    const mcp = session();
    await mcp("begin_run", { product: P, prompt: "find two new audiences", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "Added pest pros", architecture: withCards(card("pros", "Pest pros")), agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "Renamed and added vets", architecture: withCards(card("pros", "Pest control pros"), card("vets", "Vets")), agent: "Codex" });
    const [run] = gtm.activity.runs(P, gtm.truth.history(P));
    expect(run).toMatchObject({ agent: "Codex", prompt: "find two new audiences", added: ["pros", "vets"], changed: [], settled: false });
    expect(run?.changes).toHaveLength(2);
    gtm.keepRun(P, run?.id ?? "");
    expect(gtm.activity.runs(P, gtm.truth.history(P))[0]?.settled).toBe(true);
  });

  it("undoes a run as one, back to the board before it", async () => {
    const before = gtm.truth.architecture(P).nodes.map((n) => n.id).sort();
    const mcp = session();
    await mcp("begin_run", { product: P, prompt: "go wild", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "one", architecture: withCards(card("x1", "One")), agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "two", architecture: withCards(card("x1", "One"), card("x2", "Two")), agent: "Codex" });
    gtm.undoRun(P, gtm.activity.runs(P, gtm.truth.history(P))[0]?.id ?? "");
    expect(gtm.truth.architecture(P).nodes.map((n) => n.id).sort()).toEqual(before);
  });

  it("puts an agent's unnamed writes in its recent run, and another agent's in their own", async () => {
    await call("propose_architecture", { product: P, description: "a", architecture: withCards(card("a1", "A")), agent: "Codex" });
    await call("propose_architecture", { product: P, description: "b", architecture: withCards(card("a1", "A"), card("a2", "B")), agent: "Codex" });
    await call("propose_architecture", { product: P, description: "c", architecture: withCards(card("a1", "A"), card("a2", "B"), card("a3", "C")), agent: "Claude Code" });
    const runs = gtm.activity.runs(P, gtm.truth.history(P));
    expect(runs.map((r) => [r.agent, r.added])).toEqual([
      ["Claude Code", ["a3"]],
      ["Codex", ["a1", "a2"]],
    ]);
  });

  it("names a run after the ask it answers, when the app started the agent", async () => {
    const r = gtm.requests.file(P, [], "Find two more audiences and add them.", "Find two more audiences");
    await call("propose_architecture", { product: P, description: "a", architecture: withCards(card("q1", "Q1")), agent: "claude", request_id: r.id });
    expect(gtm.activity.runs(P, gtm.truth.history(P))[0]).toMatchObject({ agent: "Claude Code", prompt: "Find two more audiences", added: ["q1"] });
  });

  it("answers a change with the checks it left, so the agent sees its reds", async () => {
    const r = await call("propose_architecture", { product: P, description: "a", architecture: withCards(card("a1", "A")), agent: "Codex" });
    expect(r.checks).toMatchObject({ status: expect.stringMatching(/pass|warn|fail/) });
  });
});

describe("the trust switch", () => {
  it("is off until a person turns it on; then agents' board changes land kept", async () => {
    expect(gtm.trusted(P)).toBe(false);
    await call("propose_architecture", { product: P, description: "a", architecture: withCards(card("t1", "T1")), agent: "Codex" });
    expect(gtm.truth.history(P)[0]?.settled).toBeUndefined();
    gtm.setTrusted(P, true);
    await call("propose_architecture", { product: P, description: "b", architecture: withCards(card("t1", "T1"), card("t2", "T2")), agent: "Codex" });
    expect(gtm.truth.history(P)[0]?.settled).toBe(true);
  });

  it("can't be set, and runs can't be kept, by any agent tool", () => {
    const names = Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, unknown> })._registeredTools);
    expect(names).toEqual(expect.arrayContaining(["begin_run", "get_activity", "get_runs", "get_checks", "save_checkpoint", "list_checkpoints", "restore_checkpoint", "fork_gtm"]));
    expect(names.some((n) => /trust|keep|settle|approve|undo_run/.test(n))).toBe(false);
  });
});

describe("checkpoints", () => {
  it("an agent going back to one takes back agents' cards and never a person's", async () => {
    const mcp = session();
    await mcp("save_checkpoint", { product: P, name: "before the blitz", agent: "Codex" });
    await mcp("propose_architecture", { product: P, description: "blitz", architecture: withCards(card("b1", "Blitz")), agent: "Codex" });
    // The person adds a card of their own during the run.
    gtm.truth.saveProduction(P, withCards(card("mine", "Mine")));
    await mcp("restore_checkpoint", { product: P, checkpoint: "before the blitz", agent: "Codex" });
    const ids = gtm.truth.architecture(P).nodes.map((n) => n.id);
    expect(ids).toContain("mine");
    expect(ids).not.toContain("b1");
  });

  it("a fork copies the GTM and opens it, and the feed says so", async () => {
    const r = await call("fork_gtm", { product: P, name: "Pricing blitz", agent: "Codex" });
    expect(gtm.truth.pages(P).page).toBe(r.page);
    expect(gtm.activity.list(P).some((l) => l.said === "Forked “Main” into “Pricing blitz”")).toBe(true);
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

  it("passes a sound GTM", () => {
    expect(runChecks(base())).toMatchObject({ status: "pass", checks: [] });
  });

  it("fails a bet with no stop rule, and a link that doesn't load, reds first", () => {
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
