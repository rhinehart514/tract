// One person, many businesses (docs/evaluation/hundred.md): one daily budget for every agent run,
// pulls a few at a time, an agent on one business never reading another's people, agent reads that
// stay small, and alike decisions across products as one.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createAgentRunner, type AgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { createBudget } from "../src/canvas/budget.ts";
import { tickOnce } from "../src/canvas/schedule.ts";
import type { WorkspaceStore } from "../src/core/store.ts";
import { flatDecisions, groupDecisions, isDecision, rankDecisions, type DecisionSource } from "../src/core/decide.ts";
import type { AgentRequest, GateItem } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { setPeopleGroup } from "../src/mcp/scope.ts";
import { memoryStore } from "../src/shared/store.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const STRIPE: Discovered = { name: "claude.ai Stripe", label: "Stripe", status: "connected", reads: ["mcp__claude_ai_Stripe__list_checkout_sessions"], tools: 9, mailDraft: null };
const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s", parent_tool_use_id: null };
const result = (cost: number) => ({ ...base, type: "result", subtype: "success", is_error: false, duration_ms: 900, duration_api_ms: 800, num_turns: 2, result: "", total_cost_usd: cost, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, structured_output: { recorded: 0, note: "Nothing new came back.", missing: [] } }) as unknown as SDKMessage;

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; structuredContent?: unknown }> };
const toolsOf = (g: Gtm, o: { product?: string; cwd?: string } = {}) => (buildServer(g, o) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
const call = async (t: Record<string, Tool>, name: string, args: unknown) => {
  const tool = t[name];
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.handler(args);
};

let gtm: Gtm;
const dirs: Record<string, string> = {};
const PRODUCTS = ["bakery", "clinic", "devtool", "florist"];

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([STRIPE]));
  for (const p of PRODUCTS) {
    const dir = mkdtempSync(join(tmpdir(), `tract-hundred-${p}-`));
    cpSync(EXAMPLE, dir, { recursive: true });
    const f = join(dir, "strelva.tract");
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${p}`));
    await gtm.truth.register(dir);
    dirs[p] = dir;
  }
});
afterEach(async () => {
  await gtm.close();
});

describe("one daily budget for agent work across every product", () => {
  it("caps every run at what's left of the day, refuses once it's spent, and keeps what each cost", async () => {
    const runs: Options[] = [];
    let cost = 0.95;
    const query: QueryFn = ({ options = {} }) => {
      runs.push(options);
      return (async function* () {
        yield result(cost);
      })();
    };
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query, budget: gtm.budget }) as AgentRunner;
    await gtm.budget.setDaily(1);
    expect(await gtm.budget.today()).toMatchObject({ daily: 1, spent: 0, left: 1 });
    // A results pull asks for its own $0.10 cap: well inside the day.
    await runner.collect("pull", dirs.bakery ?? "", [], undefined, "bakery");
    expect(runs[0]?.maxBudgetUsd).toBe(0.1);
    // A run for another product is capped at what's left of the same day: 1 - 0.95.
    cost = 0.05;
    await runner.collect("pull", dirs.clinic ?? "", [], undefined, "clinic");
    expect(runs[1]?.maxBudgetUsd).toBeCloseTo(0.05);
    expect((await gtm.budget.today()).spent).toBeCloseTo(1);
    // Spent: the next run of any kind doesn't start, and says why.
    const refused = await runner.collect("pull", dirs.devtool ?? "", [], undefined, "devtool");
    expect(runs).toHaveLength(2);
    expect(refused.error).toMatch(/Today's \$1\.00 for agent work across every product is spent/);
    // Each run's MCP server is told the product it's for.
    expect((runs[0]?.mcpServers?.tract as { env?: Record<string, string> }).env?.TRACT_PRODUCT).toBe("bakery");
  });

  it("reserves the day atomically: three fills asking at once never hold more than the day", async () => {
    await gtm.budget.setDaily(2.5);
    // Three branch fills start together, each asking for a $1 board run.
    const grants = await Promise.all(["a", "b", "c"].map((card) => gtm.budget.take("bakery", `board:${card}`, 1)));
    expect(grants.map((g) => g.cap)).toEqual([1, 1, 0.5]);
    expect((await gtm.budget.today()).left).toBe(0);
    // A fourth while they run gets nothing.
    expect((await gtm.budget.take("bakery", "board", 1)).cap).toBe(0);
    // Each keeps what it cost before its hold is let go: the day never reads as freer than it is.
    await Promise.all(grants.map((g) => g.done(0.4)));
    expect(await gtm.budget.today()).toMatchObject({ spent: 1.2, held: 0, left: 1.3 });
  });

  it("holds when the store answers several reads in one go, as the store host can", async () => {
    // A store that answers every waiting read in the same tick: the day is $2, nothing spent yet.
    const waiting: (() => void)[] = [];
    const flush = () => setImmediate(() => waiting.splice(0).forEach((f) => f()));
    const one = (sql: string) =>
      new Promise((r) => {
        if (!waiting.length) flush();
        waiting.push(() => r(sql.includes("product_settings") ? { value: "2" } : { s: 0 }));
      });
    const budget = createBudget({ one, run: () => Promise.resolve({ changes: 1 }) } as unknown as WorkspaceStore);
    const caps = (await Promise.all([1, 2, 3].map(() => budget.take("p", "board", 1)))).map((g) => g.cap);
    expect(caps).toEqual([1, 1, 0]);
  });

  it("counts code changes and proving runs in the same day, under each run's product", async () => {
    const runs: Options[] = [];
    const query: QueryFn = ({ options = {} }) => {
      runs.push(options);
      return (async function* () {
        yield result(0.4);
      })();
    };
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query, budget: gtm.budget }) as AgentRunner;
    await gtm.budget.setDaily(1);
    await runner.prove("prove", dirs.bakery ?? "", undefined, "bakery");
    await runner.change({ id: 9001, product: "clinic" } as AgentRequest, dirs.clinic ?? "", "change", null);
    // Neither loads an MCP server, and both spent from the one day.
    expect(runs.map((r) => r.mcpServers)).toEqual([{}, {}]);
    expect(runs[1]?.maxBudgetUsd).toBeCloseTo(0.6);
    const spent = await gtm.store.all("select product, kind from agent_spend order by id");
    expect(spent.map((r) => `${String(r.product)}/${String(r.kind)}`)).toEqual(["bakery/prove", "clinic/change"]);
    expect((await gtm.budget.today()).spent).toBeCloseTo(0.8);
  });

  it("pulls a few products at a time, and stops pulling once the day's budget is spent", async () => {
    for (const p of PRODUCTS) await gtm.connectors.grant(p, dirs[p] ?? "", "claude.ai Stripe", true);
    let now = 0;
    let most = 0;
    const query: QueryFn = () =>
      (async function* () {
        now += 1;
        most = Math.max(most, now);
        await new Promise((r) => setTimeout(r, 30));
        now -= 1;
        yield result(0.05);
      })();
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query, budget: gtm.budget }) as AgentRunner;
    const ticks = await tickOnce(gtm, runner, Date.now(), 3);
    expect(ticks.map((t) => t.did)).toEqual(["pulled", "pulled", "pulled", "pulled"]);
    expect(most).toBe(3);
    // Nothing left today: the next pass pulls nothing.
    await gtm.budget.setDaily(0);
    const later = await tickOnce(gtm, runner, Date.now() + 2 * 86_400_000, 3);
    expect(later.every((t) => t.did === "over_budget")).toBe(true);
  });
});

describe("an agent on one business never reads another's people", () => {
  beforeEach(async () => {
    await gtm.signal.addSignal({ product: "bakery", kind: "person", title: "Asked about gluten-free", evidence: "Do you do gluten-free loaves?", sourceName: "Nextdoor", themes: ["gluten-free"], entity: { kind: "person", name: "Ana Ruiz", email: "ana@example.com" } });
    await gtm.signal.addSignal({ product: "clinic", kind: "person", title: "Intake form question", evidence: "Can I fill the intake form on my phone?", sourceName: "email", themes: ["mobile"], entity: { kind: "person", name: "Sam Lee", email: "sam@example.com" } });
  });

  it("refuses another product's finds, people and recipients to a run started for one product", async () => {
    const t = toolsOf(gtm, { product: "bakery" });
    expect((await call(t, "get_signals", { product: "bakery", limit: 50 })).content[0]?.text).toContain("gluten-free");
    await expect(call(t, "get_signals", { product: "clinic", limit: 50 })).rejects.toThrow(/works on "bakery".*people of "clinic"/s);
    await expect(call(t, "get_relationships", { product: "clinic" })).rejects.toThrow(/people of "clinic"/);
    // What isn't people stays readable: the board, with no one's words in it.
    const board = JSON.parse((await call(t, "get_architecture", { product: "clinic" })).content[0]?.text ?? "{}") as { said: object; architecture: unknown };
    expect(board.architecture).toBeTruthy();
    expect(board.said).toEqual({});
    expect(JSON.stringify(board)).not.toContain("intake form on my phone");
  });

  it("binds an outside harness to the repo it runs in, or to the first product whose people it reads", async () => {
    const inRepo = toolsOf(gtm, { cwd: join(dirs.clinic ?? "", "src") });
    await expect(call(inRepo, "get_relationships", { product: "bakery" })).rejects.toThrow(/works on "clinic"/);
    const loose = toolsOf(gtm, { cwd: tmpdir() });
    await call(loose, "get_relationships", { product: "clinic" });
    await expect(call(loose, "get_signals", { product: "bakery", limit: 50 })).rejects.toThrow(/works on "clinic"/);
  });

  it("lets products the person grouped as one business share people", async () => {
    await setPeopleGroup(gtm, ["bakery", "clinic"]);
    const t = toolsOf(gtm, { product: "bakery" });
    expect((await call(t, "get_signals", { product: "clinic", limit: 50 })).content[0]?.text).toContain("intake form");
    await expect(call(t, "get_relationships", { product: "devtool" })).rejects.toThrow(/people of "devtool"/);
  });

  it("keeps people's words out of the portfolio for products the agent doesn't work on", async () => {
    const text = (await call(toolsOf(gtm, { product: "bakery" }), "get_portfolio", { detail: true })).content[0]?.text ?? "";
    expect(text).toContain("gluten-free");
    expect(text).not.toContain("intake form on my phone");
  });
});

describe("agent reads stay small however big the portfolio", () => {
  it("returns get_architecture's results, requests and history as their latest few unless asked", async () => {
    for (let i = 0; i < 40; i++) await gtm.recordOutcome({ product: "bakery", ref: "launch-post", kind: "visit", value: 1, observedAt: "2026-12-05", source: "you", sourceRef: `v${i}`, createdBy: "you" });
    const t = toolsOf(gtm, { product: "bakery" });
    const short = JSON.parse((await call(t, "get_architecture", { product: "bakery" })).content[0]?.text ?? "{}") as { recentResults?: unknown[]; counts: { results: number } };
    expect(short.recentResults).toBeUndefined();
    expect(short.counts.results).toBe(40);
    const full = JSON.parse((await call(t, "get_architecture", { product: "bakery", detail: ["results"] })).content[0]?.text ?? "{}") as { recentResults: unknown[] };
    expect(full.recentResults).toHaveLength(40);
  });

  it("pages get_portfolio and narrows it to products and kinds", async () => {
    const t = toolsOf(gtm);
    const first = (await call(t, "get_portfolio", { limit: 1 })).structuredContent as { decisions: { rank: number }[]; more?: string; products: { product: string; stage: string }[] };
    expect(first.decisions.map((d) => d.rank)).toEqual([1]);
    expect(first.more).toMatch(/offset 1/);
    expect(first.products[0]).toHaveProperty("stage");
    const next = (await call(t, "get_portfolio", { limit: 1, offset: 1 })).structuredContent as { decisions: { rank: number }[] };
    expect(next.decisions[0]?.rank).toBe(2);
    const facts = (await call(t, "get_portfolio", { kind: "setup" })).structuredContent as { decisions: { kind: string; size?: number; batch?: string }[] };
    expect(facts.decisions).toEqual([expect.objectContaining({ kind: "setup", size: 4, batch: "commit-check" })]);
  });
});

describe("alike decisions across products", () => {
  const item = (id: string, kind: GateItem["kind"], o: Partial<GateItem> = {}): GateItem => ({ id, kind, title: id, sub: "", ref: null, ...o });
  const sources: DecisionSource[] = [
    { product: "a", name: "A", daysLeft: 10, items: [item("call", "call", { title: "The test ended Dec 1. Keep it or kill it?" }), item("setup-commit-check", "setup"), item("fact-x", "fact", { title: "Is this true? “We answer in a day”", ref: { claim: "x" } })] },
    { product: "b", name: "B", daysLeft: 40, items: [item("setup-commit-check", "setup"), item("fact-y", "fact", { title: "Is this true? “Free returns”", ref: { claim: "y" } }), item("fact-z", "fact", { title: "Is this true? “Open Sundays”", ref: { claim: "z" } })] },
    { product: "c", name: "C", daysLeft: null, items: [item("setup-commit-check", "setup")] },
  ];

  it("folds one shape across products into one decision in the place of its first, losing none", () => {
    const ranked = rankDecisions(sources);
    const grouped = groupDecisions(ranked);
    expect(grouped.map((d) => d.id)).toEqual(["call", "group-fact", "group-setup-commit-check"]);
    expect(grouped[1]).toMatchObject({ title: "3 facts to vouch for", name: "2 products", sub: "A and B." });
    expect(grouped[2]).toMatchObject({ batch: "commit-check", title: "3 products: check facts on every commit" });
    expect(flatDecisions(grouped).map((d) => `${d.product}/${d.id}`)).toEqual(expect.arrayContaining(ranked.map((d) => `${d.product}/${d.id}`)));
    expect(flatDecisions(grouped)).toHaveLength(ranked.length);
  });

  it("never offers one step for words that go out: copy stays one by one", () => {
    const copy = (p: string): DecisionSource => ({ product: p, name: p, daysLeft: null, items: [item("copy-post", "copy", { title: "Send “Launch”", sub: "Approved", ref: { asset: "post" } })] });
    const grouped = groupDecisions(rankDecisions([copy("a"), copy("b")]));
    expect(grouped[0]?.group).toHaveLength(2);
    expect(grouped[0]?.batch).toBeUndefined();
  });

  it("folds pull requests waiting on a merge across products, apart from changes still to prepare", () => {
    const change = (p: string, title: string): DecisionSource => ({ product: p, name: p, daysLeft: null, items: [item(`change-${p}`, "change", { title, ref: { change: 1 } })] });
    const grouped = groupDecisions(rankDecisions([change("a", "Waiting on your merge: Add pricing"), change("b", "Waiting on your merge: Fix signup"), change("c", "Change the product: Add a FAQ")]));
    expect(grouped.map((d) => d.title)).toEqual(["2 pull requests waiting on your merge", "Change the product: Add a FAQ"]);
  });

  it("groups changes that would count a prediction as decisions, apart from counting tools to connect", () => {
    const count = (p: string, ref: GateItem["ref"]): DecisionSource => ({ product: p, name: p, daysLeft: null, items: [item(`count-${p}`, "count", { title: "Count it", ref })] });
    const grouped = groupDecisions(rankDecisions([count("a", { change: 1 }), count("b", { change: 2 }), count("c", null), count("d", null)]));
    expect(grouped.map((d) => [d.group?.length, isDecision(d)])).toEqual([[2, true], [2, false]]);
  });

  it("sets up the commit check for the products the person chose, in one step", async () => {
    const { createApp } = await import("../src/server/http.ts");
    const res = await createApp(gtm).request("/api/portfolio/commit-check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ products: ["bakery", "clinic"] }) });
    expect(await res.json()).toMatchObject({ done: [], skipped: [{ product: "bakery", why: "not a git repo" }, { product: "clinic", why: "not a git repo" }] });
  });
});
