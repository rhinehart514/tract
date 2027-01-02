// The whole-product screen's own small rules: where tiles go (web/src/whole/layout/places.ts) and what the picture
// can answer by itself (web/src/whole/asked.ts).

import { describe, expect, it } from "vitest";
import type { Piece, Sort } from "../src/core/picture.ts";
import { stateOf, type Facts, type Whole } from "../src/core/picturefacts.ts";
import { touchesOf } from "../src/core/touches.ts";
import { answerHere, isQuestion, type OnPicture } from "../web/src/whole/asked.ts";
import { linesOf, PHONE, ROOMY, tiedTo, tileOf } from "../web/src/whole/layout/places.ts";
import { whenWords } from "../web/src/whole/when.ts";

const piece = (name: string, is: Sort = "page", on: string[] = []): Piece => ({ key: name.toLowerCase(), name, is, at: is === "page" ? [`/${name.toLowerCase()}`] : [], code: [], on });

describe("where each piece goes", () => {
  const many = [...Array.from({ length: 30 }, (_, i) => piece(`Page${i}`)), ...Array.from({ length: 20 }, (_, i) => piece(`Work${i}`, "code"))];
  it("keeps the picture's order, and counts what doesn't fit under one tile", () => {
    const lines = linesOf(many, ROOMY);
    expect(lines.map((l) => [l.id, l.shown.length, l.rest.length])).toEqual([["pages", 7, 0], ["more", 13, 10], ["work", 13, 7]]);
    expect(lines[0]?.shown.map((p) => p.name)).toEqual(many.slice(0, 7).map((p) => p.name));
    expect(tileOf(lines, "page2")).toBe("page2");
    expect(tileOf(lines, "page29")).toBe("more:more");
    expect(tileOf(lines, "gone")).toBeNull();
  });
  it("loses nothing at any size, and draws no empty line", () => {
    for (const room of [ROOMY, PHONE]) expect(linesOf(many, room).reduce((n, l) => n + l.shown.length + l.rest.length, 0)).toBe(50);
    expect(linesOf([piece("Home")], ROOMY)).toHaveLength(1);
    expect(linesOf([], ROOMY)).toEqual([]);
  });
  it("has a place for a part that's no page, service or file: an agent the product runs, its steps, a model it calls, a person's check", () => {
    const all = [piece("Intake", "agent", ["sorting"]), piece("Sorting", "workflow", ["reads"]), piece("Reads", "call"), piece("Sign-off", "review", ["sorting"])];
    expect(linesOf(all, ROOMY).map((l) => [l.id, l.shown.map((p) => p.name)])).toEqual([["work", ["Intake", "Reads", "Sign-off"]], ["keep", ["Sorting"]]]);
    const on: OnPicture = { name: "Sample", pieces: all, whole: null, agents: [{ agent: "Claude Code", title: "", doing: "running", part: "Intake" }], facts: { sorting: { live: true, counts: [], errors: { value: 2, what: "errors", from: "Sentry", through: "2026-01-02", days: 7 } } } };
    expect(answerHere("who's on intake?", on)).toBe("Claude Code says it’s on Intake, running.");
    expect(answerHere("what does sign-off lean on?", on)).toBe("Sign-off leans on Sorting. Nothing leans on it.");
    expect(touchesOf("make intake ask for the date", all).on.map((p) => p.key)).toEqual(["intake"]);
    expect(stateOf(on.facts.sorting)).toBe("failing");
  });
  it("ties a piece both ways", () => {
    const all = [piece("Home", "page", ["pay"]), piece("Pay", "code", ["stripe"]), piece("Stripe", "service")];
    expect([...tiedTo(all, "pay")].sort()).toEqual(["home", "stripe"]);
  });
  it("says when something runs in words", () => {
    expect(["0 9 * * *", "30 18 * * 1", "*/15 * * * *", "0 */6 * * *", "0 * * * *", "0 0 1 * *", "1-5 2 * * *"].map(whenWords)).toEqual(["Every day at 9 am UTC", "Every Monday at 6:30 pm UTC", "Every 15 minutes", "Every 6 hours", "Every hour", "Day 1 of each month", "1-5 2 * * *"]);
  });
});

describe("what was typed", () => {
  it("knows a question from a change", () => {
    for (const q of ["What's live?", "who is on pricing", "is the order page live", "how many people came", "which pages have errors", "did the checks pass"]) expect(isQuestion(q), q).toBe(true);
    for (const c of ["Make the price bigger", "add a date filter to members", "Have the order page say when it's ready", "fix sign in", "do the same on pricing", "Put the price on the first page"]) expect(isQuestion(c), c).toBe(false);
  });
  const counted = (value: number, what: string) => ({ value, what, from: "Vercel Analytics", through: "2026-01-02", days: 7 });
  const facts: Record<string, Facts> = { home: { live: true, visits: counted(1200, "visits") }, order: { live: true, errors: counted(3, "errors"), visits: counted(40, "visits") }, pricing: { live: false }, reminders: { live: true, here: { files: ["a.ts"], on: [], at: 1 } } };
  const whole: Whole = { checks: { is: "passed", failed: [], url: "", at: "" }, live: { at: "2026-01-01", url: "" }, github: "ok", shared: [], visits: true, errors: true, paid: null, jobs: [], reading: false };
  const on: OnPicture = { name: "Sample", facts, whole, pieces: [piece("Home"), piece("Order", "page", ["reminders"]), piece("Pricing"), piece("Reminders", "code")], agents: [{ agent: "Claude Code", title: "", doing: "running", part: "Reminders" }] };
  const none: OnPicture = { ...on, facts: {}, whole: { ...whole, visits: false, errors: false, live: null, checks: { is: "unknown", failed: [], url: "", at: "" } } };
  it("answers about errors however it's asked", () => {
    for (const q of ["What's failing?", "which pages are broken?", "any errors?", "is anything crashing?", "what has bugs"]) expect(answerHere(q, on), q).toBe("Order has errors.");
  });
  it("answers about who came, in all and on one page", () => {
    for (const q of ["how many visits did order get?", "how many people came to the order page?", "what's the traffic on order?", "order visitors?", "did anybody view order? how many views"]) expect(answerHere(q, on), q).toBe("Order had 40 visits in 7 days, from Vercel Analytics.");
    expect(answerHere("how many visits?", on)).toBe("Home 1,200 and Order 40 in 7 days, from Vercel Analytics.");
  });
  it("answers what's live, what's changed and who's on it", () => {
    for (const q of ["what's live?", "is everything live?", "what isn't shipped?", "what's not deployed yet?", "is it out?"]) expect(answerHere(q, on), q).toBe("Pricing is merged, not live yet.");
    for (const q of ["what's changed?", "what is being worked on right now that isn't merged", "anything in progress?", "what's being built?"]) expect(answerHere(q, on), q).toMatch(/Reminders/);
    for (const q of ["who's on reminders?", "which agent is on reminders", "is claude on reminders?"]) expect(answerHere(q, on), q).toBe("Claude Code says it’s on Reminders, running.");
  });
  it("says it can't tell when nobody reads it, and leaves the rest to something else", () => {
    expect(answerHere("how many visits?", none)).toMatch(/aren’t connected/);
    expect(answerHere("what's broken?", none)).toMatch(/aren’t connected/);
    expect(answerHere("is it live?", none)).toMatch(/can’t tell/);
    expect(answerHere("did the checks pass?", none)).toMatch(/can’t read/);
    expect(answerHere("how much money did we make?", on)).toBeNull();
  });
});
