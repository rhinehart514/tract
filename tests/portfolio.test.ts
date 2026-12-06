// The portfolio home's read model (architecture step 9): one ranked list of decisions across every
// product, the same count in the product menu, each Inbox, the home, the API and MCP; and a bet
// nothing has counted leads with its next decision, never a number.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { PortfolioOut } from "../src/mcp/portfolio.ts";
import { buildServer } from "../src/mcp/server.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";

const STRELVA = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const TODAY = "2026-12-06";

const copyOf = (slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `home-${slug}-`));
  cpSync(STRELVA, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; structuredContent?: unknown }> };
const tools = (g: Gtm) => (buildServer(g) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;

let gtm: Gtm;
let alpha = "";
beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  for (const p of ["alpha", "beta", "gamma"]) {
    const dir = copyOf(p);
    if (p === "alpha") alpha = dir;
    await gtm.truth.register(dir);
  }
  // Alpha's bet ends first, beta's later; gamma has none yet.
  await gtm.truth.setBet("alpha", { stage: "testing", says: "Agencies pay", test: { by: "2027-01-31", pass: "500 weekly visitors" }, primary: "Weekly visitors", log: [] });
  await gtm.truth.setBet("beta", { stage: "testing", says: "Owners approve", test: { by: "2027-02-15", pass: "10 kits sold" }, primary: "Kits sold", log: [] });
});
afterEach(async () => {
  await gtm.close();
});

describe("the portfolio home", () => {
  it("asks for the first count of a bet nothing has counted, and stops asking once it's counted", async () => {
    const count = async () => (await gtm.waiting("alpha", TODAY)).find((i) => i.kind === "count");
    expect(await count()).toMatchObject({ id: "count", title: "Add PostHog to strelva.com to count weekly visitors", sub: "Nothing on strelva.com counts weekly visitors yet. Or count it by hand on the bet. Ends Jan 31." });
    expect((await gtm.portfolio(TODAY)).find((r) => r.product === "alpha")).toMatchObject({ uncounted: true, results: null, pulled: null });
    const bet = (await gtm.truth.offer("alpha")).bet;
    if (!bet) throw new Error("no bet");
    await gtm.truth.setBet("alpha", { ...bet, count: { n: 0, on: TODAY } });
    expect(await count()).toBeUndefined();
    expect((await gtm.portfolio(TODAY)).find((r) => r.product === "alpha")?.uncounted).toBe(false);
    // A product with no bet asks for the bet, not a count.
    expect((await gtm.waiting("gamma", TODAY)).map((i) => i.kind)).toContain("bet");
    expect((await gtm.waiting("gamma", TODAY)).map((i) => i.kind)).not.toContain("count");
  });

  it("counts a bet on products with results from every product's results by ref", async () => {
    await gtm.truth.setBet("gamma", { stage: "testing", says: "Running GTM through Tract makes results visible", test: { by: "2027-02-01", pass: "3 products with results tied to their links" }, primary: "Products with results", log: [{ on: "2026-12-01", stage: "testing", why: "" }] });
    expect((await gtm.waiting("gamma", TODAY)).map((i) => i.kind)).toContain("count");
    // Alpha's result names a piece of its copy; beta's ref names none, so it traces to nothing.
    await gtm.assets.save("alpha", "launch-post", { kind: "post", title: "", body: "Out now: https://alpha.dev" });
    await gtm.recordOutcome({ product: "alpha", ref: "launch-post", kind: "signup", value: 1, observedAt: "2026-12-04", source: "you", createdBy: "you" });
    await gtm.recordOutcome({ product: "beta", ref: "nothing-by-this-name", kind: "visit", value: 4, observedAt: "2026-12-04", source: "you", createdBy: "you" });
    const res = await gtm.results("gamma");
    expect(res.bet).toMatchObject({ n: 1, products: ["alpha"], says: "1 product with a result by ref" });
    expect((await gtm.waiting("gamma", TODAY)).map((i) => i.kind)).not.toContain("count");
    expect((await gtm.portfolio(TODAY)).find((r) => r.product === "gamma")).toMatchObject({ uncounted: false, counted: { n: 1 } });
  });

  it("ranks the never-counted bet that ends first above everything else", async () => {
    const { decisions } = await gtm.home(TODAY);
    // The counts first, the sooner end first; gamma's missing bet has no end to hurry it.
    expect(decisions.slice(0, 3).map((d) => `${d.product}:${d.kind}`)).toEqual(["alpha:count", "beta:count", "gamma:bet"]);
  });

  it("says one count everywhere: the menu, each Inbox, the home, the API and MCP", async () => {
    const { products, decisions } = await gtm.home(TODAY);
    const state = await gtm.state();
    const menu = state.products.reduce((n, p) => n + p.waiting, 0);
    expect(decisions.length).toBe(menu);
    for (const p of state.products) {
      const inbox = await gtm.waiting(p.id, TODAY);
      // The product menu's number and the Inbox's length.
      expect(p.waiting).toBe(inbox.length);
      // The portfolio row's count and first step.
      expect(products.find((r) => r.product === p.id)).toMatchObject({ waiting: inbox.length, next: inbox[0]?.title ?? null });
      // The Inbox is the ranked list, filtered to its product, in the same order.
      expect(decisions.filter((d) => d.product === p.id).map((d) => d.id)).toEqual(inbox.map((i) => i.id));
    }
    const api = (await (await createApp(gtm).request("/api/portfolio")).json()) as { decisions: unknown[]; products: unknown[] };
    expect(api.decisions).toHaveLength(menu);
    const out = PortfolioOut.parse((await tools(gtm).get_portfolio?.handler({}))?.structuredContent);
    expect(out.decisions).toHaveLength(menu);
    expect(out.decisions.map((d) => d.rank)).toEqual(out.decisions.map((_, i) => i + 1));
    expect(out.decisions[0]?.link).toMatch(/#\/p\/alpha$/);
    expect(out.products.map((r) => r.product).sort()).toEqual(["alpha", "beta", "gamma"]);
  });

  it("weighs a fact by how many pieces of copy state it", async () => {
    // The code stops saying what the "owners" fact says, so it waits on you.
    const decisions = join(alpha, "DECISIONS.md");
    writeFileSync(decisions, readFileSync(decisions, "utf8").replace("Owners take part without signing up", "Owners sign up"));
    const fact = (await gtm.truth.offer("alpha")).claims.find((c) => c.id === "owners");
    if (!fact) throw new Error("no owners fact in the fixture");
    for (const id of ["one", "two", "three"]) {
      await gtm.assets.suggest("alpha", id, { kind: "post", title: "", body: `${fact.text} [[${fact.id}]]`, why: "test", by: "you" });
      await gtm.assets.decide("alpha", id, true);
    }
    const item = (await gtm.waiting("alpha", TODAY)).find((i) => i.ref?.claim === fact.id && i.kind === "fact");
    expect(item?.id).toBe("fact-lost-owners");
    expect(item).toMatchObject({ places: 3, sub: expect.stringMatching(/Your copy says it in 3 places\.$/) });
  });
});
