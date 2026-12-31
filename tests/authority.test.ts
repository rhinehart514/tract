// Standing authority (docs/adr/0052): routine outside actions through a connected tool, inside limits
// a person said yes to once. The tool is a stand-in MCP server on this machine; nothing leaves it.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { covers, inHours, narrowest, reachOf, recipientsIn, sameAgent, type Action, type Authority } from "../src/core/authority.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "tract-authority-"));
const LATER = addDays(localDay(), 30);
const sent: Record<string, unknown>[] = [];
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;
let server: Server;
const stopped: number[] = [];
const runner = { name: "Claude", run: async () => undefined, stop: (n: number) => void stopped.push(n) } as unknown as AgentRunner;
const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
const codex = agent("Codex");

const say = async (from: Speaker, s: Record<string, unknown>, e = env): Promise<Receipt> => {
  const [r] = await e.say([{ id: newId(), space: "one", ...s }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const want = (act: string, input: Record<string, unknown> = {}, space = "one", from = codex, e = env) => say(from, { is: "want", act, input, space }, e);
const yes = async (r: Receipt): Promise<Receipt> => {
  if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
  const a = { to: r.at, yes: true, digest: r.digest };
  return say(person, { is: "answer", ...a, signed: await signAnswer(key, a), space: r.at.split("/")[0] ?? "" });
};
const give = async (input: Record<string, unknown>, space = "one"): Promise<number> => {
  const r = await want("authorize", { until: LATER, ...input }, space);
  expect(await yes(r)).toMatchObject({ was: "done" });
  return Number((r as { at: string }).at.split("/").at(-1));
};
const revoke = async (n: number, space = "one") => expect(await want("revoke", { authority: n }, space, person)).toMatchObject({ was: "done" });
const message = (to: string, text: string, more: Record<string, unknown> = {}) => ({ capability: "mail", tool: "send_message", input: { to, text, ...more } });
const send = (to: string, text: string, space = "one", more: Record<string, unknown> = {}, e = env) => want("do-with", message(to, text, more), space, codex, e);
const receipts = async (space = "one", from = codex): Promise<Thing[]> => (await env.look({ at: space, kind: "receipt", limit: 200 }, from)).groups[0]?.things ?? [];

beforeAll(async () => {
  server = createServer((req, res) => {
    void (async () => {
      let body = "";
      for await (const c of req) body += String(c);
      if (req.method !== "POST") return res.writeHead(405).end();
      const m = JSON.parse(body) as { id?: number; method: string; params?: { protocolVersion?: string; arguments?: Record<string, unknown> } };
      if (m.id === undefined) return res.writeHead(202).end();
      const reply = (result: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
      if (m.method === "initialize") return reply({ protocolVersion: m.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "mail", version: "1" } });
      if (m.method === "tools/list") return reply({ tools: [{ name: "send_message", inputSchema: { type: "object" } }, { name: "buy", inputSchema: { type: "object" } }, { name: "ping", inputSchema: { type: "object" } }] });
      const args = m.params?.arguments ?? {};
      sent.push(args);
      // It did it, and the answer never arrives.
      if (String(args.to).startsWith("lost")) return res.destroy();
      return reply({ content: [{ type: "text", text: "sent" }] });
    })().catch(() => res.destroy());
  });
  await new Promise<void>((r) => server.listen(4701, "127.0.0.1", r));
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), { reach: { home: join(root, "home") } });
  for (const p of ["one", "two"]) {
    cpSync(FIXTURE, join(root, p), { recursive: true });
    const f = join(root, p, "strelva.tract");
    // One fact nobody has proven.
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${p}`).replace("facts:\n", "facts:\n  - id: unproven\n    says: Setup takes five minutes\n"));
    await gtm.truth.register(join(root, p));
  }
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
  const connect = await want(
    "connect",
    { kind: "mcp", id: "mail", name: "Mail", url: "http://127.0.0.1:4701/mcp", maps: { send_message: { channel: "email", to: ["to"], says: ["text"], cost: { each: 1 }, undo: "Write to them again and say so." } } },
    "~",
  );
  expect(connect).toMatchObject({ was: "waiting", plan: { shows: expect.stringMatching(/reaches people on email. Who: its to/) } });
  expect(await yes(connect)).toMatchObject({ was: "done" });
});
afterAll(async () => {
  await gtm.close();
  server.close();
  rmSync(root, { recursive: true, force: true });
});

describe("standing authority", () => {
  it("is asked for by an agent, given by a person, and then routine sends don't wait", async () => {
    expect((await send("ann@shop.example", "Hello Ann")).was).toBe("waiting");
    const asked = await want("authorize", { use: [{ capability: "mail", tool: "send_message" }], times: 2, spend: 100, rules: ["Never mention a competitor"], until: LATER });
    expect(asked).toMatchObject({ was: "waiting", plan: { shows: expect.stringMatching(/Checked by Cofork:\n- In any 24 hours: 2 at most[\s\S]*not checked by anything:\n- Never mention/) } });
    expect(await say(codex, { is: "answer", to: (asked as { at: string }).at, yes: true, digest: "x", signed: "x" })).toMatchObject({ was: "refused", code: "not_allowed" });
    const before = sent.length;
    await yes(asked);
    const n = Number((asked as { at: string }).at.split("/").at(-1));
    expect((await send("bo@shop.example", "Hello Bo")).was).toBe("done");
    expect((await send("cy@shop.example", "Hello Cy")).was).toBe("done");
    expect(await send("di@shop.example", "Hello Di")).toMatchObject({ was: "waiting", says: expect.stringMatching(/had its 2/) });
    expect(sent.length).toBe(before + 2);
    const mine = (await receipts()).filter((r) => r.data?.authority === n);
    expect(mine.map((r) => [r.name, r.state?.id, r.values?.[0]?.value])).toEqual([["send_message of mail to cy@shop.example", "done", 1], ["send_message of mail to bo@shop.example", "done", 1]]);
    expect(mine[0]?.more?.join(" ")).toMatch(/Under authority [\s\S]*To undo: Write to them again/);
    // Someone who may not see people sees how many, not who.
    expect(JSON.stringify(await receipts("one", { ...codex, people: [] }))).not.toContain("@shop.example");
    const a = (await env.look({ at: `one/authority/${n}` }, codex)).thing;
    expect(Object.fromEntries((a?.values ?? []).map((v) => [v.id, v.value]))).toMatchObject({ used: 2, left: 0, spent: 2, "dollars-left": 98, receipts: 2 });
    await revoke(n);
    expect((await send("ed@shop.example", "Hello Ed")).was).toBe("waiting");
  });

  it("never sends the same words twice, more than once a person in the days set, or past a field nobody described", async () => {
    const n = await give({ in: ["one", "two"], use: [{ capability: "mail", tool: "send_message" }], apart: 7 }, "~");
    expect((await send("fay@shop.example", "Hello Fay")).was).toBe("done");
    // Across businesses.
    expect(await send("Fay <FAY@shop.example>", "Other words", "two")).toMatchObject({ was: "waiting", says: expect.stringMatching(/last 7 days/) });
    expect(await send("gus@shop.example", "Hello Gus", "one", { bcc: "fay@shop.example" })).toMatchObject({ was: "waiting", says: expect.stringMatching(/bcc/) });
    await revoke(n);
    const m = await give({ use: [{ capability: "mail" }] });
    expect(await send("fay@shop.example", "Hello   fay")).toMatchObject({ was: "waiting", says: expect.stringMatching(/already went/) });
    expect(await send("hal@shop.example", "Now {no-such-fact}")).toMatchObject({ was: "waiting", says: expect.stringMatching(/no-such-fact/) });
    expect(await send("ivy@shop.example", "We say {unproven}")).toMatchObject({ was: "waiting", says: expect.stringMatching(/nothing proves/) });
    // A tool that doesn't say who it reaches can't promise "one message a person", and says so.
    expect(await want("authorize", { use: [{ capability: "mail", tool: "ping" }], apart: 3, until: LATER })).toMatchObject({ was: "refused", says: expect.stringMatching(/can’t be promised|can't be promised/) });
    await revoke(m);
  });

  it("lets a never win over everything, and nobody who asked to be left alone is written to", async () => {
    const wide = await give({ use: [{ capability: "mail" }] });
    const waiting = await want("do-with", { capability: "mail", tool: "buy", input: {} }, "two");
    const no = await give({ never: true, use: [{ capability: "mail", tool: "buy" }] });
    expect(await want("do-with", { capability: "mail", tool: "buy", input: {} })).toMatchObject({ was: "refused", says: expect.stringMatching(/said never/) });
    expect(await want("revoke", { authority: no })).toMatchObject({ was: "refused", code: "not_allowed" });
    expect((await want("leave-alone", { who: "jo@shop.example" }, "two")).was).toBe("done");
    expect(await send("Jo <jo@shop.example>", "Hello Jo")).toMatchObject({ was: "refused", says: expect.stringMatching(/left alone/) });
    expect((await want("contact-again", { who: "jo@shop.example" })).was).toBe("waiting");
    // Asked before someone said stop, answered after: still nothing goes.
    const late = await want("do-with", message("kim@shop.example", "Hello Kim"), "two");
    await want("leave-alone", { who: "kim@shop.example" });
    const before = sent.length;
    expect(await yes(late)).toMatchObject({ was: "refused", says: expect.stringMatching(/left alone/) });
    expect(sent.length).toBe(before);
    expect(waiting.was).toBe("waiting");
    await revoke(no);
    await revoke(wide);
  });

  it("holds the narrower one's limits over the wider one's", async () => {
    const wide = await give({ use: [{ capability: "mail" }] }, "~");
    const narrow = await give({ use: [{ capability: "mail", tool: "send_message" }], times: 1 });
    expect((await send("lee@shop.example", "Hello Lee")).was).toBe("done");
    expect(await send("max@shop.example", "Hello Max")).toMatchObject({ was: "waiting", says: expect.stringMatching(/had its 1/) });
    // The other business has only the wide one.
    expect((await send("max@shop.example", "Hello Max from two", "two")).was).toBe("done");
    await revoke(narrow);
    await revoke(wide, "~");
  });

  it("never lets two asks at once have the last dollar", async () => {
    const n = await give({ use: [{ capability: "mail", tool: "send_message" }], spend: 3 });
    const other = createEnv(gtm, { runner: () => runner });
    const before = sent.length;
    const got = await Promise.all(Array.from({ length: 8 }, (_, i) => send(`race${i}@shop.example`, `Race ${i}`, "one", {}, i % 2 ? other : env)));
    expect(got.filter((r) => r.was === "done")).toHaveLength(3);
    expect(got.filter((r) => r.was === "waiting")).toHaveLength(5);
    expect(sent.length).toBe(before + 3);
    await revoke(n);
    // The same words to the same person, raced: once.
    const m = await give({ use: [{ capability: "mail" }] });
    const twice = await Promise.all([send("once@shop.example", "Only once"), send("once@shop.example", "Only once", "one", {}, other)]);
    expect(twice.map((r) => r.was).sort()).toEqual(["done", "waiting"]);
    await revoke(m);
  });

  it("records a lost answer as not known, and doesn't repeat it", async () => {
    const n = await give({ use: [{ capability: "mail" }], spend: 10 });
    const before = sent.length;
    const id = newId();
    const statement = { id, is: "want", act: "do-with", input: message("lost@shop.example", "Are you there") };
    expect(await say(codex, statement)).toMatchObject({ was: "refused", code: "failed", says: expect.stringMatching(/not known whether it happened/) });
    // The same statement sent again is already here, and calls nothing.
    expect(await say(codex, statement)).toMatchObject({ was: "had" });
    expect(await send("lost@shop.example", "Are you there")).toMatchObject({ was: "waiting", says: expect.stringMatching(/answer was lost/) });
    expect(sent.length).toBe(before + 1);
    expect((await receipts()).find((r) => r.name.includes("lost@"))).toMatchObject({ state: { id: "unknown" } });
    const a = (await env.look({ at: `one/authority/${n}` }, codex)).thing;
    expect(a?.values?.find((v) => v.id === "spent")?.value).toBe(1);
    await revoke(n);
  });

  it("stops queued work the moment it's revoked, and an agent can't widen or renew it", async () => {
    const n = await give({ do: ["work"], agents: ["Codex"], times: 5 });
    expect((await want("work", { ask: "Find ten shops" })).was).toBe("done");
    expect((await want("work", { ask: "Find ten shops" }, "one", agent("Cursor"))).was).toBe("waiting");
    expect(await want("authorize", { do: ["work"], until: LATER }, "one")).toMatchObject({ was: "waiting" });
    expect(await want("revoke", { authority: n })).toMatchObject({ was: "done", says: expect.stringMatching(/1 thing was called off/) });
    expect((await want("work", { ask: "Again" })).was).toBe("waiting");
    for (const act of ["result", "predict", "authorize", "allow"]) expect(await want("authorize", { do: [act], until: LATER })).toMatchObject({ was: "refused", code: "not_allowed" });
  });

  it("reads hours, recipients and narrowness the same way every time", () => {
    const at = (h: number) => new Date(2027, 0, 1, h, 0);
    expect([8, 9, 16, 17].map((h) => inHours({ from: "09:00", to: "17:00" }, at(h)))).toEqual([false, true, true, false]);
    expect([23, 3, 12].map((h) => inHours({ from: "22:00", to: "06:00" }, at(h)))).toEqual([true, true, false]);
    const r = reachOf({ channel: "sms", to: ["body.to"], says: ["body.text"] }, { body: { to: ["+1 (716) 555-0100", "A <a@b.co>, c@d.co"], text: "Hi" } });
    expect(r.to).toEqual(["+17165550100", "a@b.co", "c@d.co"]);
    const a = (order: number, more: Partial<Authority>) => ({ form: "authority", order, where: ["one"], tools: [], channels: [], only: {}, agents: null, acts: [], ...more }) as Authority;
    expect(narrowest([a(2, { where: null, tools: [{ capability: "mail" }] }), a(1, { tools: [{ capability: "mail", tool: "send_message" }] })])?.order).toBe(1);
  });
});

// Ways an earlier build could be beaten. Its own world, so what one forbids doesn't leak into another.
describe("standing authority can't be got around", () => {
  const PORT = 4702;
  let w: Gtm;
  let e: Env;
  let me: Speaker;
  let k: CryptoKey;
  let s2: Server;
  const got: Record<string, unknown>[] = [];
  const dir = mkdtempSync(join(tmpdir(), "tract-authority-hard-"));
  const does = (act: string, input: Record<string, unknown> = {}, space = "one", from = codex) => say(from, { is: "want", act, input, space }, e);
  const ok = async (r: Receipt) => {
    if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
    const a = { to: r.at, yes: true, digest: r.digest };
    return say(me, { is: "answer", ...a, signed: await signAnswer(k, a), space: r.at.split("/")[0] ?? "" }, e);
  };
  const grant = async (input: Record<string, unknown>, space = "one") => {
    const r = await does("authorize", { until: LATER, ...input }, space);
    expect(await ok(r)).toMatchObject({ was: "done" });
    return Number((r as { at: string }).at.split("/").at(-1));
  };
  const call = (tool: string, input: Record<string, unknown>, space = "one") => does("do-with", { capability: "mail", tool, input }, space);
  const mail = (to: unknown, text: string, space = "one") => call("send_message", { to, text }, space);
  const hook = async (act: string, input: Record<string, unknown>, space = "~") => ok(await does(act, input, space));
  const MAPS = { send_message: { channel: "Email", to: ["to"], says: ["text"], cost: { each: 1 } }, buy: { channel: "ads", other: ["item"], cost: { in: "amount" } } };
  const CONNECT = { kind: "mcp", id: "mail", name: "Mail", url: `http://127.0.0.1:${PORT}/mcp`, maps: MAPS };

  beforeAll(async () => {
    s2 = createServer((req, res) => {
      void (async () => {
        let body = "";
        for await (const c of req) body += String(c);
        if (req.method !== "POST") return res.writeHead(405).end();
        const m = JSON.parse(body) as { id?: number; method: string; params?: { protocolVersion?: string; arguments?: Record<string, unknown> } };
        if (m.id === undefined) return res.writeHead(202).end();
        const reply = (result: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
        if (m.method === "initialize") return reply({ protocolVersion: m.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "mail", version: "1" } });
        if (m.method === "tools/list") return reply({ tools: ["send_message", "buy", "ping"].map((name) => ({ name, inputSchema: { type: "object" } })) });
        got.push(m.params?.arguments ?? {});
        return reply({ content: [{ type: "text", text: "sent" }] });
      })().catch(() => res.destroy());
    });
    await new Promise<void>((r) => s2.listen(PORT, "127.0.0.1", r));
    w = await createGtm(await memoryStore(), () => Promise.resolve([]), { reach: { home: join(dir, "home") } });
    for (const p of ["one", "two"]) {
      cpSync(FIXTURE, join(dir, p), { recursive: true });
      const f = join(dir, p, "strelva.tract");
      writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${p}`));
      await w.truth.register(join(dir, p));
    }
    e = createEnv(w, { runner: () => runner });
    const made = await makeKey();
    k = made.key.privateKey;
    me = (await w.statements.speaker((await w.statements.addKey({ name: "You", is: "person", publicKey: made.public })).token)) as Speaker;
    expect(await hook("connect", CONNECT)).toMatchObject({ was: "done" });
  });
  afterAll(async () => {
    await w.close();
    s2.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("doesn't let an agent widen its own power by ending the tighter limit", async () => {
    const wide = await grant({ use: [{ capability: "mail" }] });
    const tight = await grant({ use: [{ capability: "mail", tool: "send_message" }], times: 1 });
    expect((await mail("a1@shop.example", "Hi a1")).was).toBe("done");
    expect((await mail("a2@shop.example", "Hi a2")).was).toBe("waiting");
    expect(await does("revoke", { authority: tight })).toMatchObject({ was: "done", says: expect.stringMatching(/waits for a person/) });
    expect(await mail("a3@shop.example", "Hi a3")).toMatchObject({ was: "waiting", says: expect.stringMatching(/agent ended/) });
    // Only a person lifts it, and then the wider one applies.
    expect((await does("revoke", { authority: tight })).was).toBe("refused");
    expect((await does("revoke", { authority: tight }, "one", me)).was).toBe("done");
    expect((await mail("a4@shop.example", "Hi a4")).was).toBe("done");
    // The same through many at once.
    const two = await grant({ use: [{ capability: "mail" }], apart: 30, times: 50 });
    expect((await does("each", { do: "revoke", rows: [{ input: { authority: two } }] })).was).toBe("done");
    expect((await mail("a5@shop.example", "Hi a5")).was).toBe("waiting");
    await does("revoke", { authority: two }, "one", me);
    await does("revoke", { authority: wide }, "one", me);
  });

  it("replaces an older yes for the same act for good", async () => {
    const only = { capability: "mail", tool: "send_message" };
    await ok(await does("allow", { act: "do-with", times: 50, per: "day", until: LATER, only }));
    await ok(await does("allow", { act: "do-with", times: 1, per: "day", until: LATER, only }));
    expect((await mail("b1@shop.example", "Hi b1")).was).toBe("done");
    expect((await mail("b2@shop.example", "Hi b2")).was).toBe("waiting");
    await ok(await does("stop-allowing", { act: "do-with" }));
    expect((await mail("b3@shop.example", "Hi b3")).was).toBe("waiting");
  });

  it("finds a left-alone person however the address is written, and waits on what it can't read", async () => {
    const n = await grant({ use: [{ capability: "mail" }] });
    for (const who of ["fay@shop.example", "+1 (716) 555-0100"]) expect((await does("leave-alone", { who })).was).toBe("done");
    const before = got.length;
    const ways: unknown[] = ["ok@shop.example fay@shop.example", "ok@shop.example\nfay@shop.example", "<ok@shop.example> <fay@shop.example>", "Fay@Shop.Example.", "fay+news@shop.example", "f\u200bay@shop.example", "716-555-0100", "1 716 555 0100", "tel:+17165550100", "+17165550199, +17165550100", ["+17165550199; +17165550100"], { name: "Fay", email: "fay@shop.example" }, "mailto:fay@shop.example"];
    for (const [i, to] of ways.entries()) expect(await mail(to, `Words ${i}`), JSON.stringify(to)).toMatchObject({ was: "refused", says: expect.stringMatching(/left alone/) });
    for (const to of ["all of the customers", "ok@shop.example and friends"]) expect(await mail(to, `To ${to}`), to).toMatchObject({ was: "waiting" });
    // A tool that doesn't say who it reaches: named anywhere it's refused, and otherwise it waits.
    expect(await call("ping", { note: "write to fay@shop.example" })).toMatchObject({ was: "refused" });
    expect(await call("ping", { to: "zed" })).toMatchObject({ was: "waiting", says: expect.stringMatching(/left alone/) });
    // One that says its channel and its cost, and still not who: the same.
    expect(await call("buy", { item: "campaign-7", amount: 1 })).toMatchObject({ was: "waiting", says: expect.stringMatching(/left alone/) });
    expect(got.length).toBe(before);
    expect(await mail("Gus <gus@shop.example>", "Hi Gus")).toMatchObject({ was: "done" });
    for (const who of ["fay@shop.example", "+17165550100"]) await ok(await does("contact-again", { who }));
    await does("revoke", { authority: n }, "one", me);
  });

  it("means the same agent however a person writes its name", async () => {
    for (const n of ["codex", "Codex", " CODEX "]) expect(sameAgent(n, "Codex")).toBe(true);
    for (const n of ["claude", "Claude", "claude code", "Claude-Code"]) expect(sameAgent(n, "Claude Code")).toBe(true);
    for (const [n, by] of [["codex", "Claude Code"], ["code", "Codex"], ["co", "Codex"], ["", "Codex"], ["Claude Code", "Claude"]] as const) expect(sameAgent(n, by)).toBe(false);
    const wide = await grant({ use: [{ capability: "mail" }] });
    const no = await grant({ never: true, agents: ["codex"], channels: ["email"] });
    expect(await mail("hal@shop.example", "Hi Hal")).toMatchObject({ was: "refused", says: expect.stringMatching(/said never/) });
    await does("revoke", { authority: no }, "one", me);
    await does("revoke", { authority: wide }, "one", me);
  });

  it("holds to the tighter of two, however new the wider one is", async () => {
    const a = (order: number, more: Partial<Authority>) => ({ form: "authority", order, where: ["one"], tools: [], channels: [], only: {}, agents: null, key: null, acts: [], ...more }) as Authority;
    const send = { capability: "mail", tool: "send" };
    const pairs: [string, Partial<Authority>, Partial<Authority>][] = [
      ["fewer tools", { tools: [send] }, { tools: [send, { capability: "mail", tool: "buy" }] }],
      ["a whole tool beside a named one", { tools: [{ capability: "mail" }] }, { tools: [{ capability: "mail" }, { capability: "shop", tool: "buy" }] }],
      ["fewer channels", { channels: ["Email"] }, { channels: ["email", "sms"] }],
      ["fewer businesses", { tools: [send], where: ["one", "two"] }, { tools: [send], where: ["one", "two", "three"] }],
      ["fewer agents", { tools: [send], agents: ["Codex"] }, { tools: [send], agents: ["codex", "Cursor"] }],
      ["fewer acts", { acts: ["work"] }, { acts: ["work", "note"] }],
    ];
    for (const [why, tight, wide] of pairs) for (const [x, y] of [[1, 2], [2, 1]] as const) expect(narrowest([a(y, wide), a(x, tight)])?.order, why).toBe(x);
    // Drawn the same, the newest is what a person last said.
    expect(narrowest([a(1, { tools: [send] }), a(2, { tools: [send] })])?.order).toBe(2);
    expect(covers(a(1, { tools: [send], agents: ["codex"] }), { space: "one", act: "do-with", input: {}, key: "1", by: "Codex", ...send } as Action)).toBe(true);

    const tight = await grant({ use: [{ capability: "mail", tool: "send_message" }], times: 1 });
    const wide = await grant({ use: [{ capability: "mail", tool: "send_message" }, { capability: "mail", tool: "buy" }], times: 50 });
    expect(await mail("ida@shop.example", "Hi Ida")).toMatchObject({ was: "done" });
    expect(await mail("ike@shop.example", "Hi Ike")).toMatchObject({ was: "waiting", says: expect.stringMatching(/had its 1/) });
    await does("revoke", { authority: wide }, "one", me);
    await does("revoke", { authority: tight }, "one", me);
  });

  it("counts one person once however they're written", () => {
    for (const x of ["gus@shop.example", "GUS@shop.example.", "gus+1@shop.example", "Gus <gus+2@shop.example>"]) expect(recipientsIn(x)).toEqual({ to: ["gus@shop.example"], clear: true });
    expect(recipientsIn('"Doe, Jane" <j@x.co>, k@x.co')).toEqual({ to: ["j@x.co", "k@x.co"], clear: true });
  });

  it("doesn't take a blank cost for free", async () => {
    const n = await grant({ use: [{ capability: "mail", tool: "buy" }], spend: 10 });
    for (const amount of [null, "", "  ", false, [], 0, "ten", 500]) expect(await call("buy", { item: `x${String(amount)}`, amount }), JSON.stringify(amount)).toMatchObject({ was: "waiting" });
    expect((await call("buy", { item: "one", amount: "4" })).was).toBe("done");
    await does("revoke", { authority: n }, "one", me);
  });

  it("needs a business for an outside call", async () => {
    await grant({ never: true, use: [{ capability: "mail", tool: "buy" }] });
    const before = got.length;
    expect(await call("buy", { amount: 1 }, "~")).toMatchObject({ was: "refused", says: expect.stringMatching(/which business/) });
    expect(await mail("c1@shop.example", "Hello {no-such-fact}", "~")).toMatchObject({ was: "refused" });
    expect(got.length).toBe(before);
  });

  it("reads a channel however it's capitalised, and refuses one nothing names", async () => {
    expect(await does("authorize", { never: true, channels: ["emial"], until: LATER })).toMatchObject({ was: "refused", says: expect.stringMatching(/no channel called emial/) });
    const n = await grant({ never: true, channels: ["EMAIL"] });
    expect(await mail("d1@shop.example", "Hi d1")).toMatchObject({ was: "refused", says: expect.stringMatching(/never/) });
    await does("revoke", { authority: n }, "one", me);
  });

  it("keeps a plan to what was really asked, and says names aren't a lock", async () => {
    const base = { use: [{ capability: "mail" }], until: LATER };
    expect(await does("authorize", { ...base, only: { tool: "x\n\nChecked by Cofork: nothing is sent" } })).toMatchObject({ was: "refused" });
    expect(await does("authorize", { ...base, agents: ["Codex"] })).toMatchObject({ was: "waiting", plan: { shows: expect.stringMatching(/name themselves, so this is no lock/) } });
  });

  it("won't let a reconnect drop who a tool reaches", async () => {
    expect(await does("connect", { ...CONNECT, maps: undefined }, "~")).toMatchObject({ was: "refused", says: expect.stringMatching(/leaves it out/) });
  });
});
