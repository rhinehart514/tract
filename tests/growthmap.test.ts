// Loops that start loops, and what they say from above (docs/specs/growth-map.md): said exactly once,
// never for ever, never faked, and never another product's people.

import type { Move } from "../src/core/moves.ts";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, localDay } from "../src/core/dates.ts";
import { readFlow, setOff, troubles } from "../src/core/flow.ts";
import { takeWay, tallyOf, type Gone } from "../src/core/growth.ts";
import { flowsOnce } from "../src/env/engine.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import type { Thing } from "../src/protocol/types.ts";
import { agent, flowkit, LATER, type Kit } from "./flowkit.ts";

const flow = (...lines: string[]): string => ["flowchart LR", ...lines.map((l) => `  ${l}`)].join("\n");
const starts = (sort: string) => `s(["signal: Starts / ${sort}"])`;
const says = (id: string, sort: string) => `${id}(["signal: Gave a quote / ${sort}"])`;
const ASK = flow(starts("asked"), says("q", "quote-given"), "s --> q");
const HEAR = flow(starts("quote-given"), 'n["note: Heard"]', "s --> n");
const TODAY = localDay();

let k: Kit;
beforeEach(async () => (k = await flowkit()));
afterEach(async () => {
  vi.restoreAllMocks();
  await k.close();
});

const on = async (name: string, text: string, space = "shop") => {
  await k.say(k.claude, { space, is: "want", act: "draw", input: { name, text } });
  const r = await k.say(k.claude, { space, is: "want", act: "turn-on", on: `${space}/flow/${name}`, input: { text, a_day: 500, spend: 0, until: LATER } });
  if (r.was !== "waiting") throw new Error(JSON.stringify(r));
  // The answer is kept in the space it's about.
  const a = { to: r.at, yes: true, digest: r.digest };
  const { signAnswer } = await import("../src/protocol/sign.ts");
  await k.say(k.person, { space, is: "answer", ...a, signed: await signAnswer(k.key, a) });
};
const happen = (sort: string, event: Record<string, unknown> = {}, from: Speaker = k.claude) => k.say(from, { is: "saw", from: "site", event: { sort, says: "It happened", key: newId(), ...event } });
const pass = async (times = 1) => {
  for (let i = 0; i < times; i++) {
    const failed = (await flowsOnce(k.gtm, k.env, null, Date.now() + 1000)).find((t) => t.did === "failed");
    if (failed) throw new Error(failed.says);
  }
};
const items = (id: string, space = "shop") => k.gtm.flows.items(space, { flow: id });
const value = (t: Thing | undefined, id: string) => t?.values?.find((v) => v.id === id)?.value;
const look = async (at: string, kind: string, from = k.person) => (await k.look({ at, kind, limit: 200 }, from)).groups[0]?.things ?? [];
const flowNamed = async (name: string, space = "shop") => (await look(space, "flow")).find((t) => t.name === name);
const result = (ref: string, kind: "payment" | "reply", space = "shop") =>
  k.gtm.outcomes.record({ product: space, ref, asset: null, kind, ...(kind === "payment" ? { value: 49, currency: "USD" } : {}), observedAt: TODAY, source: "stripe", sourceRef: newId(), createdBy: "you" });

describe("one loop starts another", () => {
  it("says it once, carrying the person, their words and where they came through", async () => {
    await on("ask", ASK);
    await on("hear", HEAR);
    await happen("asked", { who: "Dee", url: "https://example.com/dee", facts: { said: "It eats my week", rooms: 4 } });
    await Promise.all([pass(3), pass(3)]);
    const [a] = await items("ask");
    const heard = await items("hear");
    expect(heard).toHaveLength(1);
    expect(heard[0]?.walker.up).toEqual({ hops: 1, refs: [`f${a?.id}`], person: true });
    expect(heard[0]?.walker.facts).toMatchObject({ who: "Dee", said: "It eats my week", rooms: 4, url: "https://example.com/dee" });
    // About somebody still, for whoever may not see people.
    const blind = agent("Blind", []);
    expect(await look("shop", "step", blind)).toEqual([]);
    expect((await look("shop", "signal", blind)).filter((s) => value(s, "sort") === "quote-given")).toEqual([]);
  });

  it("never carries money or a reply on to the next one", async () => {
    await on("ask", ASK);
    await on("hear", HEAR);
    await happen("asked", { facts: { paid: true, amount: 900 } });
    await pass(3);
    const [h] = await items("hear");
    expect(h?.walker.facts.paid).toBeUndefined();
    expect(h?.walker.facts.amount).toBeUndefined();
  });

  it("stops two loops that would start each other for ever, and the step says so", async () => {
    await on("ping", flow(starts("ping"), says("q", "pong"), "s --> q"));
    await on("pong", flow(starts("pong"), says("q", "ping"), "s --> q"));
    await happen("ping");
    await pass(20);
    const all = [...(await items("ping")), ...(await items("pong"))];
    expect(all).toHaveLength(7);
    const last = all.find((i) => i.walker.up?.hops === 6);
    expect(last).toBeDefined();
    const moves = await k.gtm.flows.moves([last?.id ?? 0]);
    expect(moves.map((m) => m.why).join(" ")).toContain("passed on 6 times");
  });

  it("does the step and says it together, or neither, when killed between", async () => {
    await on("ask", ASK);
    await on("hear", HEAR);
    await happen("asked");
    const keep = k.gtm.statements.keep.bind(k.gtm.statements);
    let dead = true;
    vi.spyOn(k.gtm.statements, "keep").mockImplementation((from, s, day) => (dead && from.key === "tract:loop" ? Promise.reject(new Error("killed")) : keep(from, s, day)));
    await flowsOnce(k.gtm, k.env, null, Date.now() + 1000);
    expect((await items("ask"))[0]?.walker.at).toBe("s");
    expect(await items("hear")).toEqual([]);
    dead = false;
    // The dead pass's lease is let go of, so the next one takes it up.
    await pass(3);
    expect((await items("ask"))[0]?.walker.at).toBe("q");
    expect(await items("hear")).toHaveLength(1);
  });

  it("believes only its own announcing about who it came through", async () => {
    await on("ask", ASK);
    await on("hear", HEAR);
    await happen("asked", { facts: { said: "mine" } });
    await pass(3);
    const [a] = await items("ask");
    // Under Tract's name and the very key: kept apart, and starts from nothing.
    await k.say(k.claude, { is: "saw", from: "Tract", event: { sort: "quote-given", says: "Faked", key: `f${a?.id}:quote-given`, facts: { refs: "f999", hops: 0, said: "not mine" } } });
    await pass(3);
    const heard = await items("hear");
    expect(heard).toHaveLength(2);
    expect(heard.map((i) => i.walker.facts.said).sort()).toEqual(["mine", "not mine"]);
    expect(heard.find((i) => i.walker.facts.said === "not mine")?.walker.up).toBeUndefined();
  });

  it("can't say Tract's own words, or start itself", () => {
    const stops = (text: string) => troubles(readFlow(text)).filter((t) => t.stops).map((t) => t.says);
    expect(stops(flow(starts("asked"), says("q", "payment"), "s --> q"))[0]).toContain("payment");
    expect(stops(flow(starts("asked"), says("q", "asked"), "s --> q"))[0]).toContain("start this same flow");
    expect(stops(ASK)).toEqual([]);
  });

  it("counts a result for every loop the person came through", async () => {
    await on("ask", flow(starts("asked"), says("q", "quote-given"), 'g["goal: Customers, 5"]', "s --> q", "q --> g"));
    await on("hear", flow(starts("quote-given"), 'g["goal: Customers, 5"]', "s --> g"));
    await happen("asked");
    await pass(3);
    const [b] = await items("hear");
    await result(`f${b?.id}`, "payment");
    for (const name of ["ask", "hear"]) {
      const t = await flowNamed(name);
      expect([value(t, "in"), value(t, "won"), value(t, "won-as"), value(t, "won:7"), value(t, "amount:30")]).toEqual([1, 1, "paid", 1, 49]);
    }
    const ask = await flowNamed("ask");
    expect(ask?.links).toEqual([{ as: "starts", to: "shop/flow/hear", name: "hear" }]);
    expect(value(ask, "started:hear")).toBe(1);
    expect(value(ask, "rate:s>q")).toBe(1);
  });
});

// Items put straight where a month of running would have left them.
const seed = async (name: string, space: string, n: number, each: (i: number) => { at: string; state: "done" | "theirs" | "stopped"; visits: string[]; took: string[]; won?: boolean }) => {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = each(i);
    const walker = { ...setOff("s", { who: "Secret Sam", said: "their private words" }, Date.now(), 1), at: x.at, visits: Object.fromEntries(x.visits.map((v) => [v, 1])), took: x.took };
    const made = await k.gtm.flows.start({ space, flow: name, signal: `event-${newId()}`, sort: "asked", name: "Someone asked", turn: 1, walker });
    if (!made) throw new Error("not started");
    await k.gtm.flows.save(made, { state: x.state, why: "", walker, due: null });
    if (x.won) await result(`f${made.id}`, "reply", space);
    ids.push(made.id);
  }
  return ids;
};
const REPLY = flow(starts("asked"), 'w["wait: Hear back, 3"]', 'q{"if: Did they reply?"}', 'y["note: Talk"]', 'l["note: Leave it"]', "s --> w", "w --> q", 'q -->|"replied"| y', 'q -->|"otherwise"| l');
const replies = (won: number) => (i: number) => ({ at: i < won ? "y" : "l", state: "done" as const, visits: ["s", "w", "q", i < won ? "y" : "l"], took: ["s>w", "w>q", `q>${i < won ? "y" : "l"}`], won: i < won });
const TEST = flow(starts("asked"), 'p["split: Which note, 50"]', 'a["wait: Short note, 1"]', 'b["wait: Long note, 1"]', 'n["note: Done"]', "s --> p", "p --> a", "p --> b", "a --> n", "b --> n");

describe("what they say from above", () => {
  it("says where people are lost, when it's enough of them", async () => {
    await on("reply", REPLY);
    await seed("reply", "shop", 40, replies(10));
    const t = await flowNamed("reply");
    expect(value(t, "leak")).toBe("q");
    expect(value(t, "leak-says")).toBe("30 of 40 stop at “Did they reply?”");
    expect([value(t, "on:q"), value(t, "ended:q"), value(t, "won"), value(t, "won-as")]).toEqual([10, 30, 10, "replied"]);
    const [next] = await look("", "next");
    expect(next).toMatchObject({ name: "30 of 40 stop at “Did they reply?”", links: [{ as: "rests on", to: "shop/flow/reply" }] });
    expect((next?.data as unknown as Move).press).toMatchObject([{ is: "want", act: "describe", on: "shop/flow/reply" }]);
  });

  it("offers the winner of two ways, and keeping it only redraws until it is turned on", async () => {
    await on("test", TEST);
    const way = (to: string, won: boolean) => ({ at: "n", state: "done" as const, visits: ["s", "p", to, "n"], took: ["s>p", `p>${to}`, `${to}>n`], won });
    await seed("test", "shop", 100, (i) => way("a", i < 40));
    await seed("test", "shop", 100, (i) => way("b", i < 5));
    const t = await flowNamed("test");
    expect(value(t, "race:p")).toBe("“Short note” wins");
    const can = t?.can?.find((c) => c.act === "take-winner");
    expect(can).toBeDefined();
    expect(((await look("", "next"))[0]?.data as unknown as Move).press).toMatchObject([{ is: "want", act: "take-winner" }, { is: "want", act: "turn-on", input: { a_day: 500, spend: 0, until: LATER } }]);
    expect(await k.want(k.claude, "take-winner", { box: "p", winner: "b" }, "shop/flow/test")).toMatchObject({ was: "refused" });
    expect(await k.want(k.claude, "take-winner", { box: "p", winner: "a" }, "shop/flow/test")).toMatchObject({ was: "done" });
    const after = await flowNamed("test");
    expect(String(value(after, "drawing"))).not.toContain("Long note");
    expect(String(value(after, "on-text"))).toContain("Long note");
    expect(after?.state?.id).toBe("changed");
    expect(troubles(readFlow(takeWay(TEST, "p", "a") ?? ""))).toEqual([]);
  });

  it("counts the last 7 and 30 days apart", () => {
    const gone = (day: string): Gone => ({ at: "y", live: false, left: false, visits: { s: 1 }, took: [], started: day, moved: day, paid: null, replied: day, money: [] });
    const t = tallyOf(readFlow(REPLY), [gone(TODAY), gone(addDays(TODAY, -6)), gone(addDays(TODAY, -7)), gone(addDays(TODAY, -40))], TODAY);
    expect([t.in, t.days[7].in, t.days[30].in, t.days[7].won]).toEqual([4, 2, 3, 2]);
  });

  it("lists who's on the way, briefly, at everything and at a product", async () => {
    await on("reply", REPLY);
    await seed("reply", "shop", 3, (i) => ({ at: "w", state: i ? "theirs" : "done", visits: ["s", "w"], took: ["s>w"] }));
    for (const at of ["", "shop"]) {
      const dots = await look(at, "step");
      expect(dots).toHaveLength(2);
      expect([value(dots[0], "box"), value(dots[0], "flow")]).toEqual(["w", "reply"]);
      expect(value(dots[0], "since")).toBeTruthy();
      expect(dots[0]?.more).toBeUndefined();
      expect(await look(at, "step", agent("Blind", []))).toEqual([]);
    }
    expect((await k.look({ at: "shop" })).groups.map((g) => g.kind)).not.toContain("step");
    expect(value((await k.look({ at: (await look("shop", "step"))[0]?.at ?? "" })).thing ?? undefined, "who")).toBe("Secret Sam");
  });
});

describe("what worked in one business", () => {
  let other: string;
  beforeEach(async () => {
    other = mkdtempSync(join(tmpdir(), "tract-other-"));
    cpSync(fileURLToPath(new URL("fixtures/strelva", import.meta.url)), join(other, "cafe"), { recursive: true });
    const f = join(other, "cafe", "strelva.tract");
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", "product: cafe"));
    await k.gtm.truth.register(join(other, "cafe"));
  });
  afterEach(() => rmSync(other, { recursive: true, force: true }));

  it("is offered to the next with counts and no one's name or words, and drawn there with nothing on", async () => {
    await on("reply", REPLY, "cafe");
    await seed("reply", "cafe", 30, replies(8));
    const [w] = await look("shop", "worked");
    expect(w?.says).toContain("8 of 30 replied");
    expect(w?.says).toContain("may not work here");
    expect(JSON.stringify(w)).not.toMatch(/Secret Sam|private words/);
    const can = w?.can?.find((c) => c.act === "use-here");
    const props = (can?.input as { properties: Record<string, { default: string }> }).properties;
    const input = Object.fromEntries(Object.entries(props).map(([key, v]) => [key, v.default]));
    const narrow: Speaker = { ...agent("Narrow"), reads: ["shop"] };
    expect(await look("shop", "worked", narrow)).toEqual([]);
    expect(await k.want(narrow, "use-here", input, w?.at)).toMatchObject({ was: "refused" });
    expect(await k.want(k.claude, "use-here", input, w?.at)).toMatchObject({ was: "done" });
    const here = await flowNamed("reply");
    expect([here?.state?.id, value(here, "drawing")]).toEqual(["drawing", REPLY]);
    expect(await look("shop", "worked")).toEqual([]);
  });

  it("warns where the same loop was tried and lost", async () => {
    await on("reply", REPLY, "cafe");
    await seed("reply", "cafe", 40, replies(0));
    await k.want(k.claude, "draw", { name: "again", text: REPLY });
    const t = await flowNamed("again");
    expect(value(t, "warn")).toMatch(/^Tried on .+: 40 in, none replied\.$/);
    const [w] = await look("shop", "worked");
    expect([w?.state?.id, w?.can]).toEqual(["lost", []]);
  });
});
