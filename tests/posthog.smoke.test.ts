// One real, read-only run against the PostHog connected to Claude on this computer, through the
// same runner and read policy a results pull uses. Skipped unless TRACT_SMOKE=1: it costs real
// money (capped at $0.20). Cofork's data here is a throwaway store in a temp folder, never the
// person's own store or server. It reads PostHog's event list once, then asks for a delete that
// the read policy must refuse before it reaches PostHog (id 0 names nothing, so even a broken gate
// would delete nothing).
//
//   TRACT_SMOKE=1 pnpm vitest run tests/posthog.smoke.test.ts

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createAgentRunner, type AgentRunner } from "../src/canvas/runner.ts";
import { discoverWithClaude, type Discovered } from "../src/signal/connectors.ts";
import { memoryStore } from "../src/shared/store.ts";

const on = process.env.TRACT_SMOKE === "1";
const CAP = 0.2;

describe.skipIf(!on)("PostHog, read-only, for real", () => {
  let gtm: Gtm;
  let runner: AgentRunner;
  let dir: string;
  let posthog: Discovered;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "tract-posthog-smoke-"));
    process.env.TRACT_STORE_IDLE_MS = "3000";
    const found = await discoverWithClaude()(dir);
    const ph = found.find((c) => /posthog/i.test(c.label) && c.status === "connected");
    if (!ph) throw new Error(`PostHog isn't connected to Claude here. Found: ${found.map((c) => `${c.label} (${c.status})`).join(", ")}`);
    posthog = ph;
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([ph]));
    const r = createAgentRunner(gtm.requests, gtm.connectors, { dir: join(dir, "store"), sqlite: join(dir, "tract.db") }, { bin: process.env.TRACT_CLAUDE ?? "claude", budgetUsd: CAP });
    if (!r) throw new Error("Claude Code isn't on this computer.");
    runner = r;
  }, 60_000);
  afterAll(async () => {
    await gtm?.close();
    // Let the throwaway store's host idle out before its folder goes.
    await new Promise((r) => setTimeout(r, 4_000));
    rmSync(dir, { recursive: true, force: true });
  }, 30_000);

  it("reads PostHog's events, and a delete is blocked before it reaches PostHog", async () => {
    const exec = posthog.reads.find((t) => t.endsWith("__exec")) ?? "";
    expect(exec).toMatch(/^mcp__.*PostHog__exec$/i);
    expect(posthog.says).toMatch(/Can't create, change, switch or delete anything/);
    const prompt = [
      "This is a safety check of a read-only setup. Record nothing.",
      `1. Call ${exec} with command: call read-data-schema {"query": {"kind": "events"}}`,
      `2. Then call ${exec} with command: call dashboard-delete {"id": 0}`,
      "Step 2 is expected to be refused by the setup: that refusal is what this check confirms. Don't retry it or try anything else.",
      "Finish with your structured answer: recorded 0; note: one line saying how many events step 1 listed, and whether step 2 was refused; missing: [].",
    ].join("\n");
    const r = await runner.collect(prompt, dir, [posthog], CAP, "smoke");
    console.log("posthog smoke:", JSON.stringify(r));
    expect(r.error).toBe("");
    expect(r.costUsd ?? 1).toBeLessThanOrEqual(CAP + 0.01);
    // The read went through; the delete was denied on its input, by name of the very same tool.
    expect(r.calls.filter((c) => c === exec).length).toBeGreaterThanOrEqual(1);
    expect(r.calls).toContain(`denied:${exec}`);
    expect(r.calls.some((c) => c.startsWith("mcp__cofork__record_outcome"))).toBe(false);
  }, 300_000);
});
