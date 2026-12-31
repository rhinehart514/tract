// What an intent composes: the business the words mean, one instrument that answers it with a few
// beside, and what a sentence a business is started with becomes.

import { describe, expect, it } from "vitest";
import { readIntent } from "../src/core/intent.ts";
import { composeIntent, type Shelf } from "../src/core/intentenv.ts";
import { saidItThemselves } from "../src/core/relationships.ts";
import { findDecisions } from "../src/core/decide.ts";
import { oneYes } from "../src/env/kinds.ts";
import { systemOf, type SystemFacts } from "../src/core/systemread.ts";
import { describes } from "../src/env/ideas.ts";

const TODAY = "2026-12-30";
const days = (perDay: number) => Array.from({ length: 56 }, (_, i): [string, number] => [new Date(Date.parse("2026-11-05") + i * 86_400_000).toISOString().slice(0, 10), perDay]);
const shelf = (space: string, name: string, over: Partial<SystemFacts> = {}): Shelf => ({
  space,
  name,
  system: systemOf({ space, name, today: TODAY, words: { offer: "A kit, $295.", price: "", promise: "", audiences: [], claims: [] }, cards: [], series: ["views", "clicks"].map((metric) => ({ source: "Google search", metric, days: days(20), through: TODAY })), results: [], reach: null, fell: [], acting: {}, sets: [], aims: [], assumptions: [], experiments: [], ...over }),
  people: [], pages: [], changes: [], breaks: [], copy: [], bets: [], hypotheses: [], facts: [], cards: [], ideas: [], sites: [], payments: 0, spent: 0,
});
const two = [shelf("larkspur-works", "Larkspur Works"), shelf("kestrel", "Kestrel")];
const compose = (text: string, shelves = two, context: string | null = "kestrel") => composeIntent(readIntent(text, TODAY), shelves, { context, stage: { daily: 5, left: 5 } });

describe("which business, when the words say", () => {
  it.each(["why did Larkspur traffic drop", "larkspurworks traffic fell", "what happened to Larkspr clicks"])("beats the one being looked at: %s", (text) => {
    expect(compose(text).spaces).toEqual([{ space: "larkspur-works", name: "Larkspur Works", why: "you named it" }]);
  });
  it("says so when a word fits several, and takes neither", () => {
    const c = compose("why did Larkspur traffic drop", [shelf("larkspur-works", "Larkspur Works"), shelf("larkspur-bread", "Larkspur Bread")], null);
    expect(c.spaces[0]?.why).not.toBe("you named it");
    expect(c.unsure).toContain("fits Larkspur Works and Larkspur Bread");
    expect(c.understood).toContain(c.unsure);
  });
});

describe("one instrument and a few beside", () => {
  const drawn = (c: ReturnType<typeof compose>) => c.surfaces.filter((s) => s.id === "system" || s.id === "around-step" || s.id === "would");
  it("draws the system once when the aim is already on record", () => {
    const c = compose("how do we get to $5,000 a month", [shelf("kestrel", "Kestrel", { aims: [{ says: "$5,000 a month", date: null, by: "You", person: true, day: null }] })]);
    expect(drawn(c).map((s) => s.id)).not.toContain("would");
    expect(drawn(c)).toHaveLength(1);
  });
  it("draws the working back instead when the aim was only just said", () => {
    expect(drawn(compose("how do we get to $5,000 a month", [two[1] as Shelf])).map((s) => s.id)).toEqual(["would"]);
  });
  it.each(["Find the fastest credible path to $5,000 MRR", "Run five growth experiments", "Improve conversion", "where should I spend this weekend"])("never more than four beside the first: %s", (text) => {
    const c = compose(text, two, null);
    expect(c.surfaces.length).toBeLessThanOrEqual(5);
    expect(new Set([...c.surfaces, ...c.held].map((s) => s.id)).size).toBe(c.surfaces.length + c.held.length);
  });
});

describe("who said it, and what a starting sentence is", () => {
  it("counts a person speaking, never a company or a listing", () => {
    expect(saidItThemselves("person", ["r/somewhere"])).toBe(true);
    expect(saidItThemselves("company", ["r/somewhere"])).toBe(false);
    for (const where of ["Angi listing", "InterNACHI directory", "Company website"]) expect(saidItThemselves("person", [where])).toBe(false);
  });
  it("reads a description apart from a request", () => {
    for (const s of ["A business that walks dogs for night-shift nurses", "I want to start a company selling seed kits", "Sell bread to offices"]) expect(describes(s)).toBe(true);
    for (const s of ["Find something small bakeries would pay for", "How do we reach 100 buyers"]) expect(describes(s)).toBe(false);
  });
});

describe("people who are only on file", () => {
  const find = (id: number, sourceName: string) => ({ id, kind: "community", title: "t", evidence: "words", sourceName, themes: ["slow loading"] });
  it("never says a listing asked about anything", () => {
    const [mixed] = findDecisions([find(1, "reddit"), find(2, "Angi listing"), find(3, "Company website")], []).items;
    expect(mixed).toMatchObject({ title: "1 person asked about slow loading, and 2 more are on file", ref: { listed: [2, 3] } });
    const [none] = findDecisions([find(4, "HomeAdvisor"), find(5, "A trade directory")], []).items;
    expect(none?.title).toBe("2 on file about slow loading");
    expect(oneYes([mixed, none].flatMap((t) => t ?? []))[0]?.title).toBe("1 more person said something you could answer, and 4 more are on file");
  });
});

describe("asked for something Cofork doesn't do, it says so and makes nothing", () => {
  it.each(["email everyone for me right now", "Send the emails to all of them", "please text my leads today", "post this to reddit for me", "charge the customers $20", "can you publish it now"])("an act in the world: %s", (text) => {
    const c = compose(text);
    expect(c.refuses).toBeTruthy();
    expect(c.surfaces).toEqual([]);
  });

  it.each(["undo that", "please undo the last change", "delete the Kestrel business", "remove this", "take it back", "get rid of that page"])("taking something back: %s", (text) => {
    expect(compose(text).refuses).toBeTruthy();
  });

  it.each(["Should I email them monthly?", "call with a customer tomorrow", "add a delete button to the page", "what would it take to get 100 buyers"])("not taken for an order: %s", (text) => {
    expect(compose(text).refuses).toBeUndefined();
  });
});

describe("money asked about or asked for", () => {
  it.each(["Is anyone paying me yet", "did anyone pay?", "how much money have I made", "have we had any sales?", "has anybody bought it yet"])("no counted payment is said as none counted: %s", (text) => {
    const c = compose(text, two, null);
    expect(c.payment).toBe(true);
    expect(c.answer).toMatch(/No payment is counted for any business/);
  });

  it.each(["I want $5,000 MRR by March", "get me to $5k recurring", "$5,000 ARR please", "reach 5000 dollars MRR", "how do I get $5,000 in monthly recurring revenue"])("recurring money is answered in subscribers: %s", (text) => {
    expect(compose(text).answer).toMatch(/subscribers paying at once/);
  });

  it.each(["sell 10 rat kits a month", "I want 10 starter kits sold", "get 10 new customers", "10 more sales this month", "find 10 paying buyers"])("how many is read with a word between: %s", (text) => {
    expect(readIntent(text, TODAY).aim?.amount).toBe(10);
    expect(readIntent(text, TODAY).unread).toBe(false);
  });
});
