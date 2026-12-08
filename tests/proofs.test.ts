// Fact proof that lives outside a file and a phrase: a page of the product's own app (route:/pricing)
// and a price in the person's Stripe (stripe:price_…). Routes resolve on read; a Stripe price is only
// ever what the person's own connector returned, so nothing reading it never makes a fact "removed".
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { priceProofOf, resolveCards, type CardsInput } from "../src/core/cards.ts";
import { inputRefusal, INPUT_POLICIES, readRefusal } from "../src/core/readpolicy.ts";
import { priceMismatch, priceWords, saidPrices, stripePrint, type StripePrice } from "../src/core/stripe.ts";
import type { Claim } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { normalRoute, pageFiles, parseAnchor, readAnchor, routeFile } from "../src/truth/anchors.ts";
import { readDoc, updateDoc } from "../src/truth/files.ts";
import { ClaimChange } from "../src/truth/index.ts";
import type { WorkspaceStore } from "../src/core/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const pro = (over: Partial<StripePrice> = {}): StripePrice => ({ price: "price_1Pro", amount: 1900, currency: "usd", interval: "month", count: 1, active: true, ...over });

describe("route proof: which file a route is served from", () => {
  const app = ["app/page.tsx", "app/pricing/page.tsx", "app/(marketing)/about/page.mdx", "app/blog/[slug]/page.tsx", "app/blog/featured/page.tsx", "app/docs/[...path]/page.tsx", "app/shop/[[...rest]]/page.tsx", "app/_components/page.tsx", "app/pricing/layout.tsx"];
  const pages = ["pages/index.tsx", "pages/terms.tsx", "pages/legal/index.jsx", "pages/posts/[id].js", "pages/_app.tsx", "pages/api/hello.ts"];

  it("reads the app router: the page file, route groups left out, static before dynamic", () => {
    expect(routeFile(app, "/")).toBe("app/page.tsx");
    expect(routeFile(app, "/pricing")).toBe("app/pricing/page.tsx");
    expect(routeFile(app, "/Pricing/?ref=x")).toBe("app/pricing/page.tsx");
    expect(routeFile(app, "/about")).toBe("app/(marketing)/about/page.mdx");
    expect(routeFile(app, "/blog/hello")).toBe("app/blog/[slug]/page.tsx");
    expect(routeFile(app, "/blog/featured")).toBe("app/blog/featured/page.tsx");
    expect(routeFile(app, "/blog")).toBeNull();
  });

  it("matches catch-all and optional catch-all segments", () => {
    expect(routeFile(app, "/docs/a/b/c")).toBe("app/docs/[...path]/page.tsx");
    expect(routeFile(app, "/docs")).toBeNull();
    expect(routeFile(app, "/shop")).toBe("app/shop/[[...rest]]/page.tsx");
    expect(routeFile(app, "/shop/hats/red")).toBe("app/shop/[[...rest]]/page.tsx");
  });

  it("leaves private folders out of the address", () => {
    expect(routeFile(app, "/_components")).toBeNull();
  });

  it("reads the pages router: file or index, dynamic files, never _app or the API", () => {
    expect(routeFile(pages, "/")).toBe("pages/index.tsx");
    expect(routeFile(pages, "/terms")).toBe("pages/terms.tsx");
    expect(routeFile(pages, "/legal")).toBe("pages/legal/index.jsx");
    expect(routeFile(pages, "/posts/42")).toBe("pages/posts/[id].js");
    expect(routeFile(pages, "/_app")).toBeNull();
    expect(routeFile(pages, "/api/hello")).toBeNull();
  });

  it("prefers the app router, and finds both under src/", () => {
    expect(routeFile([...pages, ...app], "/")).toBe("app/page.tsx");
    expect(routeFile(["src/app/pricing/page.tsx"], "/pricing")).toBe("src/app/pricing/page.tsx");
    expect(routeFile(["src/pages/pricing.tsx"], "/pricing")).toBe("src/pages/pricing.tsx");
  });

  it("parses route:/path, resolves it in a repo, and reads it like a file", () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-route-"));
    mkdirSync(join(repo, "app/(site)/pricing"), { recursive: true });
    mkdirSync(join(repo, "node_modules/x/app/pricing"), { recursive: true });
    writeFileSync(join(repo, "app/(site)/pricing/page.tsx"), 'import { Plans } from "./plans";\n\nexport default function Page() {\n  return <h1>Pro is $19 a month</h1>;\n}\n');
    writeFileSync(join(repo, "node_modules/x/app/pricing/page.tsx"), "x");
    expect(pageFiles(repo)).toEqual(["app/(site)/pricing/page.tsx"]);
    expect(normalRoute("pricing/")).toBe("/pricing");
    const a = parseAnchor("route:/pricing", repo);
    expect(a).toEqual({ kind: "route", raw: "route:/pricing", route: "/pricing", file: "app/(site)/pricing/page.tsx" });
    if (!a) throw new Error("no anchor");
    const r = readAnchor(repo, a);
    expect(r).toMatchObject({ found: true, excerpt: "return <h1>Pro is $19 a month</h1>;" });
    rmSync(join(repo, "app/(site)/pricing/page.tsx"));
    expect(readAnchor(repo, a)).toEqual({ found: false, why: "no page for /pricing" });
  });
});

describe("stripe proof: a price in the person's Stripe", () => {
  it("parses stripe:price_… and fingerprints amount, currency and interval only", () => {
    expect(parseAnchor("stripe:price_1Pro")).toEqual({ kind: "stripe", raw: "stripe:price_1Pro", price: "price_1Pro" });
    expect(parseAnchor("stripe:prod_1")).toMatchObject({ kind: "file" });
    const a = parseAnchor("stripe:price_1Pro");
    if (!a) throw new Error("no anchor");
    const read = (p: StripePrice) => readAnchor("/nowhere", a, undefined, () => ({ found: true, price: p }));
    const now = read(pro());
    expect(now).toMatchObject({ found: true, excerpt: "$19 a month" });
    expect(read(pro({ active: false })).found && now.found && read(pro({ active: false })).found).toBe(true);
    const same = read(pro({ active: false }));
    expect(same.found && now.found && same.fingerprint === now.fingerprint).toBe(true);
    const more = read(pro({ amount: 2400 }));
    expect(more.found && now.found && more.fingerprint !== now.fingerprint).toBe(true);
    expect(stripePrint(pro({ interval: "year" }))).not.toBe(stripePrint(pro()));
    expect(priceWords(pro({ amount: 19000, interval: "year" }))).toBe("$190 a year");
    expect(priceWords(pro({ amount: 1999, currency: "eur", interval: null }))).toBe("€19.99 once");
    expect(priceWords(pro({ amount: 500, currency: "jpy", interval: "month", count: 3, active: false }))).toBe("¥500 every 3 months · archived");
  });

  it("is unchecked, never removed, when nothing can read Stripe", () => {
    const a = parseAnchor("stripe:price_1Pro");
    if (!a) throw new Error("no anchor");
    expect(readAnchor("/nowhere", a)).toEqual({ found: false, why: "Stripe isn't read here", unchecked: true });
    expect(readAnchor("/nowhere", a, undefined, () => ({ found: false, why: "Stripe hasn't been read" }))).toEqual({ found: false, why: "Stripe hasn't been read", unchecked: true });
  });

  it("both new kinds parse in a proposed claim change", () => {
    expect(ClaimChange.parse({ claim: "price.pro", proof: "stripe:price_1Pro" }).proof).toBe("stripe:price_1Pro");
    expect(ClaimChange.parse({ claim: "pricing", proof: "route:/pricing" }).proof).toBe("route:/pricing");
    expect(ClaimChange.parse({ claim: "x", proof: "src/a.ts#B" }).proof).toBe("src/a.ts#B");
    expect(() => ClaimChange.parse({ claim: "x", proof: "https://x.dev" })).toThrow();
    expect(() => ClaimChange.parse({ claim: "x", proof: "stripe:cus_123" })).toThrow();
  });
});

describe("priceMismatch: the words against what Stripe charges", () => {
  it("passes words that say what Stripe charges", () => {
    expect(priceMismatch("Pro is $19 a month", pro())).toBeNull();
    expect(priceMismatch("$19/mo", pro())).toBeNull();
    expect(priceMismatch("Just 19 USD per month", pro())).toBeNull();
    expect(priceMismatch("$49 per agency a month", pro({ amount: 4900 }))).toBeNull();
    expect(priceMismatch("$19 a month or $190 a year", pro({ amount: 19000, interval: "year" }))).toBeNull();
    expect(priceMismatch("$1,299 once", pro({ amount: 129900, interval: null }))).toBeNull();
    expect(priceMismatch("€24", pro({ amount: 2400, currency: "eur" }))).toBeNull();
  });

  it("names the difference when the amount, interval or currency differ", () => {
    expect(priceMismatch("$19 a month", pro({ amount: 2400 }))).toBe("The words say $19 a month; Stripe charges $24 a month.");
    expect(priceMismatch("$19 a year", pro())).toBe("The words say $19 a year; Stripe charges $19 a month.");
    expect(priceMismatch("€19 a month", pro())).toMatch(/Stripe charges \$19 a month/);
    expect(priceMismatch("$19.99/mo", pro())).toMatch(/\$19\.99 a month/);
  });

  it("has nothing to say when the words name no price", () => {
    expect(priceMismatch("Pilot pricing, set with you", pro())).toBeNull();
    expect(priceMismatch("$19 a month", pro({ amount: null }))).toBeNull();
    expect(saidPrices("Two plans: $9 and $29/mo").map((p) => [p.amount, p.interval])).toEqual([
      [900, null],
      [2900, "month"],
    ]);
  });
});

describe("Stripe's read policy", () => {
  const stripe = INPUT_POLICIES.find((p) => p.tool === "stripe_api_read");
  if (!stripe) throw new Error("no Stripe policy");
  const tool = "mcp__claude_ai_Stripe__stripe_api_read";

  it("lets a price, a checkout session or a subscription be read", () => {
    expect(readRefusal(tool, { method: "GET", path: "/v1/prices/price_1MoBy5LkdIwHu7ixZhnattbh" })).toBeNull();
    expect(readRefusal(tool, { operation: "GetPricesPrice", params: { price: "price_1MoBy5LkdIwHu7ixZhnattbh" } })).toBeNull();
    expect(readRefusal(tool, { path: "/v1/checkout/sessions", query: { limit: 100, created: { gte: 1764547200 } } })).toBeNull();
    expect(readRefusal("mcp__stripe__stripe_api_read", { path: "/v1/subscriptions/sub_1Abcdefghij" })).toBeNull();
  });

  it("refuses customers, balances, payouts and anything it can't tell", () => {
    expect(readRefusal(tool, { path: "/v1/customers" })).toMatch(/^Tract only reads here\. customers aren't/);
    expect(readRefusal(tool, { path: "/v1/prices", query: { expand: ["data.customer"] } })).toMatch(/customer/);
    expect(readRefusal(tool, { path: "/v1/balance" })).toMatch(/balance/);
    expect(readRefusal(tool, { path: "/v1/payouts" })).toMatch(/payout/);
    expect(inputRefusal(stripe, { anything: "goes" })).toMatch(/^Name what to read/);
    // A random id never reads as an object's name.
    expect(readRefusal(tool, { path: "/v1/prices/price_1TaxFileKeyCustomer" })).toBeNull();
  });

  it("leaves other connectors' tools to their own names", () => {
    expect(readRefusal("mcp__claude_ai_Vercel__list_projects", { anything: 1 })).toBeNull();
  });
});

describe("a price value with Stripe proof", () => {
  const claim = (over: Partial<Claim>): Claim => ({ id: "price.pro", text: "Pro is $19 a month", anchor: { kind: "stripe", raw: "stripe:price_1Pro", price: "price_1Pro" }, status: "stale", confirmedExcerpt: "$19 a month", currentExcerpt: "$24 a month", ...over });

  it("picks the pricing fact that names the same amount, else the only one", () => {
    expect(priceProofOf("$19 a month", [claim({ id: "price.team", text: "Team is $49 a month" }), claim({})])?.id).toBe("price.pro");
    expect(priceProofOf("Pilot pricing", [claim({})])?.id).toBe("price.pro");
    expect(priceProofOf("Pilot pricing", [claim({}), claim({ id: "price.team" })])).toBeNull();
    expect(priceProofOf("$19 a month", [claim({ id: "pro", anchor: null })])).toBeNull();
  });

  it("carries the fact's status on the price card", () => {
    const input: CardsInput = {
      board: { nodes: [{ id: "price", kind: "named", label: "", status: "idea", value: "price" }], edges: [] },
      offer: { id: "main", name: "Main", promise: "p", offer: "o", price: "$19 a month", audiences: [], own: [] },
      claims: [claim({})],
      assets: [],
      readings: {},
      results: {},
      bet: null,
    };
    expect(resolveCards(input)[0]).toMatchObject({ kind: "named", proof: "stale" });
    expect(resolveCards({ ...input, claims: [] })[0]).toMatchObject({ kind: "named", proof: null });
  });
});

describe("facts on routes and Stripe prices, end to end", () => {
  let raw: WorkspaceStore;
  let gtm: Gtm;
  let dir: string;
  let file: string;
  beforeEach(async () => {
    raw = await memoryStore();
    gtm = await createGtm(raw);
    dir = mkdtempSync(join(tmpdir(), "tract-proofs-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    file = join(dir, "strelva.tract");
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: pf"));
    mkdirSync(join(dir, "app/pricing"), { recursive: true });
    writeFileSync(join(dir, "app/pricing/page.tsx"), "export default function Page() {\n  return <p>Pro is $19 a month</p>;\n}\n");
    updateDoc(file, (d) => {
      d.facts.push({ id: "pricing-page", says: "There's a pricing page", proof: "route:/pricing" });
      d.facts.push({ id: "price.pro", says: "Pro is $19 a month", proof: "stripe:price_1Pro" });
    });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });
  const claim = async (id: string) => (await gtm.offerNow("pf")).claims.find((c) => c.id === id);

  it("a route's fact locks on first read and is gone when its page is deleted", async () => {
    const c = await claim("pricing-page");
    expect(c).toMatchObject({ status: "verified", anchor: { kind: "route", file: "app/pricing/page.tsx" }, currentExcerpt: "return <p>Pro is $19 a month</p>;" });
    writeFileSync(join(dir, "app/pricing/page.tsx"), "export default function Page() {\n  return <p>Pro is $24 a month</p>;\n}\n");
    expect((await claim("pricing-page"))?.status).toBe("stale");
    rmSync(join(dir, "app/pricing/page.tsx"));
    expect((await claim("pricing-page"))?.status).toBe("removed");
  });

  it("a Stripe fact waits, unchecked, until Stripe is read; a changed price makes it stale; losing Stripe keeps it", async () => {
    const before = await claim("price.pro");
    expect(before?.status).toBe("unverified");
    expect(before?.unchecked).toMatch(/Stripe hasn't been read for this price yet/);
    expect(readDoc(file).facts.find((f) => f.id === "price.pro")?.confirmed).toBeUndefined();

    const record = (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra: unknown) => Promise<unknown> }> })._registeredTools.record_price?.handler;
    if (!record) throw new Error("no record_price");
    const first = (await record({ product: "pf", price: "price_1Pro", unit_amount: 1900, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" }, {})) as { structuredContent: { reads: string; facts: { claim: string; status: string; mismatch: string | null }[] } };
    expect(first.structuredContent.reads).toBe("$19 a month");
    expect(first.structuredContent.facts).toEqual([{ claim: "price.pro", text: "Pro is $19 a month", status: "verified", mismatch: null }]);
    expect(readDoc(file).facts.find((f) => f.id === "price.pro")?.confirmed?.excerpt).toBe("$19 a month");

    const moved = (await record({ product: "pf", price: "price_1Pro", unit_amount: 2400, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" }, {})) as { structuredContent: { facts: { status: string; mismatch: string | null }[] } };
    expect(moved.structuredContent.facts[0]).toMatchObject({ status: "stale", mismatch: "The words say $19 a month; Stripe charges $24 a month." });
    const stale = await claim("price.pro");
    expect(stale).toMatchObject({ status: "stale", confirmedExcerpt: "$19 a month", currentExcerpt: "$24 a month" });
    expect((await gtm.canvas.alerts("pf")).some((a) => a.kind === "claim_changed")).toBe(true);
    // tract check reads the same store and says the same.
    expect((await gtm.truth.inspect(dir)).claims.find((c) => c.id === "price.pro")?.status).toBe("stale");

    // Stripe can't be read any more: the fact keeps its last status and says why, never "removed".
    await raw.run("delete from stripe_prices where product = 'pf'");
    const lost = await claim("price.pro");
    expect(lost?.status).toBe("stale");
    expect(lost?.unchecked).toMatch(/Stripe hasn't been read/);
  });

  it("copy that names {price} can't be approved while Stripe disagrees with the price, and its card is flagged", async () => {
    updateDoc(file, (d) => {
      d.price = "$19 a month";
    });
    const record = (buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra: unknown) => Promise<unknown> }> })._registeredTools.record_price?.handler;
    if (!record) throw new Error("no record_price");
    await record({ product: "pf", price: "price_1Pro", unit_amount: 1900, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" }, {});
    const a = await gtm.assets.save("pf", "pro-hero", { kind: "hero", title: "Pro", body: "Every agency gets the full plan for {price}." });
    const blocking = async () => (await gtm.assets.verdict("pf", (await gtm.assets.list("pf")).find((x) => x.id === a.id) ?? a)).blocking.map((c) => c.id);
    expect(await blocking()).not.toContain("claims_price");

    // Stripe now charges $24: the words say $19, so approving waits, with no reason that gets past it.
    await record({ product: "pf", price: "price_1Pro", unit_amount: 2400, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" }, {});
    expect(await blocking()).toContain("claims_price");
    const now = (await gtm.assets.list("pf")).find((x) => x.id === a.id);
    await expect(gtm.assets.approve("pf", a.id, now?.hash ?? "", "I checked")).rejects.toThrow(/Stripe charges \$24 a month/);

    // On the board, a check pins it to the price card and to the copy card.
    const board = await gtm.truth.architecture("pf");
    await gtm.truth.saveProduction("pf", { ...board, nodes: [...board.nodes, { id: "v-price", kind: "named", label: "", status: "idea", value: "price", at: [0, 900] }, { id: "c-hero", kind: "copy", label: "", status: "idea", copy: a.id, frame: "hero-desktop", at: [400, 900] }] }, board);
    const r = await gtm.flags.checkBoard("pf", { board: true }, { by: "you", checks: ["price"] });
    expect(r.flags.map((f) => f.card).sort()).toEqual(["c-hero", "v-price"]);
    expect(r.flags[0]?.says).toMatch(/Stripe charges \$24 a month/);
  });

  it("a proposed route proof must name a page that's there; a Stripe proof is taken as given", async () => {
    await expect(gtm.truth.propose("pf", "claim", { claim: "terms", kind: "fact", text: "There are terms", proof: "route:/terms" }, "why", "claude")).rejects.toThrow(/no page for \/terms/);
    const p = await gtm.truth.propose("pf", "claim", { claim: "price.team", kind: "fact", text: "Team is $49 a month", proof: "stripe:price_1Team" }, "why", "claude");
    expect(p.status).toBe("open");
  });
});
