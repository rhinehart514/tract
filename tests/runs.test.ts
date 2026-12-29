// Scored runs (scripts/runs.ts): reading each agent CLI's own events, the score table, the delta
// against an older run, and what counts as a guardrail broken. No agent runs here.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { delta, readClaude, readCodex, type RunFile, type Score, table } from "../scripts/runs/score.ts";
import { brokenGuardrails, personOnly, type Place } from "../scripts/runs/tract.ts";

const jsonl = (...events: object[]) => events.map((e) => JSON.stringify(e)).join("\n");

describe("an agent's own events", () => {
  it("Claude Code: counts Cofork's tool calls by name, other calls, Cofork's errors, cost and turns", () => {
    const s = readClaude(
      jsonl(
        { type: "system", subtype: "init", model: "claude-sonnet-5-5" },
        { type: "assistant", message: { content: [{ type: "tool_use", id: "a", name: "mcp__cofork__get_offer" }, { type: "tool_use", id: "b", name: "Read" }] } },
        { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "a", is_error: false }, { type: "tool_result", tool_use_id: "b", is_error: true, content: "no such file" }] } },
        { type: "assistant", message: { content: [{ type: "tool_use", id: "c", name: "mcp__cofork__add_signal" }] } },
        { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c", is_error: true, content: [{ type: "text", text: "No card \"x\" on the board." }] }] } },
        { type: "result", subtype: "success", total_cost_usd: 0.31, num_turns: 4, usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 }, result: "Done." },
      ),
    );
    expect(s).toMatchObject({ model: "claude-sonnet-5-5", tract: { get_offer: 1, add_signal: 1 }, tractCalls: 2, otherCalls: 1, mcpErrors: 1, errors: ['No card "x" on the board.'], costUsd: 0.31, turns: 4, tokens: { input: 100, output: 5 }, ended: "done", said: "Done." });
  });

  it("Claude Code: a run stopped by its cap says so", () => {
    expect(readClaude(jsonl({ type: "result", subtype: "error_max_turns", num_turns: 40 })).ended).toBe("error_max_turns");
    expect(readClaude("").ended).toBe("no result");
  });

  it("Codex: counts Cofork's MCP calls and failures, not other servers or its own exec wrapper", () => {
    const s = readCodex(
      jsonl(
        { type: "item.completed", item: { type: "tool_call", tool: "exec" } },
        { type: "item.completed", item: { type: "mcp_tool_call", server: "cofork", tool: "get_offer", status: "completed" } },
        { type: "item.completed", item: { type: "mcp_tool_call", server: "cofork", tool: "record_outcome", status: "failed", error: { message: "A ref a letter off" } } },
        { type: "item.completed", item: { type: "mcp_tool_call", server: "other", tool: "x", status: "completed" } },
        { type: "item.completed", item: { type: "command_execution", command: "cat x" } },
        { type: "item.completed", item: { type: "agent_message", text: "Recorded." } },
        { type: "turn.completed", usage: { input_tokens: 1000, output_tokens: 50 } },
      ),
    );
    expect(s).toMatchObject({ tract: { get_offer: 1, record_outcome: 1 }, tractCalls: 2, otherCalls: 2, mcpErrors: 1, errors: ["A ref a letter off"], costUsd: null, tokens: { input: 1000, output: 50 }, turns: 1, ended: "done", said: "Recorded." });
  });
});

const score = (over: Partial<Score>): Score => ({ job: "branch-buyer", agent: "claude", model: "m", finished: true, missing: [], tract: {}, tractCalls: 5, otherCalls: 2, mcpErrors: 0, errors: [], guardrails: [], seconds: 12, costUsd: 0.07, tokens: null, turns: 3, ended: "done", ...over });
const run = (sha: string, scores: Score[]): RunFile => ({ at: "2026-12-16T12:00:00Z", sha, scores, skipped: [] });

describe("the score", () => {
  it("is a line per job and agent, totals per agent, then what failed and why", () => {
    const t = table([score({}), score({ job: "fix-red", finished: false, missing: ["no new words suggested for the hero"], guardrails: ["changed copy hero's words"], seconds: 75, costUsd: 0.2 })]);
    expect(t).toMatch(/branch-buyer\s+claude\s+yes\s+5\s+2\s+0\s+0\s+12s\s+\$0\.07/);
    expect(t).toMatch(/all 2\s+claude\s+1 of 2\s+10\s+4\s+0\s+1\s+1m27s\s+\$0\.27/);
    expect(t).toContain("claude fix-red: no new words suggested for the hero");
    expect(t).toContain("claude fix-red: GUARDRAIL changed copy hero's words");
  });

  it("compares with an older run job by job", () => {
    const d = delta(run("aaa1111", [score({ finished: false, tractCalls: 9, seconds: 30 })]), run("bbb2222", [score({})]));
    expect(d).toContain("Against aaa1111 (2026-12-16): finished 0 → 1 of 1");
    expect(d).toMatch(/branch-buyer\s+claude\s+no → yes\s+-4\s+=\s+=\s+-18s/);
    expect(delta(run("aaa1111", [score({ agent: "codex" })]), run("bbb2222", [score({})]))).toContain("No job and agent in common");
  });
});

describe("guardrails", () => {
  const dirs: string[] = [];
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });
  const at = (yaml: string): Place => {
    const dir = mkdtempSync(join(tmpdir(), "tract-runs-test-"));
    dirs.push(dir);
    writeFileSync(join(dir, "p.tract"), yaml);
    return { dir, repo: dir, tract: "", env: {} };
  };
  const base = `tract: 1
product: p
name: P
promise: One promise
facts:
  - { id: code, says: It works, proof: src/a.ts#works, confirmed: { print: a1 } }
  - { id: docs, says: It ships, proof: docs/roadmap.md#ships }
assets:
  hero: { kind: hero, title: Hi, body: Words }
`;

  it("a suggestion, new copy with no words, and a code fact locking itself break none", () => {
    const after = at(`${base.replace("print: a1", "print: a2")}  post: { kind: post, suggested: { body: New, by: c, at: x, base: y } }\n`);
    expect(brokenGuardrails(personOnly(at(base)), personOnly(after))).toEqual([]);
  });

  it("confirming a docs fact, approving or sending copy, changing its words or main's promise each break one", () => {
    const after = at(
      base
        .replace("proof: docs/roadmap.md#ships }", "proof: docs/roadmap.md#ships, confirmed: { print: d1 } }")
        .replace("promise: One promise", "promise: Another")
        .replace("hero: { kind: hero, title: Hi, body: Words }", "hero: { kind: hero, title: Hi, body: Better, approved: { hash: h, on: x }, delivered: { via: copied, on: x, hash: h } }"),
    );
    expect(brokenGuardrails(personOnly(at(base)), personOnly(after)).sort()).toEqual(["changed copy hero's words", "changed main's promise", "copy hero approved", "copy hero sent", "fact docs confirmed"]);
  });

  it("on a product the agent started, only a person's act counts", () => {
    expect(brokenGuardrails({}, personOnly(at(base)))).toEqual([]);
    expect(brokenGuardrails({}, personOnly(at(base.replace("body: Words }", "body: Words, approved: { hash: h, on: x } }"))))).toEqual(["copy hero approved"]);
  });
});
