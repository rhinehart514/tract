// The shell's plain rules: what kind of thing was typed, what can be answered from the record at once,
// and the sums behind the instruments.

import { describe, expect, it } from "vitest";
import { answerOf, sayingOf, type Answerable } from "../web/src/lab/input/read.ts";
import { along, blocksOf, dayAt, dragShare, flowing, channelOf, logHeight, snapSpan } from "../web/src/environment/drawings/geometry.ts";
import { combines, dropOps } from "../web/src/environment/drawings/moves.ts";
import { hashOf, oldExperiments, placeIn, onCanvas } from "../web/src/now/where.ts";
import { beginOf } from "../web/src/lab/input/starting.ts";
import { movesBetween, rebalance } from "../web/src/business/together.ts";
import { answerOver, sentencesOf } from "../web/src/environment/drawings/answer.ts";
import { sentence } from "../web/src/lab/shell/words.ts";
import type { Surface } from "../src/core/workspace.ts";
import { axisOf, stepBefore, testable } from "../web/src/business/scale.ts";

const business: Answerable = {
  name: "Demo Bakery",
  steps: [
    { id: "visit", label: "Clicked through", number: { value: 640, days: 28, source: "Google search clicks" }, missing: null },
    { id: "paid", label: "Paid", number: null, missing: "Needs whatever takes the money." },
  ],
  holds: { says: "Nothing after the click is measured." },
  earns: { word: "Sold once", price: { amount: 295, per: "once" } },
};

describe("what was typed", () => {
  it("is a question when the record has a short answer", () => {
    for (const said of ["how many people clicked through?", "how much did we sell", "who asked about this", "which step is weakest", "what's holding it back", "did anyone pay"]) expect([said, sayingOf(said)]).toEqual([said, "question"]);
  });
  it("is an order when it's handed to an agent", () => {
    for (const said of ["have an agent research pest control", "ask Claude to draft a reply", "research what they charge", "draft the note", "look into why it fell", "go find ten inspectors"]) expect([said, sayingOf(said)]).toEqual([said, "agent"]);
  });
  it("is somewhere to work otherwise", () => {
    for (const said of ["find 100 buyers", "why did revenue fall", "improve conversion", "what should we charge", "compare business models", "get featured by journalists"]) expect([said, sayingOf(said)]).toEqual([said, "intent"]);
  });
  it("is answered from the step it names", () => {
    for (const said of ["how many clicked through", "how many clicks", "how many people visited", "what's our traffic", "how many came"]) expect([said, answerOf(said, business)?.says]).toEqual([said, "Clicked through: 640 in 28 days, from Google search clicks."]);
    for (const said of ["how many paid", "how many sales", "how much revenue", "how many customers", "how many bought"]) expect([said, answerOf(said, business)?.says]).toEqual([said, "Paid: not measured. Needs whatever takes the money."]);
    expect(answerOf("what's holding it back", business)?.says).toBe("Nothing after the click is measured.");
    expect(answerOf("what do we charge", business)?.says).toBe("Demo Bakery charges $295 once.");
    expect(answerOf("who is the best", business)).toBeNull();
  });
});

describe("the instruments", () => {
  it("draws counts on a log scale", () => {
    expect([logHeight(0, 100, 100), logHeight(100, 100, 100), logHeight(1, 1000000, 100)]).toEqual([0, 100, 6]);
  });
  it("works a channel back from the money", () => {
    const model = { months: 1, inputs: [{ id: "top", name: "Arrive", value: 1000 }, { id: "buy", name: "Buy", value: 0.01 }, { id: "price", name: "Price", value: 50 }], outputs: [{ id: "a", name: "Arrive", is: "top" }, { id: "b", name: "Bought", is: "top * buy" }, { id: "c", name: "Money", is: "b * price" }] };
    const c = channelOf(model);
    if (!c) throw new Error("no channel");
    const f = flowing(c, 1000, {});
    expect([f.counts, f.money, f.needs]).toEqual([[1000, 10], 500, [2000, 20]]);
    expect(flowing(c, 1000, { buy: 0.02 }).needs[0]).toBe(1000);
    expect(channelOf({ ...model, months: 12 })).toBeNull();
  });
  it("drags a share up and down, inside its ends", () => {
    expect([dragShare(0.01, -160), dragShare(0.5, -160), dragShare(0.01, 1000)]).toEqual([0.1, 1, 0.001]);
  });
  it("places a day, and finds it again", () => {
    expect(along("2026-11-06", "2026-11-01", "2026-11-11")).toBe(0.5);
    expect(dayAt("2026-11-01", "2026-11-11", 0.5)).toBe("2026-11-06");
  });
  it("lays wide things in rows and narrow ones side by side", () => {
    const blocks = blocksOf([12, 6, 6, 4, 12, 6], (w) => w, () => 1);
    expect(blocks.map((b) => (b.full ? b.full : b.columns?.map((c) => c.length)))).toEqual([12, [2, 1], 12, 6]);
    expect([snapSpan(3), snapSpan(7), snapSpan(11)]).toEqual([4, 6, 12]);
  });
  it("combines two of a kind and puts others side by side", () => {
    const a = { id: "a", shows: "list", name: "A", at: ["x/signal/1"] } as const;
    const b = { id: "b", shows: "list", name: "B", at: ["x/signal/2"] } as const;
    expect(combines({ ...a, at: [...a.at] }, { ...b, at: [...b.at] })).toBe(true);
    expect(dropOps([{ ...a, at: [...a.at] }, { ...b, at: [...b.at] }], "b", "a", "before")).toContainEqual({ move: "b", after: null });
  });
});

describe("where you are", () => {
  it("names the level and the way out", () => {
    expect(placeIn("#/").level).toBe("portfolio");
    expect(placeIn("#/in/demo-bakery")).toMatchObject({ level: "business", space: "demo-bakery", out: "#/" });
    expect(placeIn("#/in/demo-bakery?at=workspace/x")).toMatchObject({ level: "workspace", id: "x", out: "#/in/demo-bakery" });
    expect(placeIn(hashOf("demo-bakery/workspace/pricing"))).toMatchObject({ level: "workspace", id: "pricing" });
    // Kept links to screens that are gone land on the business, close up on what they were about.
    expect(placeIn("#/in/demo-bakery?at=part%2Fprice")).toMatchObject({ level: "business", space: "demo-bakery", part: "price" });
    expect(placeIn("#/in/demo-bakery?at=part%2Fway%3Agoogle-search")).toMatchObject({ level: "business", part: "way:google-search" });
    expect(placeIn("#/in/demo-bakery?at=system-step%2Fpay")).toMatchObject({ level: "business", part: "pay" });
    expect(placeIn("#/in/demo-bakery?at=system%2Fmain")).toMatchObject({ level: "business", whole: true });
    expect(placeIn(oldExperiments("#/in/demo-bakery?at=experiments&step=pay&what=x") ?? "")).toMatchObject({ level: "business", part: "pay" });
    expect(placeIn(oldExperiments("#/in/demo-bakery?at=experiments") ?? "")).toMatchObject({ level: "business", id: "What are we trying" });
    expect(oldExperiments("#/in/demo-bakery?at=env%2Fpeople")).toBeNull();
    expect(placeIn(hashOf("demo-bakery/flow/new"))).toMatchObject({ level: "flow", id: "new" });
    expect(placeIn(hashOf("demo-bakery/person/said-1"))).toMatchObject({ level: "thing", id: "demo-bakery/person/said-1" });
    expect(placeIn("#/in/demo-bakery?at=%2Fprices")).toMatchObject({ level: "thing", id: "demo-bakery/page/%2Fprices" });
    expect(placeIn("#/in/demo-bakery?at=env%2Fpeople")).toMatchObject({ level: "numbers", space: "demo-bakery", out: "#/in/demo-bakery" });
    expect(["#/in/demo-bakery", "#/in/demo-bakery?at=flow%2Fx", "#/in/demo-bakery?at=env%2Fpeople", "#/"].map((h) => onCanvas(placeIn(h)))).toEqual([true, true, false, false]);
    expect(placeIn("#/in/demo-bakery/s/settings")).toMatchObject({ level: "business" });
    expect(placeIn("#/waiting").level).toBe("portfolio");
    expect(placeIn("#/agents").level).toBe("agents");
  });
});

describe("starting a business from the input", () => {
  it("knows an address, a folder and a sentence, and leaves the rest alone", () => {
    expect(beginOf("rodentradar.com")).toMatchObject({ kind: "site", url: "https://rodentradar.com", name: "Rodentradar" });
    expect(beginOf("https://www.example.co/pricing")).toMatchObject({ kind: "site", name: "Example" });
    expect(beginOf("~/code/kitshop")).toMatchObject({ kind: "folder", name: "Kitshop" });
    for (const words of ["Start a business that walks dogs in Buffalo", "I want to sell mouse traps to landlords", "I'd like to build a booking tool", "A service that reads invoices", "New business: fresh bread on Fridays", "please launch a company for lawn care"])
      expect(beginOf(words), words).toMatchObject({ kind: "words" });
    for (const other of ["Why did traffic fall?", "Start three experiments", "Find 100 buyers", "Improve conversion", "How do I get to $5,000 a month", "What did they pay"]) expect(beginOf(other), other).toBeNull();
  });
});

describe("moving the day's agent money", () => {
  it("never splits more than the day, and gives up what the others hold in proportion", () => {
    expect(rebalance({}, "a", 2, 5)).toEqual({ a: 2 });
    expect(rebalance({ a: 4, b: 1 }, "c", 2.5, 5)).toEqual({ a: 2, b: 0.5, c: 2.5 });
    expect(rebalance({ a: 4 }, "b", 9, 5)).toEqual({ a: 0, b: 5 });
  });
  it("gives up before it takes, so there's room", () => {
    expect(movesBetween({ a: 4 }, { a: 2, b: 3 })).toEqual([{ space: "a", usd: 2, was: 4 }, { space: "b", usd: 3, was: 0 }]);
  });
});

describe("what's tried on a step", () => {
  const path = { steps: [{ id: "shown", route: "main" }, { id: "visit", route: "main" }, { id: "pay", route: "main" }, { id: "found", route: "reach" }] } as unknown as Parameters<typeof stepBefore>[0]["path"];
  it("needs a step before it on the same way", () => {
    expect(["shown", "visit", "pay", "found"].map((id) => stepBefore({ path }, id)?.id ?? null)).toEqual([null, "shown", "visit", null]);
    expect(testable({ path }, path.steps)?.id).toBe("visit");
  });
  it("shares one axis that holds the highest of them", () => expect(axisOf([{ high: 0.04, came: null }], 0.019)).toBe(0.05));
});

describe("the sentence over a workspace", () => {
  const surface = (over: Partial<Surface>): Surface => ({ id: "s", shows: "list", name: "S", ...over }) as Surface;
  const broke = { step: "shown", is: "broke" as const, says: "Google mostly stopped showing it.", why: [], wouldTell: null, also: [] };
  const dark = { ...broke, is: "dark" as const, says: "Nothing after that is measured." };
  it("is the plain answer for whatever leads", () => {
    const would = [{ id: "would" as const, asks: "", weight: 1, from: "here" as const, why: "$5,000 a month is 17 sales a month at $295. About 773 get here." }];
    expect(answerOver(surface({ id: "would", shows: "model" }), would, dark)).toBe("$5,000 a month is 17 sales a month at $295.");
    expect(answerOver(surface({ id: "ways", shows: "model", says: "Once: $5 a month. Monthly never passes sold-once." }), [], dark)).toBe("Monthly never passes sold-once.");
    expect(answerOver(surface({ as: "timeline", says: "The numbers." }), [], broke)).toBe(broke.says);
    expect(answerOver(surface({ shows: "system" }), [], dark)).toBe(dark.says);
    expect(answerOver(surface({ shows: "compare", name: "5 tests ready to try", says: "Nobody has said what any of these will come to." }), [], dark)).toBe("5 tests ready to try, and nobody has said yet what any of them will come to.");
    const asked = [{ id: "asked" as const, asks: "", weight: 1, from: "people" as const, why: "None of the 47 found is marked as written to, so nobody has answered." }];
    expect(answerOver(surface({ shows: "proof", says: "6 claims competing." }), asked, dark)).toBe("6 claims competing, and none of the 47 found is marked as written to, so nobody has answered.");
    expect(answerOver(surface({ shows: "preview", says: "Change it on a branch. It should move “Tried it”." }), [], dark, true)).toBe("It should move “Tried it”, which nothing measures yet.");
    expect(answerOver(undefined, [], dark)).toBe("");
  });
  it("keeps a number with a point whole, and capitals the words used as a title", () => {
    expect(sentencesOf("Clicked 3.3 in 100 times. Worth one try.")).toEqual(["Clicked 3.3 in 100 times.", "Worth one try."]);
    expect(sentence("find 100 buyers")).toBe("Find 100 buyers");
  });
});
