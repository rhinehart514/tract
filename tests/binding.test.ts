// Count it (docs/evaluation/README.md, piece 1): a bet bound to its number. Every binding kind and
// rate rule, Tract's proposal from the bet's words, the code and what's connected, and the words
// that fit a bet whose unit isn't money.

import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { paceDetail, paceInput, paceOf, paceWords } from "../src/core/bet.ts";
import { bindingFromWords, bindingWords, boundWords, countBet, moneyBet, proposeBinding, unitOne, type BetBinding, type Countable } from "../src/core/binding.ts";
import { betCountOf } from "../src/core/outcomes.ts";
import type { Bet } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const TODAY = "2027-01-05";
const START = "2026-12-01";
let id = 0;
const o = (x: Partial<Countable> & Pick<Countable, "kind" | "observedAt">): Countable => ({ id: ++id, value: 1, currency: null, source: "PostHog", ...x });
const bet = (b: Partial<Bet> = {}): Bet => ({ stage: "testing", says: "People in WNY looking for work come back every week", test: { by: "2027-01-31", pass: "500 weekly visitors" }, primary: "Weekly visitors", log: [{ on: START, stage: "testing", why: "" }], ...b });
const bind = (b: Partial<BetBinding> & Pick<BetBinding, "what">): BetBinding => ({ how: "total", from: "", unit: "", ...b });
// Every day of a week from `from`, `perDay` visits each.
const week = (from: string, total: number): Countable[] => [o({ kind: "visit", value: total, observedAt: from })];
const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe("a weekly rate is judged per week, never summed", () => {
  // Five full weeks of 100 visits from Dec 1: Dec 1–7, 8–14, 15–21, 22–28, Dec 29–Jan 4.
  const five = [0, 7, 14, 21, 28].flatMap((d) => week(plusDays(START, d), 100));

  it("5 weeks of 100 is 100 a week, and doesn't pass 500 weekly visitors", () => {
    const b = bet();
    // The old count summed them: 500, a false pass.
    expect(betCountOf(b, five)?.n).toBe(500);
    const c = countBet(b, five, TODAY);
    expect(c).toMatchObject({ n: 100, weeks: [{ from: "2026-12-01", n: 100 }, { from: "2026-12-08", n: 100 }, { from: "2026-12-15", n: 100 }, { from: "2026-12-22", n: 100 }, { from: "2026-12-29", n: 100 }] });
    const p = paceOf(paceInput(b, c?.n ?? 0, c?.weeks?.map((w) => w.n)), TODAY);
    expect(p.verdict).toBe("behind");
    expect(p.chance).toBeLessThan(0.02);
    expect(p.per).toBe("week");
    expect(paceWords(p)).toBe("Less than 1 in 50 chance a week reaches 500 by Jan 31. 100 in the latest full week.");
    expect(paceDetail(p)).toMatch(/^A week likely brings \d+ to \d+\. Needs 500 a week, averaging 100\.$/);
    expect(boundWords(c as NonNullable<typeof c>)).toBe("100 weekly visitors in the week to Jan 4");
  });

  it("passes when a full week reaches the target, not before", () => {
    const b = bet();
    const growing = [...five, ...week("2027-01-05", 520)];
    // The week of Jan 5 is still going: it doesn't count yet.
    const early = countBet(b, growing, "2027-01-08");
    expect(early).toMatchObject({ n: 100, current: { from: "2027-01-05", n: 520 } });
    expect(paceOf(paceInput(b, early?.n ?? 0, early?.weeks?.map((w) => w.n)), "2027-01-08").verdict).not.toBe("passed");
    const done = countBet(b, growing, "2027-01-12");
    expect(done?.n).toBe(520);
    const p = paceOf(paceInput(b, done?.n ?? 0, done?.weeks?.map((w) => w.n)), "2027-01-12");
    expect(p.verdict).toBe("passed");
    expect(paceWords(p)).toBe("Passed: 520 in a full week, against 500 a week.");
  });

  it("judged on the average of the last 4 weeks when the words say average", () => {
    const b = bet({ primary: "Average weekly visitors", test: { by: "2027-01-31", pass: "300 weekly visitors on average" } });
    expect(bindingFromWords(b)).toMatchObject({ per: "week", judge: "average" });
    const weeks = [100, 200, 300, 400, 500].flatMap((n, i) => week(plusDays(START, 7 * i), n));
    // The last four: 200, 300, 400, 500.
    expect(countBet(b, weeks, TODAY)?.n).toBe(350);
  });

  it("with no full week in, says so and gives no chance", () => {
    const b = bet();
    const c = countBet(b, week("2026-12-02", 40), "2026-12-05");
    expect(c).toMatchObject({ n: 40, weeks: [] });
    const p = paceOf(paceInput(b, c?.n ?? 0, []), "2026-12-05");
    expect(p).toMatchObject({ verdict: "early", chance: null });
    expect(paceWords(p)).toBe("Too early to tell: no full week yet, 40 so far this week.");
  });

  it("a count typed by hand is that week's number", () => {
    const b = bet({ count: { n: 450, on: "2027-01-02" } });
    const c = countBet(b, five, TODAY);
    expect(c?.weeks?.at(-1)).toEqual({ from: "2026-12-29", n: 450 });
    expect(c?.n).toBe(450);
  });
});

describe("returning visitors: people seen in 2 or more weeks", () => {
  const b = bet({ primary: "Returning visitors a week", test: { by: "2027-01-31", pass: "50 returning visitors a week" } });
  it("reads the binding from the words", () => expect(bindingFromWords(b)).toMatchObject({ what: { kinds: ["visit"] }, how: "returning", per: "week" }));

  it("counts a visitor once they come back in a later week, per week and in total", () => {
    const visits = [
      o({ kind: "visit", observedAt: "2026-12-02", key: "a" }),
      o({ kind: "visit", observedAt: "2026-12-03", key: "b" }),
      o({ kind: "visit", observedAt: "2026-12-04", key: "a" }), // same week: not back yet
      o({ kind: "visit", observedAt: "2026-12-09", key: "a" }), // week 2: back
      o({ kind: "visit", observedAt: "2026-12-10", key: "c" }), // new
      o({ kind: "visit", observedAt: "2026-12-16", key: "b" }), // week 3: back
      o({ kind: "visit", observedAt: "2026-12-17", key: "c" }), // week 3: back
      o({ kind: "visit", observedAt: "2026-12-17", key: "a" }), // week 3: back again
      o({ kind: "visit", observedAt: "2026-12-18", value: 40 }), // no id: can't tell who
    ];
    const c = countBet(b, visits, "2026-12-22");
    expect(c?.weeks?.map((w) => w.n)).toEqual([0, 1, 3]);
    expect(c?.n).toBe(3);
    const total = countBet(bet({ primary: "Returning visitors", test: { by: "2027-01-31", pass: "20 returning visitors" } }), visits, "2026-12-22");
    // a, b and c each came back once in a later week: 3 people, not 4 visits.
    expect(total?.n).toBe(3);
    expect(boundWords(total as NonNullable<typeof total>)).toBe("3 people came back in a second week");
  });

  it("takes a tool's own weekly count of returning visitors, and never adds it to plain visits", () => {
    const told = [o({ kind: "visit", observedAt: "2026-12-03", value: 12, event: "returning" }), o({ kind: "visit", observedAt: "2026-12-10", value: 30, event: "returning" }), o({ kind: "visit", observedAt: "2026-12-10", value: 400 })];
    expect(countBet(b, told, "2026-12-15")?.weeks?.map((w) => w.n)).toEqual([12, 30]);
    expect(countBet(bet(), told, "2026-12-15")?.weeks?.map((w) => w.n)).toEqual([0, 400]);
  });
});

describe("money: MRR from active subscriptions, revenue in a period, never every payment ever", () => {
  const pay = (key: string | null, on: string, value: number) => o({ kind: "payment", value, currency: "USD", observedAt: on, key, source: "Stripe" });
  const mrrBet = bet({ says: "Indie API teams pay for mocks", primary: "MRR", test: { by: "2027-01-31", pass: "$227 MRR" } });

  it("sums each subscription's latest payment while it's active", () => {
    const payments = [
      pay("sub_1", "2026-11-05", 29),
      pay("sub_1", "2026-12-05", 29), // renewal: still $29, not $58
      pay("sub_2", "2026-12-10", 49),
      pay("sub_3", "2026-10-01", 99), // lapsed: no payment in 35 days
      pay("sub_4", "2026-12-12", 19),
      o({ kind: "cancel", observedAt: "2026-12-20", key: "sub_4", source: "Stripe" }),
      pay(null, "2026-12-15", 500), // one-off: not recurring
    ];
    expect(bindingFromWords(mrrBet)).toMatchObject({ how: "mrr", what: { kinds: ["payment"] } });
    expect(betCountOf(mrrBet, payments)?.n).toBe(597); // the old sum of every payment since the start
    const c = countBet(mrrBet, payments, "2026-12-28");
    expect(c).toMatchObject({ n: 78, active: 2, currency: "USD" });
    expect(boundWords(c as NonNullable<typeof c>)).toBe("$78 MRR from 2 active subscriptions");
    // Money gets no odds, only a line.
    expect(paceOf(paceInput(mrrBet, 78), "2026-12-28")).toMatchObject({ amount: true, chance: null });
  });

  it("revenue: money taken since the test began, or per week", () => {
    const b = bet({ says: "Studios pay for kits", primary: "Revenue", test: { by: "2027-01-31", pass: "$2,000 revenue" } });
    const pays = [pay(null, "2026-11-20", 300), pay(null, "2026-12-02", 120), pay(null, "2026-12-09", 80.5)];
    expect(countBet(b, pays, TODAY)).toMatchObject({ n: 200.5, binding: { how: "revenue" } });
    const weekly = bet({ says: "Studios pay for kits", primary: "Weekly revenue", test: { by: "2027-01-31", pass: "$500 a week" } });
    expect(countBet(weekly, pays, "2026-12-16")?.weeks?.map((w) => w.n)).toEqual([120, 80.5]);
  });
});

describe("distinct people and distinct products", () => {
  it("paying people count once each, however many times they pay", () => {
    const b = bet({ says: "Landlords pay $19/mo", primary: "Paying landlords", test: { by: "2027-01-31", pass: "10 paying landlords" } });
    expect(bindingFromWords(b)).toMatchObject({ how: "people", what: { kinds: ["payment"] } });
    const pays = [o({ kind: "payment", value: 19, currency: "USD", observedAt: "2026-12-02", source: "Stripe" }), o({ kind: "payment", value: 19, currency: "USD", observedAt: "2026-12-03", source: "Stripe" }), o({ kind: "payment", value: 19, currency: "USD", observedAt: "2026-12-04", source: "Stripe", key: "cus_9" })];
    // The first two are the same customer, tied to one person on this machine.
    const whose = new Map([[pays[0]?.id ?? 0, 7], [pays[1]?.id ?? 0, 7]]);
    expect(countBet(b, pays, TODAY, { whose })?.n).toBe(2);
  });

  it("products with results: each product once", () => {
    const b = bet({ says: "Tract makes results visible", primary: "Products with results", test: { by: "2027-02-01", pass: "3 products with results" } });
    const products = [
      { product: "a", outcomes: [{ id: 1, kind: "signup" as const, asset: "post", observedAt: "2026-12-04" }, { id: 2, kind: "visit" as const, asset: "post", observedAt: "2026-12-05" }] },
      { product: "b", outcomes: [{ id: 3, kind: "visit" as const, asset: null, observedAt: "2026-12-04" }] },
      { product: "c", outcomes: [{ id: 4, kind: "payment" as const, asset: "dm", observedAt: "2026-12-06" }] },
    ];
    expect(countBet(b, [], TODAY, { products })).toMatchObject({ n: 2, products: ["a", "c"] });
  });
});

describe("bets that aren't sales count too", () => {
  const cases: [string, string, Partial<BetBinding>][] = [
    ["Bookings", "20 bookings", { what: { kinds: ["booking"] } }],
    ["Discovery calls", "15 calls", { what: { kinds: ["call"] } }],
    ["Donations", "40 donations", { what: { kinds: ["donation"] } }],
    ["Donors", "25 donors", { what: { kinds: ["donation"] }, how: "people" }],
    ["Listings", "100 listings", { what: { kinds: ["listing"] } }],
    ["Subscribers", "500 subscribers", { what: { kinds: ["subscriber"] } }],
    ["Paying subscribers", "50 paying subscribers", { what: { kinds: ["payment"] }, how: "people" }],
    ["Installs", "1,000 installs", { what: { kinds: ["install"] } }],
    ["Donations", "$5,000 in donations", { what: { kinds: ["donation"] }, how: "revenue" }],
    ["`saved_search` events", "200 saved searches", { what: { event: "saved_search" } }],
  ];
  for (const [primary, pass, want] of cases) it(`${primary} / ${pass}`, () => expect(bindingFromWords({ primary, test: { by: "", pass } })).toMatchObject(want));

  it("counts bookings, calls, donations, listings and subscribers that come back", () => {
    for (const kind of ["booking", "call", "donation", "listing", "subscriber"] as const) {
      const c = countBet(bet({ primary: "", test: { by: "2027-01-31", pass: `10 ${kind === "booking" ? "bookings" : kind === "call" ? "calls" : kind === "donation" ? "donations" : kind === "listing" ? "listings" : "subscribers"}` } }), [o({ kind, observedAt: "2026-12-03" }), o({ kind, observedAt: "2026-12-04", value: 2 })], TODAY);
      expect(c?.n).toBe(3);
    }
  });

  it("counts a tool's event by name, and nothing else", () => {
    const b = bet({ primary: "`saved_search` events", test: { by: "2027-01-31", pass: "200 saved searches" } });
    expect(countBet(b, [o({ kind: "other", observedAt: "2026-12-03", value: 5, event: "saved_search" }), o({ kind: "other", observedAt: "2026-12-03", value: 9, event: "signup_click" }), o({ kind: "visit", observedAt: "2026-12-03", value: 90 })], TODAY)?.n).toBe(5);
  });

  it("counts only the source it's bound to", () => {
    const b = bet({ binding: bind({ what: { kinds: ["visit"] }, per: "week", judge: "latest", from: "PostHog", unit: "weekly visitors" }) });
    const both = [o({ kind: "visit", observedAt: "2026-12-02", value: 100, source: "PostHog" }), o({ kind: "visit", observedAt: "2026-12-02", value: 100, source: "Vercel" })];
    expect(countBet(b, both, "2026-12-09")?.n).toBe(100);
  });
});

describe("Tract proposes the binding and its source", () => {
  const ctx = { name: "Buffalo Projects", granted: [], connected: [], code: { tools: [], site: null } };

  it("a free site with Google Analytics only: add PostHog to the site, never a silent 'not measured'", () => {
    const p = proposeBinding(bet(), { ...ctx, code: { tools: ["Google Analytics", "Firebase"], site: "buffaloprojects.com" } });
    expect(p).toMatchObject({ step: "Add PostHog to buffaloprojects.com", why: "Google Analytics is on buffaloprojects.com, but no tool here can read it.", binding: { what: { kinds: ["visit"] }, per: "week", judge: "latest", from: "PostHog", unit: "Weekly visitors" } });
  });

  it("a checkout in the code, Stripe not connected: connect it", () => {
    const b = bet({ says: "Landlords pay $19/mo", primary: "Paying landlords", test: { by: "2027-01-31", pass: "10 paying landlords" } });
    expect(proposeBinding(b, { ...ctx, name: "RodentRadar", code: { tools: ["Stripe", "Supabase"], site: "rodentradar.com" } })).toMatchObject({ step: "Connect Stripe", binding: { from: "Stripe", how: "people" } });
  });

  it("connected to Claude but not allowed here: let Claude read it; granted: no step", () => {
    const b = bet({ primary: "MRR", test: { by: "2027-01-31", pass: "$227 MRR" } });
    expect(proposeBinding(b, { ...ctx, name: "API Mocking", connected: ["Stripe"] })).toMatchObject({ step: "Let Claude read Stripe for API Mocking", binding: { how: "mrr", from: "Stripe" } });
    expect(proposeBinding(b, { ...ctx, name: "API Mocking", granted: ["claude.ai Stripe"], connected: ["Stripe"] })).toMatchObject({ step: null, binding: { how: "mrr", from: "Stripe" }, why: "Stripe is granted and can see MRR." });
  });

  it("bookings with nothing connected: the smallest step names the calendar", () => {
    const b = bet({ says: "Yoga students book a class", primary: "Bookings", test: { by: "2027-01-31", pass: "40 bookings" } });
    expect(proposeBinding(b, { ...ctx, name: "Studio" })).toMatchObject({ step: "Connect Google Calendar" });
    expect(proposeBinding(b, { ...ctx, name: "Studio", code: { tools: ["Cal.com"], site: null } })).toMatchObject({ step: "Connect Cal.com", binding: { from: "Cal.com" } });
  });

  it("products with results need no tool", () => {
    expect(proposeBinding(bet({ primary: "Products with results", test: { by: "", pass: "3 products with results" } }), ctx)).toMatchObject({ step: null, binding: { what: { products: true } } });
  });

  it("words no tool reports: counted by hand", () => {
    expect(proposeBinding(bet({ primary: "Happy farmers", test: { by: "", pass: "12 happy farmers" } }), ctx)).toMatchObject({ step: null, binding: { from: "you", unit: "Happy farmers" } });
    expect(proposeBinding(bet({ primary: "", test: null }), ctx)).toBeNull();
  });
});

describe("words that fit the bet", () => {
  it("no money words on a bet whose unit isn't money", () => {
    expect(moneyBet(bet())).toBe(false);
    expect(moneyBet(bet({ says: "Agencies pay $49/mo", primary: "Paying agencies", test: { by: "", pass: "10 paying agencies" } }))).toBe(true);
    expect(moneyBet(bet({ says: "Donors give monthly", primary: "Donations", test: { by: "", pass: "$5,000 in donations" } }))).toBe(true);
    // A bet not written yet starts in the buyer's words.
    expect(moneyBet(null)).toBe(true);
  });

  it("getting started counts the bet's own unit", () => {
    expect(unitOne(bindingFromWords(bet()))).toBe("visitor");
    expect(unitOne(bindingFromWords({ primary: "Paying landlords", test: null }))).toBe("sale");
    expect(unitOne(bindingFromWords({ primary: "Bookings", test: null }))).toBe("booking");
    expect(unitOne(bindingFromWords({ primary: "Returning visitors", test: null }))).toBe("returning visitor");
    expect(unitOne(bindingFromWords({ primary: "Products with results", test: null }))).toBe("product with a result");
  });

  it("says what counts it and from where", () => {
    expect(bindingWords(bind({ what: { kinds: ["visit"] }, per: "week", judge: "latest", from: "PostHog", unit: "weekly visitors" }))).toBe("Counting weekly visitors from PostHog, judged on the latest full week.");
    expect(bindingWords(bind({ what: { kinds: ["payment"] }, how: "mrr", from: "Stripe", unit: "MRR" }))).toBe("Counting MRR from Stripe, from subscriptions still active.");
    expect(bindingWords(bind({ what: { kinds: ["booking"] }, from: "you", unit: "bookings" }))).toBe("Counting bookings counted by hand.");
  });
});

describe("the binding lives on the bet in the .tract file", () => {
  const STRELVA = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
  let gtm: Gtm;
  let dir = "";
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    dir = mkdtempSync(join(tmpdir(), "binding-"));
    cpSync(STRELVA, dir, { recursive: true });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("is saved, read back, and counts results by it, with ids for who it was", async () => {
    const binding: BetBinding = { what: { kinds: ["visit"] }, how: "returning", per: "week", judge: "latest", from: "PostHog", unit: "returning visitors", on: "2026-12-06" };
    await gtm.truth.setBet("strelva", { ...bet({ log: [{ on: "2026-11-17", stage: "testing", why: "" }], primary: "Returning visitors", test: { by: "2027-01-31", pass: "50 returning visitors a week" } }), binding });
    expect((await gtm.truth.offer("strelva")).bet?.binding).toEqual(binding);
    expect(readFileSync(join(dir, "strelva.tract"), "utf8")).toMatch(/binding:\n\s+what:\n\s+kinds:\n\s+- visit\n\s+how: returning/);
    await gtm.assets.save("strelva", "launch-post", { kind: "post", title: "", body: "Out now: https://strelva.com" });
    for (const [on, key] of [["2026-11-18", "v1"], ["2026-11-19", "v2"], ["2026-11-25", "v1"], ["2026-11-26", "v2"], ["2026-11-26", "v3"]] as const)
      await gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "visit", value: 1, observedAt: on, source: "PostHog", sourceRef: `ph:${key}:${on}`, key, createdBy: "agent" });
    const r = await gtm.results("strelva");
    expect(r.outcomes[0]).toMatchObject({ key: "v1", event: null });
    // Days already past: a result from a day still to come is refused.
    expect(r.bet).toMatchObject({ binding: { how: "returning" } });
    await expect(gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "visit", value: 1, observedAt: "2026-11-26", source: "PostHog", key: "jo@example.com", createdBy: "agent" })).rejects.toThrow(/email/);
    await expect(gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "booking", value: 5, currency: "USD", observedAt: "2026-11-26", source: "Cal.com", createdBy: "agent" })).rejects.toThrow(/payment or a donation/);
    await gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "donation", value: 25, currency: "USD", observedAt: "2026-11-26", source: "Stripe", createdBy: "agent" });
  });
});

describe("a weekly bet nothing has counted", () => {
  it("asks for a full week, not 'too early', once weeks have gone by", () => {
    const b = bet();
    expect(paceWords(paceOf(paceInput(b, 0), TODAY))).toBe("Count a full week to see the chance of passing.");
  });
});
