// A flow that starts with a list: each one on it goes through once, the letter starts from the words on
// the box, and a box that looks after the list puts who it finds on it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startingHere, takeWay } from "../src/core/growth.ts";
import { flowsOnce } from "../src/env/engine.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { agent, flowkit, LATER, tracts, type Kit } from "./flowkit.ts";

const HOTELS = "Hotel,Rooms,Paid,Website\nThe Curtiss,68,yes,curtiss.example\nHotel Henry,88,,henry.example\nThe Mansion,28,,mansion.example";
const DRAWN = `flowchart LR
  hotels(["signal: Hotels in Buffalo / row"])
  big{"if: Worth it?"}
  write[["agent: Writer / write two lines to each / as they come / asks first"]]
  paid{"if: Did they pay?"}
  price["price: A month, 49"]
  skip["note: Skip"]
  hotels --> big
  big -->|"rooms over 50"| write
  big -->|"otherwise"| skip
  write --> price
  price --> paid
  paid -->|"paid"| skip
  paid -->|"otherwise"| skip
  %% holds hotels hotels-csv
  %% says write "Hi {name}, it's {price} a month."`;

let t: Kit;
let ran: string[];
beforeEach(async () => {
  t = await flowkit();
  ran = [];
  await t.want(t.person, "import", { text: HOTELS, name: "hotels.csv" });
});
afterEach(async () => t.close());
const runner = { name: "Claude", run: (r: { instruction: string }) => Promise.resolve(void ran.push(r.instruction)), stop: () => undefined } as unknown as AgentRunner;
const pass = (now = Date.now()) => flowsOnce(t.gtm, t.env, runner, now);
const held = async () => (await t.gtm.brought.list("shop"))[0]?.id ?? "";
const drawn = async (text = DRAWN) => text.replace("hotels-csv", await held());
const on = async (text: string, a_day = 50) => {
  await t.want(t.claude, "draw", { name: "Welcome", text });
  return t.yes(await t.want(t.claude, "turn-on", { text, a_day, spend: 20, until: LATER }, t.FLOW));
};
const items = () => t.gtm.flows.items("shop", { flow: "welcome" });

describe("a flow that starts with a list", () => {
  it("takes each one through once, by what the list says, and starts from the words on the box", async () => {
    await on(await drawn());
    await pass();
    const all = await items();
    expect(all.map((i) => [i.name, i.walker.at]).sort()).toEqual([["Hotel Henry", "write"], ["The Curtiss", "write"], ["The Mansion", "skip"]]);
    // "Paid" on somebody's spreadsheet isn't money that came.
    expect(all.every((i) => i.walker.facts.Paid === undefined && i.walker.facts.paid === undefined)).toBe(true);
    await pass();
    expect(await items()).toHaveLength(3);
    expect(ran[0]).toContain("Hi {name}, it's $49 a month.");
    expect(ran[0]).toContain("Rooms: 68");
    // Somebody else's words about somebody: never with the web and files open.
    expect(ran[0]).not.toContain(" with all tools");
  });
  it("is opened at the row, and only by who may see people", async () => {
    await on(await drawn());
    await pass();
    const steps = await t.list("step");
    const to = steps.find((s) => s.name === "The Curtiss")?.links?.find((l) => l.as === "about")?.to;
    expect(to).toBe(`shop/item/${await held()}.1`);
    expect((await t.thing(to ?? "")).name).toBe("The Curtiss");
    expect(await t.list("step", agent("Other", []))).toHaveLength(0);
  });
  it("stays inside what it may take in a day", async () => {
    await on(await drawn(), 2);
    await pass();
    expect((await items()).map((i) => i.name).sort()).toEqual(["Hotel Henry", "The Curtiss"]);
  });
  it("can't be turned on with no list, or one that's gone", async () => {
    const none = DRAWN.replace("  %% holds hotels hotels-csv\n", "");
    await t.want(t.claude, "draw", { name: "Welcome", text: none });
    expect(await t.want(t.claude, "turn-on", { text: none, a_day: 5, spend: 1, until: LATER }, t.FLOW)).toMatchObject({ was: "refused", says: expect.stringContaining("nobody on it") });
    await t.want(t.claude, "draw", { text: DRAWN.replace("hotels-csv", "nothing") }, t.FLOW);
    expect(await t.want(t.claude, "turn-on", { text: DRAWN.replace("hotels-csv", "nothing"), a_day: 5, spend: 1, until: LATER }, t.FLOW)).toMatchObject({ was: "refused", says: expect.stringContaining("isn't here any more") });
  });
  it("doesn't take its people along to another business, or lose its words to a winner", () => {
    expect(startingHere(DRAWN, new Set()).text).not.toContain("holds");
    expect(startingHere(DRAWN, new Set()).text).toContain("%% says write");
    const split = DRAWN.replace("hotels --> big", 's["split: Two, 50"]\n  hotels --> s\n  s --> big\n  s --> skip');
    expect(takeWay(split, "s", "big")?.match(/%% says write/g)).toHaveLength(1);
  });
});

describe("a box that looks after the list", () => {
  const FIND = (how: string) => `flowchart LR
  monday(["signal: Every day / day"])
  find[["agent: Finder / find more hotels / as they come / ${how}"]]
  hotels(["signal: Hotels / row"])
  n["note: N"]
  monday --> find
  hotels --> n
  find -.- hotels
  %% holds hotels hotels-csv`;
  const found = { says: "Found two.", rows: [{ name: "Hotel Lafayette", url: "https://lafayette.example", Rooms: 57, Owner: "R. Termini" }, { name: "the curtiss" }] };
  const back = async () => {
    const [w] = await t.gtm.flows.wakes("shop", { state: ["taken"] });
    return t.want(tracts, "hand-back", found, `shop/wake/${w?.id ?? 0}`);
  };
  it("adds who it finds, once each, and they go through too", async () => {
    await on(await drawn(FIND("on its own")));
    await pass();
    expect(ran[0]).toContain("You look after the list");
    expect(await back()).toMatchObject({ was: "done" });
    await pass();
    const s = await t.gtm.brought.read("shop", await held());
    expect(s?.items.map((i) => i.name)).toEqual(["The Curtiss", "Hotel Henry", "The Mansion", "Hotel Lafayette"]);
    expect(s?.fields.map((f) => f.label)).toContain("Owner");
    await pass();
    expect((await items()).map((i) => i.name)).toContain("Hotel Lafayette");
  });
  it("waits for a yes over who they are where it asks first", async () => {
    await on(await drawn(FIND("asks first")));
    await pass();
    await back();
    await pass();
    expect((await t.gtm.brought.read("shop", await held()))?.items).toHaveLength(3);
    const ask = (await t.list("waiting"))[0];
    expect(JSON.stringify(ask)).toContain("Hotel Lafayette");
  });
  it("refuses them from a box that looks after nothing", async () => {
    await on(await drawn());
    await pass();
    expect(await back()).toMatchObject({ was: "refused", says: expect.stringContaining("looks after a list") });
  });
});
