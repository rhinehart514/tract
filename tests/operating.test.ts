// The business as it works (src/core/operating.ts), what's asked of it in words (src/core/view.ts), and where
// its parts go (web/src/business/places.ts), from facts alone.

import { describe, expect, it } from "vitest";
import { addDays } from "../src/core/dates.ts";
import { asOf, folded, modelOf, MOST, movedBetween, worst, type BusinessFacts, type LoopFact, type Model, type Went } from "../src/core/operating.ts";
import { LENSES, project, readAsk, readTweak, viewOf, type Lens } from "../src/core/view.ts";
import { arrange, PHONE, type Slot } from "../web/src/business/places.ts";
import { hear, worthAsking } from "../web/src/business/say.ts";
import { hashOf, placeIn } from "../web/src/now/where.ts";
import { barePath } from "./bare.ts";

const TODAY = "2026-12-30";
const ago = (n: number) => addDays(TODAY, -n);
const went = (w: Partial<Went> = {}): Went => ({ day: ago(10), moved: ago(8), live: false, waits: false, via: null, root: "Market stall", paid: null, replied: null, got: false, left: false, money: [], ...w });
const loop = (l: Partial<LoopFact> & { id: string }): LoopFact => ({ at: `shop/flow/${l.id}`, name: l.id, is: "on", since: ago(40), starts: [], tells: [], sells: false, spreads: false, went: [], limits: { a_day: 5, spend: 0, spent: 0, until: ago(-30), asks: true }, cost: 0, lost: null, races: [], ...l });
const sale = (id: number, value = 80, day = ago(7)) => ({ id, day, value });
// 20 come, 10 are asked to pay, 5 do, and buyers are asked for a friend.
const sales = [1, 2, 3, 4, 5].map((n) => sale(n));
const shop: BusinessFacts = {
  space: "shop", name: "Shop", today: TODAY, unit: "$",
  sells: { promise: "Cakes by Saturday", offer: "Party cakes", price: "$80", who: [{ id: "parents", who: "Parents" }] },
  ways: [],
  loops: [
    loop({ id: "meet", name: "Market stall", starts: [{ sort: "sign-up", says: "Market stall" }], tells: ["quote"], went: Array.from({ length: 20 }, (_, i) => went({ replied: i < 10 ? ago(8) : null })) }),
    loop({ id: "quote", name: "Quotes", starts: [{ sort: "quote", says: "Quote" }], tells: ["payment"], sells: true, went: Array.from({ length: 10 }, (_, i) => went({ via: "meet", paid: i < 5 ? ago(7) : null, money: i < 5 ? [sale(i + 1)] : [] })) }),
    loop({ id: "friend", name: "Ask for a friend", starts: [{ sort: "payment", says: "Paid" }], spreads: true, went: Array.from({ length: 5 }, (_, i) => went({ via: "quote", day: ago(6), moved: ago(5), replied: i < 2 ? ago(5) : null })) }),
  ],
  took: sales, said: [], tries: [], rules: [], agents: 10, aDay: 5, changes: [], path: barePath(TODAY),
};
const said = (is: "each" | "month" | "ads" | "limit" | "needs", value: number | null, more = {}) => ({ id: is, is, name: is, value, per: "month" as const, by: "you", day: ago(20), ...more });
const part = (m: Model, id: string) => m.parts.find((p) => p.id === id);
const line = (m: Model, id: string) => m.money.lines.find((l) => l.id === id)?.num;

describe("the business, whatever it's shown as", () => {
  const m = modelOf(shop);
  it("isn't a line: buyers send friends, so it goes round", () => {
    expect(m.rounds).toHaveLength(1);
    expect(m.rounds[0]?.parts).toEqual(expect.arrayContaining(["who:parents", "loop:meet", "loop:quote", "loop:friend"]));
    expect(m.rounds[0]?.says).toContain("2 people");
  });
  it("doesn't call it a loop when nobody is asked for a friend", () => expect(modelOf({ ...shop, loops: shop.loops.slice(0, 2) }).rounds).toEqual([]));
  it("ties only parts that are there", () => {
    const ids = new Set(m.parts.map((p) => p.id));
    expect(ids.size).toBe(m.parts.length);
    for (const t of m.ties) expect([ids.has(t.a), ids.has(t.b)]).toEqual([true, true]);
  });
  it("says what it can't know rather than guessing", () => {
    expect(line(m, "in")).toMatchObject({ v: 400, is: "counted" });
    expect(line(m, "left")).toMatchObject({ v: null, is: "unknown" });
    expect(m.money.most).toBe(390);
    expect(modelOf({ ...shop, took: [], loops: [] }).money.lines[0]?.num).toMatchObject({ v: null, is: "unknown" });
  });
  it("keeps somebody's word as somebody's word in every sum it's in", () => {
    const k = modelOf({ ...shop, said: [said("each", 30), said("month", 50, { name: "Rent" })] });
    expect(line(k, "make")).toMatchObject({ v: 200, is: "assumed", from: "your number" });
    expect(line(k, "left")).toMatchObject({ v: 190, is: "assumed" });
    expect(line(k, "in")?.is).toBe("counted");
    expect(k.money.each.left).toMatchObject({ v: 48, is: "assumed" });
    expect(worst("counted", "set")).toBe("set");
  });
  it("takes the last word, and lets one be taken back", () => {
    expect(line(modelOf({ ...shop, said: [said("each", 30), said("each", 40)] }), "make")?.v).toBe(200);
    expect(line(modelOf({ ...shop, said: [said("each", 30), said("each", null, { gone: true })] }), "make")?.v).toBeNull();
  });
  it("shows money nothing here brought as its own line", () => {
    const k = modelOf({ ...shop, took: [...sales, sale(99, 60)] });
    expect(k.ties.find((t) => t.a === "offer" && t.b === "money")?.n.v).toBe(60);
  });
  it("is held back by what it can make, once that's nearly full", () => {
    expect(modelOf({ ...shop, said: [said("limit", 5, { name: "Oven" })] }).holds?.says).toContain("Oven is nearly full");
    expect(modelOf({ ...shop, said: [said("limit", 500, { name: "Oven" })] }).holds?.part).toBe("loop:meet");
  });
});

describe("another day", () => {
  it("only knows what had happened by then", () => {
    const m = modelOf(asOf(shop, ago(9)));
    expect(line(m, "in")?.v).toBeNull();
    expect(part(m, "loop:meet")?.nums.find((n) => n.id === "in")?.v).toBe(20);
    expect(part(m, "loop:meet")?.nums.find((n) => n.id === "won")?.v).toBe(0);
    expect(part(m, "loop:meet")?.nums.find((n) => n.id === "live")?.v).toBe(20);
    expect(asOf(shop, TODAY)).toBe(shop);
  });
  it("says which of people, share and price moved, and never why", () => {
    const more = { ...shop, took: [...sales, sale(6, 80, ago(40))] };
    const d = movedBetween(modelOf(asOf(more, ago(30))), modelOf(more));
    expect(d.says).toBe("$400 came in over 30 days, against $80 in the 30 before.");
    expect(d.moved[0]?.says).toContain("20 people came, against 0");
    expect(JSON.stringify(d)).not.toMatch(/because|caused/i);
  });
});

describe("thousands of things", () => {
  const many = (n: number): BusinessFacts => ({ ...shop, loops: Array.from({ length: n }, (_, i) => loop({ id: `l${i}`, starts: [{ sort: `s${i}`, says: `Way ${i}` }], tells: i % 4 === 3 ? [] : [`s${i + 1}`], went: [went({ root: `Way ${i - (i % 4)}` })] })) });
  it("fold into a few parts, and every one is still in there", () => {
    const m = modelOf(many(400));
    const f = folded(m);
    const loops = f.parts.filter((p) => p.kind === "loop");
    expect(loops.length).toBeLessThanOrEqual(MOST.loop);
    expect(f.parts.length).toBeLessThan(20);
    expect(loops.flatMap((p) => (p.of.length ? p.of : [p.id])).sort()).toEqual(m.parts.filter((p) => p.kind === "loop").map((p) => p.id).sort());
    expect(loops.reduce((n, p) => n + (p.nums.find((x) => x.id === "in")?.v ?? 0), 0)).toBe(400);
    const ids = new Set(f.parts.map((p) => p.id));
    for (const t of f.ties) expect(ids.has(t.a) && ids.has(t.b)).toBe(true);
  });
  it("open again, one at a time", () => {
    const m = modelOf(many(40));
    const first = folded(m).parts.find((p) => p.kind === "loop" && p.of.length > 1);
    expect(folded(m, new Set([first?.id ?? ""])).parts.some((p) => p.id === first?.id)).toBe(false);
  });
  it("leave a small business alone", () => expect(folded(modelOf(shop)).parts).toEqual(modelOf(shop).parts));
});

const ASKS: Record<Exclude<Lens, "whole">, string[]> = {
  across: ["Replicate what worked here across my other businesses", "use what works in my other businesses", "do this in all my companies", "roll this out", "would it work in every business"],
  rules: ["What can agents do without me", "what are agents allowed to change", "show me the guardrails", "who can spend money here", "what permissions are there"],
  why: ["Explain why this commercial strategy stopped working", "why did sales drop", "what went wrong in December", "sales fell", "it isn't working any more", "figure out what happened"],
  ways: ["Try three different offers", "compare two prices", "which offer wins", "what are we testing", "show the experiments", "run four different strategies side by side"],
  people: ["Find another customer segment", "who else would buy", "find me new customers", "who is it for", "look for a different audience"],
  reach: ["Double revenue without increasing fulfillment costs", "get to $10k a month", "how do we grow", "make more money", "triple sales", "sell more"],
  money: ["What's left after costs", "where does the money go", "what are my margins", "are we profitable", "what do we spend"],
};
describe("what they're after", () => {
  for (const [lens, asks] of Object.entries(ASKS)) it.each(asks)(`${lens}: %s`, (t) => expect(readAsk(t).lens).toBe(lens));
  it("hears what has to stay where it is", () => {
    for (const t of ["double revenue without increasing fulfillment costs", "double sales without making more", "twice the revenue while keeping delivery costs flat", "grow revenue without hiring", "triple sales but don't raise production costs"]) expect([t, readAsk(t).keep.includes("make")]).toEqual([t, true]);
    expect(readAsk("double sales without more ads").keep).toEqual(["get"]);
  });
  it("hears how much", () => {
    expect(readAsk("double it")).toMatchObject({ times: 2 });
    expect(readAsk("get to $10,000 a month")).toMatchObject({ target: 10_000, times: null });
    expect(readAsk("reach $2k a month")).toMatchObject({ target: 2000 });
    expect(readAsk("try three different offers").many).toBe(3);
  });
});

describe("a change said in words", () => {
  const m = modelOf({ ...shop, said: [said("each", 30)] });
  it.each([["raise the price to $95", 95], ["charge $95", 95], ["what if it cost buyers a price of $95", 95], ["put the price up by $15", 95], ["increase the price by 25%", 100], ["lower the price to 60", 60], ["double the price", 160]])("%s", (t, now) => expect(readTweak(t, m)).toMatchObject({ of: "price", was: 80, now }));
  it.each([["what if it cost $20 to make", 20], ["making one costs $20", 20], ["cut ingredient costs by $10", 20], ["ingredients go up 10%", 33], ["make each for $20", 20]])("%s", (t, now) => expect(readTweak(t, m)).toMatchObject({ of: "make", now }));
  it.each(["what if twice as many people came", "double the visitors", "2x the customers from the market stall", "20 more people", "100% more people"])("%s", (t) => expect(readTweak(t, m)).toMatchObject({ of: "people", was: 20, now: 40 }));
  it.each(["turn off the quotes", "what if we stop quotes", "drop quotes", "without quotes", "get rid of the quotes"])("%s", (t) => expect(readTweak(t, m)).toMatchObject({ of: "stop", part: "loop:quote" }));
  it("is about what's picked when it says nothing else", () => {
    for (const t of ["make it $95", "to 95", "what about $95", "try $95", "$95"]) expect([t, readTweak(t, m, "price")?.now]).toEqual([t, 95]);
  });
  it("is never counted, and says what it rests on", () => {
    const t = readTweak("raise the price to $100", m);
    if (!t) throw new Error("not heard");
    const p = project(m, t);
    expect(p.now.in).toMatchObject({ v: 500, is: "projected" });
    expect(p.now.left).toMatchObject({ v: 340, is: "projected" });
    // 50 left from each now, 70 then: 72 in 100 have to stay.
    expect(p.says).toContain("72 of every 100");
    expect(p.rests.join(" ")).toContain("Nobody has been asked");
  });
  it("leaves what's sold at another price alone", () => {
    const two = modelOf({ ...shop, took: [...sales, sale(6, 300), sale(7, 300)], loops: [...shop.loops, loop({ id: "big", name: "Weddings", sells: true, went: [went({ paid: ago(7), money: [sale(6, 300), sale(7, 300)] })] })], said: [said("each", 30)] });
    const t = readTweak("raise the price to $100", two);
    const p = t && project(two, t);
    expect(p?.now.in.v).toBe(1100);
    expect(p?.now.sold.v).toBe(7);
    expect(p?.says).toContain("72 of every 100");
  });
  it("stops at what can be made", () => {
    const k = modelOf({ ...shop, said: [said("limit", 6, { name: "Oven" })] });
    const t = readTweak("what if twice as many people came", k);
    expect(t && project(k, t).now.sold.v).toBe(6);
  });
  it("leaves out what would take making more when that has to hold", () => {
    const l = viewOf(shop, "double revenue without increasing fulfillment costs").levers?.levers ?? [];
    expect(l.filter((x) => x.works).map((x) => x.id)).toEqual(["price"]);
  });
});

describe("a sentence typed on it", () => {
  const m = modelOf(shop);
  it.each(["sell it to offices", "try it with offices", "what if we sell to offices", "offer this to offices", "pitch it to offices"])("starts beside: %s", (t) => expect(hear(t, m, null)).toMatchObject({ is: "branch", input: { buyer: "Offices" } }));
  it.each(["thank people after they buy", "remind buyers the day before", "follow up when someone goes quiet", "ask everyone for a review", "send a birthday note every year"])("is drawn: %s", (t) => expect(hear(t, m, null)).toMatchObject({ is: "draw", on: null }));
  it.each(["wait five days instead", "make it friendlier", "ask for the date first", "add a reminder", "shorter words"])("changes the one picked: %s", (t) => expect(hear(t, m, "loop:meet")).toMatchObject({ is: "draw", on: "shop/flow/meet" }));
  it("is only looked at when it's a question or a what-if", () => {
    for (const t of [...worthAsking(m), ...Object.values(ASKS).flat(), "raise the price to $95"]) expect([t, hear(t, m, null)?.is]).toEqual([t, "look"]);
    expect(hear("  ", m, null)).toBeNull();
    expect(hear("$95", m, "price")).toEqual({ is: "look", id: "price~$95" });
  });
  it("has an address that comes back the same", () => {
    const id = "raise the price to $98, 50% & more?";
    expect(placeIn(hashOf(`shop/view/${id}`))).toMatchObject({ level: "business", space: "shop", id });
    expect(placeIn("#/in/shop?at=business%2Fnow")).toMatchObject({ level: "business", id: null });
  });
});

describe("where it all goes", () => {
  const tries = Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, at: `shop/version/t${i}`, name: `T${i}`, says: "", life: "going" as const, changes: [{ part: "buyer", was: "Parents", now: `B${i}` }], got: "", paid: false, cost: 0, day: "" }));
  const facts: BusinessFacts = { ...shop, tries, said: [said("each", 30), said("limit", 50, { name: "Oven" })], changes: [{ day: ago(5), says: "Redrawn" }] };
  const m = modelOf(facts);
  const crosses = (a: Slot, b: Slot) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const words: Record<Lens, string> = { whole: "", money: "what's left after costs", ways: "try three different offers", why: "why did sales change", people: "who else would buy", reach: "double it", across: "use it in my other businesses", rules: "what can agents do" };
  for (const phone of [false, true])
    it.each([...LENSES])(`nothing covers anything else, ${phone ? "phone" : "wide"}: %s`, (lens) => {
      const view = lens === "whole" ? null : viewOf(facts, words[lens], { model: m });
      const o = arrange({ model: m, shown: folded(m), view, phone, others: ["a", "b", "c"], best: "loop:meet" });
      // The price hangs on what it's for.
      const all = [...o.parts, ...o.figs].filter(([id]) => id !== "price");
      expect(all.length).toBeGreaterThan(0);
      for (const [i, [a, x]] of all.entries()) for (const [b, y] of all.slice(i + 1)) expect([a, b, crosses(x, y)]).toEqual([a, b, false]);
      for (const [, s] of all) expect(Object.values(s).every(Number.isFinite)).toBe(true);
      if (phone) for (const [, s] of all) expect(s.x >= 0 && s.x + s.w <= PHONE).toBe(true);
    });
});
