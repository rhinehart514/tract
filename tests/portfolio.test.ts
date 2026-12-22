// The portfolio home's read model (architecture step 9): one ranked list of decisions across every
// product, the same count in the product menu, each Inbox, the home, the API and MCP; and a bet
// nothing has counted leads with its next decision, never a number.

import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type JSONRPCMessage } from "@modelcontextprotocol/server";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/server/validators/ajv";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { flatDecisions, isDecision, withProduct, type Decision } from "../src/core/decide.ts";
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
    // It counts itself from every product's results by ref: nothing to ask, and it stands at 0, not "not counted".
    expect((await gtm.waiting("gamma", TODAY)).map((i) => i.kind)).not.toContain("count");
    expect((await gtm.portfolio(TODAY)).find((r) => r.product === "gamma")).toMatchObject({ uncounted: false, counted: { n: 0, says: "Counting itself" } });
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
    expect(flatDecisions(decisions).slice(0, 3).map((d) => `${d.product}:${d.kind}`)).toEqual(["alpha:count", "beta:count", "gamma:bet"]);
    // Alpha's and beta's uncounted bets are one decision of one shape, in the place of the first.
    expect(decisions[0]).toMatchObject({ id: "group-count", product: "", name: "2 products", title: "2 predictions to count for the first time" });
    expect(decisions[0]?.group?.map((d) => d.product)).toEqual(["alpha", "beta"]);
  });

  it("folds the same setup across products into one step for all, and leaves killed bets out", async () => {
    const { decisions } = await gtm.home(TODAY);
    const setup = decisions.find((d) => d.id === "group-setup-commit-check");
    expect(setup).toMatchObject({ batch: "commit-check", title: "3 products: check facts on every commit. Set it up for all?" });
    // A killed bet is settled: nothing of it waits on you, so nothing on the home can bring it back.
    await gtm.truth.setBet("beta", { stage: "killed", says: "Agencies pay", test: { by: "2027-03-01", pass: "10 paying agencies" }, primary: "Paying agencies", log: [{ on: TODAY, stage: "killed", why: "Nobody paid" }] });
    expect(flatDecisions((await gtm.home(TODAY)).decisions).some((d) => d.product === "beta" && d.kind === "call")).toBe(false);
    expect(await gtm.waiting("beta", TODAY)).toEqual([]);
  });

  it("keeps each product's row, and works out again only the product that changed", async () => {
    await gtm.home(TODAY);
    const kept = async () => Object.fromEntries((await gtm.store.all("select product, key from portfolio_rows")).map((r) => [String(r.product), String(r.key)]));
    const before = await kept();
    expect(Object.keys(before).sort()).toEqual(["alpha", "beta", "gamma"]);
    // A result for alpha changes only alpha's key.
    await gtm.recordOutcome({ product: "alpha", ref: "launch-post", kind: "visit", value: 3, observedAt: TODAY, source: "you", createdBy: "you" });
    const one = await gtm.portfolioRow("alpha", TODAY);
    expect(one.row?.results).toMatch(/3 visit/);
    const after = await kept();
    expect(after.alpha).not.toBe(before.alpha);
    expect([after.beta, after.gamma]).toEqual([before.beta, before.gamma]);
    // An edit to gamma's file shows on the next read, and the home and the one-product read agree.
    await gtm.truth.setBet("gamma", { stage: "testing", says: "Shops pay", test: { by: "2027-04-01", pass: "5 shops" }, primary: "Paying shops", log: [] });
    const home = await gtm.home(TODAY);
    expect(home.products.find((r) => r.product === "gamma")?.bet?.says).toBe("Shops pay");
    expect((await gtm.portfolioRow("gamma", TODAY)).row).toEqual(home.products.find((r) => r.product === "gamma"));
    // Swapping one product's answer into the home gives what reading the whole home gives.
    const was = await gtm.home(TODAY);
    await gtm.recordOutcome({ product: "beta", ref: "launch-post", kind: "signup", value: 1, observedAt: TODAY, source: "you", createdBy: "you" });
    const b = await gtm.portfolioRow("beta", TODAY);
    expect(withProduct(was, "beta", b.row, b.source)).toEqual(await gtm.home(TODAY));
  });

  it("works a row out again when a code change or who a result is about changes", async () => {
    await gtm.home(TODAY);
    const keyOf = async (p: string) => String((await gtm.store.one("select key from portfolio_rows where product = ?", p))?.key);
    const before = await keyOf("beta");
    await gtm.store.run("insert into code_changes (product, title, change) values ('beta', 'Add pricing', 'Add a pricing page')");
    const home = await gtm.home(TODAY);
    expect(await keyOf("beta")).not.toBe(before);
    expect(flatDecisions(home.decisions).some((d) => d.product === "beta" && d.title === "Change the product: Add pricing")).toBe(true);
    const o = await gtm.recordOutcome({ product: "beta", ref: "launch-post", kind: "signup", value: 1, observedAt: TODAY, source: "you", createdBy: "you" });
    await gtm.home(TODAY);
    const counted = await keyOf("beta");
    const e = await gtm.store.one("insert into entities (kind, name, owner_product) values ('person', 'Ada', 'beta') returning id");
    await gtm.store.run("insert into signal_outcome_people (outcome, entity) values (?, ?)", o.outcome.id, Number(e?.id));
    await gtm.home(TODAY);
    expect(await keyOf("beta")).not.toBe(counted);
  });

  it("says one count everywhere: the menu, each Inbox, the home, the API and MCP", async () => {
    const { products, decisions: grouped } = await gtm.home(TODAY);
    // Setup is listed with the decisions but is a chore: no count includes it.
    const decisions = flatDecisions(grouped).filter(isDecision);
    const state = await gtm.state();
    const menu = state.products.reduce((n, p) => n + p.waiting, 0);
    expect(decisions.length).toBe(menu);
    for (const p of state.products) {
      const inbox = (await gtm.waiting(p.id, TODAY)).filter(isDecision);
      // The product menu's number and the Inbox's length.
      expect(p.waiting).toBe(inbox.length);
      // The portfolio row's count and first step.
      expect(products.find((r) => r.product === p.id)).toMatchObject({ waiting: inbox.length, next: inbox[0]?.title ?? null });
      // The Inbox is the ranked list, filtered to its product, in the same order.
      expect(decisions.filter((d) => d.product === p.id).map((d) => d.id)).toEqual(inbox.map((i) => i.id));
    }
    const api = (await (await createApp(gtm).request("/api/portfolio")).json()) as { decisions: Decision[]; products: unknown[] };
    expect(flatDecisions(api.decisions).filter(isDecision)).toHaveLength(menu);
    const out = PortfolioOut.parse((await tools(gtm).get_portfolio?.handler({}))?.structuredContent);
    // An agent reads the setup steps too, so its total is those and the decisions.
    expect(out.total?.decisions).toBe(flatDecisions(grouped).length);
    expect(out.decisions).toHaveLength(Math.min(grouped.length, 25));
    expect(out.decisions.map((d) => d.rank)).toEqual(out.decisions.map((_, i) => i + 1));
    expect(out.decisions[0]?.members?.[0]?.product).toBe("alpha");
    expect(out.products.map((r) => r.product).sort()).toEqual(["alpha", "beta", "gamma"]);
    // One product, groups opened: its own decisions, linked to its board.
    const mine = PortfolioOut.parse((await tools(gtm).get_portfolio?.handler({ product: "alpha", detail: true }))?.structuredContent);
    expect(mine.decisions.map((d) => d.id)).toEqual((await gtm.waiting("alpha", TODAY)).map((i) => i.id));
    expect(mine.decisions[0]?.link).toMatch(/#\/p\/alpha$/);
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

// A real MCP round trip: the client checks structuredContent against the JSON Schema the server
// advertised, which forbids keys it doesn't list. Calling the handler alone (as above) never sees that.
const connect = async (g: Gtm) => {
  const server = buildServer(g);
  const [client, end] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (m: JSONRPCMessage) => void>();
  client.onmessage = (m) => {
    if ("id" in m && typeof m.id === "number") waiting.get(m.id)?.(m);
  };
  await server.connect(end);
  await client.start();
  let n = 0;
  const call = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<{ result: { content: { text: string }[]; structuredContent?: unknown; isError?: boolean; tools?: { name: string; outputSchema?: object }[] } }>((done) => {
      const id = ++n;
      waiting.set(id, (m) => done(m as never));
      client.send({ jsonrpc: "2.0", id, method, params }).catch(() => undefined);
    });
  await call("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "test", version: "0" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return call;
};

describe("the portfolio over MCP", () => {
  it("get_portfolio passes the output schema it advertises, for several products, compact and whole", async () => {
    const call = await connect(gtm);
    // A proposal waits too: its decision carries what accepting it changes.
    const proposed = (await call("tools/call", { name: "propose_offer_change", arguments: { product: "beta", buyer: "Agency owners with ten or more clients", rationale: "The code is built for agencies" } })).result;
    expect(proposed.isError, proposed.content[0]?.text).toBeFalsy();
    const schema = (await call("tools/list")).result.tools?.find((t) => t.name === "get_portfolio")?.outputSchema;
    if (!schema) throw new Error("get_portfolio advertises no output schema");
    const check = new AjvJsonSchemaValidator().getValidator(schema as never);
    for (const args of [{}, { detail: true }, { product: "beta", detail: true }, { kind: "proposal" }]) {
      const r = (await call("tools/call", { name: "get_portfolio", arguments: args })).result;
      expect(r.isError, r.content[0]?.text).toBeFalsy();
      const v = check(r.structuredContent);
      expect(v.valid, `${JSON.stringify(args)}: ${v.errorMessage}`).toBe(true);
    }
    const whole = (await call("tools/call", { name: "get_portfolio", arguments: { detail: true } })).result.structuredContent as { products: { product: string }[]; decisions: { kind: string; diff?: unknown }[] };
    expect(whole.products.map((p) => p.product).sort()).toEqual(["alpha", "beta", "gamma"]);
    expect(whole.decisions.find((d) => d.kind === "proposal")?.diff).toBeTruthy();
  });

  it("lists every product when one folder has no .tract file, and says what's wrong with it", async () => {
    // A folder whose file went away (a worktree of another repo, a moved file).
    rmSync(join(alpha, "strelva.tract"));
    const call = await connect(gtm);
    const r = (await call("tools/call", { name: "list_products", arguments: {} })).result;
    expect(r.isError, r.content[0]?.text).toBeFalsy();
    const list = JSON.parse(r.content[0]?.text ?? "[]") as { id: string; promise: string | null; claimsToCheck: number | null; problem?: string }[];
    expect(list.map((p) => p.id).sort()).toEqual(["alpha", "beta", "gamma"]);
    expect(list.find((p) => p.id === "alpha")).toMatchObject({ promise: null, claimsToCheck: null, problem: expect.stringMatching(/No \.tract file/) });
    expect(list.find((p) => p.id === "beta")).toMatchObject({ promise: expect.any(String), claimsToCheck: expect.any(Number) });
    expect(list.find((p) => p.id === "beta")?.problem).toBeUndefined();
    // The portfolio still answers, with the products it can read.
    const p = (await call("tools/call", { name: "get_portfolio", arguments: {} })).result;
    expect(p.isError, p.content[0]?.text).toBeFalsy();
    expect((p.structuredContent as { products: { product: string }[] }).products.map((x) => x.product).sort()).toEqual(["beta", "gamma"]);
  });
});
