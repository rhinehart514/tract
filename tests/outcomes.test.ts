// Results by ref: links leave tagged, results come back tied to the copy that caused them,
// and the bet's count fills in from them (docs/adr/0005, 0014).

import { believe } from "./believe.ts";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { betCountOf, countWords, measureOf, portfolioCountOf, totalsByAsset, totalsLine, totalsOf, type Outcome } from "../src/core/outcomes.ts";
import { isRef, refsIn, tagLinks, tagUrl } from "../src/core/ref.ts";
import { outgoing } from "../src/core/channels.ts";
import type { Bet } from "../src/core/types.ts";
import { BUDGETS_USD, MODELS, createAgentRunner, type QueryFn } from "../src/canvas/runner.ts";
import { missingFor, pullResults } from "../src/canvas/results.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

describe("refs on every link", () => {
  it("adds ?ref= to each link, keeping its query and the sentence's punctuation", async () => {
    expect(tagLinks("See https://strelva.dev/pricing?plan=pro.", "launch-post")).toBe("See https://strelva.dev/pricing?plan=pro&ref=launch-post.");
    expect(tagLinks("[Try it](https://strelva.dev) now", "hero")).toBe("[Try it](https://strelva.dev/?ref=hero) now");
    expect(tagLinks("no links here", "hero")).toBe("no links here");
  });

  it("never tags twice and never overwrites a ref someone already put there", async () => {
    const once = tagLinks("Go to https://a.dev/x and https://b.dev/?ref=partner", "post-1");
    expect(once).toBe("Go to https://a.dev/x?ref=post-1 and https://b.dev/?ref=partner");
    expect(tagLinks(once, "post-1")).toBe(once);
    expect(tagLinks(once, "other")).toBe(once);
  });

  it("gives a Stripe Payment Link client_reference_id too, so the payment comes back with its ref", async () => {
    const t = tagLinks("Buy: https://buy.stripe.com/test_eVa3do41l4Ye6KkcMN", "kit-launch");
    const u = new URL(t.slice(5));
    expect(u.searchParams.get("ref")).toBe("kit-launch");
    expect(u.searchParams.get("client_reference_id")).toBe("kit-launch");
    expect(tagLinks(t, "kit-launch")).toBe(t);
    // One someone set already stays.
    expect(tagUrl("https://buy.stripe.com/x?client_reference_id=cart_9", "kit")).toBe("https://buy.stripe.com/x?client_reference_id=cart_9&ref=kit");
  });

  it("only uses refs Stripe keeps: letters, numbers, dashes, underscores, at most 200", async () => {
    expect(isRef("launch-post_2")).toBe(true);
    expect(isRef("a".repeat(200))).toBe(true);
    expect(isRef("a".repeat(201))).toBe(false);
    expect(isRef("has space")).toBe(false);
    expect(tagUrl("https://a.dev", "bad ref")).toBe("https://a.dev");
    // Every copy id fits (asset ids are lowercase-with-dashes, at most 61).
    expect(isRef("z".repeat(61))).toBe(true);
  });

  it("reads refs back out of text", async () => {
    expect(refsIn("https://a.dev/?ref=one and https://buy.stripe.com/x?client_reference_id=two, https://c.dev")).toEqual(["one", "two"]);
  });

  it("goes out on a Gmail draft's body through the one outgoing path", async () => {
    expect(outgoing({ to: "a@b.co", subject: "Hi", title: "", body: "See https://a.dev" }, "first-email", []).body).toBe("See https://a.dev/?ref=first-email");
  });
});

const o = (over: Partial<Outcome>): Outcome => ({ id: 1, product: "p", ref: "r", asset: "r", kind: "visit", value: 1, currency: null, observedAt: "2026-12-06", source: "Vercel", sourceRef: null, createdBy: "claude", createdAt: "", ...over });

describe("totals", () => {
  it("adds counts and money per piece of copy, and says them in one line", async () => {
    const all = [o({ id: 1, kind: "visit", value: 12 }), o({ id: 2, kind: "signup", value: 2, observedAt: "2026-12-07" }), o({ id: 3, kind: "payment", value: 245, currency: "USD" }), o({ id: 4, kind: "payment", value: 50, currency: "usd" }), o({ id: 5, asset: null, ref: "gone", value: 9 })];
    const by = totalsByAsset(all);
    expect(Object.keys(by)).toEqual(["r"]);
    const t = by.r;
    expect(t?.n).toMatchObject({ visit: 12, signup: 2, payment: 2 });
    expect(t?.money).toEqual({ USD: 295 });
    expect(totalsLine(t as ReturnType<typeof totalsOf>, "2026-12-06T10:00:00Z")).toBe("12 visits · 2 sign-ups · $295 since Dec 6");
    expect(totalsLine(totalsOf([o({ kind: "reply", value: 1 })]))).toBe("1 reply since Dec 6");
    expect(totalsLine(totalsOf([]))).toBeNull();
    // Never "since" a day later than the first result.
    expect(totalsLine(totalsOf([o({ observedAt: "2026-12-02" })]), "2026-12-06")).toBe("1 visit since Dec 2");
  });
});

describe("which results a bet's number counts", () => {
  it("is a short, explicit rule on its words", async () => {
    expect(measureOf("Kits sold")).toEqual({ kind: "payment", money: false });
    expect(measureOf("Paying landlords")).toEqual({ kind: "payment", money: false });
    expect(measureOf("MRR")).toEqual({ kind: "payment", money: true });
    expect(measureOf("$ in the first month")).toEqual({ kind: "payment", money: true });
    expect(measureOf("Weekly visitors")).toEqual({ kind: "visit", money: false });
    expect(measureOf("Sign-ups")).toEqual({ kind: "signup", money: false });
    expect(measureOf("Replies to cold email")).toEqual({ kind: "reply", money: false });
    expect(measureOf("Installs")).toEqual({ kind: "install", money: false });
    expect(measureOf("NPS")).toBeNull();
    expect(measureOf("")).toBeNull();
  });

  it("counts products, not results, when the number is products with results", async () => {
    for (const words of ["Products with results", "products that got results", "Products with outcomes", "3 products having results"]) expect(measureOf(words)).toEqual({ kind: "product", money: false });
    // Only those words: a product's own sign-ups are sign-ups, and "results" alone names nothing.
    expect(measureOf("Product sign-ups")).toEqual({ kind: "signup", money: false });
    expect(measureOf("Results")).toBeNull();
    expect(measureOf("Products shipped")).toBeNull();
  });
});

describe("a bet that counts products with results", () => {
  const bet = (over: Partial<Bet> = {}): Bet => ({ stage: "testing", says: "Running GTM through Cofork makes results visible", test: { by: "2027-02-01", pass: "3 products with results tied to their links" }, primary: "Products with results", log: [{ on: "2026-12-01", stage: "testing", why: "" }], ...over });

  it("counts each product once, on the day of its first result by ref on its own copy since the test began", async () => {
    const c = portfolioCountOf(bet(), [
      // Two results on its copy: counted once, on the first.
      { product: "strelva", outcomes: [o({ id: 1, kind: "visit", observedAt: "2026-12-04" }), o({ id: 2, kind: "payment", observedAt: "2026-12-02" })] },
      // Its only result came back by a ref that names no copy: nothing traces it to words that went out.
      { product: "rodentradar", outcomes: [o({ id: 3, asset: null, observedAt: "2026-12-03" })] },
      // A cancellation isn't a result, and a result from before the test doesn't count.
      { product: "tract", outcomes: [o({ id: 4, kind: "cancel", observedAt: "2026-12-05" }), o({ id: 5, observedAt: "2026-11-20" })] },
      { product: "kiln", outcomes: [o({ id: 6, kind: "signup", observedAt: "2026-12-05" })] },
      { product: "empty", outcomes: [] },
    ]);
    expect(c).toMatchObject({ n: 2, measure: { kind: "product" }, products: ["strelva", "kiln"], outcomes: [2, 6] });
    expect(c?.tally.map(({ on, n }) => ({ on, n }))).toEqual([
      { on: "2026-12-02", n: 1 },
      { on: "2026-12-05", n: 2 },
    ]);
    expect(countWords(c as NonNullable<typeof c>)).toBe("2 products with results by ref");
  });

  it("adds new products to a count the person typed, and stays out of every other kind of bet", async () => {
    const typed = bet({ count: { n: 1, on: "2026-12-03" } });
    const c = portfolioCountOf(typed, [{ product: "kiln", outcomes: [o({ id: 6, observedAt: "2026-12-05" })] }]);
    expect(c).toMatchObject({ n: 2, from: "results" });
    expect(countWords(c as NonNullable<typeof c>)).toBe("You counted 1 Dec 3, + 1 product with a result since");
    expect(portfolioCountOf(bet({ primary: "Kits sold" }), [{ product: "kiln", outcomes: [o({ id: 6 })] }])).toBeNull();
    expect(portfolioCountOf(bet(), [{ product: "kiln", outcomes: [] }])).toBeNull();
    // And a bet's own count never reads products as if they were results.
    expect(betCountOf(bet(), [o({ id: 6 })])).toBeNull();
  });
});

describe("the bet counts itself from results", () => {
  const bet = (over: Partial<Bet> = {}): Bet => ({ stage: "testing", says: "Makers buy kits", test: { by: "2027-01-31", pass: "10 kits" }, primary: "Kits sold", log: [{ on: "2026-12-01", stage: "testing", why: "" }], ...over });
  const pay = (id: number, on: string) => o({ id, kind: "payment", value: 49, currency: "USD", observedAt: on });

  it("counts matching results since the test began, each day traced to its results", async () => {
    const c = betCountOf(bet(), [pay(1, "2026-11-20"), pay(2, "2026-12-02"), pay(3, "2026-12-02"), pay(4, "2026-12-05"), o({ id: 5, kind: "visit", value: 40, observedAt: "2026-12-03" })]);
    expect(c).toMatchObject({ n: 3, on: "2026-12-05", from: "results", outcomes: [2, 3, 4] });
    expect(c?.tally).toEqual([
      { on: "2026-12-02", n: 2, from: "results", outcomes: [2, 3] },
      { on: "2026-12-05", n: 3, from: "results", outcomes: [4] },
    ]);
    expect(countWords(c as NonNullable<typeof c>)).toBe("From 3 payments that came back by ref");
  });

  it("lets the count a person typed win on its day, and adds what came back after it", async () => {
    const typed = bet({ count: { n: 5, on: "2026-12-03" }, tally: [{ on: "2026-12-03", n: 5 }] });
    const c = betCountOf(typed, [pay(1, "2026-12-02"), pay(2, "2026-12-03"), pay(3, "2026-12-04"), pay(4, "2026-12-06")]);
    expect(c?.tally.map(({ on, n, from }) => ({ on, n, from }))).toEqual([
      { on: "2026-12-02", n: 1, from: "results" },
      { on: "2026-12-03", n: 5, from: "you" },
      { on: "2026-12-04", n: 6, from: "results" },
      { on: "2026-12-06", n: 7, from: "results" },
    ]);
    expect(countWords(c as NonNullable<typeof c>)).toBe("You counted 5 Dec 3, + 2 payments since");
    // Typed today, after everything that came back: the typed count stands.
    const today = betCountOf({ ...typed, count: { n: 9, on: "2026-12-06" }, tally: [...(typed.tally ?? []), { on: "2026-12-06", n: 9 }] }, [pay(1, "2026-12-02"), pay(4, "2026-12-06")]);
    expect(today).toMatchObject({ n: 9, from: "you" });
  });

  it("sums the money when the number is money, and steps aside when nothing matches", async () => {
    expect(betCountOf(bet({ primary: "Revenue" }), [pay(1, "2026-12-02"), pay(2, "2026-12-03"), o({ id: 3, kind: "payment", value: 1, observedAt: "2026-12-03" })])?.n).toBe(98);
    expect(betCountOf(bet({ primary: "NPS" }), [pay(1, "2026-12-02")])).toBeNull();
    expect(betCountOf(bet(), [o({ kind: "visit", value: 3 })])).toBeNull();
    expect(betCountOf(null, [pay(1, "2026-12-02")])).toBeNull();
  });
});

const STRIPE: Discovered = { name: "claude.ai Stripe", label: "Stripe", status: "connected", reads: ["mcp__claude_ai_Stripe__list_checkout_sessions"], tools: 9, mailDraft: null };

let gtm: Gtm;
let dir: string;
beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([STRIPE]));
  dir = mkdtempSync(join(tmpdir(), "tract-outcomes-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", "product: alpha"));
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

const approved = async (id: string, kind: "page" | "post", body: string, file?: string) => {
  await gtm.assets.save("alpha", id, { kind, title: kind === "page" ? "Kits" : "", body, ...(file ? { file } : {}) });
  const hash = (await gtm.assets.list("alpha")).find((a) => a.id === id)?.hash ?? "";
  // Past the word limits with a reason: these tests are about links, not length.
  return await gtm.assets.approve("alpha", id, hash, "Testing links");
};

describe("the outcome store", () => {
  it("ties a result to the copy its ref names, and keeps the same result from the same tool once", async () => {
    await approved("launch-post", "post", "Kits are out: https://strelva.dev/kits");
    const a = await gtm.recordOutcome({ product: "alpha", ref: "launch-post", kind: "payment", value: 49, currency: "usd", observedAt: "2026-12-06", source: "Stripe", sourceRef: "cs_test_1", createdBy: "claude" });
    expect(a).toMatchObject({ duplicate: false, outcome: { asset: "launch-post", currency: "USD", value: 49 } });
    const again = await gtm.recordOutcome({ product: "alpha", ref: "launch-post", kind: "payment", value: 49, currency: "USD", observedAt: "2026-12-06", source: "Stripe", sourceRef: "cs_test_1", createdBy: "claude" });
    expect(again).toMatchObject({ duplicate: true, outcome: { id: a.outcome.id } });
    // Another tool may see a result with the same id; by hand, with no id, each one counts.
    await gtm.recordOutcome({ product: "alpha", ref: "launch-post", kind: "visit", value: 3, observedAt: "2026-12-06", source: "you", createdBy: "you" });
    await gtm.recordOutcome({ product: "alpha", ref: "launch-post", kind: "visit", value: 3, observedAt: "2026-12-06", source: "you", createdBy: "you" });
    expect(await gtm.outcomes.list("alpha")).toHaveLength(3);
    // A ref that names no copy is kept, unattached.
    expect((await gtm.recordOutcome({ product: "alpha", ref: "nope", kind: "visit", observedAt: "2026-12-06", source: "Vercel", createdBy: "claude" })).outcome.asset).toBeNull();
    // A ref a letter or a word off a copy's id is a typo, refused with the id it likely meant.
    for (const ref of ["launch-pots", "launch-post-typo", "launch"]) await expect(gtm.recordOutcome({ product: "alpha", ref, kind: "visit", observedAt: "2026-12-06", source: "you", createdBy: "you" })).rejects.toThrow(/Did you mean "launch-post"/);
  });

  it("reads a payment's amount with no currency in the price's currency, and refuses it when the price says none", async () => {
    await approved("launch-post", "post", "Kits are out: https://strelva.dev/kits");
    const pay = { product: "alpha", ref: "launch-post", kind: "payment" as const, value: 4, observedAt: "2026-12-06", source: "Stripe", createdBy: "claude" };
    await expect(gtm.recordOutcome(pay)).rejects.toThrow(/give its currency/);
    // One payment with no amount is still one payment.
    expect((await gtm.recordOutcome({ ...pay, value: 1 })).outcome.currency).toBeNull();
    await gtm.truth.setGtmOffer("alpha", (await gtm.truth.pages("alpha")).page, { price: "$49 a month" });
    expect((await gtm.recordOutcome(pay)).outcome).toMatchObject({ currency: "USD", value: 4 });
    const t = (await gtm.results("alpha")).byAsset["launch-post"];
    expect(t?.n.payment).toBe(2);
    expect(t?.money).toEqual({ USD: 4 });
    // What hasn't happened yet isn't a result.
    await expect(gtm.recordOutcome({ ...pay, observedAt: "2099-01-01" })).rejects.toThrow(/hasn't happened yet/);
  });

  it("refuses anything about a person, and values that don't make sense", async () => {
    const base = { product: "alpha", ref: "launch-post", kind: "reply" as const, observedAt: "2026-12-06", source: "Gmail", createdBy: "claude" };
    await expect(gtm.recordOutcome({ ...base, sourceRef: "jane@acme.com" })).rejects.toThrow(/email/);
    await expect(gtm.recordOutcome({ ...base, source: "jane@acme.com" })).rejects.toThrow(/email/);
    await expect(gtm.recordOutcome({ ...base, value: 0 })).rejects.toThrow(/above zero/);
    await expect(gtm.recordOutcome({ ...base, value: 1.5 })).rejects.toThrow(/whole number/);
    await expect(gtm.recordOutcome({ ...base, currency: "USD" })).rejects.toThrow(/Only a payment/);
    await expect(gtm.recordOutcome({ ...base, kind: "payment", currency: "dollars" })).rejects.toThrow(/three-letter/);
    await expect(gtm.recordOutcome({ ...base, observedAt: "yesterday" })).rejects.toThrow(/when it happened/);
    await expect(gtm.recordOutcome({ ...base, ref: "has space" })).rejects.toThrow(/copy's id/);
    await expect(gtm.recordOutcome({ ...base, kind: "hug" as never })).rejects.toThrow(/one of/);
  });

  it("is a new table: opening an existing database again adds it and loses nothing", async () => {
    const raw = await memoryStore();
    expect(await raw.all("select table_name as name from information_schema.tables where table_schema = 'public' and table_name in ('signal_outcomes', 'signal_pulls') order by table_name")).toEqual([{ name: "signal_outcomes" }, { name: "signal_pulls" }]);
    await raw.close();
  });
});

describe("publishing carries the ref", () => {
  it("writes every link in the published file with the copy's ref, and a Stripe link with client_reference_id", async () => {
    await approved("kits-page", "page", "Order a kit at https://buy.stripe.com/test_abc or read https://strelva.dev/kits.", "content/kits.md");
    await gtm.assets.publish("alpha", "kits-page");
    const text = readFileSync(join(dir, "content", "kits.md"), "utf8");
    expect(text).toContain("https://buy.stripe.com/test_abc?ref=kits-page&client_reference_id=kits-page");
    expect(text).toContain("https://strelva.dev/kits?ref=kits-page.");
    // The approved words in the .tract file are untouched, so the approval still holds; publishing again is a no-op.
    expect((await gtm.assets.list("alpha")).find((a) => a.id === "kits-page")?.approved).not.toBeNull();
    await gtm.assets.publish("alpha", "kits-page");
    expect(readFileSync(join(dir, "content", "kits.md"), "utf8")).toBe(text);
  });
});

type Tool = { handler: (args: unknown) => Promise<{ structuredContent: Record<string, unknown> }> };
const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool & { outputSchema?: unknown }> })._registeredTools[name] as Tool & { outputSchema?: unknown };

describe("the loop, end to end on a copy of the fixture", () => {
  it("tags a piece, records results for its ref over MCP, and the copy's totals and the bet's count fill in", async () => {
    await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies buy the kit", test: { by: "2027-01-31", pass: "10 kits" }, primary: "Kits sold", log: [{ on: "2026-12-01", stage: "testing", why: "" }] });
    await approved("kit-post", "post", "The kit is here: https://buy.stripe.com/test_kit");
    // The words that leave carry the ref.
    expect(outgoing({ to: "", subject: "", title: "", body: (await gtm.assets.list("alpha")).find((a) => a.id === "kit-post")?.body ?? "" }, "kit-post", []).body).toBe("The kit is here: https://buy.stripe.com/test_kit?ref=kit-post&client_reference_id=kit-post");
    await gtm.assets.deliver("alpha", "kit-post", "copied");
    expect(tool("record_outcome").outputSchema).toBeDefined();
    const rec = (args: Record<string, unknown>) => tool("record_outcome").handler({ product: "alpha", ref: "kit-post", value: 1, agent: "claude", ...args });
    const first = await rec({ kind: "payment", value: 49, currency: "USD", observed_at: "2026-12-04", source: "Stripe", source_ref: "cs_1" });
    // An agent's word isn't money: it waits, and counts nowhere until a person says it happened.
    expect(first.structuredContent).toMatchObject({ outcome: null, waiting: expect.stringMatching(/^alpha\/said\//) });
    expect((await gtm.results("alpha")).outcomes).toHaveLength(0);
    await rec({ kind: "payment", value: 49, currency: "USD", observed_at: "2026-12-05", source: "Stripe", source_ref: "cs_2" });
    await rec({ kind: "payment", value: 49, currency: "USD", observed_at: "2026-12-05", source: "Stripe", source_ref: "cs_2" });
    await rec({ kind: "visit", value: 12, observed_at: "2026-12-05", source: "Vercel", source_ref: "Vercel:visit:kit-post:2026-12-05" });
    await rec({ kind: "signup", value: 2, observed_at: "2026-12-05", source: "PostHog", source_ref: "PostHog:signup:kit-post:2026-12-05" });
    // The one told twice was asked about once.
    expect((await believe(gtm, "alpha")).map((r) => r.was)).toEqual(["done", "done"]);
    // Told again after that, it's already counted.
    expect((await rec({ kind: "payment", value: 49, currency: "USD", observed_at: "2026-12-05", source: "Stripe", source_ref: "cs_2" })).structuredContent).toMatchObject({ duplicate: true });

    const got = (await tool("get_outcomes").handler({ product: "alpha" })).structuredContent as { outcomes: unknown[]; byAsset: Record<string, { line: string }>; bet: { n: number; from: string; says: string; tally: { outcomes: number[] }[] } };
    expect(got.outcomes).toHaveLength(4);
    // It went out today; the first result is dated Dec 4, so the line counts from there.
    expect(got.byAsset["kit-post"]?.line).toBe("12 visits · 2 sign-ups · $98 since Dec 4");
    expect(got.bet).toMatchObject({ n: 2, from: "results", says: "From 2 payments that came back by ref" });
    expect(got.bet.tally.flatMap((t) => t.outcomes)).toHaveLength(2);

    // The app sees the same: the copy's line, the bet's count, the portfolio's pace.
    const ws = await gtm.workspace("alpha");
    expect(ws.results["kit-post"]?.line).toBe(got.byAsset["kit-post"]?.line);
    expect(ws.betCount?.n).toBe(2);
    expect(ws.pages.find((p) => p.id === ws.page)?.bet?.n).toBe(2);
    expect((await gtm.portfolio("2026-12-06")).find((r) => r.product === "alpha")?.counted).toEqual({ n: 2, says: "From 2 payments that came back by ref" });

    // A person's +1 still works and wins today; tomorrow's payments add to it.
    await gtm.truth.setBet("alpha", { ...((await gtm.truth.offer("alpha")).bet as Bet), count: { n: 3, on: "2026-12-06" } });
    expect((await gtm.workspace("alpha")).betCount).toMatchObject({ n: 3, from: "you" });
    await rec({ kind: "payment", value: 49, currency: "USD", observed_at: "2026-12-07", source: "Stripe", source_ref: "cs_3" });
    await believe(gtm, "alpha");
    expect((await gtm.workspace("alpha")).betCount).toMatchObject({ n: 4, from: "results", says: "You counted 3 Dec 6, + 1 payment since" });
    expect((await gtm.truth.offer("alpha")).bet?.count).toEqual({ n: 3, on: "2026-12-06" });
  });
});

describe("pulling results with an agent", () => {
  const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s", parent_tool_use_id: null };
  const toolUse = (name: string) => ({ ...base, type: "assistant", message: { content: [{ type: "tool_use", id: "t", name, input: {} }] } }) as unknown as SDKMessage;
  const result = (over: Record<string, unknown>) => ({ ...base, type: "result", subtype: "success", is_error: false, duration_ms: 900, duration_api_ms: 800, num_turns: 2, result: "", total_cost_usd: 0.004, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, ...over }) as unknown as SDKMessage;

  it("says which tool to grant instead of running when nothing is granted", async () => {
    const seen: Options[] = [];
    const query: QueryFn = ({ options = {} }) => {
      seen.push(options);
      return (async function* () {})();
    };
    await gtm.truth.setBet("alpha", { stage: "testing", says: "x", test: null, primary: "Kits sold", log: [] });
    const r = await pullResults(gtm, createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query }), "alpha", "2026-12-06");
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(["Grant Stripe for alpha to count payments"]);
    expect(r.note).toMatch(/Grant Stripe for alpha/);
    expect(seen).toHaveLength(0);
  });

  it("runs Haiku on a small cap with only the granted read tools and record_outcome, and counts what it stored", async () => {
    await gtm.connectors.grant("alpha", dir, "claude.ai Stripe", true);
    await approved("kit-post", "post", "https://buy.stripe.com/test_kit");
    await gtm.assets.deliver("alpha", "kit-post", "copied");
    let prompt = "";
    const seen: Options[] = [];
    const query: QueryFn = ({ prompt: p, options = {} }) => {
      prompt = String(p);
      seen.push(options);
      return (async function* () {
        yield toolUse("mcp__claude_ai_Stripe__list_checkout_sessions");
        yield toolUse("mcp__cofork__record_outcome");
        // What the MCP tool does in a real run.
        await gtm.recordOutcome({ product: "alpha", ref: "kit-post", kind: "payment", value: 49, currency: "USD", observedAt: "2026-12-05", source: "Stripe", sourceRef: "cs_9", createdBy: "Claude Code" });
        yield result({ structured_output: { recorded: 1, note: "1 payment came back for the kit post.", missing: ["PostHog"] } });
      })();
    };
    const r = await pullResults(gtm, createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query }), "alpha", "2026-12-06");
    expect(r).toMatchObject({ ok: true, recorded: 1, note: "1 payment came back for the kit post.", costUsd: 0.004, since: "2026-11-06" });
    // Visits need a tool too; the agent naming PostHog again doesn't say it twice.
    expect(r.missing).toEqual(["Grant PostHog for alpha to count visits"]);
    const o = seen[0] ?? {};
    expect(o.model).toBe(MODELS.results);
    expect(MODELS.results).toMatch(/haiku/);
    expect(o.maxBudgetUsd).toBe(BUDGETS_USD.results);
    expect(BUDGETS_USD.results).toBeLessThanOrEqual(0.1);
    expect(o.tools).toEqual([]);
    expect(prompt).toContain('ref "kit-post"');
    expect(prompt).toContain("client_reference_id");
    const signal = new AbortController().signal;
    const may = async (t: string) => (await o.canUseTool?.(t, {}, { signal, toolUseID: "t" } as never))?.behavior;
    for (const t of ["mcp__cofork__record_outcome", "mcp__cofork__get_outcomes", "mcp__claude_ai_Stripe__list_checkout_sessions"]) expect(await may(t)).toBe("allow");
    for (const t of ["mcp__claude_ai_Stripe__create_payment_link", "mcp__cofork__suggest_asset", "mcp__cofork__propose_architecture", "Bash", "Read", "WebFetch"]) expect(await may(t)).toBe("deny");
    // The next pull starts the day before this one.
    expect((await gtm.outcomes.lastPull("alpha"))?.recorded).toBe(1);
  });

  it("names the tool a kind of result needs", async () => {
    expect(missingFor("p", ["payment", "visit", "reply"], [{ name: "claude.ai Vercel", label: "Vercel" }])).toEqual(["Grant Stripe for p to count payments", "Grant Gmail for p to count replies"]);
  });
});
