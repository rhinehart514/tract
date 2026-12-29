// wake.ready over a real MCP client connection: what's heard, by whom, and that a stream says new work
// and stops when it's cancelled.

import { cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type JSONRPCMessage, type McpServer } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { setPeopleGroup } from "../src/mcp/scope.ts";
import { buildTwo } from "../src/mcp/two.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

let gtm: Gtm;
let strelva: string;
let step = 0;

const copy = (id: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `tract-events-${id}-`));
  cpSync(EXAMPLE, dir, { recursive: true });
  if (id !== "strelva") {
    writeFileSync(join(dir, "strelva.tract"), readFileSync(join(dir, "strelva.tract"), "utf8").replace("product: strelva", `product: ${id}`));
    renameSync(join(dir, "strelva.tract"), join(dir, `${id}.tract`));
  }
  return dir;
};
beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  strelva = copy("strelva");
  await gtm.truth.register(strelva);
  await gtm.truth.register(copy("other"));
});
afterEach(async () => {
  await gtm.close();
});

type Reply = { result?: Record<string, unknown>; error?: { code: number; message: string } };
type Note = { method: string; params: Record<string, unknown> };
const connect = async (server: McpServer) => {
  const [client, end] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (m: Reply) => void>();
  const notes: Note[] = [];
  client.onmessage = (m: JSONRPCMessage) => {
    if ("id" in m && typeof m.id === "number") waiting.get(m.id)?.(m as Reply);
    else if ("method" in m) notes.push(m as unknown as Note);
  };
  await server.connect(end);
  await client.start();
  let n = 0;
  const rpc = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Reply>((done) => {
      const id = ++n;
      waiting.set(id, done);
      client.send({ jsonrpc: "2.0", id, method, params }).catch(() => undefined);
    });
  const hello = await rpc("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "codex-cli", version: "0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return { rpc, notes, hello, cancel: (id: number) => client.send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: id } }), last: () => n };
};

const wake = async (space: string) => {
  const w = await gtm.flows.wake({ item: ++step, step: 1, space, flow: "f", turn: 1, box: "w", ask: { job: "Write to Dana about the secret" } });
  if (!w) throw new Error("no wake");
  return w;
};
const poll = async (c: Awaited<ReturnType<typeof connect>>, params: Record<string, unknown> = {}) => (await c.rpc("events/poll", { name: "wake.ready", ...params })).result as { events: { eventId: string; data: Record<string, string>; cursor: string }[]; cursor: string; truncated: boolean; hasMore: boolean };
const products = (r: Awaited<ReturnType<typeof poll>>) => r.events.map((e) => e.data.product);

describe.each([
  ["the whole server", (o: { cwd?: string }) => buildServer(gtm, o)],
  ["cofork mcp --two", (o: { cwd?: string }) => buildTwo(gtm, o)],
])("%s", (_, build) => {
  it("says it has events, and which", async () => {
    const c = await connect(build({}));
    expect(c.hello.result?.capabilities).toMatchObject({ tools: {}, extensions: { "io.modelcontextprotocol/events": {} } });
    expect((await c.rpc("events/list")).result).toMatchObject({ events: [{ name: "wake.ready", delivery: ["poll", "push"] }, { name: "work.ready", delivery: ["poll", "push"] }] });
  });

  it("starts from now, then hears each new wake once, with only where it is", async () => {
    const c = await connect(build({ cwd: strelva }));
    await wake("strelva");
    const first = await poll(c);
    expect(first.events).toEqual([]);
    const w = await wake("strelva");
    const r = await poll(c, { cursor: first.cursor });
    expect(r.events).toEqual([{ eventId: `wake-${w.id}`, name: "wake.ready", timestamp: expect.stringMatching(/Z$/) as string, data: { at: `strelva/wake/${w.id}`, product: "strelva" }, cursor: String(w.id) }]);
    expect(JSON.stringify(r)).not.toContain("secret");
    expect((await poll(c, { cursor: r.cursor })).events).toEqual([]);
  });

  it("skips what somebody has, pages, and says when old ones were passed over", async () => {
    await setPeopleGroup(gtm, ["strelva", "other"]);
    const c = await connect(build({ cwd: strelva }));
    const [a, b, d] = [await wake("strelva"), await wake("other"), await wake("strelva")];
    await gtm.flows.take(a.id, { key: "x", by: "X", ms: 60_000 });
    const one = await poll(c, { cursor: "0", maxEvents: 1 });
    expect(one).toMatchObject({ cursor: String(b.id), hasMore: true });
    expect((await poll(c, { cursor: one.cursor })).events.map((e) => e.cursor)).toEqual([String(d.id)]);
    await gtm.flows.letGo(a.id, 0);
    await gtm.flows.take(a.id, { key: "x", by: "X", ms: -1000 });
    expect((await poll(c, { cursor: "0" })).events).toHaveLength(3);
    await new Promise((r) => setTimeout(r, 1100));
    expect(await poll(c, { cursor: "0", maxAgeMs: 0 })).toMatchObject({ events: [], truncated: true, cursor: String(d.id) });
  });

  it("is only about the product the agent works in", async () => {
    const c = await connect(build({ cwd: strelva }));
    await wake("other");
    await wake("strelva");
    expect(products(await poll(c, { cursor: "0" }))).toEqual(["strelva"]);
    expect((await c.rpc("events/poll", { name: "wake.ready", arguments: { product: "other" } })).error?.code).toBe(-32023);
    expect((await c.rpc("events/poll", { name: "wake.done" })).error?.code).toBe(-32023);
    expect((await c.rpc("events/poll", { name: "wake.ready", cursor: "nope" })).error?.code).toBe(-32602);
  });

  it("tells an agent that sees nobody's people nothing", async () => {
    const c = await connect(build({}));
    await wake("strelva");
    expect((await poll(c, { cursor: "0" })).events).toEqual([]);
    expect((await c.rpc("events/poll", { name: "wake.ready", arguments: { product: "strelva" } })).error?.code).toBe(-32023);
  });

  it("streams new work until it's cancelled", async () => {
    const c = await connect(build({ cwd: strelva }));
    c.rpc("events/stream", { name: "wake.ready", arguments: { product: "strelva" }, heartbeatMs: 1000 }).catch(() => undefined);
    const id = c.last();
    const of = (method: string) => c.notes.filter((x) => x.method === `notifications/events/${method}`);
    await vi.waitFor(() => expect(of("active")).toHaveLength(1));
    expect(of("active")[0]?.params).toMatchObject({ cursor: "0", heartbeatMs: 1000, _meta: { "io.modelcontextprotocol/subscriptionId": id } });
    await wake("other");
    const w = await wake("strelva");
    await vi.waitFor(() => expect(of("event")).toHaveLength(1), { timeout: 5000 });
    expect(of("event")[0]?.params).toMatchObject({ eventId: `wake-${w.id}`, data: { product: "strelva" }, _meta: { "io.modelcontextprotocol/subscriptionId": id } });
    await vi.waitFor(() => expect(of("heartbeat").at(-1)?.params).toMatchObject({ cursor: String(w.id) }), { timeout: 5000 });
    await c.cancel(id);
    await new Promise((r) => setTimeout(r, 100));
    const heard = c.notes.length;
    await wake("strelva");
    await new Promise((r) => setTimeout(r, 1300));
    expect(c.notes.length).toBe(heard);
  });
});

describe("work.ready", () => {
  it("says what was asked and has no agent, never a turn Cofork is on or what waits its turn", async () => {
    const c = await connect(buildTwo(gtm, { cwd: strelva }));
    const heard = async (cursor?: string) => (await c.rpc("events/poll", { name: "work.ready", ...(cursor ? { cursor } : {}) })).result as { events: { eventId: string; data: Record<string, string> }[]; cursor: string };
    const first = await heard("0");
    expect(first.events).toEqual([]);
    const open = await gtm.requests.file("strelva", [], "Do the thing for Dana");
    const queued = await gtm.requests.file("strelva", [], "Another");
    await gtm.requests.queue(queued.id, strelva);
    await gtm.requests.file("strelva", [], "Change the product: a button");
    await gtm.requests.file("other", [], "Not theirs");
    const r = await heard("0");
    expect(r.events.map((e) => e.data)).toEqual([{ at: `strelva/work/${open.id}`, product: "strelva" }]);
    expect(JSON.stringify(r)).not.toContain("Dana");
    expect((await heard(r.cursor)).events).toEqual([]);
    // Handed to whoever connects, it's said again.
    await gtm.requests.give(open.id, "anyone");
    expect((await heard(r.cursor)).events).toHaveLength(1);
  });
});
