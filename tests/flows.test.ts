// Drawing what should happen, turning it on with a signed yes, and turning it off (docs/adr/0042).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFlow, mendable, troubles } from "../src/core/flow.ts";
import { canDo } from "../src/env/acts.ts";
import { readFlows } from "../src/env/flows.ts";
import { askGoOn } from "../src/env/wakes.ts";
import { agent, DRAWING, flowkit, type Kit } from "./flowkit.ts";

let t: Kit;
beforeEach(async () => {
  t = await flowkit();
});
afterEach(async () => {
  await t.close();
});
const value = async (id: string) => (await t.thing(t.FLOW)).values?.find((v) => v.id === id)?.value;

describe("drawing", () => {
  it("is taught by the act itself, and its example can be turned on", () => {
    const text = (canDo("draw").input as { properties: { text: { description: string } } }).properties.text.description;
    const example = text.slice(text.indexOf("Example:\n") + 9);
    expect(mendable(readFlow(example))).toEqual([]);
    expect(readFlow(example).boxes.map((b) => b.kind)).toEqual(["signal", "agent", "wait", "if", "agent", "price", "money", "note"]);
  });
  it("can be drawn from a signal, as a new one for its product", async () => {
    await t.say(t.claude, { is: "saw", from: "form", event: { sort: "waitlist", says: "Joined the list", key: "a" } });
    const [signal] = await t.list("signal");
    expect(signal?.can?.map((c) => c.act)).toContain("draw");
    expect(await t.want(t.claude, "draw", { name: "Welcome", text: DRAWING }, signal?.at)).toMatchObject({ was: "done" });
    expect((await readFlows(t.gtm, "shop")).map((f) => f.id)).toEqual(["welcome"]);
  });
  it("needs no yes, keeps the text as given and the ones before it", async () => {
    expect(await t.draw()).toMatchObject({ was: "done" });
    expect(await t.want(t.codex, "draw", { text: `${DRAWING}\n  %% later` }, t.FLOW)).toMatchObject({ was: "done" });
    const [f] = await readFlows(t.gtm, "shop");
    expect(f).toMatchObject({ id: "welcome", name: "Welcome", text: `${DRAWING}\n  %% later`, on: null, changed: false });
    expect(f?.was.map((w) => w.text)).toEqual([DRAWING]);
    expect((await t.thing(t.FLOW)).state).toMatchObject({ id: "drawing" });
  });
  it("refuses a line it can't read, a second flow by the same name, and a new one without a name", async () => {
    expect(await t.want(t.claude, "draw", { name: "X", text: "flowchart LR\n  a -->" })).toMatchObject({ was: "refused", says: expect.stringContaining("Line 2") });
    await t.draw();
    expect(await t.draw()).toMatchObject({ was: "refused", says: expect.stringContaining(t.FLOW) });
    expect(await t.want(t.claude, "draw", { id: "other", text: DRAWING })).toMatchObject({ was: "refused" });
    expect(await readFlows(t.gtm, "shop")).toHaveLength(1);
  });
});

describe("turning it on", () => {
  beforeEach(async () => void (await t.draw()));
  it("takes a signed yes over every box in words and the limits, never the Mermaid", async () => {
    const r = await t.want(t.claude, "turn-on", t.limits(), t.FLOW);
    if (r.was !== "waiting") throw new Error(r.was);
    for (const w of ["Welcomer", "write a first hello", "Check it over", "asks about price", "5 things", "$20", "Tract sends nothing", "doesn't show you first"]) expect(r.plan.shows).toContain(w);
    expect(r.plan.shows).not.toMatch(/flowchart|-->|\[\[/);
    expect((await readFlows(t.gtm, "shop"))[0]?.on).toBeNull();
    await t.yes(r);
    expect((await readFlows(t.gtm, "shop"))[0]?.on).toMatchObject({ a_day: 5, spend: 20, by: "You", text: DRAWING });
    expect((await t.thing(t.FLOW)).state).toMatchObject({ id: "on" });
  });
  it("is refused for another drawing, for one that can't run, and ahead or as part of a goal", async () => {
    expect(await t.want(t.claude, "turn-on", t.limits("flowchart LR"), t.FLOW)).toMatchObject({ was: "refused" });
    await t.want(t.claude, "draw", { name: "Loose", text: 'flowchart LR\n  a["note: hi"]' });
    expect(await t.want(t.claude, "turn-on", t.limits('flowchart LR\n  a["note: hi"]'), "shop/flow/loose")).toMatchObject({ was: "refused", says: expect.stringContaining("Nothing starts it") });
    for (const act of ["turn-on", "go-on"]) expect(await t.want(t.claude, "allow", { act, times: 3, per: "day", until: t.limits().until })).toMatchObject({ was: "refused", code: "not_allowed" });
  });
  it("says when the drawing has changed since, and offers to run the new one with its text filled in", async () => {
    await t.turnOn();
    const next = DRAWING.replace("Leave it", "Let it be");
    await t.want(t.claude, "draw", { text: next }, t.FLOW);
    const f = await t.thing(t.FLOW);
    expect(f.state).toMatchObject({ id: "changed" });
    expect([await value("on-text"), await value("drawing")]).toEqual([DRAWING, next]);
    expect(f.can?.find((c) => c.act === "turn-on")?.input).toMatchObject({ properties: { text: { const: next } } });
  });
});

describe("what a flow shows", () => {
  beforeEach(async () => {
    await t.draw();
    await t.turnOn();
  });
  it("counts who's where, who got there, and who paid or replied", async () => {
    const { item } = await t.arrive("u-1");
    await t.arrive("u-2");
    await t.gtm.flows.save(item, { state: "done", why: "It arrived.", walker: { ...item.walker, at: "n", visits: { s: 1, w: 1, n: 1 }, facts: {} }, due: null });
    // Counted from what came back on its link, though it has already ended.
    await t.want(t.claude, "result", { ref: `f${item.id}`, kind: "reply", on: new Date().toISOString().slice(0, 10), source: "inbox" });
    expect([await value("here:w"), await value("here:n"), await value("been:w"), await value("been:n"), await value("replied"), await value("paid")]).toEqual([1, undefined, 2, 1, 1, 0]);
    const inside = (await t.look({ at: t.FLOW })).groups;
    expect(inside.map((g) => g.kind).slice(0, 3)).toEqual(["wake", "signal", "step"]);
    expect((await t.thing(`shop/step/${item.id}`)).more?.join()).toContain("s to w");
  });
  it("keeps what's about people from an agent that may not see them", async () => {
    const { item, wake } = await t.arrive();
    const blind = agent("Blind", []);
    expect((await t.look({ at: t.FLOW }, blind)).groups.map((g) => g.kind)).not.toContain("step");
    for (const at of [`shop/step/${item.id}`, `shop/wake/${wake.id}`]) await expect(t.thing(at, blind)).rejects.toThrow();
    expect(await t.list("wake", blind)).toEqual([]);
    expect(await t.want(blind, "take", {}, `shop/wake/${wake.id}`)).toMatchObject({ was: "refused" });
    expect(await t.list("wake", t.claude)).toHaveLength(1);
  });
});

describe("turning it off and putting it away", () => {
  beforeEach(async () => {
    await t.draw();
    await t.turnOn();
  });
  it("stops what's on the way, Tract's agent and what was asked of you", async () => {
    const one = await t.arrive("u-1");
    const two = await t.arrive("u-2");
    const r = await t.gtm.requests.file("shop", [], "a turn", "a turn");
    await t.gtm.flows.take(one.wake.id, { key: "tract", by: "Tract", ms: 60_000, request: r.id, held: 2 });
    await t.gtm.flows.take(two.wake.id, { key: t.claude.key, by: "Claude Code", ms: 60_000 });
    await t.gtm.flows.handBack(two.wake.id, t.claude.key, { says: "Wrote it", words: "Hello" });
    const item = await t.gtm.flows.save(two.item, { state: "person", why: "", walker: two.item.walker, due: null });
    if (!item) throw new Error("moved");
    expect(await askGoOn(t.gtm, item)).not.toBeNull();
    expect(await t.want(t.codex, "turn-off", {}, t.FLOW)).toMatchObject({ was: "done", says: expect.stringContaining("2 on the way") });
    expect((await t.gtm.flows.items("shop")).map((i) => [i.state, i.why])).toEqual([["stopped", "It was turned off"], ["stopped", "It was turned off"]]);
    expect(t.stopped).toEqual([r.id]);
    expect(await t.gtm.requests.exists(r.id)).toBe(false);
    expect((await t.gtm.flows.oneWake(one.wake.id))?.state).toBe("off");
    expect(await t.gtm.flows.money("shop", one.wake.turn)).toEqual({ spent: 2, held: 0 });
    expect((await t.list("waiting")).filter((w) => w.asks?.act === "go-on")).toEqual([]);
    expect((await t.thing(t.FLOW)).state).toMatchObject({ id: "off" });
  });
  it("puts it away with nothing to say, and drawing it again brings it back", async () => {
    expect(await t.want(t.claude, "put-away", { why: "x" }, t.FLOW)).toMatchObject({ was: "refused" });
    expect(await t.want(t.claude, "put-away", {}, t.FLOW)).toMatchObject({ was: "done" });
    expect(await t.list("flow")).toEqual([]);
    expect((await readFlows(t.gtm, "shop"))[0]).toMatchObject({ away: true, on: null });
    expect(await t.draw()).toMatchObject({ was: "done" });
    expect((await t.list("flow")).map((f) => f.state?.id)).toEqual(["off"]);
  });
  it("still asks why a goal is put away, and waits for a yes on it", async () => {
    await t.want(t.person, "goal", { goal: "Sell ten" });
    const [goal] = await t.list("goal");
    expect(goal?.can?.find((c) => c.act === "put-away")?.input).toMatchObject({ required: ["why"] });
    expect(await t.want(t.claude, "put-away", {}, goal?.at)).toMatchObject({ was: "refused", says: expect.stringContaining("why") });
    expect(await t.want(t.claude, "put-away", { why: "Done with it" }, goal?.at)).toMatchObject({ was: "waiting" });
  });
});
