// Going wide (docs/explorations/go-wide.md, items 3 to 5 and 8): one angle drafted for every kind of
// customer on several channels, each kind's frame adding up its copy's results, the call to cut the weakest
// and double down on the leader on its day (person-only, undoable), and the scoreboard.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { countedFit, frameTotalsOf, resolveCard } from "../src/core/cards.ts";
import { approvingMinutes, scoreboardOf } from "../src/core/live.ts";
import type { Totals } from "../src/core/outcomes.ts";
import type { Architecture } from "../src/core/types.ts";
import { asksOf, callDay, cutCallOf, doubleDownPlan, draftFor, shareOut, widePlan, WIDE_FRAMES, type Customer } from "../src/core/wide.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc } from "../src/truth/files.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

const CUSTOMERS: Customer[] = [
  { subject: "restaurants", name: "Restaurants", asks: "change the hours, swap the menu, add a holiday notice" },
  { subject: "dental", name: "Dental", asks: "add a new dentist, update insurance, change the booking link" },
  { subject: "home-services", name: "Home services", asks: "add a service area, swap the seasonal promo, change the phone number" },
  { subject: "real-estate", name: "Real estate", asks: "add a listing, mark one sold, change the agent photo" },
];
const totals = (visit: number, signup: number): Totals => ({ n: { visit, signup, payment: 0, reply: 0, install: 0, cancel: 0, booking: 0, call: 0, donation: 0, listing: 0, subscriber: 0, other: 0 }, money: {}, first: "2026-12-09", last: "2026-12-14", outcomes: visit + signup });

describe("drafting one angle for a kind of customer", () => {
  const input = { angle: "The owner's yes is the slow part", customer: CUSTOMERS[2] as Customer, product: "Strelva", promise: "Your agent builds it. Your client says yes.", site: "https://strelva.com/" };

  it("writes every channel from the angle and the everyday asks, the promise as a reference", () => {
    expect(asksOf("change the hours, swap the menu and add a notice")).toEqual(["change the hours", "swap the menu", "add a notice"]);
    for (const f of WIDE_FRAMES) {
      const w = draftFor(f, input);
      expect(`${w.title}\n${w.body}`, f).toMatch(/service area|seasonal promo|Home services|home services/i);
      expect(`${w.title}\n${w.body}`, f).not.toContain("undefined");
    }
    expect(draftFor("linkedin-post", input).body).toContain("{promise}");
    expect(draftFor("reddit-post", input).title).toMatch(/^Home services: how do you handle "add a service area"/);
    // The video script is a hook, three beats and the ask.
    const v = draftFor("video-script", input);
    expect(v.body.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(3);
  });

  it("keeps posts that must fit inside X and Bluesky, and the email's subject on a phone", () => {
    const long = { ...input, promise: "x".repeat(200) };
    for (const f of ["x-post", "bluesky-post"] as const) {
      const w = draftFor(f, long);
      const filled = { title: w.title, body: w.body.replaceAll("{promise}", long.promise) };
      expect(countedFit(f, filled).cut.every((c) => !c.over), f).toBe(true);
    }
    expect(draftFor("email-open", input).title.length).toBeLessThanOrEqual(37);
  });
});

describe("widePlan", () => {
  const board: Architecture = { nodes: [{ id: "hero-card", kind: "copy", label: "", copy: "hero", frame: "hero-desktop", at: [0, 0] }] };
  const plan = widePlan(board, { angle: "The owner's yes is the slow part", customers: CUSTOMERS, frames: ["x-post", "linkedin-post", "reddit-post"], product: "Strelva", promise: "P", site: null, assets: ["hero", "x-dental"] });

  it("makes one frame per kind of customer, with its own values, and a piece per channel inside it", () => {
    expect(plan.frames.map((f) => f.label)).toEqual(["Restaurants", "Dental", "Home services", "Real estate"]);
    expect(plan.frames[2]?.values).toEqual({ buyer: "Home services", asks: CUSTOMERS[2]?.asks });
    expect(plan.frames[2]?.subject).toBe("home-services");
    expect(plan.copy).toHaveLength(12);
    // Ids read like the by-hand run's, and never reuse one that's taken.
    expect(plan.copy.map((c) => c.id)).toContain("li-home-services");
    expect(plan.copy.map((c) => c.id)).toContain("x-dental-2");
    // Every copy card sits inside its own frame, and frames stack below the board without touching.
    for (const c of plan.copy) {
      const n = plan.board.nodes.find((x) => x.id === c.card);
      const f = plan.frames.find((x) => x.id === c.region);
      expect(n?.at && f && n.at[0] >= f.at[0] && n.at[1] >= f.at[1] && n.at[0] <= f.at[0] + f.size[0] && n.at[1] <= f.at[1] + f.size[1]).toBe(true);
    }
    for (let i = 1; i < plan.frames.length; i++) expect(plan.frames[i]?.at[1]).toBeGreaterThan((plan.frames[i - 1]?.at[1] ?? 0) + (plan.frames[i - 1]?.size[1] ?? 0));
    expect(plan.frames[0]?.at[1]).toBeGreaterThan(0);
    // Each frame opens with who it's for, as a value card.
    expect(plan.board.nodes.filter((n) => n.value?.startsWith("subject:"))).toHaveLength(4);
  });

  it("refuses an empty angle, no channels and a kind listed twice", () => {
    expect(() => widePlan(board, { angle: " ", customers: CUSTOMERS, frames: ["x-post"], product: "S", promise: "", site: null, assets: [] })).toThrow(/angle/);
    expect(() => widePlan(board, { angle: "A", customers: CUSTOMERS, frames: [], product: "S", promise: "", site: null, assets: [] })).toThrow(/channel/);
    expect(() => widePlan(board, { angle: "A", customers: [CUSTOMERS[0] as Customer, CUSTOMERS[0] as Customer], frames: ["x-post"], product: "S", promise: "", site: null, assets: [] })).toThrow(/twice/);
  });

  it("adds up every piece of copy in a frame, for its label and a number card", () => {
    const results = { "x-home-services": totals(60, 5), "li-home-services": totals(40, 4), "x-real-estate": totals(30, 0) };
    const t = frameTotalsOf(plan.board, results);
    expect(t["for-home-services"]?.n.signup).toBe(9);
    expect(t["for-home-services"]?.n.visit).toBe(100);
    expect(t["for-real-estate"]?.n.signup).toBe(0);
    expect(t["for-dental"]).toBeUndefined();
    const card = resolveCard({ id: "sum", kind: "number", label: "", source: { from: "frame", frame: "for-home-services", kind: "signup" }, at: [0, 0] }, { board: plan.board, offer: { promise: "", price: "", offer: "", audiences: [] }, claims: [], assets: [], readings: {}, results, bet: null });
    expect(card.kind === "number" && card.value).toBe(9);
    expect(card.kind === "number" && card.label).toBe("signups in Home services");
  });
});

describe("the call on the kinds of customer", () => {
  const rows = (pairs: [string, number, number][]) => ({ success: "signup" as const, says: null, leader: null, rows: pairs.map(([label, n, of]) => ({ channel: `for-${label.toLowerCase().replace(/ /g, "-")}`, label, n, of, rate: of ? n / of : null, best: 0, copy: [] })) });

  it("comes a week after going live, or on the day the person set", () => {
    expect(callDay("2026-12-08T15:00:00Z", null)).toBe("2026-12-15");
    expect(callDay("2026-12-08T15:00:00Z", "2026-12-11")).toBe("2026-12-11");
    expect(callDay(null, null)).toBeNull();
  });

  it("asks to cut the weakest and write ten for the leader, only on its day and only with a leader", () => {
    const r = rows([["Home services", 9, 140], ["Dental", 3, 80], ["Restaurants", 1, 60], ["Real estate", 0, 40]]);
    expect(cutCallOf(r, { day: "2026-12-15", today: "2026-12-14" })).toBeNull();
    const c = cutCallOf(r, { day: "2026-12-15", today: "2026-12-15" });
    expect(c?.title).toBe("Home services brought 9 sign-ups, real estate 0. Cut real estate and write the next ten for home services?");
    expect(c?.cut.frame).toBe("for-real-estate");
    expect(c?.lead.frame).toBe("for-home-services");
    // Nothing brought anything, or everyone the same: no call yet.
    expect(cutCallOf(rows([["A", 0, 10], ["B", 0, 5]]), { day: "2026-12-15", today: "2026-12-20" })).toBeNull();
    expect(cutCallOf(rows([["A", 2, 10], ["B", 2, 50]]), { day: "2026-12-15", today: "2026-12-20" })).toBeNull();
    expect(cutCallOf(rows([["A", 2, 10]]), { day: "2026-12-15", today: "2026-12-20" })).toBeNull();
  });

  it("shares the next ten out by what each channel brought", () => {
    expect(shareOut([{ frame: "x-post", n: 5 }, { frame: "linkedin-post", n: 4 }, { frame: "reddit-post", n: 0 }])).toEqual({ "x-post": 5, "linkedin-post": 4, "reddit-post": 1 });
    expect(Object.values(shareOut([{ frame: "x-post", n: 0 }, { frame: "email-open", n: 0 }, { frame: "reddit-post", n: 0 }])).reduce((s, x) => s + x, 0)).toBe(10);
  });

  it("drafts the ten inside the leader's frame, from what worked, pushing the frames beside it over", () => {
    const a: Architecture = {
      nodes: [
        { id: "x-h", kind: "copy", label: "", copy: "x-h", frame: "x-post", at: [300, 80] },
        { id: "li-h", kind: "copy", label: "", copy: "li-h", frame: "linkedin-post", at: [700, 80] },
        { id: "next-card", kind: "copy", label: "", copy: "x-n", frame: "x-post", at: [1300, 80] },
      ],
      frames: [
        { id: "for-h", label: "Home services", at: [0, 0], size: [1100, 600], subject: "h", values: { buyer: "Home services", asks: "add a service area, swap the promo" } },
        { id: "beside", label: "Beside", at: [1200, 0], size: [500, 600] },
      ],
    };
    const p = doubleDownPlan(a, "for-h", { copy: { "x-h": { title: "", body: "Small asks take a week. Not any more." }, "li-h": { title: "", body: "Hi" } }, results: { "x-h": totals(60, 5), "li-h": totals(40, 1) }, assets: ["x-h", "li-h", "x-n"], product: "Strelva", promise: "P", site: null });
    expect(p.copy).toHaveLength(10);
    expect(p.copy.filter((c) => c.frame === "x-post").length).toBeGreaterThan(p.copy.filter((c) => c.frame === "linkedin-post").length);
    // The best X post's opening leads the first new X post.
    expect(p.copy.find((c) => c.frame === "x-post")?.words.body.startsWith("Small asks take a week")).toBe(true);
    const grown = p.board.frames?.find((f) => f.id === "for-h");
    for (const c of p.copy) {
      const n = p.board.nodes.find((x) => x.id === c.card);
      expect((n?.at?.[0] ?? 0) <= (grown?.at[0] ?? 0) + (grown?.size[0] ?? 0)).toBe(true);
    }
    const dx = (grown?.size[0] ?? 0) - 1100;
    expect(p.board.frames?.find((f) => f.id === "beside")?.at[0]).toBe(1200 + dx);
    expect(p.board.nodes.find((n) => n.id === "next-card")?.at?.[0]).toBe(1300 + dx);
    expect(() => doubleDownPlan({ ...a, frames: [{ ...(a.frames?.[0] as NonNullable<Architecture["frames"]>[number]), cut: "2026-12-15" }] }, "for-h", { copy: {}, results: {}, assets: [], product: "S", promise: "", site: null })).toThrow(/cut/);
  });
});

describe("the scoreboard", () => {
  it("times yeses as sittings and says what each hour of approving earned", () => {
    // Three yeses a few minutes apart are one sitting of 6 minutes and a minute; one alone is a minute.
    expect(approvingMinutes(["2026-12-08T10:00:00Z", "2026-12-08T10:03:00Z", "2026-12-08T10:06:00Z", "2026-12-08T15:00:00Z"])).toBe(8);
    const now = Date.parse("2026-12-20T12:00:00Z");
    const s = scoreboardOf(
      [
        { kind: "payment", value: 240, currency: "USD", observedAt: "2026-12-10T00:00:00Z", asset: "x-home" },
        { kind: "payment", value: 240, currency: "USD", observedAt: "2026-12-11T00:00:00Z", asset: "li-home" },
        { kind: "payment", value: 999, currency: "USD", observedAt: "2026-11-30T00:00:00Z", asset: "x-home" },
        { kind: "payment", value: 50, currency: "USD", observedAt: "2026-12-11T00:00:00Z", asset: null },
      ],
      [
        { at: "2026-12-08T10:00:00Z", by: "app" },
        { at: "2026-12-08T10:59:00Z", by: "app" },
        { at: "2026-12-08T10:30:00Z", by: "tract" },
      ],
      now,
    );
    expect(s.says).toBe("$480 traced to your links in December");
    expect(s.minutes).toBe(2);
    expect(s.sub).toBe("$14,400 for every hour you spent approving (2 minutes)");
  });

  it("is honest when nothing came back", () => {
    const s = scoreboardOf([], [{ at: "2026-12-08T10:00:00Z", by: "terminal" }], Date.parse("2026-12-20T12:00:00Z"));
    expect(s.says).toBe("No revenue traced to your links yet in December");
    expect(s.sub).toBe("You spent 1 minute approving this month");
    expect(scoreboardOf([], [], Date.parse("2026-12-20T12:00:00Z")).sub).toBe("Nothing approved yet this month");
  });
});

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };

describe("going wide on a product", () => {
  let gtm: Gtm;
  let file: string;
  let t: Record<string, Tool>;
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await t[name]?.handler({ product: "alpha", agent: "claude", ...args });
    if (!r || r.isError) throw new Error(r?.content[0]?.text ?? `no tool ${name}`);
    return JSON.parse(r.content[0]?.text ?? "null");
  };
  let n = 0;
  const result = async (asset: string, kind: "visit" | "signup", times: number) => {
    for (let i = 0; i < times; i++) await gtm.outcomes.record({ product: "alpha", ref: asset, asset, kind, observedAt: "2026-12-09T10:00:00Z", source: "test", sourceRef: `r${n++}`, createdBy: "test" });
  };

  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    const dir = mkdtempSync(join(tmpdir(), "wide-"));
    cpSync(FIXTURE, dir, { recursive: true });
    file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: alpha"));
    await gtm.truth.register(dir);
    t = (buildServer(gtm, { product: "alpha" }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  });
  afterEach(async () => {
    await gtm.close();
  });

  it("an agent drafts every kind of customer in one call, as suggestions in its run, and the run undoes it all", async () => {
    expect(Object.keys(t)).toContain("draft_for_customers");
    expect(Object.keys(t).some((x) => /approve|keep|ship|cut|send|confirm/.test(x) && /customer|wide|double/.test(x))).toBe(false);
    await call("begin_run", { prompt: "Go wide on four kinds of agency client" });
    const r = await call("draft_for_customers", { angle: "The owner's yes is the slow part", customers: CUSTOMERS.map(({ name, asks }) => ({ name, asks })), frames: ["x-post", "linkedin-post", "reddit-post"], why: "From the dogfood run", drafts: { "dental/x-post": { title: "", body: "Dental clients ask for tiny changes. {approval}" } } });
    expect(r.frames).toHaveLength(4);
    expect(r.copy).toHaveLength(12);
    const doc = readDoc(file);
    // Suggestions only: nothing approved, nothing in the copy's own words yet.
    for (const c of r.copy as { copy: string }[]) {
      expect(doc.assets[c.copy]?.approved).toBeFalsy();
      expect(doc.assets[c.copy]?.body).toBe("");
      expect(doc.assets[c.copy]?.suggested?.body).toBeTruthy();
    }
    expect(doc.assets["x-dental"]?.suggested?.body).toBe("Dental clients ask for tiny changes. {approval}");
    // New kinds of customer became subjects.
    expect((await gtm.truth.subjects("alpha")).map((s) => s.id)).toEqual(expect.arrayContaining(["restaurants", "dental", "home-services", "real-estate"]));
    const run = (await gtm.truth.history("alpha")).find((h) => h.run)?.run ?? "";
    expect(run).toBeTruthy();
    await gtm.undoRun("alpha", run);
    const after = readDoc(file);
    expect((after.board.frames ?? []).some((f) => f.subject)).toBe(false);
    expect(after.assets["x-dental"]).toBeUndefined();
  });

  it("the person goes wide, results add up per kind of customer, and on its day home asks once to cut and double down", async () => {
    const r = await gtm.wide.draft("alpha", { angle: "The owner's yes is the slow part", customers: CUSTOMERS.map(({ name, asks }) => ({ name, asks })), frames: ["x-post", "linkedin-post", "reddit-post"] }, { by: "you", why: "" });
    expect(readDoc(file).assets["x-home-services"]?.body).toBeTruthy();
    // Restaurants' copy hasn't gone out: it isn't in the comparison yet.
    for (const c of r.plan.copy) if (c.subject !== "restaurants") await gtm.live.mark("alpha", c.id, "2026-12-08T15:00:00Z");
    await result("x-home-services", "visit", 6);
    await result("x-home-services", "signup", 5);
    await result("li-home-services", "signup", 4);
    await result("x-dental", "visit", 4);
    await result("x-dental", "signup", 2);
    await result("x-real-estate", "visit", 3);
    const v = await gtm.wide.view("alpha");
    expect(v?.customers.rows.map((x) => [x.label, x.n])).toEqual([["Home services", 9], ["Dental", 2], ["Real estate", 0]]);
    expect(v?.channels.rows.map((x) => x.label)).toEqual(["Posts on X", "Posts on LinkedIn", "Posts on Reddit"]);
    expect(v?.day).toBe("2026-12-15");
    expect(await gtm.waiting("alpha", "2026-12-14")).not.toEqual(expect.arrayContaining([expect.objectContaining({ kind: "cut" })]));
    const items = (await gtm.waiting("alpha", "2026-12-15")).filter((x) => x.kind === "cut");
    expect(items[0]?.title).toBe("Home services brought 9 sign-ups, real estate 0. Cut real estate and write the next ten for home services?");

    const before = Object.keys(readDoc(file).assets).length;
    const a = await gtm.wide.answer("alpha", { cut: items[0]?.ref?.frame, winner: items[0]?.ref?.winner });
    expect(a.steps).toHaveLength(2);
    const doc = readDoc(file);
    expect(doc.board.frames?.find((f) => f.id === "for-real-estate")?.cut).toBeTruthy();
    expect(Object.keys(doc.assets).length).toBe(before + 10);
    // Recorded as the person's yeses, and asked only once for its day.
    expect((await gtm.truth.yeses.list("alpha")).map((y) => y.kind)).toEqual(expect.arrayContaining(["cut", "double_down"]));
    expect((await gtm.waiting("alpha", "2026-12-16")).some((x) => x.kind === "cut")).toBe(false);
    // A cut frame stays on the board with its copy, and comes back.
    expect(doc.assets["x-real-estate"]).toBeTruthy();
    await gtm.wide.bringBack("alpha", "for-real-estate");
    expect(readDoc(file).board.frames?.find((f) => f.id === "for-real-estate")?.cut).toBeUndefined();
    // Undo of the double down takes its ten drafts back.
    await gtm.wide.undo("alpha", a.steps[1] ?? "");
    expect(Object.keys(readDoc(file).assets).length).toBe(before);
    // The whole step undoes as one, copy too.
    await gtm.wide.undo("alpha", r.step);
    expect(readDoc(file).assets["x-home-services"]).toBeUndefined();
    expect((readDoc(file).board.frames ?? []).some((f) => f.subject)).toBe(false);
  });
});
