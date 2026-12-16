// Every tool call an agent makes is one line in a file on this machine: which tool, which harness,
// whether it worked or came back empty, and why it failed. `tract usage` reads it back per tool.

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isEmpty, logCall, readCalls, summarize, type ToolCall } from "../src/mcp/usage.ts";

const call = (o: Partial<ToolCall>): ToolCall => ({ at: new Date().toISOString(), tool: "get_checks", client: "claude-code", product: "p", ok: true, empty: false, ms: 3, ...o });

describe("the call log", () => {
  it("calls a result empty only when every list in it is empty", () => {
    expect(isEmpty(JSON.stringify({ outcomes: [], byAsset: {} }))).toBe(true);
    expect(isEmpty(JSON.stringify({ outcomes: [1] }))).toBe(false);
    expect(isEmpty("[]")).toBe(true);
    expect(isEmpty("not json")).toBe(false);
  });

  it("appends a line per call and reads back the recent ones", () => {
    const file = join(mkdtempSync(join(tmpdir(), "tract-usage-")), "calls.jsonl");
    logCall(file, call({ at: "2020-01-01T00:00:00.000Z" }));
    logCall(file, call({ tool: "get_offer", ok: false, why: "Unknown product" }));
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(2);
    expect(readCalls(file, 30).map((c) => c.tool)).toEqual(["get_offer"]);
    logCall(null, call({}));
  });

  it("sums each tool, names its commonest failure, and lists the tools nobody called", () => {
    const u = summarize([call({}), call({ ok: false, why: "a" }), call({ ok: false, why: "a" }), call({ tool: "get_outcomes", empty: true, client: "codex" })], ["get_checks", "get_outcomes", "fork_gtm"]);
    expect(u.tools[0]).toMatchObject({ tool: "get_checks", calls: 3, errors: 2, why: { said: "a", n: 2 } });
    expect(u.tools[1]).toMatchObject({ tool: "get_outcomes", empty: 1, clients: ["codex"] });
    expect(u.unused).toEqual(["fork_gtm"]);
    expect(u.clients).toEqual({ "claude-code": 3, codex: 1 });
  });
});
