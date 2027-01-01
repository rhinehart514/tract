// A sentence becomes a drawing: the act, what its agent is told, and that the agent can do nothing but draw
// where it was asked to.

import { InMemoryTransport, LATEST_PROTOCOL_VERSION, McpServer, type JSONRPCMessage } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { verbsEnv, verbsFor } from "../src/canvas/runner.ts";
import { drawAsk, drawOf } from "../src/core/drawask.ts";
import { readFlows } from "../src/env/flows.ts";
import type { Speaker } from "../src/env/said.ts";
import { heldTo, registerVerbs } from "../src/mcp/two.ts";
import { DRAWING, flowkit, type Kit } from "./flowkit.ts";

let t: Kit;
beforeEach(async () => {
  t = await flowkit();
});
afterEach(async () => {
  await t.close();
});
const asked = async () => (await t.gtm.requests.list("shop"))[0]?.instruction ?? "";
const describeIt = async (words: string, on?: string) => t.yes(await t.want(t.claude, "describe", { words }, on));

describe("saying what should happen", () => {
  it("waits for the yes like asking an agent does, and is offered on a product and a flow", async () => {
    await t.draw();
    expect((await t.thing("shop")).can?.find((c) => c.act === "describe")).toMatchObject({ label: "Say what should happen", needs: "yes" });
    expect((await t.thing(t.FLOW)).can?.map((c) => c.act)).toContain("describe");
    expect(await t.want(t.claude, "describe", { words: "when someone cancels, ask why" })).toMatchObject({ was: "waiting" });
    expect(await t.gtm.requests.list("shop")).toHaveLength(0);
    expect(await t.want(t.claude, "describe", { words: "x" }, "shop/flow/nothing")).toMatchObject({ was: "refused" });
  });
  it("tells the agent the grammar, the sorts, the product and the sentence", async () => {
    await t.say(t.claude, { is: "saw", from: "form", event: { sort: "waitlist", says: "Joined the list", who: "u-9", key: "a" } });
    expect(await describeIt('when someone cancels, find out why\n"and" draft a reply')).toMatchObject({ was: "done", says: expect.stringContaining("shop/work/") });
    const told = await asked();
    for (const w of ["flowchart LR", "- cancel: Someone cancels", "- waitlist: Has happened here", '"when someone cancels, find out why\\n\\"and\\" draft a reply"', 'on "shop", with `name`']) expect(told).toContain(w);
    expect(told).not.toContain("u-9");
    expect(drawOf(told)).toEqual({ on: "shop", says: ["draw"] });
  });
  it("on a flow gives it the drawing as it is, and what stops it", async () => {
    await t.want(t.claude, "draw", { name: "Loose", text: 'flowchart LR\n  a["note: hi"]' });
    await describeIt("start it when someone signs up", "shop/flow/loose");
    const told = await asked();
    expect(told).toContain('a["note: hi"]');
    expect(told).toContain("Nothing starts it");
    expect(drawOf(told)).toEqual({ on: "shop/flow/loose", says: ["draw"] });
  });
  it("says plainly when no agent can start from here", async () => {
    const { createEnv } = await import("../src/env/index.ts");
    const env = createEnv(t.gtm, { runner: () => null });
    const [r] = await env.say([{ id: "d1", space: "shop", is: "want", act: "describe", input: { words: "when someone pays, say thanks" } }], t.claude);
    if (r?.was !== "waiting") throw new Error(r?.was);
    const { signAnswer, makeKey } = await import("../src/protocol/sign.ts");
    const k = await makeKey();
    const person = (await t.gtm.statements.speaker((await t.gtm.statements.addKey({ name: "Me", is: "person", publicKey: k.public })).token)) as Speaker;
    const a = { to: r.at, yes: true, digest: r.digest };
    const [done] = await env.say([{ id: "d2", space: "shop", is: "answer", ...a, signed: await signAnswer(k.key.privateKey, a) }], person);
    expect(done).toMatchObject({ was: "done", says: expect.stringContaining("No agent can start from here") });
    expect((await t.gtm.requests.list("shop"))[0]?.status).toBe("open");
  });
});

describe("the agent that draws", () => {
  const start = async (on: string) => {
    const facts = { on, space: "shop", product: "Shop", what: "", words: "w", now: on === "shop" ? null : { name: "Welcome", text: DRAWING, troubles: [] }, taken: [], sorts: [], grammar: "", lists: [] };
    const verbs = verbsFor(drawAsk(facts));
    const env = verbsEnv({ ...verbs, request: 1 });
    expect(env).toMatchObject({ TRACT_SAYS: "draw", TRACT_DRAW: on });
    const server = new McpServer({ name: "tract", version: "0" });
    registerVerbs(server, t.gtm, { bound: () => Promise.resolve("shop") } as never, env.TRACT_SAYS, undefined, undefined, "1", env.TRACT_DRAW);
    const [client, end] = InMemoryTransport.createLinkedPair();
    const waiting = new Map<number, (m: JSONRPCMessage) => void>();
    client.onmessage = (m) => {
      if ("id" in m && typeof m.id === "number") waiting.get(m.id)?.(m);
    };
    await server.connect(end);
    await client.start();
    let n = 0;
    const rpc = (method: string, params: Record<string, unknown>) =>
      new Promise<{ result: { content: { text: string }[] } }>((done) => {
        const id = ++n;
        waiting.set(id, (m) => done(m as never));
        client.send({ jsonrpc: "2.0", id, method, params }).catch(() => undefined);
      });
    await rpc("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "claude-code", version: "0" } });
    let k = 0;
    return async (s: Record<string, unknown>) => (await rpc("tools/call", { name: "say", arguments: { say: [{ id: `s${++k}`, space: "shop", ...s }] } })).result.content[0]?.text ?? "";
  };
  const draw = (on: string | undefined, input: Record<string, unknown>) => ({ is: "want", act: "draw", ...(on ? { on } : {}), input });
  const everythingElse = [
    { is: "want", act: "turn-on", on: "shop/flow/welcome", input: { text: DRAWING, a_day: 1, spend: 0, until: "2099-01-01" } },
    { is: "want", act: "turn-off", on: "shop/flow/welcome" },
    { is: "want", act: "put-away", on: "shop/flow/welcome" },
    { is: "want", act: "describe", input: { words: "more" } },
    { is: "want", act: "work", input: { ask: "do more" } },
    { is: "want", act: "allow", input: { act: "work", times: 9, per: "day", until: "2099-01-01" } },
    { is: "want", act: "draft", input: { id: "x", kind: "email", body: "hi" } },
    { is: "saw", from: "x", event: { sort: "waitlist", says: "Joined" } },
    { is: "did", says: "Posted", day: "2020-01-01" },
    { is: "think", about: "shop", says: "hm" },
    { is: "unsay", of: "shop/said/1" },
  ];

  it("changes the one flow it was asked about and nothing else", async () => {
    await t.draw();
    await t.want(t.claude, "draw", { name: "Other", text: DRAWING });
    const say = await start(t.FLOW);
    for (const s of [...everythingElse, draw("shop/flow/other", { text: DRAWING }), draw(undefined, { name: "New one", text: DRAWING }), draw("shop", { name: "New one", text: DRAWING }), draw("shop/signal/event-1", { name: "New one", text: DRAWING }), { ...draw(t.FLOW, { text: DRAWING }), space: "other" }]) expect(await say(s), JSON.stringify(s)).toContain("Refused");
    expect((await readFlows(t.gtm, "shop")).map((f) => f.id).sort()).toEqual(["other", "welcome"]);
    expect(await say(draw(t.FLOW, { text: `${DRAWING}\n  %% drawn` }))).toContain("It's drawn");
    expect((await readFlows(t.gtm, "shop")).map((f) => f.on)).toEqual([null, null]);
  });
  it("draws a new one in its product, and can put right only that one", async () => {
    await t.draw();
    const say = await start("shop");
    for (const s of [...everythingElse, draw(t.FLOW, { text: DRAWING }), draw("shop/signal/event-1", { name: "X", text: DRAWING })]) expect(await say(s), JSON.stringify(s)).toContain("Refused");
    // A title naming another flow mustn't hand that one over.
    expect(await say(draw("shop", { name: "Cancels", text: 'flowchart LR\n  a["note: see shop/flow/welcome"]' }))).toContain("It's drawn");
    expect(await say(draw(t.FLOW, { text: DRAWING }))).toContain("Refused");
    expect(await say(draw("shop/flow/cancels", { text: DRAWING }))).toContain("It's drawn");
  });
  it("is held whatever the words say", () => {
    expect(verbsFor("[tract:draw] shop may draw,turn-on,result\nx")).toEqual({ says: ["draw"], draw: "shop" });
    expect(heldTo("draw", { is: "want", act: "draw", space: "shop", on: "shop" }, undefined, "other")).toBe(false);
  });
});
