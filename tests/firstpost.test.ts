// First run is a first post (docs/explorations/go-wide.md, 2 and 7): five drafts for one channel instead of
// the bet form, the first hour read every few minutes, the first visit in one line, then the bet from it.

import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { afterWords, betFromFirst, FIRST_FRAME, FIRST_IDS, firstChannel, firstDrafts, firstVisitOf } from "../src/core/firstpost.ts";
import { cadenceOf, cadenceWords, FIRST_HOUR_EVERY_MS, HOUR_MS, readDue } from "../src/core/live.ts";
import { PULL_CEILING_USD } from "../src/core/outcomes.ts";
import { xLength } from "../src/core/distribution.ts";
import { createAgentRunner, type AgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { FIRST_HOUR_RUN_USD, tickOnce } from "../src/canvas/schedule.ts";
import { memoryStore } from "../src/shared/store.ts";
import { startRepo } from "../src/truth/start.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const at = (s: string) => Date.parse(s);
const MIN = 60_000;

describe("the first hour is read every few minutes", () => {
  const live = at("2026-12-08T12:00:00Z");
  it("reads every five minutes in the first hour, then hourly, then daily", () => {
    expect(cadenceOf(live, live + MIN)).toBe("minutes");
    expect(cadenceOf(live, live + 59 * MIN)).toBe("minutes");
    expect(cadenceOf(live, live + HOUR_MS)).toBe("hour");
    expect(cadenceOf(live, live + 48 * HOUR_MS)).toBe("day");
    expect(cadenceOf(live, live - MIN)).toBe("day");
    // Five minutes after the last read is due; three isn't; a tick a few seconds early still reads.
    expect(readDue("2026-12-08 12:01:00", at("2026-12-08T12:06:00Z"), live)).toBe(true);
    expect(readDue("2026-12-08 12:01:00", at("2026-12-08T12:04:00Z"), live)).toBe(false);
    expect(readDue("2026-12-08 12:01:00", at("2026-12-08T12:05:40Z"), live)).toBe(true);
    // Once those reads have spent half the day's limit, the rest of the hour reads hourly.
    expect(readDue("2026-12-08 12:01:00", at("2026-12-08T12:06:00Z"), live, true)).toBe(false);
    expect(FIRST_HOUR_EVERY_MS).toBe(5 * MIN);
    expect(cadenceWords("minutes")).toBe("every 5 minutes for the first hour");
  });
});

describe("five first posts", () => {
  it("picks the channel the first visit most likely comes from", () => {
    expect(firstChannel("A CLI for developers who ship with Claude Code").frame).toBe("x-post");
    expect(firstChannel("Find your people on Bluesky").frame).toBe("bluesky-post");
    expect(firstChannel("A Chrome extension that reads recipes aloud").frame).toBe("listing");
    expect(firstChannel("Fresh flowers every week").frame).toBe("x-post");
  });

  it("drafts five, each with the site's link, short enough for X, saying nothing the promise doesn't", () => {
    const d = firstDrafts({ name: "Tract", promise: "Your sales plan lives next to your code, and nothing reaches a buyer without your yes.", site: "https://tract.dev" });
    expect(d.map((x) => x.id)).toEqual([...FIRST_IDS]);
    for (const x of d) {
      expect(x.body).toContain("https://tract.dev");
      expect(x.body).toContain("Your sales plan lives next to your code");
      expect(xLength(x.body)).toBeLessThanOrEqual(280);
      expect(x.title.startsWith("Draft")).toBe(true);
    }
    expect(new Set(d.map((x) => x.body)).size).toBe(5);
    const long = firstDrafts({ name: "Tract", promise: "word ".repeat(120), site: "https://tract.dev" });
    for (const x of long) expect(xLength(x.body)).toBeLessThanOrEqual(280);
    // No site: no made-up link.
    expect(firstDrafts({ name: "Tract", promise: "Ship it.", site: null }).some((x) => /https?:/.test(x.body))).toBe(false);
  });

  it("says the first visit in one line, from the time the tool gave", () => {
    const live = { "first-2": "2026-12-08T12:00:00.000Z" };
    const visit = { asset: "first-2", kind: "visit" as const, value: 1, observedAt: "2026-12-08T12:12:00Z", createdAt: "2026-12-08 12:15:00", removedAt: null };
    const v = firstVisitOf(live, [visit, { ...visit, observedAt: "2026-12-08T12:40:00Z" }, { ...visit, asset: "other" }], () => "X post");
    expect(v?.line).toBe("First visit from your X post, 12 minutes after it went out.");
    // A day-only result falls back to when it was recorded.
    expect(firstVisitOf(live, [{ ...visit, observedAt: "2026-12-08" }], () => "X post")?.minutes).toBe(15);
    expect(firstVisitOf(live, [{ ...visit, value: 0 }], () => "X post")).toBeNull();
    expect(afterWords(0)).toBe("under a minute");
    expect(afterWords(1)).toBe("1 minute");
    expect(afterWords(180)).toBe("3 hours");
  });

  it("writes the bet from the first result", () => {
    expect(betFromFirst({ frame: "x-post" }, new Date(2026, 11, 8))).toEqual({ says: "One of these posts brings 3 or more sign-ups by Dec 22", primary: "Sign-ups", test: { by: "2026-12-22", pass: "3 sign-ups" } });
  });
});

describe("a new board", () => {
  let gtm: Gtm;
  let dir: string;
  let P: string;
  const VERCEL: Discovered = { name: "claude.ai Vercel", label: "Vercel", status: "connected", reads: ["mcp__claude_ai_Vercel__count_pageviews"], tools: 4, mailDraft: null };
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([VERCEL]));
    dir = mkdtempSync(join(tmpdir(), "tract-first-"));
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(join(dir, "README.md"), "# Quill\n\nQuill turns your commits into a changelog developers actually read. Try it at https://quill.example.org\n");
    startRepo(dir);
    P = (await gtm.truth.register(dir)).product;
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("opens on five drafts in one frame, once, and asks for no bet until the first result", async () => {
    // Only a product Tract just started gets them.
    expect(await gtm.firstRuns.ensure(P)).toBe(false);
    await gtm.firstRuns.due(P);
    expect(await gtm.firstRuns.ensure(P)).toBe(true);
    // Seeded once: a second open (or a person who deleted them) gets nothing new.
    expect(await gtm.firstRuns.ensure(P)).toBe(false);
    const copy = (await gtm.assets.list(P)).filter((a) => a.id.startsWith("first-"));
    expect(copy.map((a) => a.id)).toEqual([...FIRST_IDS]);
    // Drafts: nothing approved, nothing out.
    expect(copy.every((a) => !a.approved && !a.published && !a.delivered)).toBe(true);
    // The README's "Try it at <link>" comes out of the words; the link is on its own line, once.
    expect(copy[0]?.body).toBe("I built Quill. Quill turns your commits into a changelog developers actually read.\n\nhttps://quill.example.org");
    const board = await gtm.truth.architecture(P);
    expect(board.frames?.find((f) => f.id === FIRST_FRAME)?.label).toBe("First posts · Posts on X");
    expect(board.nodes.filter((n) => n.kind === "copy" && n.frame === "x-post").map((n) => n.copy)).toEqual([...FIRST_IDS]);

    let ws = await gtm.workspace(P);
    expect(ws.firstRun).toMatchObject({ channel: { frame: "x-post" }, drafts: [...FIRST_IDS], firstVisit: null, bet: null, cadence: null });
    expect(ws.waiting.some((t) => t.id === "bet")).toBe(false);
    expect(ws.checks.checks.some((c) => c.id === "bet-none")).toBe(false);

    // One goes live; a read twelve minutes later sees its first visit.
    const since = await gtm.live.mark(P, "first-3");
    expect((await gtm.workspace(P)).firstRun?.cadence).toBe("minutes");
    const visitAt = new Date(Date.parse(since.since ?? "") + 12 * MIN).toISOString();
    await gtm.recordOutcome({ product: P, ref: "first-3", kind: "visit", value: 1, observedAt: visitAt, source: "Vercel", sourceRef: "Vercel:visit:first-3:1", createdBy: "claude" });
    ws = await gtm.workspace(P);
    expect(ws.firstRun?.firstVisit?.line).toBe("First visit from your X post, 12 minutes after it went out.");
    expect(ws.firstRun?.bet?.says).toMatch(/^One of these posts brings 3 or more sign-ups by /);
    expect((await gtm.activity.list(P)).filter((e) => e.said === ws.firstRun?.firstVisit?.line)).toHaveLength(1);
    // Now the bet is asked for, written from it.
    expect(ws.waiting.some((t) => t.id === "bet")).toBe(true);
  });

  it("leaves a board that already has copy or a bet alone", async () => {
    await gtm.assets.save(P, "hero", { kind: "hero", title: "Hi", body: "Hello" });
    await gtm.firstRuns.due(P);
    expect(await gtm.firstRuns.ensure(P)).toBe(false);
    expect(await gtm.firstRuns.get(P)).toBeNull();
    expect((await gtm.workspace(P)).firstRun).toBeNull();
  });

  it("reads every five minutes in the first hour after it goes live, each read kept small", async () => {
    await gtm.firstRuns.due(P);
    await gtm.firstRuns.ensure(P);
    await gtm.connectors.grant(P, dir, VERCEL.name, true);
    const runs: Options[] = [];
    const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s", parent_tool_use_id: null };
    const query: QueryFn = ({ options = {} }) => {
      runs.push(options);
      return (async function* () {
        yield { ...base, type: "result", subtype: "success", is_error: false, duration_ms: 1, duration_api_ms: 1, num_turns: 1, result: "", total_cost_usd: 0.01, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, structured_output: { recorded: 0, note: "Nothing yet.", missing: [] } } as unknown as SDKMessage;
      })();
    };
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query }) as AgentRunner;
    const t0 = Date.now();
    await gtm.live.mark(P, "first-1", new Date(t0).toISOString());
    const tick = async (t: number) => (await tickOnce(gtm, runner, t)).find((x) => x.product === P)?.did;
    expect(await tick(t0 + MIN)).toBe("pulled");
    expect(await tick(t0 + 3 * MIN)).toBe("not_due");
    expect(await tick(t0 + 5 * MIN)).toBe("pulled");
    expect(runs.map((o) => o.maxBudgetUsd)).toEqual([FIRST_HOUR_RUN_USD, FIRST_HOUR_RUN_USD]);
    // The read sees today's counts so far.
    expect(FIRST_HOUR_RUN_USD * 12).toBeLessThan(PULL_CEILING_USD);
  });
});
