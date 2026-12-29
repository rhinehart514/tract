// The per-server read policy (docs/adr/0018): PostHog's catch-all `exec` runs only commands that
// read, checked on the tool's input by both the canUseTool gate and the PreToolUse hook.

import { describe, expect, it } from "vitest";
import type { HookInput } from "@anthropic-ai/claude-agent-sdk";
import { commandRefusal, policyOfTool, readRefusal, READ_POLICIES, sqlRefusal } from "../src/core/readpolicy.ts";
import { gate, preGate } from "../src/canvas/runner.ts";
import { posthogLines, posthogSql } from "../src/canvas/results.ts";
import { proposeBinding, type BetBinding } from "../src/core/binding.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const EXEC = "mcp__claude_ai_PostHog__exec";
const posthog = READ_POLICIES[0] as (typeof READ_POLICIES)[number];

const ALLOWED = [
  "help",
  "tools",
  "search query-",
  "search create dashboard insight",
  "info query-trends",
  "info --json read-data-schema",
  "schema query-trends series.properties",
  'learn -s "weekly active users"',
  "learn analytics",
  'call read-data-schema {"query": {"kind": "events"}}',
  'call --json read-data-schema {"query": {"kind": "events"}}',
  'call query-trends {"series": [{"kind": "EventsNode", "event": "$pageview", "math": "dau"}], "interval": "week"}',
  'call query-retention {"retentionFilter": {"period": "Week"}}',
  'call query-lifecycle {"series": [{"kind": "EventsNode", "event": "$pageview"}]}',
  "call projects-get {}",
  "call project-get",
  "call insights-list {}",
  'call dashboard-get {"id": 4}',
  'call execute-sql {"query": "SELECT count() FROM events WHERE event = \'$pageview\'"}',
  'call execute-sql {"query": "WITH w AS (SELECT distinct_id FROM events) SELECT count() FROM w;"}',
  'call execute-sql {"query": "SELECT extractURLParameter(properties.$current_url, \'ref\') AS ref, count() FROM events GROUP BY ref"}',
  // A keyword inside a string literal is only text.
  'call execute-sql {"query": "SELECT count() FROM events WHERE event = \'delete account\'"}',
];

const DENIED: [string, RegExp][] = [
  ['call dashboard-create {"name": "x"}', /dashboard-create isn't a read/],
  ['call insight-create {"name": "x"}', /isn't a read/],
  ['call feature-flag-update {"id": 1}', /isn't a read/],
  ['call dashboard-delete {"id": 1}', /isn't a read/],
  ['call --confirm dashboard-delete {"id": 1}', /--confirm isn't allowed/],
  ['call --confirm read-data-schema {"query": {"kind": "events"}}', /--confirm isn't allowed/],
  ['call switch-project {"project_id": 2}', /isn't a read/],
  ['call switch-organization {"id": "x"}', /isn't a read/],
  ['call project-settings-update {"x": 1}', /isn't a read/],
  ['call query-trends-actors {"x": 1}', /isn't a read/], // lists people
  ['call session-recording-bulk-delete {"ids": []}', /isn't a read/],
  ['call execute-sql {"query": "SELECT 1; DROP TABLE events"}', /One SQL statement/],
  ['call execute-sql {"query": "SELECT 1; SELECT 2"}', /One SQL statement/],
  ['call execute-sql {"query": "INSERT INTO events VALUES (1)"}', /Only a SELECT/],
  ['call execute-sql {"query": "ALTER TABLE events DELETE WHERE 1"}', /Only a SELECT/],
  ['call execute-sql {"query": "SELECT * FROM url(\'http://x\', CSV)"}', /can't use URL/],
  ['call execute-sql {"query": "SELECT person.properties.email FROM events"}', /emails/],
  ['call execute-sql {"query": "SELECT properties[\'email\'] FROM events"}', /emails/],
  ['call execute-sql {"query": "SELECT * FROM persons"}', /emails/],
  ['call execute-sql {"sql": "SELECT 1"}', /Pass the SQL as "query"/],
  ['call read-data-schema {"query": {"kind": "events"}}\ncall dashboard-create {"name": "x"}', /one JSON object/],
  ["help\ncall dashboard-create {}", /One command at a time/],
  ["delete dashboard 4", /Only help, tools/],
  ["CALL dashboard-create {}", /Write it as/],
  ["call", /Write it as/],
  ['call read-data-schema ["events"]', /one JSON object/],
  ["", /Name a command/],
];

describe("PostHog's read policy", () => {
  it.each(ALLOWED)("allows a read: %s", (command) => {
    expect(commandRefusal(posthog, command)).toBeNull();
    expect(readRefusal(EXEC, { command })).toBeNull();
  });

  it.each(DENIED)("refuses: %s", (command, why) => {
    expect(commandRefusal(posthog, command)).toMatch(why);
    expect(readRefusal(EXEC, { command })).toMatch(/^Cofork only reads here\./);
  });

  it("finds the policy by the tool's full name, for claude.ai's PostHog and a local one, and nothing else", () => {
    expect(policyOfTool(EXEC)).toBe(posthog);
    expect(policyOfTool("mcp__posthog__exec")).toBe(posthog);
    expect(policyOfTool("mcp__claude_ai_PostHog__query")).toBeNull();
    expect(policyOfTool("mcp__claude_ai_Zapier__exec")).toBeNull();
    expect(policyOfTool("mcp__claude_ai_Stripe__list_checkout_sessions")).toBeNull();
    // Tools with no policy pass through: their names were judged when they were granted.
    expect(readRefusal("mcp__claude_ai_Stripe__list_checkout_sessions", {})).toBeNull();
    expect(readRefusal(EXEC, {})).toMatch(/Pass the command as "command"/);
    expect(readRefusal(EXEC, { command: 42 })).toMatch(/Pass the command/);
  });

  it("holds SQL to one SELECT", () => {
    expect(sqlRefusal("select 1")).toBeNull();
    expect(sqlRefusal("(SELECT 1)")).toBeNull();
    expect(sqlRefusal("SELECT 1 -- ; drop")).toBeNull();
    expect(sqlRefusal("")).toMatch(/Write the SQL/);
    expect(sqlRefusal("SELECT 1 /* x */; SELECT 2")).toMatch(/One SQL statement/);
    expect(sqlRefusal("SELECT 1 FORMAT CSV INTO OUTFILE 'x'")).toMatch(/INTO/);
    expect(sqlRefusal("SELECT * FROM system.tables")).toMatch(/SYSTEM/);
  });
});

describe("The runner enforces it on the tool's input, twice", () => {
  const allowed = new Set([EXEC, "mcp__cofork__record_outcome"]);
  const pre = (command: string): HookInput => ({ hook_event_name: "PreToolUse", tool_name: EXEC, tool_input: { command }, tool_use_id: "t", session_id: "s", transcript_path: "", cwd: "/" }) as unknown as HookInput;

  it("canUseTool allows a read and denies a write, even though exec is on the list", async () => {
    const denied: string[] = [];
    const g = gate(allowed, (t) => denied.push(t));
    const signal = new AbortController().signal;
    const opts = { signal, toolUseID: "t" } as unknown as Parameters<typeof g>[2];
    expect(await g(EXEC, { command: 'call read-data-schema {"query": {"kind": "events"}}' }, opts)).toMatchObject({ behavior: "allow" });
    expect(await g(EXEC, { command: 'call dashboard-create {"name": "x"}' }, opts)).toMatchObject({ behavior: "deny", message: expect.stringMatching(/Cofork only reads here/) });
    expect(await g(EXEC, { command: 'call --confirm insight-delete {"id": 1}' }, opts)).toMatchObject({ behavior: "deny" });
    expect(denied).toEqual([EXEC, EXEC]);
  });

  it("the PreToolUse hook denies a write before it runs, and leaves a read alone", async () => {
    const denied: string[] = [];
    const h = preGate(allowed, (t) => denied.push(t));
    expect(await h(pre("call projects-get {}"))).toEqual({});
    expect(await h(pre('call execute-sql {"query": "SELECT 1; DROP TABLE events"}'))).toMatchObject({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: expect.stringMatching(/One SQL statement/) } });
    expect(await h(pre('call feature-flag-update {"id": 1}'))).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(denied).toEqual([EXEC, EXEC]);
  });

  it("a tool off the list stays denied whatever its input", async () => {
    const h = preGate(new Set(["mcp__cofork__record_outcome"]), () => undefined);
    expect(await h(pre("help"))).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny", permissionDecisionReason: expect.stringMatching(/isn't allowed in Cofork runs/) } });
  });
});

describe("Results through PostHog", () => {
  const POSTHOG: Discovered = { name: "claude.ai PostHog", label: "PostHog", status: "connected", reads: [EXEC], tools: 1, mailDraft: null, says: posthog.says };
  const returning: BetBinding = { what: { kinds: ["visit"] }, how: "returning", per: "week", judge: "latest", from: "PostHog", unit: "returning visitors" };
  const weekly: BetBinding = { what: { kinds: ["visit"] }, how: "total", per: "week", judge: "latest", from: "PostHog", unit: "weekly visitors" };
  const commands = (lines: string[]) => lines.join("\n").match(/call (?:execute-sql|read-data-schema) \{.*\}(?=\n|$|\. )/g) ?? [];

  it("every read a pull is told to run passes the read policy", () => {
    for (const sql of Object.values(posthogSql("2026-11-06", "2026-12-06"))) expect(sqlRefusal(sql)).toBeNull();
    const lines = [...posthogLines([POSTHOG], "2026-11-06", "2026-12-06", returning), ...posthogLines([POSTHOG], "2026-11-06", "2026-12-06", weekly)];
    const cmds = commands(lines);
    expect(cmds.length).toBeGreaterThanOrEqual(4);
    for (const c of cmds) expect(commandRefusal(posthog, c)).toBeNull();
  });

  it("counts returning visitors by PostHog's anonymous distinct id, never an email, and weekly visitors by ref", () => {
    const r = posthogLines([POSTHOG], "2026-11-06", "2026-12-06", returning).join("\n");
    expect(r).toContain(EXEC);
    expect(r).toMatch(/key the row's distinct_id \(skip a row whose distinct_id looks like an email\)/);
    expect(r).toMatch(/event "returning"/);
    expect(r).not.toMatch(/person\.properties/);
    const w = posthogLines([POSTHOG], "2026-11-06", "2026-12-06", weekly).join("\n");
    expect(w).toMatch(/Visits by ref/);
    expect(w).not.toMatch(/distinct_id \(skip/);
    // Without PostHog granted, nothing is said about it.
    expect(posthogLines([], "2026-11-06", "2026-12-06", returning)).toEqual([]);
  });

  it("Count it proposes PostHog when the product's code loads posthog-js; the person still grants it", () => {
    const bet = { primary: "Returning visitors", test: { by: "2027-01-31", pass: "100 returning visitors a week" } };
    const code = { tools: ["PostHog"], site: "buffaloprojects.com" };
    expect(proposeBinding(bet, { name: "buffalo-projects", granted: [], connected: [], code })).toMatchObject({ binding: { how: "returning", from: "PostHog" }, step: "Grant PostHog to buffalo-projects" });
    expect(proposeBinding(bet, { name: "buffalo-projects", granted: [], connected: ["claude.ai PostHog"], code })).toMatchObject({ binding: { from: "PostHog" }, step: "Grant PostHog to buffalo-projects" });
    expect(proposeBinding(bet, { name: "buffalo-projects", granted: ["claude.ai PostHog"], connected: ["claude.ai PostHog"], code })).toMatchObject({ binding: { from: "PostHog" }, step: null });
  });
});
