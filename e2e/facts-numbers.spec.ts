// Fact cards bound to code and number cards (docs/explorations/visual-canvas.md, steps 7 and 8), against
// the Strelva fixture and the real server: a fact on a route goes from Backed to Proof gone when its page
// is deleted, and a card's panel puts its number on the board from the results that came back by ref.
// What's seeded comes from tests/fixtures/numbers, the way an agent with read-only tools records it.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { updateDoc } from "../src/truth/files.ts";
import { COPY, PRICING_PAGE, READINGS, RESULTS } from "../tests/fixtures/numbers/strelva.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const PAGE_FILE = join(REPO, PRICING_PAGE.file);
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`) });
type Tool = { handler: (a: unknown, extra: unknown) => Promise<unknown> };

let original = "";
test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/register", { data: { dir: REPO } });
  expect(r.ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  writeFileSync(FILE, original);
});
test.afterAll(() => {
  writeFileSync(FILE, original);
  rmSync(join(REPO, "app"), { recursive: true, force: true });
});

test("a fact on a route is backed by its page, and says its proof is gone when the page is deleted", async ({ page }) => {
  mkdirSync(dirname(PAGE_FILE), { recursive: true });
  writeFileSync(PAGE_FILE, PRICING_PAGE.text);
  updateDoc(FILE, (d) => void d.facts.push({ id: "pricing-page", says: "Pricing is set with each agency", proof: "route:/pricing" }));
  const gtm = await createGtm(await storeOf());
  try {
    const board = await gtm.truth.architecture("strelva");
    await gtm.truth.saveProduction("strelva", { ...board, nodes: [...board.nodes, { id: "pricing-fact", kind: "fact", label: "", claim: "pricing-page" }] });
  } finally {
    await gtm.close();
  }

  await page.goto("/#/p/strelva");
  const fact = cardNamed(page, "Fact: Pricing is set with each agency");
  await expect(fact).toBeVisible();
  await expect(fact).toContainText("Backed");
  await expect(fact).toContainText("/pricing · pricing/page.tsx");
  await expect(fact).toContainText("Pilot pricing, set with you");
  // Code facts lock the first time their proof is found.
  await expect.poll(() => /id: pricing-page[\s\S]*?print:/.test(readFileSync(FILE, "utf8")), { timeout: 8000 }).toBe(true);

  rmSync(PAGE_FILE);
  await page.reload();
  await expect(fact).toContainText("Proof gone");
  // The person's own actions sit under it: Fix the wording and Drop it (nothing to vouch for).
  const actions = page.getByRole("group", { name: "What to do about “Pricing is set with each agency”" });
  await expect(actions.getByRole("button", { name: "Fix the wording" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "Drop it" })).toBeVisible();
  await expect(actions.getByRole("button", { name: "It's true" })).toHaveCount(0);
});

test("a number card shows what came back by ref and a tool's reading", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.assets.save("strelva", COPY.id, { kind: COPY.kind, card: COPY.card, title: COPY.title, body: COPY.body });
    const record = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools.record_outcome;
    if (!record) throw new Error("no record_outcome");
    for (const r of RESULTS) await record.handler({ product: "strelva", ...r, agent: "claude" }, {});
    const rising = READINGS[0];
    if (!rising) throw new Error("no reading");
    for (const value of rising.values) await gtm.readings.record({ product: "strelva", nodeId: rising.nodeId, label: rising.label, value, period: rising.period, source: rising.source });

    // Two number cards: one reads what came back by ref for the copy, one a tool's reading.
    const ws = await gtm.workspace("strelva");
    const added = await gtm.truth.applyOps("strelva", {
      base: ws.rev,
      by: "you",
      why: "",
      ops: [
        { op: "add", card: { id: "n-results", kind: "number", label: "", source: { from: "results", asset: COPY.id } }, place: { at: [4000, 0] } },
        { op: "add", card: { id: "n-visits", kind: "number", label: "", source: { from: "reading", card: rising.nodeId } }, place: { at: [4000, 200] } },
      ],
    });
    expect(added.ok).toBe(true);

    await page.goto("/#/p/strelva");
    // From the launch post: 145 visits and 9 sign-ups came back for it.
    const results = page.locator("#card-n-results");
    await expect(results).toContainText("154");
    await expect(results).toContainText("since it went out");
    // From the website check's own reading: the last value, and which way it moved.
    const visits = page.locator("#card-n-visits");
    await expect(visits).toContainText("344");
    await expect(visits).toContainText("14%");
    await expect(visits).toContainText("this week");
  } finally {
    const now = await gtm.workspace("strelva");
    await gtm.truth.applyOps("strelva", { base: now.rev, by: "you", why: "", ops: [{ op: "remove", card: "n-results" }, { op: "remove", card: "n-visits" }] });
    for (const t of ["signal_outcomes", "signal_readings", "activity"]) await gtm.store.run(`delete from ${t} where product = 'strelva'`);
    await gtm.assets.remove("strelva", COPY.id).catch(() => undefined);
    await gtm.close();
  }
});
