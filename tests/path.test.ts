// The measured way through a business: which steps it has, what's measured, where it stops and what would
// have to be true (src/core/path.ts, steps.ts, aim.ts, lineup.ts). Five ways of selling have to each come out right.

import { must } from "../src/core/must.ts";
import { describe, expect, it } from "vitest";
import { lineupOf } from "../src/core/lineup.ts";
import { earnsOf, pricesIn, rateOf, stepsFor, type Card, type Series } from "../src/core/steps.ts";
import { backwards, endOf, parseAim, worthOf } from "../src/core/aim.ts";
import { chainOf, pathOf, stuckOn, type PathFacts } from "../src/core/path.ts";
import { bare, barePath } from "./bare.ts";
import { addDays } from "../src/core/dates.ts";

const TODAY = "2026-12-30";
const words = (offer: string, audiences: string[] = [], claims: string[] = []) => ({ offer, price: "", promise: "", audiences, claims });
const card = (kind: string, label: string, note = ""): Card => ({ kind, label, note });
const series = (metric: string, perDay: number, o: { days?: number; source?: string; after?: { day: string; perDay: number } } = {}): Series => {
  const days = o.days ?? 56;
  const through = "2026-12-28";
  return { source: o.source ?? "Google search", metric, through, days: Array.from({ length: days }, (_, i) => addDays(through, i - days + 1)).map((d) => [d, o.after && d >= o.after.day ? o.after.perDay : perDay] as [string, number]) };
};
const facts = (over: Partial<PathFacts> = {}): PathFacts => barePath(TODAY, { words: words("A kit, $295."), series: [series("views", 1000), series("clicks", 20)], ...over });
// The way through, and where on it things stop.
const read = (f: PathFacts) => {
  const p = pathOf(f);
  return { ...p, stuck: stuckOn(p.steps, p.aim, p.back, { betSays: f.betSays, notes: p.notes, changes: f.changes, from: f.from }) };
};

describe("how it earns, in each way of selling", () => {
  const cases = [
    ["a subscription", words("Print signs free with no account. Pro is $9 a month."), "subscription", ["shown", "visit", "try", "pay", "stay"]],
    ["a marketplace", words("A marketplace for local cooks: we take a 12% commission on each sale."), "marketplace", ["shown", "visit", "join", "pay", "stay", "sellers", "invited", "listed"]],
    ["free with ads", words("Free recipes, paid for by sponsors and ads."), "ads", ["shown", "visit", "try", "stay", "pay"]],
    ["one-off services", words("We come and clean gutters. Get a quote; about $150 per job."), "services", ["shown", "visit", "ask", "pay", "stay"]],
    ["a developer tool", words("A command-line tool for deploys, free.", ["Developers shipping APIs"]), "tool", ["shown", "visit", "join", "try", "stay"]],
  ] as const;
  it.each(cases)("%s", (_, w, shape, ids) => {
    const earns = earnsOf(w);
    expect(earns.shape).toBe(shape);
    expect(stepsFor(earns, [], false).map((s) => s.id)).toEqual(ids);
  });
  it("sold once, and free with nobody paying", () => {
    expect(earnsOf(words("A kit for $295; send it back for $100 back, or keep it and pay $39.95 a year.")).shape).toBe("one-off");
    expect(earnsOf(words("Free: a map of jobs, no account needed. Nobody pays yet.")).shape).toBe("free");
  });
  it("leaves out money that comes back, and reads a monthly price", () => {
    expect(pricesIn("$295; send it back for $100 back ($195 total), then $39.95 a year").map((p) => [p.amount, p.per])).toEqual([[295, "once"], [39.95, "year"]]);
  });
  it("takes the business's own words for its steps from what's on its map", () => {
    const earns = earnsOf(words("Pro is $9 a month."));
    const steps = stepsFor(earns, [card("conversion", "Print a free sign, no account"), card("conversion", "Start Pro, $9 a month")], false);
    expect(steps.map((s) => s.label)).toEqual(["Shown in search", "Clicked through", "Print a free sign", "Pressed Start Pro", "Paid $9 a month", "Still paying a month later"]);
    expect(stepsFor(earnsOf(words("A kit, $295.")), [card("surface", "Free mouse count estimator"), card("conversion", "Become a partner (contact form)")], false).map((s) => s.label)).toContain("Used the mouse count estimator");
  });
});

describe("what's measured and what isn't", () => {
  it("draws a gap rather than a zero for a step nothing records", () => {
    const s = read(facts());
    const pay = must(s.steps.find((x) => x.id === "pay"));
    expect(pay).toMatchObject({ number: null, state: "dark", missing: "Nothing records any payment", connect: expect.stringContaining("Stripe") });
  });
  it("counts a real zero once a source has reported that kind", () => {
    const s = read(facts({ results: [{ kind: "payment", value: 295, currency: "USD", day: "2026-09-01", source: "Stripe", event: null }] }));
    expect(must(s.steps.find((x) => x.id === "pay")).number).toMatchObject({ value: 0, source: "Stripe, as recorded" });
  });
  it("says when a sample is too small to judge", () => {
    const a = { id: "a", role: "visit" as const, route: "main", label: "A", by: "x", number: { value: 12, from: "2026-12-01", to: "2026-12-28", days: 28, source: "s", old: 0 }, missing: null, connect: null, weeks: [], kind: "s:a" };
    expect(rateOf(a, { ...a, id: "b", number: { ...a.number, value: 1 } })).toMatchObject({ enough: false, of: 12, top: 1 });
  });
});

describe("the step that holds it back", () => {
  it("is where it goes dark, before any poor-looking share", () => {
    const s = read(facts({ series: [series("views", 10_000), series("clicks", 5)] }));
    expect(s.stuck).toMatchObject({ is: "dark", step: "pay", says: "Nothing after “Clicked through” is measured." });
  });
  it("says nothing is measured when nothing is, and what would tell", () => {
    const s = read(facts({ series: [], sites: 0, changes: 12 }));
    expect(s.stuck).toMatchObject({ is: "dark", step: "shown", wouldTell: expect.stringContaining("package") });
    expect(s.stuck.why.join(" ")).toContain("12 changes were made");
  });
  it("is the fall, and reads the step after it from the same day", () => {
    const after = { day: "2026-12-23", perDay: 100 };
    const s = read(facts({ series: [series("views", 1000, { after }), series("clicks", 20, { after: { day: "2026-12-23", perDay: 0 } })], fell: [{ kind: "Google search:views", day: "2026-12-23", before: 1000, after: 100 }] }));
    expect(s.stuck).toMatchObject({ is: "broke", step: "shown" });
    expect(s.stuck.says).toContain("went from 20 to 0 a day");
    expect(must(s.steps.find((x) => x.id === "visit")).broke).toMatchObject({ before: 20, now: 0 });
  });
  it("names people found and never written to beside it", () => {
    const s = read(facts({ reach: { found: 47, told: 0, answered: 0, tried: 0, paid: 0, drafts: 12, since: null } }));
    expect(s.stuck.also[0]).toMatchObject({ step: "told", says: expect.stringContaining("47 people") });
  });
});

describe("working back from an aim", () => {
  const aims = [
    ["$5,000 a month", "money", 5000],
    ["$5k MRR", "money", 5000],
    ["$60,000 a year", "money", 5000],
    ["10 kits sold", "customers", 10],
    ["500 weekly visitors", "people", 500],
    ["100k people to site by next month", "people", 100_000],
  ] as const;
  it.each(aims)("reads %s", (says, kind, amount) => {
    const a = parseAim(says, null, TODAY);
    expect(a.kind).toBe(kind);
    expect(Math.round(kind === "money" ? a.perMonth : a.amount)).toBe(amount);
  });
  it("needs a share of the last measured step, not of the first", () => {
    const s = read(facts({ aims: [{ says: "10 kits sold", date: null, by: "you", person: true, day: null }] }));
    expect(must(s.back).needed).toMatchObject({ from: "visit" });
    expect(must(must(s.back).needed).share).toBeCloseTo(10 / ((20 * 28 * 30.4) / 28), 3);
    expect(must(s.back).rows.find((r) => r.step === "pay")).toMatchObject({ required: 10, today: null, rateFrom: "needed" });
  });
  it("recomputes as a handle is dragged, with the same code on both ends", () => {
    const s = read(facts({ aims: [{ says: "$2,000 a month", date: null, by: "you", person: true, day: null }] }));
    const input = { chain: chainOf(s.steps), aim: must(s.aim), price: s.earns.price, assumptions: s.assumptions };
    const before = must(backwards(input));
    const after = must(backwards(input, { price: 590 }));
    expect(must(after.rows.at(-1)).required).toBeCloseTo(must(must(before.rows.at(-1)).required) / 2, 3);
    const rate = must(before.handles.find((h) => h.id === "r_pay")).value;
    expect(endOf(before, { r_pay: rate * 2 })).toBeCloseTo(must(endOf(before)) * 2, 1);
  });
  it("hangs on the assumption with the widest range", () => {
    const f = facts({ words: words("Pro is $9 a month."), cards: [card("conversion", "Print a free sign, no account")], aims: [{ says: "$900 a month", date: null, by: "you", person: true, day: null }], assumptions: [
      { what: "try", value: 0.3, low: 0.28, high: 0.32, by: "you", person: true, day: TODAY, why: "" },
      { what: "pay", value: 0.05, low: 0.005, high: 0.2, by: "Codex", person: false, day: TODAY, why: "a guess" },
    ] });
    expect(must(must(read(f).back).sensitive).id).toBe("pay");
  });
  it("works a subscription's money back through those who leave", () => {
    const f = facts({ words: words("Pro is $10 a month."), aims: [{ says: "$1,000 a month", date: null, by: "you", person: true, day: null }], assumptions: [{ what: "churn", value: 0.1, low: 0.05, high: 0.2, by: "you", person: true, day: TODAY, why: "" }] });
    const b = must(read(f).back);
    expect(must(b.rows.find((r) => r.step === "pay")).required).toBeCloseTo((100 * 0.1) / (1 - 0.9 ** 12), 3);
    expect(endOf(b, { r_pay: must(b.handles.find((h) => h.id === "r_pay")).value })).toBeGreaterThan(0);
  });
  it("a person's guess beats an agent's", () => {
    const f = facts({ aims: [{ says: "10 sales a month", date: null, by: "you", person: true, day: null }], assumptions: [
      { what: "pay", value: 0.02, low: 0.01, high: 0.04, by: "you", person: true, day: TODAY, why: "" },
      { what: "pay", value: 0.5, low: 0.4, high: 0.6, by: "Codex", person: false, day: TODAY, why: "" },
    ] });
    expect(must(must(read(f).back).handles.find((h) => h.id === "r_pay")).value).toBe(0.02);
  });
});

describe("what's tried on a step", () => {
  it("is worth a range once the rest is measured or assumed, and says what's missing when not", () => {
    const s = read(facts({ words: words("Pro is $9 a month."), cards: [card("conversion", "Print a free sign, no account")] }));
    const chain = chainOf(s.steps);
    expect(worthOf(chain, "try", [0.1, 0.2], s.earns.price, []).says).toContain("can't be said until");
    const known = [{ what: "pay", value: 0.1, low: 0.05, high: 0.2, by: "you", person: true, day: TODAY, why: "" }, { what: "stay", value: 0.8, low: 0.7, high: 0.9, by: "you", person: true, day: TODAY, why: "" }];
    const w = worthOf(chain, "try", [0.1, 0.2], s.earns.price, known);
    expect(w.high).toBeCloseTo(must(w.low) * 2, 5);
    expect(must(w.money)[1]).toBeGreaterThan(must(w.money)[0]);
  });
  it("sets what came, from measured numbers, beside what was expected", () => {
    const s = read(facts({ tests: [{ at: "acme/said/1", step: "visit", what: "Rewrote titles", low: 0.02, high: 0.04, until: "2026-12-28", by: "you", day: "2026-12-01" }] }));
    expect(must(s.tests[0]).came).toMatchObject({ value: 0.02 });
    expect(must(s.tests[0]).cameSays).toContain("inside what was expected");
  });
  it("can't say what it did on a step nothing measures", () => {
    const s = read(facts({ tests: [{ at: "a", step: "pay", what: "Cheaper kit", low: 0.01, high: 0.02, until: null, by: "you", day: "2026-12-01" }] }));
    expect(must(s.tests[0]).came).toBeNull();
    expect(must(s.tests[0]).cameSays).toContain("Nothing measures this step");
  });
});

describe("every business side by side", () => {
  const a = bare("acme", "Acme", facts({ reach: { found: 47, told: 0, answered: 0, tried: 0, paid: 0, drafts: 12, since: null } }));
  const b = bare("beta", "Beta", facts({ series: [series("views", 100), series("clicks", 2)] }));
  const l = lineupOf([a, b], { parts: [], shared: 0, budget: { daily: 5, left: 5, by: { acme: 2 }, spent30: {} } });
  it("compares only what's counted the same way", () => {
    expect(l.rows.find((r) => r.role === "visit")).toMatchObject({ comparable: true });
    expect(l.rows.find((r) => r.role === "pay")).toMatchObject({ comparable: false, says: "No business measures it." });
  });
  it("sends the agent where the most people pass unseen, the hour to who's waiting, and no dollar anywhere", () => {
    expect(l.next.find((m) => m.of === "agent")).toMatchObject({ space: "acme", step: "pay" });
    expect(must(l.next.find((m) => m.of === "hour")).why).toContain("47");
    expect(l.next.find((m) => m.of === "dollar")).toMatchObject({ space: null });
  });
  it("says how the day's agent money is split", () => expect(l.agents.says).toContain("Acme $2.00 of $5.00 a day; $3.00 is anyone's"));
});

describe("what it says when only later steps are counted, or the people on file differ", () => {
  it("never says every step is measured when one isn't", () => {
    const s = read(facts({ series: [series("clicks", 20)] }));
    expect(s.steps.some((x) => x.route === "main" && !x.number)).toBe(true);
    expect(s.stuck.says).not.toContain("Every step is measured");
  });
  it("keeps those who said it apart from others on file", () => {
    const reach = { found: 47, said: 28, told: 0, answered: 0, tried: 0, paid: 0, drafts: 0, since: null };
    const s = read(facts({ reach }));
    expect(s.steps.find((x) => x.id === "found")?.label).toBe("On file");
    expect(s.stuck.also[0]?.says).toContain("28 people who said they have this problem and 19 others are on file");
    const next = lineupOf([bare("acme", "Acme", facts({ reach }))], { parts: [], shared: 0, budget: { daily: 5, left: 5, by: {}, spent30: {} } }).next.find((m) => m.of === "hour");
    expect(next?.why).toContain("28 said they have the problem, 19 others are on file");
    expect(read(facts({ reach: { ...reach, said: 47 } })).steps.find((x) => x.id === "found")?.label).toBe("Found with the problem");
  });
});
