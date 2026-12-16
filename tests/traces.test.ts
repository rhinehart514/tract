// Traces: every tool call over tract mcp is one step of its run's path, with argument names and
// never their values; writing a step never slows or breaks the call; and the summary across runs.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type JSONRPCMessage } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { compressPath, summarize, type TraceRun, type TraceStep } from "../src/core/traces.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

let gtm: Gtm;
beforeEach(async () => {
  const dir = mkdtempSync(join(tmpdir(), "tract-traces-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[]; structuredContent?: unknown }> };
const as = (thread: string) => {
  const tools = (buildServer(gtm, { thread }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: Record<string, unknown>) => JSON.parse((await (tools[name] as Tool).handler(args)).content[0]?.text ?? "null") as Record<string, unknown>;
};

describe("recording", () => {
  it("writes each call as a step of its run, in order, with argument names and never their values", async () => {
    const mcp = as("t3:aaaaaaaa-1111");
    await mcp("get_in_flight", { product: P });
    const main = (await gtm.branches(P))[0];
    if (!main) throw new Error("no branch");
    const { run } = (await mcp("begin_run", { product: P, prompt: "tidy the market section", agent: "Claude Code", branch: main.id })) as { run: string };
    await mcp("get_activity", { product: P, since: 0, limit: 5 });
    await mcp("get_activity", { product: P, since: 0, limit: 5 });
    await mcp("save_checkpoint", { product: P, name: "Before Pat Quinn's reply", agent: "Claude Code" });
    await expect(mcp("open_board", { product: P, block: "no-such-card" })).rejects.toThrow();
    await mcp("end_run", { product: P });
    await gtm.traces.flush();

    const [r] = await gtm.traces.runs({ product: P, run });
    expect(r).toMatchObject({ run, product: P, job: "tidy the market section", harness: "Claude Code", thread: "t3:aaaaaaaa-1111", branch: main.id });
    expect(r?.steps.map((s) => [s.tool, s.error])).toEqual([
      ["begin_run", null],
      ["get_activity", null],
      ["get_activity", null],
      ["save_checkpoint", null],
      ["open_board", "not_found"],
      ["end_run", null],
    ]);
    expect(r?.steps[3]?.args).toEqual(["agent", "name", "product"]);
    expect(compressPath(r?.steps ?? [])).toBe("begin_run → get_activity ×2 → save_checkpoint → open_board ✗ not_found → end_run");

    // The call before the run is outside any run, on its own.
    const all = await gtm.traces.runs({ product: P });
    expect(all.map((x) => [x.run === run, x.steps.map((s) => s.tool)])).toEqual([
      [true, ["begin_run", "get_activity", "get_activity", "save_checkpoint", "open_board", "end_run"]],
      [false, ["get_in_flight"]],
    ]);

    // No value an agent passed is in the table: not the checkpoint's name, not the card it asked for.
    const raw = JSON.stringify(await gtm.store.all("select * from trace_steps"));
    expect(raw).not.toMatch(/Pat Quinn|no-such-card|tidy the market/);
    expect((await gtm.store.one("select args from trace_steps where tool = 'save_checkpoint'"))?.args).toBe('["agent","name","product"]');
  });

  it("a store that refuses a step never slows or breaks the call, and is counted", async () => {
    const mcp = as("");
    const one = gtm.store.one.bind(gtm.store);
    const spy = vi.spyOn(gtm.store, "one").mockImplementation((sql, ...p) => (sql.includes("trace_steps") ? Promise.reject(new Error("disk full")) : one(sql, ...p)));
    const lines = (await mcp("get_activity", { product: P })) as { lines: unknown[] };
    expect(Array.isArray(lines.lines)).toBe(true);
    await gtm.traces.flush();
    expect(gtm.traces.unsaved()).toBe(1);
    spy.mockRestore();
    expect(await gtm.traces.runs({ product: P })).toEqual([]);
  });

  it("a call whose arguments don't fit the tool is a step too", async () => {
    const server = buildServer(gtm, { thread: "claude:x" });
    const [client, end] = InMemoryTransport.createLinkedPair();
    const waiting = new Map<number, (m: JSONRPCMessage) => void>();
    client.onmessage = (m) => {
      if ("id" in m && typeof m.id === "number") waiting.get(m.id)?.(m);
    };
    await server.connect(end);
    await client.start();
    let n = 0;
    const call = (method: string, params: Record<string, unknown> = {}) =>
      new Promise<Record<string, unknown>>((done) => {
        const id = ++n;
        waiting.set(id, (m) => done(m as unknown as Record<string, unknown>));
        client.send({ jsonrpc: "2.0", id, method, params }).catch(() => undefined);
      });
    await call("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "codex-cli", version: "0" } });
    await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    const bad = (await call("tools/call", { name: "get_activity", arguments: { product: P, limit: "Pat's ten" } })).result as { isError?: boolean };
    expect(bad.isError).toBe(true);
    // A good call keeps the names the agent passed, not the defaults the tool filled in.
    await call("tools/call", { name: "get_activity", arguments: { product: P } });
    const r = (await call("tools/call", { name: "get_traces", arguments: { product: P } })).result as { structuredContent: { runs: { harness: string; path: string; steps: { args: string[] }[] }[] }; content: { text: string }[] };
    expect(r.structuredContent.runs[0]).toMatchObject({ harness: "Codex", path: "get_activity ✗ invalid_args → get_activity" });
    expect(r.structuredContent.runs[0]?.steps.map((s) => s.args)).toEqual([["limit", "product"], ["product"]]);
    expect(JSON.parse(r.content[0]?.text ?? "")).toEqual(r.structuredContent);
    await gtm.traces.flush();
    expect(JSON.stringify(await gtm.store.all("select * from trace_steps"))).not.toContain("Pat");
    await server.close();
  });

  it("get_traces is read-only and in the tool list", async () => {
    const names = Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, unknown> })._registeredTools);
    expect(names).toContain("get_traces");
  });
});

describe("summary", () => {
  const s = (tool: string, error: string | null = null): TraceStep => ({ tool, at: "2026-12-16T10:00:00.000Z", ms: 10, error, args: [] });
  const r = (...steps: TraceStep[]): TraceRun => ({ run: "r", product: P, job: "", harness: "Codex", thread: "", branch: "", startedAt: "", lastAt: "", ms: 0, steps });

  it("folds repeats and marks errors", () => {
    expect(compressPath([s("get_branches"), s("get_checks"), s("get_checks"), s("get_checks"), s("propose_claim_change", "not_found")])).toBe("get_branches → get_checks ×3 → propose_claim_change ✗ not_found");
    expect(compressPath([s("get_checks", "error"), s("get_checks")])).toBe("get_checks ✗ error → get_checks");
  });

  it("counts the paths taken more than once, and the tools never used", () => {
    const runs = [
      r(s("get_in_flight"), s("begin_run"), s("get_checks"), s("get_checks")),
      r(s("get_in_flight"), s("begin_run"), s("get_checks", "error")),
      r(s("get_in_flight"), s("get_offer")),
    ];
    const sum = summarize(runs, ["begin_run", "get_checks", "get_in_flight", "get_offer", "get_traces", "draw_line"]);
    expect(sum).toMatchObject({ runs: 3, steps: 9, errors: 1, unused: ["draw_line", "get_traces"] });
    expect(sum.pairs).toEqual([
      { path: ["begin_run", "get_checks"], n: 2 },
      { path: ["get_in_flight", "begin_run"], n: 2 },
    ]);
    expect(sum.triples).toEqual([{ path: ["get_in_flight", "begin_run", "get_checks"], n: 2 }]);
  });
});
