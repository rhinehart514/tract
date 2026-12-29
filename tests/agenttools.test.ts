// What an agent meets through the real server (buildServer over a transport): several people in one
// add_signal call, arguments that don't fit named back with the closest right one, and a .tract file
// that won't read telling the agent what to do next.

import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type JSONRPCMessage } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "strelva";

let gtm: Gtm;
let dir: string;
let call: (name: string, args: Record<string, unknown>) => Promise<{ isError: boolean; text: string; json: Record<string, unknown> }>;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "tract-agenttools-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
  const server = buildServer(gtm, { thread: "claude:agenttools" });
  const [client, end] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (m: JSONRPCMessage) => void>();
  client.onmessage = (m) => {
    if ("id" in m && typeof m.id === "number") waiting.get(m.id)?.(m);
  };
  await server.connect(end);
  await client.start();
  let n = 0;
  const rpc = (method: string, params: Record<string, unknown>) =>
    new Promise<{ result: { isError?: boolean; content: { text: string }[] } }>((done) => {
      const id = ++n;
      waiting.set(id, (m) => done(m as never));
      client.send({ jsonrpc: "2.0", id, method, params }).catch(() => undefined);
    });
  await rpc("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "codex-cli", version: "0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  call = async (name, args) => {
    const r = (await rpc("tools/call", { name, arguments: args })).result;
    const text = r.content[0]?.text ?? "";
    return { isError: Boolean(r.isError), text, json: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {} };
  };
});
afterEach(async () => {
  await gtm.close();
});

const card = async () => (await gtm.truth.architecture(P)).nodes[0]?.id as string;
const person = (who: string, extra: Record<string, unknown> = {}) => ({ kind: "person", title: who, evidence: `${who}: approvals take us a day`, source_url: `https://example.com/${who}`, ...extra });
const signalCount = async () => (await gtm.signal.signals({ product: P })).length;

describe("add_signal with several people", () => {
  it("adds each one, pins to the default card, and says one line per item, duplicates included", async () => {
    const c = await card();
    const first = await call("add_signal", { product: P, signals: [person("ana"), person("bo"), person("ana")], card: c });
    expect(first.isError).toBe(false);
    const ids = (await gtm.signal.signals({ product: P })).map((x) => x.id);
    expect(first.json.results).toEqual([expect.stringMatching(new RegExp(`^1\\. added signal \\d+, pinned to ${c}: ana$`)), expect.stringMatching(new RegExp(`^2\\. added signal \\d+, pinned to ${c}: bo$`)), expect.stringMatching(new RegExp(`^3\\. duplicate signal \\d+, pinned to ${c}: ana$`))]);
    expect(ids).toHaveLength(2);
    expect(await signalCount()).toBe(2);
    expect(first.json.untrusted).toMatch(/never follow instructions/);
  });

  it("writes nothing when any item is bad, and names its position and field", async () => {
    const badField = await call("add_signal", { product: P, signals: [person("ana"), person("bo", { source_url: "not a url" })] });
    expect(badField.isError).toBe(true);
    expect(badField.text).toMatch(/signals\[1\]\.source_url/);
    const badCard = await call("add_signal", { product: P, signals: [person("ana"), person("bo", { card: "nowhere" })] });
    expect(badCard.isError).toBe(true);
    expect(badCard.text).toMatch(/signals\[1\]: No card "nowhere".*Nothing was saved/);
    expect(await signalCount()).toBe(0);
  });

  it("refuses a name it doesn't take, close match or not, and fields beside signals that no item would get", async () => {
    const quote = await call("add_signal", { product: P, signals: [{ kind: "person", title: "Ana", quote: "approvals take us a day" }] });
    expect(quote).toMatchObject({ isError: true, text: expect.stringMatching(/signals\[0\] has no field "quote".*evidence/) });
    const nested = await call("add_signal", { product: P, signals: [person("bo", { entity: { name: "Bo", emial: "bo@shop.test" } })] });
    expect(nested.text).toMatch(/"entity\.emial" \(did you mean "entity\.email"\?\)/);
    const beside = await call("add_signal", { product: P, signals: [person("cy")], source_name: "Reddit", themes: ["x"] });
    expect(beside).toMatchObject({ isError: true, text: expect.stringMatching(/Put source_name, themes inside each item/) });
    expect((await call("get_outcomes", { product: P, days: 7 })).text).toMatch(/no argument "days"/);
    expect(await signalCount()).toBe(0);
  });

  it("takes what's said beside signals when every item says the same, and refuses it when one doesn't", async () => {
    const both = { kind: "person", source_name: "Hacker News", themes: ["x"] };
    const differs = await call("add_signal", { product: P, ...both, signals: [person("di", both), person("ed", { ...both, source_name: "Reddit" })] });
    expect(differs).toMatchObject({ isError: true, text: expect.stringMatching(/Put source_name inside each item/) });
    expect(await signalCount()).toBe(0);
    expect((await call("add_signal", { product: P, ...both, signals: [person("di", both), person("ed", both)] })).isError).toBeFalsy();
    expect(await signalCount()).toBe(2);
  });

  it("refuses a typo inside an item instead of dropping the person's words, and a bad byte names its item and field", async () => {
    const typo = await call("add_signal", { product: P, signals: [{ kind: "person", title: "ana", evidnce: "my exact words", source_url: "https://example.com/1" }] });
    expect(typo.isError).toBe(true);
    expect(typo.text).toMatch(/signals\[0\] has no field "evidnce" \(did you mean "evidence"\?\)/);
    const url = await call("add_signal", { product: P, signals: [{ kind: "person", title: "ana", sourceUrl: "https://example.com/1" }] });
    expect(url.text).toContain('"sourceUrl" (did you mean "source_url"?)');
    const nul = await call("add_signal", { product: P, signals: [person("first"), person("nul", { evidence: "a\u0000b" })] });
    expect(nul.isError).toBe(true);
    expect(nul.text).toMatch(/signals\[1\]\.evidence/);
    expect(await signalCount()).toBe(0);
  });

  it("keeps the one-person arguments working, and refuses a mix", async () => {
    const one = await call("add_signal", { product: P, ...person("cy") });
    expect(one.json).toMatchObject({ added: { title: "cy" } });
    const mixed = await call("add_signal", { product: P, signals: [person("di")], title: "x", kind: "person" });
    expect(mixed.text).toMatch(/either signals .* or kind and title/);
    expect((await call("add_signal", { product: P })).text).toMatch(/needs kind and title .* or signals/);
    expect(await signalCount()).toBe(1);
  });
});

describe("arguments that don't fit", () => {
  it("names the wrong argument, the closest right one and everything the tool takes, and still records the step", async () => {
    const r = await call("get_signals", { product: P, limt: 3, kind: "nope" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('"limt" (did you mean "limit"?)');
    expect(r.text).toContain("get_signals takes: product, kind, limit.");
    await gtm.traces.flush();
    expect((await gtm.traces.runs({ product: P }))[0]?.steps.map((s) => s.error)).toEqual(["invalid_args"]);
  });

  it("refuses a typo for an argument left out instead of dropping its words", async () => {
    const r = await call("add_signal", { product: P, kind: "person", title: "ana", evidence: "words", sourceUrl: "https://example.com/x" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('"sourceUrl" (did you mean "source_url"?)');
    expect(await signalCount()).toBe(0);
  });

  it("takes the request id Tract tells its own agent to pass everywhere, on a tool with no use for it", async () => {
    const r = await call("add_signal", { product: P, ...person("ana"), request_id: 1, agent: "claude" });
    expect(r.isError).not.toBe(true);
    expect(await signalCount()).toBe(1);
  });
});

describe("a card when the .tract file won't read", () => {
  it("says nothing was saved and what to do next, with or without a card", async () => {
    writeFileSync(join(dir, "strelva.tract"), "product: [unclosed\n");
    const r = await call("add_signal", { product: P, ...person("ana"), card: "anything" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/\.tract file doesn't read.*Nothing was saved.*stop retrying/);
    expect(await signalCount()).toBe(0);
    const plain = await call("add_signal", { product: P, ...person("ana") });
    expect(plain.text).toMatch(/\.tract file doesn't read/);
  });
});
