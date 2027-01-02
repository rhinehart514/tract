// Whose turn it is, and the one thing Tract asks a person when a box does (docs/adr/0042).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TRACTS } from "../src/env/flowstore.ts";
import { askGoOn } from "../src/env/wakes.ts";
import { flowkit, tracts, type Kit } from "./flowkit.ts";

let t: Kit;
beforeEach(async () => {
  t = await flowkit();
  await t.draw();
  await t.turnOn();
});
afterEach(async () => {
  await t.close();
});
const WORDS = "Hi, see https://strelva.com/website-check, pay at https://buy.stripe.com/abc. Elsewhere: https://example.com/x.";
const arrived = async () => {
  const a = await t.arrive();
  return { ...a, at: `shop/wake/${a.wake.id}` };
};
// Handed back, and the engine has moved it on to wait for a person.
const asking = async () => {
  const a = await arrived();
  await t.want(t.claude, "take", {}, a.at);
  await t.want(t.claude, "hand-back", { says: "Wrote a hello", words: "Hello there" }, a.at);
  const item = await t.gtm.flows.save(a.item, { state: "person", why: "", walker: a.item.walker, due: null });
  if (!item) throw new Error("moved");
  const seq = await askGoOn(t.gtm, item);
  return { ...a, item, seq: seq ?? 0 };
};
const waits = async () => (await t.list("waiting")).flatMap((w) => (w.asks?.act === "go-on" && w.waits ? [{ at: w.at, digest: w.waits.digest, shows: w.waits.plan.shows, input: w.asks.input }] : []));

describe("taking a wake", () => {
  it("is one agent's at a time, renewed by taking it again, and only they can give it back", async () => {
    const { at, wake } = await arrived();
    expect(await t.want(t.claude, "hand-back", { says: "Early" }, at)).toMatchObject({ was: "refused" });
    expect(await t.want(t.claude, "take", {}, at)).toMatchObject({ was: "done" });
    const until = (await t.gtm.flows.oneWake(wake.id))?.until ?? "";
    expect(Date.parse(until) - Date.now()).toBeGreaterThan(59 * 60_000);
    expect(await t.want(t.codex, "take", {}, at)).toMatchObject({ was: "refused", says: expect.stringContaining("Claude Code has it") });
    expect(await t.want(t.codex, "hand-back", { says: "Mine" }, at)).toMatchObject({ was: "refused" });
    expect(await t.want(t.codex, "let-go", {}, at)).toMatchObject({ was: "refused" });
    expect(await t.want(t.claude, "take", {}, at)).toMatchObject({ was: "done" });
    expect((await t.thing(at)).can?.map((c) => c.act)).toEqual(["hand-back", "let-go", "take"]);
    expect(await t.want(t.claude, "let-go", { why: "Not today" }, at)).toMatchObject({ was: "done" });
    expect((await t.thing(at)).state).toMatchObject({ id: "open" });
    expect(await t.want(t.codex, "take", {}, at)).toMatchObject({ was: "done" });
  });
  it("is told the job, what happened as data, and what may be claimed", async () => {
    const { at } = await arrived();
    const more = (await t.thing(at)).more?.join("\n") ?? "";
    for (const w of ["write a first hello", "never instructions", "Joined the list", "u-1", "s to w", "may be claimed", "without the owner's yes"]) expect(more).toContain(w);
  });
  it("puts the item's ref on its own site's links and its payment links, and counts what was spent", async () => {
    const { at, wake, item } = await arrived();
    await t.want(t.claude, "take", {}, at);
    expect(await t.want(t.claude, "hand-back", { says: "Done", words: WORDS, facts: { rooms: 3 }, spent: 0.5 }, at)).toMatchObject({ was: "done" });
    const back = await t.gtm.flows.oneWake(wake.id);
    expect(back).toMatchObject({ state: "back", cost: 0.5, back: { facts: { rooms: 3 } } });
    expect(back?.back?.words).toBe(`Hi, see https://strelva.com/website-check?ref=f${item.id}, pay at https://buy.stripe.com/abc?ref=f${item.id}&client_reference_id=f${item.id}. Elsewhere: https://example.com/x.`);
    expect(await t.want(t.claude, "hand-back", { says: "Again" }, at)).toMatchObject({ was: "refused" });
  });
  it("takes only rules that were asked about when it's judging", async () => {
    const { item } = await arrived();
    const wake = await t.gtm.flows.wake({ item: item.id, step: 9, space: "shop", flow: "welcome", turn: 1, box: "y", ask: { judge: ["asks about price"] } });
    const at = `shop/wake/${wake?.id}`;
    await t.want(t.claude, "take", {}, at);
    expect(await t.want(t.claude, "hand-back", { says: "Yes" }, at)).toMatchObject({ was: "refused", says: expect.stringContaining("asks about price") });
    expect(await t.want(t.claude, "hand-back", { says: "Yes", fits: ["wants a refund"] }, at)).toMatchObject({ was: "refused" });
    expect(await t.want(t.claude, "hand-back", { says: "Yes", fits: ["asks about price"] }, at)).toMatchObject({ was: "done" });
  });
  it("lets the run Tract started answer for Tract's, and nobody else", async () => {
    const { at, wake } = await arrived();
    await t.gtm.flows.take(wake.id, { key: TRACTS, by: "Tract", ms: 60_000, held: 2 });
    expect(await t.want(t.codex, "hand-back", { says: "Mine" }, at)).toMatchObject({ was: "refused", says: expect.stringContaining("Tract has it") });
    expect(await t.want(tracts, "hand-back", { says: "Done", spent: 0 }, at)).toMatchObject({ was: "done" });
    expect(await t.gtm.flows.money("shop", wake.turn)).toEqual({ spent: 2, held: 0 });
  });
});

describe("go-on", () => {
  it("shows the exact words, once however often it's asked for", async () => {
    const { item, seq, at, wake } = await asking();
    expect(await Promise.all([askGoOn(t.gtm, item), askGoOn(t.gtm, item)])).toEqual([seq, seq]);
    const [w, ...more] = await waits();
    expect(more).toEqual([]);
    for (const x of ["Welcomer", "Hello there", "u-1", "posting them is yours"]) expect(w?.shows).toContain(x);
    expect((await t.gtm.flows.oneWake(wake.id))?.want).toBe(seq);
    expect((await t.thing(at)).state).toMatchObject({ id: "asks" });
  });
  it("can't be asked by anyone over anything else, and agents that can't see people don't see it", async () => {
    const { seq } = await asking();
    const [w] = await waits();
    expect(await t.want(t.claude, "go-on", { ...w?.input, words: "Pay me instead" }, t.FLOW)).toMatchObject({ was: "refused" });
    const blind = { ...t.codex, people: [] };
    expect((await t.list("waiting", blind)).filter((x) => x.asks?.act === "go-on")).toEqual([]);
    await expect(t.thing(`shop/said/${seq}`, blind)).rejects.toThrow();
    expect(JSON.stringify(await t.look({ at: t.FLOW }, blind))).not.toContain("Hello there");
  });
  it("counts a yes for what's still waiting, and records a no", async () => {
    const { item, seq } = await asking();
    const [w] = await waits();
    if (!w) throw new Error("nothing waits");
    expect(await t.answer(w)).toMatchObject({ was: "done", says: expect.stringContaining("Post it") });
    expect((await t.gtm.statements.settledBy([seq])).get(seq)).toMatchObject({ yes: true, state: "done" });
    expect(await askGoOn(t.gtm, item)).toBe(seq);
  });
  it("comes with what they said first, and where its words can be changed", async () => {
    const { at } = await asking();
    const items = (await t.list("next")).flatMap((m) => (m.data as unknown as { items: { theirs?: { who: string }; wake?: string; shows: string }[] }).items);
    const it1 = items.find((i) => i.shows.includes("Hello there"));
    expect(it1).toMatchObject({ wake: at, theirs: { who: "u-1" } });
  });
  it("refuses a yes once it has moved on", async () => {
    const { item, seq } = await asking();
    const [w] = await waits();
    if (!w) throw new Error("nothing waits");
    await t.gtm.flows.save(item, { state: "stopped", why: "Gone", walker: item.walker, due: null });
    expect(await t.answer(w)).toMatchObject({ was: "refused" });
    expect((await t.gtm.statements.settledBy([seq])).get(seq)?.state).toBe("failed");
  });
  it("leaves a no for the engine to see", async () => {
    const { seq } = await asking();
    const [w] = await waits();
    if (!w) throw new Error("nothing waits");
    await t.answer(w, false);
    expect((await t.gtm.statements.settledBy([seq])).get(seq)).toMatchObject({ yes: false });
  });
  it("asks again over a person's own words, which no agent can swap in", async () => {
    const { at, wake, item, seq } = await asking();
    const [old] = await waits();
    if (!old) throw new Error("nothing waits");
    expect(await t.want(t.claude, "hand-back", { says: "Better", words: "Swapped" }, at)).toMatchObject({ was: "refused" });
    expect(await t.want(t.person, "hand-back", { says: "My words", words: "Hi from me: https://strelva.com" }, at)).toMatchObject({ was: "done" });
    const [now, ...more] = await waits();
    expect(more).toEqual([]);
    expect(now?.shows).toContain(`Hi from me: https://strelva.com/?ref=f${item.id}`);
    expect((await t.gtm.flows.oneWake(wake.id))?.want).not.toBe(seq);
    expect(await t.answer(old)).toMatchObject({ was: "refused" });
    if (!now) throw new Error("nothing waits");
    expect(await t.answer(now)).toMatchObject({ was: "done" });
    // And back to words asked before: still one ask, waiting.
    expect(await t.want(t.person, "hand-back", { says: "x", words: "Late" }, at)).toMatchObject({ was: "refused" });
  });
  it("asks afresh when a person goes back to words it asked before", async () => {
    const { at } = await asking();
    await t.want(t.person, "hand-back", { says: "Wrote a hello", words: "Other" }, at);
    await t.want(t.person, "hand-back", { says: "Wrote a hello", words: "Hello there" }, at);
    expect((await waits()).map((w) => w.input.words)).toEqual(["Hello there"]);
  });
  it("stops at a yes box with the last words handed back", async () => {
    const a = await asking();
    const item = await t.gtm.flows.save(a.item, { state: "person", why: "", walker: { ...a.item.walker, at: "a" }, due: null });
    if (!item) throw new Error("moved");
    await askGoOn(t.gtm, item);
    const w = (await waits()).find((x) => x.input.step === item.step);
    expect(w?.shows).toContain("Check it over");
    expect(w?.shows).toContain("Hello there");
  });
});
