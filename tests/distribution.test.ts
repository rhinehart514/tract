import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type JSONRPCMessage } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { CHANNEL_DEFS } from "../src/core/channels.ts";
import { checkCopy } from "../src/core/checks.ts";
import { channelRecord, channelRecords, graphemes, INDEX, resolveChannels, xLength } from "../src/core/distribution.ts";
import { CHANNELS } from "../src/core/types.ts";
import { createGtm } from "../src/app.ts";
import { ChannelRecordSchema } from "../src/mcp/channels.ts";
import { buildServer } from "../src/mcp/server.ts";
import { openDb } from "../src/shared/db.ts";

const blank = { to: "", subject: "", title: "", body: "" };
const check = (channel: (typeof CHANNELS)[number], t: Partial<typeof blank>) =>
  checkCopy({ ...blank, ...t }, { channel, audience: "default", claims: [], rules: [], evidence: [], firstTouch: false });

describe("the distribution index", () => {
  it("has a record for every channel, each fact with a source and a date", () => {
    expect(Object.keys(INDEX).sort()).toEqual([...CHANNELS].sort());
    for (const r of channelRecords()) {
      expect(ChannelRecordSchema.parse(r)).toEqual(r);
      for (const f of [...r.limits, ...r.rules, ...r.bindings]) {
        expect(f.source).toMatch(/^https:\/\//);
        expect(f.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      // Only a logged conversation has nothing to fit.
      if (r.id !== "note") expect(r.limits.length).toBeGreaterThan(0);
    }
  });

  it("every check a channel runs reads its number from the index", () => {
    for (const id of CHANNELS) {
      const ran = CHANNEL_DEFS[id].limits({ ...blank, title: "x", body: "x" }).map((c) => c.id);
      for (const c of ran) expect(INDEX[id].limits.some((l) => l.id === c)).toBe(true);
    }
  });

  it("knows Bluesky takes 300 characters and X 280", () => {
    expect(INDEX.post.limits.find((l) => l.where === "Bluesky")?.max).toBe(300);
    expect(INDEX.post.limits.find((l) => l.where === "X")?.max).toBe(280);
    const p290 = "a".repeat(290);
    const links = CHANNEL_DEFS.post.deliveries({ ...blank, body: p290 }, null).map((d) => d.label);
    expect(links).toEqual(["Open Bluesky"]);
    expect(CHANNEL_DEFS.post.deliveries({ ...blank, body: "short" }, null).map((d) => d.label)).toEqual(["Open X", "Open Bluesky"]);
    expect(CHANNEL_DEFS.post.deliveries({ ...blank, body: "a".repeat(301) }, null)).toEqual([]);
  });

  it("counts the way each place counts", () => {
    expect(xLength(`See https://example.com/${"a".repeat(80)} now`)).toBe(4 + 23 + 4);
    expect(xLength("日本")).toBe(4);
    expect(graphemes("👍🏽 ok")).toBe(4);
  });

  it("enforces the limits it lists", () => {
    expect(check("email", { subject: "x".repeat(36), body: "hi" }).blocking.map((c) => c.id)).toContain("subject_len");
    expect(check("email", { subject: "x".repeat(35), body: "hi" }).blocking.map((c) => c.id)).not.toContain("subject_len");
    expect(check("email", { subject: "Hi", body: "word ".repeat(151) }).blocking.map((c) => c.id)).toContain("body_len");
    expect(check("page", { title: "t".repeat(71), body: "b" }).blocking.map((c) => c.id)).toContain("title_len");
    expect(check("listing", { body: "l".repeat(501) }).blocking.map((c) => c.id)).toContain("listing_len");
    const hero = check("hero", { title: "One two three", body: "Line\n- a\n- b\n- c\n- d" });
    expect(hero.blocking.map((c) => c.id)).toContain("props");
    const post = check("post", { body: "p".repeat(281) });
    expect(post.checks.find((c) => c.id === "post_len")).toMatchObject({ ok: false, hard: false, value: "281/280 chars" });
  });

  it("resolves a channel from what people call it", () => {
    expect(resolveChannels("bluesky")[0]?.id).toBe("post");
    expect(resolveChannels("Product Hunt")[0]?.id).toBe("listing");
    expect(resolveChannels("cold email")[0]?.id).toBe("email");
    expect(resolveChannels("homepage headline")[0]?.id).toBe("hero");
    expect(resolveChannels("")).toHaveLength(CHANNELS.length);
    expect(resolveChannels("zebra")).toEqual([]);
    expect(channelRecord("post")?.label).toBe("Post");
    expect(channelRecord("nope")).toBeNull();
  });
});

// A real MCP round trip: tools/list carries the output schema, tools/call the structured content.
const connect = async () => {
  const server = buildServer(createGtm(openDb(":memory:"), () => Promise.resolve([])));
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
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  await call("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return call;
};

describe("channel tools over MCP", () => {
  it("lists get_channels and get_channel with typed output", async () => {
    const call = await connect();
    const list = (await call("tools/list")).result as { tools: { name: string; outputSchema?: { type: string; properties: Record<string, unknown> }; annotations?: { readOnlyHint?: boolean } }[] };
    for (const name of ["get_channels", "get_channel"]) {
      const t = list.tools.find((x) => x.name === name);
      expect(t?.outputSchema?.type).toBe("object");
      expect(t?.annotations?.readOnlyHint).toBe(true);
    }
    expect(Object.keys(list.tools.find((x) => x.name === "get_channels")?.outputSchema?.properties ?? {})).toEqual(["version", "channels"]);
  });

  it("returns structured content that matches the text", async () => {
    const call = await connect();
    const r = (await call("tools/call", { name: "get_channels", arguments: { query: "bluesky" } })).result as { structuredContent: { channels: { id: string }[] }; content: { text: string }[]; isError?: boolean };
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.channels[0]?.id).toBe("post");
    expect(JSON.parse(r.content[0]?.text ?? "")).toEqual(r.structuredContent);
    const one = (await call("tools/call", { name: "get_channel", arguments: { id: "email" } })).result as { structuredContent: { channel: { id: string; limits: unknown[] } } };
    expect(one.structuredContent.channel.id).toBe("email");
    expect(one.structuredContent.channel.limits.length).toBe(2);
    const none = (await call("tools/call", { name: "get_channel", arguments: { id: "zebra" } })).result as { isError?: boolean };
    expect(none.isError).toBe(true);
  });
});
