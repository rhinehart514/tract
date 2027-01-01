import { describe, expect, it } from "vitest";
import type { Model } from "../src/core/model.ts";
import { along, cameBack, draftId, fill, fillPage, offerWords, readOffer, setOf, tally, tryOn, type Offer, type Tried } from "../src/core/offer.ts";

const model: Model = {
  months: 1,
  inputs: [{ id: "price", name: "Price a job", value: 95, min: 0, max: 300, unit: "$" }, { id: "visit", name: "A free return visit costs them", value: 250, min: 100, max: 500, unit: "$" }, { id: "back", name: "Seals that fail in a year", value: 12, min: 2, max: 40, unit: "%" }],
  outputs: [{ id: "left", name: "Better off", is: "saved - price", unit: "$" }, { id: "saved", name: "Saved", is: "visit * (1 - (1 - back / 100) ^ min(years, 10))", unit: "$" }, { id: "you", name: "Yours", is: "price - 30", unit: "$" }],
  cases: [{ id: "pays", name: "They pay", set: {} }, { id: "cheap", name: "At $30", set: { price: 30 } }],
};
const offer: Offer = { yours: ["price"], fits: "free and left > 0", by: "left", mine: "you", steps: [{ id: "written", name: "Written to", is: "known.written" }, { id: "answered", name: "Answered", is: "known.answered" }, { id: "paid", name: "Paid", is: "known.paid" }], passes: { step: "paid", n: 3, by: "2027-02-28" } };
const row = (name: string, years: number | null, free: string | null = "yes", did: string[] = []): Tried => ({ at: `p/k/${name}`, name, values: [...["written", "answered", "paid"].map((id) => ({ id, label: id, value: did.includes(id) ? "2027-01-02" : null })), { id: "years", label: "Years guaranteed", value: years }, { id: "free", label: "Comes back free", value: free }, { id: "quote", label: "Their words", value: "we <b>return</b> free" }] });
const real = { ...offer, fits: "if(free, left > 0, 0)" };

describe("an offer tried on everyone on record", () => {
  const o = readOffer(real, model, ["years", "free", "quote", "written", "answered", "paid"]);
  const rows = [row("One", 1), row("Ten", 10), row("Three", 3), row("Unread", null), row("Charges", 10, "no")];

  it("says who it pays off for, and moves with the price", () => {
    expect(tally(o, setOf(model, "pays"), rows)).toMatchObject({ yes: 1, no: 3, unknown: 1, mine: 65 });
    expect(tally(o, setOf(model, "cheap"), rows)).toMatchObject({ yes: 2, no: 2, unknown: 1, mine: 0 });
    expect(tally(o, setOf(model, "pays"), rows).answers.map((a) => a.name)).toEqual(["Ten", "Charges", "Three", "One", "Unread"]);
  });
  it("leaves what nobody has read unknown, and names it", () => {
    expect(tryOn(o, setOf(model, "pays"), row("Unread", null))).toMatchObject({ fits: null, missing: ["Years guaranteed"] });
    // What settles it without the missing field does settle it.
    expect(tryOn(o, setOf(model, "pays"), row("No", null, "no")).fits).toBe(false);
  });
  it("draws the market along one number", () => {
    const line = along(o, setOf(model, "pays"), rows, model.inputs[0] as Model["inputs"][number]);
    expect(line[0]?.yes).toBe(3);
    expect(line.at(-1)?.yes).toBe(0);
    for (let i = 1; i < line.length; i++) expect(line[i]?.yes).toBeLessThanOrEqual(line[i - 1]?.yes ?? 0);
  });
  it("refuses a name that's nowhere", () => {
    expect(() => readOffer({ ...real, fits: "yeers > 1", steps: [], passes: undefined }, model, ["years", "free"])).toThrow(/yeers/);
    expect(() => readOffer({ ...real, yours: ["cost"] }, model)).toThrow(/cost/);
    expect(() => readOffer({ ...real, by: "profit" }, model)).toThrow(/profit/);
  });
  it("fills the words, leaves a blank nobody can fill, and never lets their words be markup", () => {
    const set = setOf(model, "cheap");
    expect(fill("{name}: {price}, {years} years, {owner}", o, set, row("Ten", 10))).toEqual({ text: "Ten: $30, 10 years, {owner}", missing: ["owner"] });
    expect(fillPage("<p>{quote}</p>", o, set, row("Ten", 10)).text).toBe("<p>we &lt;b&gt;return&lt;/b&gt; free</p>");
  });
  it("says what came back, and whether the sums were right about who", () => {
    const back = [row("Ten", 10, "yes", ["written", "answered", "paid"]), row("Nine", 9, "yes", ["written"]), row("One", 1, "yes", ["written", "answered"]), row("Two", 2)];
    const set = setOf(model, "pays");
    const got = cameBack(o, set, back, tally(o, set, back).answers);
    expect(got.steps.map((s) => s.n)).toEqual([3, 2, 1]);
    expect(got.right).toEqual({ fit: { of: 2, on: 1 }, not: { of: 1, on: 1 } });
    expect(got.there).toEqual(["p/k/Ten"]);
  });
  it("counts a step that rests on what was worked out for them", () => {
    const out = { ...model, outputs: [...model.outputs, { id: "heard", name: "Heard back", is: "known.answered" }, { id: "older", name: "Long guarantee", is: "years > 5" }] };
    const by = readOffer({ ...real, steps: [{ id: "written", name: "Written to", is: "known.written" }, { id: "answered", name: "Answered", is: "heard" }, { id: "long", name: "Long", is: "if(heard, older, 0)" }], passes: undefined }, out);
    const back = [row("Ten", 10, "yes", ["written", "answered"]), row("One", 1, "yes", ["written", "answered"]), row("Unread", null, "yes", ["written"])];
    const set = setOf(out, "pays");
    const got = cameBack(by, set, back, tally(by, set, back).answers);
    expect(got.steps.map((s) => s.n)).toEqual([3, 2, 1]);
    expect(got.right).toEqual({ fit: { of: 1, on: 1 }, not: { of: 1, on: 1 } });
  });
  it("keeps each letter under its own name, the same every time", () => {
    const [a, b] = ["p/surface/w.offer", "p/surface/w.other"];
    const ids = [draftId(a, "pays", "p/k/Acme Inc"), draftId(a, "pays", "p/k/Acme-Inc"), draftId(a, "pays", "p/j/Acme-Inc"), draftId(b, "pays", "p/k/Acme-Inc"), draftId(a, "cheap", "p/k/Acme-Inc"), draftId(a, undefined, "p/k/数")];
    expect(new Set(ids).size).toBe(ids.length);
    expect(draftId(a, "pays", "p/k/Acme Inc")).toBe(ids[0]);
    for (const id of [...ids, draftId(a, "pays", `p/k/${"x".repeat(200)}`)]) expect(id).toMatch(/^[a-z0-9][a-z0-9-]{0,59}$/);
    expect(new Set(Array.from({ length: 5000 }, (_, i) => draftId(a, "pays", `p/k/co ${i}`).slice(-16))).size).toBe(5000);
  });
  it("tells an agent the same, and which numbers are guesses", () => {
    expect(offerWords(o, rows, "pays", "companies").join(" ")).toMatch(/They pay \(the one open\): pays off for 1 of 5 companies, 1 can't be told yet\. At \$30: pays off for 2 of 5.*guesses.*\$250/);
  });
});
