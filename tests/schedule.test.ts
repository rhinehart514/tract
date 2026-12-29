// Results come back on their own while Cofork runs: a pull once a day per product with a granted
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
