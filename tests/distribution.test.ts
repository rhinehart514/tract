import { createGtm } from "../src/app.ts";
import { memoryStore } from "../src/shared/store.ts";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION, McpServer, type JSONRPCMessage } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { CHANNEL_DEFS, copyOut, textLength } from "../src/core/channels.ts";
import { checkCopy } from "../src/core/checks.ts";
import { channelRecord, channelRecords, graphemes, INDEX, placesNamed, resolveChannels, xLength } from "../src/core/distribution.ts";
import { CHANNELS } from "../src/core/types.ts";
import { ChannelRecordSchema, registerChannelTools } from "../src/mcp/channels.ts";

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
    expect(resolveChannels("facebook group")[0]?.id).toBe("post");
    expect(resolveChannels("sms text message")[0]?.id).toBe("post");
  });

  it("sends a Show HN to Hacker News with its headline, not to X", () => {
    const meant = placesNamed("post", ["show-hn-2", "Show HN: Canalside – deploy a static site to your own box", ""]);
    expect(meant).toEqual(["Hacker News"]);
    const t = { ...blank, title: "Show HN: Canalside – deploy a static site to your own box", body: "I built it. Try it at https://canalside.dev/?ref=show-hn-2." };
    const d = CHANNEL_DEFS.post.deliveries(t, null, meant);
    expect(d.map((x) => x.label)).toEqual(["Open Hacker News"]);
    const u = new URL(d[0]?.url ?? "");
    expect(u.origin + u.pathname).toBe("https://news.ycombinator.com/submitlink");
    expect(u.searchParams.get("t")).toBe(t.title);
    expect(u.searchParams.get("u")).toBe("https://canalside.dev/?ref=show-hn-2");
    expect(d[0]?.paste).toBe(true);
    // Its title has to fit HN's 80, and X's 280 isn't its business.
    const long = checkCopy({ ...t, body: "I built it. Try it.", title: `Show HN: ${"a".repeat(80)}` }, { channel: "post", audience: "default", claims: [], rules: [], evidence: [], firstTouch: false, meant });
    expect(long.blocking.map((c) => c.id)).toEqual(["hn_title_len"]);
    expect(long.checks.some((c) => c.id === "post_len")).toBe(false);
    // "HN" names where it goes; it isn't a name you'd have to vouch for.
    const named = checkCopy({ ...blank, body: "Posting this on HN and Bluesky today." }, { channel: "post", audience: "default", claims: [], rules: [], evidence: [], firstTouch: false });
    expect(named.checks.find((c) => c.id === "names_known")?.ok).toBe(true);
  });

  it("knows a Facebook group post and a text", () => {
    const fb = placesNamed("post", ["fb-post-first-storm", "Snow day alerts", "WNY parents Facebook groups"]);
    expect(fb).toEqual(["Facebook group"]);
    expect(CHANNEL_DEFS.post.deliveries({ ...blank, body: "Snow day? Know at 5am." }, null, fb).map((d) => d.label)).toEqual(["Open your Facebook groups"]);
    const sms = placesNamed("post", ["pta-text", "Text message to the PTA list", ""]);
    expect(sms).toEqual(["Text message"]);
    expect(CHANNEL_DEFS.post.deliveries({ ...blank, body: "Hi" }, null, sms)).toEqual([]);
    // 160 plain characters fit one text; one emoji makes it 70; over is a cost, never a block.
    const ctx = { channel: "post" as const, audience: "default", claims: [], rules: [], evidence: [], firstTouch: false, meant: sms };
    expect(checkCopy({ ...blank, body: "a".repeat(160) }, ctx).checks.find((c) => c.id === "sms_len")?.ok).toBe(true);
    const two = checkCopy({ ...blank, body: "a".repeat(200) }, ctx);
    expect(two.checks.find((c) => c.id === "sms_len")).toMatchObject({ ok: false, hard: false, value: "200/160 chars · 2 texts" });
    expect(two.blocking).toEqual([]);
    expect(checkCopy({ ...blank, body: `${"a".repeat(70)}👍` }, ctx).checks.find((c) => c.id === "sms_unicode_len")?.ok).toBe(false);
    expect(textLength("a{b}")).toMatchObject({ n: 6, gsm: true, parts: 1 });
    // A post named for nowhere in particular still opens X and Bluesky.
    expect(placesNamed("post", ["launch", "Texting is broken", ""])).toEqual([]);
  });

  it("copies every link with its ref, approved or not", () => {
    expect(copyOut({ title: "Show HN: Canalside", body: "See https://canalside.dev and https://github.com/buffalo/canalside." }, "show-hn-2")).toBe(
      "Show HN: Canalside\n\nSee https://canalside.dev/?ref=show-hn-2 and https://github.com/buffalo/canalside?ref=show-hn-2.",
    );
  });
});

// A real MCP round trip: tools/list carries the output schema, tools/call the structured content.
const connect = async () => {
  const server = new McpServer({ name: "t", version: "0" }, { capabilities: { tools: {} } });
  registerChannelTools(server, await createGtm(await memoryStore(), () => Promise.resolve([])));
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
