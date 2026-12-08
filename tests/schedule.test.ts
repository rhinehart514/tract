// Results come back on their own while Tract runs: a pull once a day per product with a granted
// tool, held to a daily spend ceiling that's enforced in code and recorded (src/canvas/schedule.ts).

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { cameBackWords, PULL_CEILING_USD, pullWords, shortLine, spentInDay, totalsOf } from "../src/core/outcomes.ts";
import { BUDGETS_USD, createAgentRunner, type AgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { DAY_MS, pullDue, pullNow, startResultsSchedule, tickOnce } from "../src/canvas/schedule.ts";
import { memoryStore } from "../src/shared/store.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const STRIPE: Discovered = { name: "claude.ai Stripe", label: "Stripe", status: "connected", reads: ["mcp__claude_ai_Stripe__list_checkout_sessions"], tools: 9, mailDraft: null };
const HOUR = 3_600_000;

const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s", parent_tool_use_id: null };
const result = (cost: number) => ({ ...base, type: "result", subtype: "success", is_error: false, duration_ms: 900, duration_api_ms: 800, num_turns: 2, result: "", total_cost_usd: cost, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, structured_output: { recorded: 0, note: "Nothing new came back.", missing: [] } }) as unknown as SDKMessage;

let gtm: Gtm;
let dir: string;
// Every run the fake SDK was asked for, with its options.
let runs: Options[];
let cost: number;
let runner: AgentRunner;

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([STRIPE]));
  dir = mkdtempSync(join(tmpdir(), "tract-schedule-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: alpha"));
  await gtm.truth.register(dir);
  runs = [];
  cost = 0.04;
  const query: QueryFn = ({ options = {} }) => {
    runs.push(options);
    return (async function* () {
      yield result(cost);
    })();
  };
  runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query }) as AgentRunner;
});
afterEach(async () => {
  await gtm.close();
});

const grant = async () => (await gtm.connectors.grant("alpha", dir, "claude.ai Stripe", true));

describe("when a pull is due", () => {
  it("is due when nothing was tried, and again once a day has passed since the last try", async () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(pullDue(null, now)).toBe(true);
    expect(pullDue("2026-12-06 00:00:00", now)).toBe(false);
    expect(pullDue("2026-12-05 12:00:01", now)).toBe(false);
    expect(pullDue("2026-12-05 12:00:00", now)).toBe(true);
    expect(pullDue("2026-12-01T09:00:00Z", now)).toBe(true);
  });
});

describe("the daily schedule", () => {
  it("never pulls a product with nothing granted, and never starts the agent for it", async () => {
    const ticks = await tickOnce(gtm, runner);
    expect(ticks).toEqual([{ product: "alpha", did: "nothing_granted" }]);
    expect(runs).toHaveLength(0);
    expect(await gtm.outcomes.pulls("alpha")).toHaveLength(0);
  });

  it("pulls on startup when the last pull is over a day old, then waits a day, then pulls again", async () => {
    await grant();
    const now = Date.now();
    const first = startResultsSchedule(gtm, runner, { now: () => now, every: 10 * 60_000 });
    const ticks = await first.ready;
    first.stop();
    expect(ticks).toMatchObject([{ product: "alpha", did: "pulled", result: { ok: true, costUsd: 0.04 } }]);
    expect(runs).toHaveLength(1);
    // The hourly checks that follow find it done for the day.
    expect(await tickOnce(gtm, runner, now + HOUR)).toEqual([{ product: "alpha", did: "not_due" }]);
    expect(await tickOnce(gtm, runner, now + 23 * HOUR)).toEqual([{ product: "alpha", did: "not_due" }]);
    expect(runs).toHaveLength(1);
    // A day on, it pulls again.
    expect(await tickOnce(gtm, runner, now + DAY_MS + HOUR)).toMatchObject([{ did: "pulled" }]);
    expect(runs).toHaveLength(2);
  });

  it("caps each run at what's left of the day's ceiling, and refuses (and records it) once it's spent", async () => {
    await grant();
    const now = Date.now();
    expect(PULL_CEILING_USD).toBe(0.25);
    cost = 0.1;
    await pullNow(gtm, runner, "alpha", now);
    await pullNow(gtm, runner, "alpha", now);
    expect(runs.map((o) => o.maxBudgetUsd)).toEqual([BUDGETS_USD.results, BUDGETS_USD.results]);
    // $0.20 spent: the third run may spend only the $0.05 left.
    cost = 0.05;
    await pullNow(gtm, runner, "alpha", now);
    expect(runs[2]?.maxBudgetUsd).toBe(0.05);
    // Spent: no run, and the refusal is a recorded pull with no cost.
    const r = await pullNow(gtm, runner, "alpha", now);
    expect(runs).toHaveLength(3);
    expect(r).toMatchObject({ ok: false, costUsd: null });
    expect(r.note).toMatch(/\$0\.25 for pulling alpha's results is spent/);
    expect((await gtm.outcomes.pulls("alpha"))[0]).toMatchObject({ ok: false, costUsd: null });
    expect(spentInDay((await gtm.outcomes.pulls("alpha")), now)).toBe(0.25);
    // The app shows the same.
    expect((await gtm.workspace("alpha")).pulls).toMatchObject({ spent: 0.25, ceiling: 0.25, last: { ok: false } });
    // A day later the ceiling is back.
    await pullNow(gtm, runner, "alpha", now + DAY_MS + HOUR);
    expect(runs).toHaveLength(4);
  });

  it("runs one pull at a time per product: a click during the scheduled pull gets the same pull", async () => {
    await grant();
    const [a, b] = await Promise.all([pullNow(gtm, runner, "alpha"), pullNow(gtm, runner, "alpha")]);
    expect(a).toBe(b);
    expect(runs).toHaveLength(1);
  });
});

describe("faster at first: every hour for two days after something goes live, then daily", () => {
  it("reads every hour after It's live, within the same daily ceiling, then once a day", async () => {
    await grant();
    await gtm.assets.save("alpha", "hero", { kind: "hero", title: "Check any site", body: "Strelva reads your site the way a buyer does. https://strelva.com" });
    const now = Date.now();
    // Live an hour ago: past the first hour's five-minute reads (tests/firstpost.test.ts), into the hourly ones.
    const went = now - HOUR - 1000;
    await gtm.live.mark("alpha", "hero", new Date(went).toISOString());
    expect(await gtm.live.newest("alpha")).toBe(went);
    expect(await tickOnce(gtm, runner, now)).toMatchObject([{ did: "pulled" }]);
    // Within the hour: not yet. An hour on: again, today's counts so far asked for.
    expect(await tickOnce(gtm, runner, now + HOUR / 2)).toEqual([{ product: "alpha", did: "not_due" }]);
    expect(await tickOnce(gtm, runner, now + HOUR)).toMatchObject([{ did: "pulled" }]);
    expect(runs).toHaveLength(2);
    expect(JSON.stringify(runs[1])).not.toContain("up to yesterday");
    // Hourly reads still stop at the day's ceiling ($0.25): the seventh may spend only the cent left, the
    // eighth is refused.
    for (let h = 2; h <= 6; h++) await tickOnce(gtm, runner, now + h * HOUR);
    expect(runs).toHaveLength(7);
    expect(runs.at(-1)?.maxBudgetUsd).toBe(0.01);
    const eighth = await tickOnce(gtm, runner, now + 7 * HOUR);
    expect(eighth).toMatchObject([{ did: "pulled", result: { ok: false } }]);
    expect(runs).toHaveLength(7);
  });

  it("goes back to once a day 48 hours after the newest thing went live", async () => {
    await grant();
    await gtm.assets.save("alpha", "hero", { kind: "hero", title: "Check any site", body: "https://strelva.com" });
    const now = Date.now();
    await gtm.live.mark("alpha", "hero", new Date(now - 49 * HOUR).toISOString());
    expect(await tickOnce(gtm, runner, now)).toMatchObject([{ did: "pulled" }]);
    expect(await tickOnce(gtm, runner, now + HOUR)).toEqual([{ product: "alpha", did: "not_due" }]);
    expect(runs).toHaveLength(1);
  });

  it("keeps the bigger count when the same day is read again", async () => {
    const rec = (value: number) => gtm.recordOutcome({ product: "alpha", ref: "hero", kind: "visit", value, observedAt: "2026-12-08", source: "Vercel", sourceRef: "Vercel:visit:hero:2026-12-08", createdBy: "claude" });
    await rec(12);
    await rec(31);
    await rec(20);
    expect((await gtm.outcomes.list("alpha")).map((o) => o.value)).toEqual([31]);
  });
});

describe("the race's call on home", () => {
  const setUp = async () => {
    await gtm.assets.save("alpha", "hero", { kind: "hero", title: "Check any site", body: "Strelva reads your site the way a buyer does. https://strelva.com" });
    const base = await gtm.truth.architecture("alpha");
    const next = structuredClone(base);
    next.nodes.push({ id: "hero-card", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [Math.max(...base.nodes.map((n) => (n.at?.[0] ?? 0) + 300)), 0] });
    await gtm.truth.saveProduction("alpha", next, base);
    const r = await gtm.races.fork("alpha", { what: { cards: ["hero-card"] }, arms: 1, name: "Hero", by: "you", why: "" });
    const b = (await gtm.truth.architecture("alpha")).nodes.find((n) => n.race?.arm === "B" && n.copy)?.copy ?? "";
    const observedAt = new Date(Date.now() - 2 * DAY_MS).toISOString().slice(0, 10);
    const rec = (ref: string, kind: "visit" | "signup", value: number) => gtm.recordOutcome({ product: "alpha", ref, kind, value, observedAt, source: "Vercel", sourceRef: `${ref}-${kind}`, createdBy: "claude" });
    return { race: r.race, b, rec };
  };

  it("asks nothing until every version is live, then asks to keep the one clearly ahead", async () => {
    const { race, b, rec } = await setUp();
    await rec("hero", "visit", 400);
    await rec(b, "visit", 400);
    await rec("hero", "signup", 12);
    await rec(b, "signup", 25);
    expect((await gtm.waiting("alpha")).some((t) => t.kind === "keep")).toBe(false);
    const day = new Date(Date.now() - 2 * DAY_MS).toISOString();
    await gtm.live.mark("alpha", "hero", day);
    expect((await gtm.waiting("alpha")).some((t) => t.kind === "keep")).toBe(false);
    await gtm.live.mark("alpha", b, day);
    const call = (await gtm.waiting("alpha")).find((t) => t.kind === "keep");
    expect(call).toMatchObject({ id: `keep-${race}`, title: "B got 2.1× the sign-ups per visit. Keep B?", ref: { race, arm: "B" } });
    // It's the first thing on home, and the bet's progress counts the product.
    const home = await gtm.home();
    expect(home.decisions[0]).toMatchObject({ kind: "keep", product: "alpha" });
    expect(home.progress.says).toBe("1 of 1 product has results tied to its links");
    expect(home.products[0]?.week).toBe("800 visits · 37 sign-ups this week");
    // Not yet: it waits a week.
    await gtm.live.putOff("alpha", race);
    expect((await gtm.waiting("alpha")).some((t) => t.kind === "keep")).toBe(false);
    expect((await gtm.home()).decisions.some((d) => d.kind === "keep")).toBe(false);
    // Keep, from the call: B stays, though A's copy is out, and A's copy stays in the file.
    await gtm.races.keep("alpha", race, "B", { out: true });
    expect((await gtm.truth.architecture("alpha")).nodes.some((n) => n.race)).toBe(false);
  });

  it("asks after 14 days live with no clear winner, and says what calling it would take", async () => {
    const { b, rec } = await setUp();
    await rec("hero", "visit", 200);
    await rec(b, "visit", 200);
    await rec("hero", "signup", 10);
    await rec(b, "signup", 12);
    const day = (d: number) => new Date(Date.now() - d * DAY_MS).toISOString();
    await gtm.live.mark("alpha", "hero", day(10));
    await gtm.live.mark("alpha", b, day(10));
    expect((await gtm.waiting("alpha")).some((t) => t.kind === "keep")).toBe(false);
    await gtm.live.unmark("alpha", "hero");
    await gtm.live.unmark("alpha", b);
    await gtm.live.mark("alpha", "hero", day(15));
    await gtm.live.mark("alpha", b, day(14.5));
    const call = (await gtm.waiting("alpha")).find((t) => t.kind === "keep");
    expect(call?.title).toBe("14 days and no clear winner. Keep B?");
    expect(call?.sub).toContain("Calling it would take about 16,000 more visits.");
  });

  it("goes live by itself when a shipped pull request merges", async () => {
    await gtm.assets.save("alpha", "hero", { kind: "hero", title: "Check any site", body: "https://strelva.com" });
    await gtm.live.onMerge("alpha", ["hero"], "https://github.com/x/y/pull/1");
    expect(await gtm.live.since("alpha")).toEqual({});
    expect((await gtm.workspace("alpha")).merging).toEqual(["hero"]);
    expect(await gtm.live.settle("alpha", () => Promise.resolve({ state: "open", at: null }))).toEqual([]);
    expect(await gtm.live.settle("alpha", () => Promise.resolve({ state: "merged", at: "2026-12-07T10:00:00Z" }))).toEqual(["hero"]);
    expect(await gtm.live.since("alpha")).toEqual({ hero: "2026-12-07T10:00:00Z" });
  });
});

describe("results in plain words", () => {
  const t = totalsOf([
    { kind: "visit", value: 31, currency: null, observedAt: "2026-12-04" },
    { kind: "payment", value: 49, currency: "USD", observedAt: "2026-12-05" },
    { kind: "payment", value: 49, currency: "USD", observedAt: "2026-12-05" },
  ]);

  it("says a piece's results in one quiet line, and nothing when nothing came back", async () => {
    expect(shortLine(t)).toBe("31 visits · $98");
    expect(shortLine(totalsOf([]))).toBeNull();
  });

  it("says what came back as counts for the catch-up", async () => {
    expect(cameBackWords(t)).toBe("2 payments ($98) · 31 visits");
    expect(cameBackWords(totalsOf([]))).toBeNull();
  });

  it("says the last pull, its cost and the day's ceiling", async () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(pullWords({ last: null, spent: 0, ceiling: 0.25 }, now)).toBe("Not pulled yet");
    expect(pullWords({ last: { at: "2026-12-06 09:00:00", ok: true, recorded: 2, note: "", missing: [], costUsd: 0.031 }, spent: 0.031, ceiling: 0.25 }, now)).toBe("Pulled 3 hours ago · 2 new · $0.03 of $0.25 a day");
    expect(pullWords({ last: { at: "2026-12-05 11:00:00", ok: true, recorded: 0, note: "", missing: [], costUsd: 0.004 }, spent: 0, ceiling: 0.25 }, now)).toBe("Pulled yesterday · nothing new · $0.00 of $0.25 a day");
  });
});
