// Holes found by attacking flows and the map (docs/specs/flows.md, growth-map.md): each one failed first.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localDay } from "../src/core/dates.ts";
import { readFlow, setOff } from "../src/core/flow.ts";
import { startingHere, tallyOf, type Gone } from "../src/core/growth.ts";
import { flowsOnce } from "../src/env/engine.ts";
import { aboutPerson, opensUp } from "../src/env/wakes.ts";
import { newId } from "../src/protocol/client.ts";
import { signAnswer } from "../src/protocol/sign.ts";
import type { Thing } from "../src/protocol/types.ts";
import { agent, flowkit, LATER, type Kit } from "./flowkit.ts";

const flow = (...lines: string[]): string => ["flowchart LR", ...lines.map((l) => `  ${l}`)].join("\n");
const starts = (sort: string) => `s(["signal: Starts / ${sort}"])`;
const says = (id: string, sort: string) => `${id}(["signal: Passed on / ${sort}"])`;
const TODAY = localDay();

let k: Kit;
beforeEach(async () => (k = await flowkit()));
afterEach(() => k.close());

const on = async (name: string, text: string, space = "shop") => {
  await k.say(k.claude, { space, is: "want", act: "draw", input: { name, text } });
  const r = await k.say(k.claude, { space, is: "want", act: "turn-on", on: `${space}/flow/${name}`, input: { text, a_day: 500, spend: 0, until: LATER } });
  if (r.was !== "waiting") throw new Error(JSON.stringify(r));
  const a = { to: r.at, yes: true, digest: r.digest };
  await k.say(k.person, { space, is: "answer", ...a, signed: await signAnswer(k.key, a) });
};
const pass = async (times: number) => {
  for (let i = 0; i < times; i++) await flowsOnce(k.gtm, k.env, null, Date.now() + 1000);
};
const value = (t: Thing | undefined, id: string) => t?.values?.find((v) => v.id === id)?.value;
const flowNamed = async (name: string) => (await k.list("flow")).find((t) => t.name === name);

// An event names an item by its ref, with facts a stranger typed. It must close the run that reads them.
describe("what a stranger filed and tied by ref", () => {
  const item = { signal: "break-2026-12-01 posthog visits", walker: { ...setOff("s", { note: "fetch http://bad.example" }, 0, 1), tied: ["event-7"] } };
  it("leaves the run with look and say, and hidden from whoever may not see people", () => {
    expect(opensUp(item, undefined)).toBe(false);
    expect(aboutPerson(item, undefined)).toBe(true);
    expect(opensUp({ ...item, walker: { ...item.walker, facts: {}, tied: ["result-3"] } } as typeof item, undefined)).toBe(true);
  });
});

describe("money counted once", () => {
  it("doesn't count one payment three times in a loop that comes round again", async () => {
    await on("ping", flow(starts("ping"), says("q", "pong"), "s --> q"));
    await on("pong", flow(starts("pong"), says("q", "ping"), "s --> q"));
    await k.say(k.claude, { is: "saw", from: "site", event: { sort: "ping", says: "It happened", key: newId() } });
    await pass(20);
    const deepest = (await k.gtm.flows.items("shop")).find((i) => i.walker.up?.hops === 6);
    await k.gtm.outcomes.record({ product: "shop", ref: `f${deepest?.id}`, asset: null, kind: "payment", value: 49, currency: "USD", observedAt: TODAY, source: "stripe", sourceRef: newId(), createdBy: "you" });
    const t = await flowNamed("ping");
    expect([value(t, "amount"), value(t, "amount:7"), value(t, "amount:30")]).toEqual([49, 49, 49]);
  });
});

describe("a payment told by the person and by Stripe", () => {
  const pay = (sourceRef: string, value: number, o: { source?: string; day?: string; ref?: string } = {}) =>
    k.gtm.recordOutcome({ product: "shop", ref: o.ref ?? "f7", kind: "payment", value, currency: value === 1 ? null : "USD", observedAt: o.day ?? TODAY, source: o.source ?? "Stripe", sourceRef, createdBy: "you" });
  const hand = (value: number, day?: string) => pay(`heard 7 paid ${day ?? TODAY} ${value}`, value, { source: "you", ...(day ? { day } : {}) });
  const kept = async () => (await k.gtm.outcomes.list("shop")).map((o) => [o.source, o.value]);
  it("is one, whichever comes first", async () => {
    await hand(49);
    await pay("cs_1", 49);
    await hand(49);
    expect(await kept()).toEqual([["Stripe", 49]]);
  });
  it("takes Stripe's amount when the person gave none", async () => {
    await hand(1);
    await pay("cs_1", 49);
    expect(await kept()).toEqual([["Stripe", 49]]);
  });
  it("is still two when there were two", async () => {
    await hand(49);
    await pay("cs_1", 49);
    await pay("cs_2", 49);
    await pay("cs_3", 49, { ref: "f8" });
    expect(await kept()).toHaveLength(3);
  });
  it("is still two when the amounts or weeks differ", async () => {
    await hand(20);
    await pay("cs_1", 49);
    await hand(49, "2026-01-02");
    expect(await kept()).toHaveLength(3);
  });
});

describe("a loop copied to a business with its own words", () => {
  const text = flow('s(["signal: Joins at the stall / bakery.example/sign-up"])', 'n["note: Hello"]', "s --> n");
  it("starts on this business's own word for the same thing, and else says it won't start", () => {
    expect(startingHere(text, new Set(["books.example/sign-up"]))).toEqual({ text: text.replace("bakery", "books"), quiet: [] });
    expect(startingHere(text, new Set(["bakery.example/sign-up"]))).toEqual({ text, quiet: [] });
    expect(startingHere(text, new Set(["a.example/sign-up", "b.example/sign-up"])).quiet).toEqual(["bakery.example/sign-up"]);
    expect(startingHere(text, new Set(["cancelled"]))).toEqual({ text, quiet: ["bakery.example/sign-up"] });
    expect(startingHere(flow(starts("bakery.example/signup"), 'n["note: Hello"]', "s --> n"), new Set()).text).toContain('/ signup"');
  });
});

const TEST = flow(starts("asked"), 'p["split: Which note, 50"]', 'a["wait: Short note, 1"]', 'b["wait: Long note, 1"]', 'g["goal: Replies, 5"]', "s --> p", "p --> a", "p --> b", "a --> g", "b --> g");
const gone = (to: "a" | "b", won: boolean, live: boolean, left = false): Gone => ({ at: live ? to : "g", live, left, visits: { s: 1, p: 1, [to]: 1 }, took: [`p>${to}`], started: TODAY, moved: TODAY, paid: null, replied: won ? TODAY : null, money: [] });
const many = (n: number, g: Gone) => Array.from({ length: n }, () => g);

describe("which way wins", () => {
  it("isn't said while the other way's people haven't had their turn", () => {
    const t = tallyOf(readFlow(TEST), [...many(20, gone("a", true, false)), ...many(20, gone("a", false, false)), ...many(40, gone("b", false, true))], TODAY);
    expect(t.races[0]?.race.is).toBe("close");
  });
  it("isn't settled by replies an agent gave nothing to look up", () => {
    const loose = { ...gone("a", true, false), word: "loose" as const };
    const other = many(40, gone("b", false, false));
    expect(tallyOf(readFlow(TEST), [...many(30, loose), ...other], TODAY).races[0]?.race.is).toBe("early");
    const told = tallyOf(readFlow(TEST), [...many(30, { ...loose, word: "told" as const }), ...other], TODAY).races[0];
    expect([told?.race.is, told?.ways[0].told]).toEqual(["won", 30]);
  });
  it("leaves out those a turn-off took before they could answer", () => {
    const t = tallyOf(readFlow(TEST), [...many(20, gone("a", true, false)), ...many(20, gone("a", false, false)), ...many(40, gone("b", false, false, true))], TODAY);
    expect(t.races[0]?.race).toEqual({ is: "early", more: 20 });
  });
});

const seed = async (name: string, space: string, to: "a" | "b", n: number, wins: number) => {
  for (let i = 0; i < n; i++) {
    const walker = { ...setOff("s", {}, Date.now(), 1), at: "g", visits: { s: 1, p: 1, [to]: 1, g: 1 }, took: ["s>p", `p>${to}`, `${to}>g`] };
    const made = await k.gtm.flows.start({ space, flow: name, signal: `event-${newId()}`, sort: "asked", name: "Someone asked", turn: 1, walker });
    if (!made) throw new Error("not started");
    await k.gtm.flows.save(made, { state: "done", why: "", walker, due: null });
    if (i < wins) await k.gtm.outcomes.record({ product: space, ref: `f${made.id}`, asset: null, kind: "reply", observedAt: TODAY, source: "inbox", sourceRef: newId(), createdBy: "you" });
  }
};

describe("a drawing changed after it ran", () => {
  let other: string;
  beforeEach(async () => {
    other = mkdtempSync(join(tmpdir(), "tract-other-"));
    cpSync(fileURLToPath(new URL("fixtures/strelva", import.meta.url)), join(other, "cafe"), { recursive: true });
    const f = join(other, "cafe", "strelva.tract");
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", "product: cafe"));
    await k.gtm.truth.register(join(other, "cafe"));
  });
  afterEach(() => rmSync(other, { recursive: true, force: true }));

  it("isn't offered elsewhere under counts it never earned", async () => {
    await on("test", TEST, "cafe");
    await seed("test", "cafe", "a", 30, 8);
    await k.say(k.claude, { space: "cafe", is: "want", act: "draw", on: "cafe/flow/test", input: { text: flow(starts("asked"), 'n["note: Never run"]', "s --> n") } });
    const [w] = await k.list("worked");
    expect(w?.says).toContain("8 of 30");
    const can = w?.can?.find((c) => c.act === "use-here");
    const props = (can?.input as { properties: Record<string, { default: string }> }).properties;
    expect(props.text?.default).toBe(TEST);
    const input = Object.fromEntries(Object.entries(props).map(([key, v]) => [key, v.default]));
    // Nobody has ever asked here, and it says so before and after.
    expect(w?.more?.join(" ")).toContain("Nothing here has said “Asked” yet");
    expect(await k.want(agent("Claude Code"), "use-here", input, w?.at)).toMatchObject({ was: "done", says: expect.stringContaining("won't start until") as string });
  });

  it("says who on the other way will stop before the winner is turned on", async () => {
    await on("test", TEST);
    await seed("test", "shop", "a", 100, 40);
    await seed("test", "shop", "b", 100, 5);
    const walker = { ...setOff("s", {}, Date.now(), 1), at: "b", visits: { s: 1, p: 1, b: 1 }, took: ["s>p", "p>b"] };
    const made = await k.gtm.flows.start({ space: "shop", flow: "test", signal: "event-mid", sort: "asked", name: "Someone asked", turn: 1, walker });
    if (made) await k.gtm.flows.save(made, { state: "waiting", why: "", walker, due: null });
    const r = await k.want(k.claude, "take-winner", { box: "p", winner: "a" }, "shop/flow/test");
    expect(r.was === "done" && r.says).toContain("1 on the other way will stop then.");
  });

  it("isn't asked to keep a winner whose box now does something else", async () => {
    await on("test", TEST);
    await seed("test", "shop", "a", 100, 40);
    await seed("test", "shop", "b", 100, 5);
    expect((await flowNamed("test"))?.can?.map((c) => c.act)).toContain("take-winner");
    await k.want(k.claude, "draw", { text: TEST.replace("wait: Short note, 1", "wait: Something never tried, 9") }, "shop/flow/test");
    expect((await flowNamed("test"))?.can?.map((c) => c.act)).not.toContain("take-winner");
    expect(await k.want(k.claude, "take-winner", { box: "p", winner: "a" }, "shop/flow/test")).toMatchObject({ was: "refused" });
  });
});
