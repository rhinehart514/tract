// A first-time founder's path through what waits on them: an agent's run and a new branch both wait,
// the same number shows in the rail, the pill, the product menu and the home, deciding one says so,
// a branch says who it sells to and what it changes, and finding people is one command away with what
// to say to an agent when none is connected.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { isDecision } from "../src/core/decide.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const P = "strelva";
type Tool = { handler: (args: unknown) => Promise<unknown> };

let before = "";
let gtm: Gtm;
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const call = (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler({ product: P, agent: "Codex", ...args });
  await call("begin_run", { prompt: "try agencies through a partner" });
  const a = await gtm.truth.architecture(P);
  await call("propose_architecture", { description: "a partner page", architecture: { ...a, nodes: [...a.nodes, { id: "partner-page", kind: "surface", surface: "human", label: "Partner page", status: "idea", at: [700, 900] }] } });
  await gtm.truth.startBranch(P, { name: "Landlords", buyer: "Landlords with 5 to 20 units", find: "landlords asking how to chase late rent" });
});
test.afterAll(async () => {
  writeFileSync(FILE, before);
  for (const t of ["activity", "agent_runs", "agent_requests"]) await gtm.store.run(`delete from ${t} where product = '${P}'`);
  await gtm.close();
});

const rail = (page: Page) => page.locator("aside, main").getByRole("region", { name: "Waiting on you" });
const listed = async (page: Page): Promise<number> => Number(/· (\d+)/.exec((await rail(page).getByRole("heading").textContent()) ?? "")?.[1] ?? 0);

test("one waiting list: the same number everywhere, setup apart, and a decision made reads as cleared", async ({ page, request }) => {
  await page.goto("/#/p/strelva");
  const run = rail(page).getByRole("button", { name: "Keep what Codex did? 1 card added" });
  await expect(run).toBeVisible();
  await expect(rail(page).getByRole("button", { name: "Write the prediction for Landlords" })).toBeVisible();
  // Setup is a check, not a decision.
  await expect(rail(page).getByText(/facts on every commit/)).toHaveCount(0);
  const n = await listed(page);
  await expect(rail(page).getByRole("listitem")).toHaveCount(n);
  const pill = page.getByRole("button", { name: new RegExp(`^Waiting on you and checks: ${n} waiting on you`) });
  await pill.click();
  await expect(page.getByRole("region", { name: "Checks" }).getByText("Commits aren't checked against your facts yet")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${RUN_DIR}waiting-pill.png` });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Strelva/ }).first().click();
  await expect(page.getByRole("menuitem", { name: /Strelva/ }).getByLabel(`${n} waiting on you`)).toBeVisible();
  await page.keyboard.press("Escape");

  await run.click();
  await page.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByText("Cleared: Keep what Codex did? 1 card added")).toBeVisible();
  await expect.poll(() => listed(page)).toBe(n - 1);
  await page.screenshot({ path: `${RUN_DIR}waiting-cleared.png` });

  const state = (await (await request.get("/api/state")).json()) as { products: { waiting: number }[] };
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: `${state.products.reduce((s, p) => s + p.waiting, 0)} waiting on you` })).toBeVisible();
  await expect(page.getByRole("list", { name: "Setup" }).getByRole("listitem").first()).toBeVisible();
  await page.screenshot({ path: `${RUN_DIR}waiting-home.png` });
});

test("a branch row says who it sells to, what it changes and that nothing went out, and finds people", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await page.evaluate(() => localStorage.setItem("tract:layout", "branches"));
  await page.reload();
  const lane = page.getByRole("group", { name: "Branch: Landlords" });
  await expect(lane.getByText("New buyer: Landlords with 5 to 20 units")).toBeVisible();
  // Only what it changes: what it shares is on main, right above.
  await expect(lane.getByText(/^New (promise|price):/)).toHaveCount(0);
  await lane.getByRole("tab", { name: /^Result/ }).click();
  await expect(lane.getByText("Nothing has gone out yet.")).toBeVisible();
  await expect(page.getByRole("group", { name: /^Main: / }).getByText("Buyer", { exact: true })).toBeVisible();
  await page.screenshot({ path: `${RUN_DIR}waiting-branches.png` });

  // The prediction: the number and what it counts are what gets scored, and Save saves it.
  await lane.getByRole("tab", { name: /^Predict/ }).click();
  const form = page.getByRole("form", { name: "Prediction for Landlords" });
  await form.getByLabel("How many").fill("3");
  await form.getByLabel("Of what").fill("paying landlords");
  await form.getByLabel("By").fill("2027-06-01");
  await form.getByLabel("What has to be true (optional)").fill("Landlords pay to stop chasing rent");
  await page.screenshot({ path: `${RUN_DIR}waiting-form.png` });
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(lane.getByRole("tab", { name: /^Predict, done/ })).toContainText("3 paying landlords by Jun 1");

  // Finding people from the row: the ask is filed for the branch's buyer, with what to say next.
  await lane.getByRole("button", { name: "Find 5 to talk to on Landlords" }).click();
  const thread = page.getByRole("list", { name: "Thread" });
  const ask = thread.getByRole("listitem").filter({ hasText: "show on the card “Landlords with 5 to 20 units” on the board, and under Find people" });
  await expect(ask).toBeVisible({ timeout: 15_000 });
  await expect(ask.getByText(/No agent is connected/)).toBeVisible();
  await expect(ask.getByRole("button", { name: /Copy/ })).toBeVisible();
  // The row says the search waits, and takes no second one.
  await expect(lane.getByText("The search is waiting for an agent.")).toBeVisible();
  await expect(lane.getByRole("button", { name: "Find 5 to talk to on Landlords" })).toHaveCount(0);
  await expect(thread.getByText("Sending to Claude")).toHaveCount(0, { timeout: 15_000 });
  await page.screenshot({ path: `${RUN_DIR}waiting-find.png` });

  // The same ask from ⌘K, by the words someone would type. A prediction nothing went out on offers no kill.
  await page.evaluate(() => localStorage.setItem("tract:layout", "map"));
  await page.reload();
  for (const words of ["find people", "customers", "find"]) {
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByRole("combobox").fill(words);
    await expect(page.getByRole("option", { name: /^Find people/ })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await page.keyboard.press("b");
  const bet = page.getByRole("region", { name: /^The bet: Landlords/ });
  await expect(bet.getByText("Nothing has gone out yet")).toBeVisible();
  await expect(bet.getByRole("button", { name: /^Kill it/ })).toHaveCount(0);
  await page.screenshot({ path: `${RUN_DIR}waiting-bet.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(rail(page)).toBeVisible();
  await expect(page.getByRole("region", { name: "Setup" }).getByRole("button", { name: "Turn it on" })).toBeVisible();
  await page.screenshot({ path: `${RUN_DIR}waiting-phone.png`, fullPage: true });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Products" })).toBeVisible();
  await page.screenshot({ path: `${RUN_DIR}waiting-phone-home.png`, fullPage: true });
});

test("keeping a branch past its date clears it for good, and opening another branch changes no count", async ({ page }) => {
  // Main predicts something no result here counts (payments come back in other tests); Landlords' test ended yesterday.
  const { pages } = await gtm.truth.pages(P);
  const main = pages.find((p) => p.name !== "Landlords")?.id ?? "";
  const branch = pages.find((p) => p.name === "Landlords")?.id ?? "";
  await gtm.truth.openPage(P, main);
  await gtm.truth.setBet(P, { stage: "testing", says: "Agencies book a call", test: { by: "2099-06-01", pass: "10 booked calls" }, primary: "Booked calls", log: [] });
  await gtm.truth.writePrediction(P, branch, { says: "Landlords pay", test: { by: localDay(Date.now() - 86_400_000), pass: "2 paying landlords" } });
  await page.goto("/#/p/strelva");
  await page.reload();
  await expect(rail(page).getByRole("button", { name: "Keep or kill Landlords?" })).toBeVisible();
  const n = await listed(page);

  await gtm.truth.openPage(P, branch);
  await page.reload();
  const call = rail(page).getByRole("button", { name: "Keep or kill Landlords?" });
  await expect(call).toBeVisible();
  expect(await listed(page)).toBe(n);
  // Connecting the tool that counts main's calls is setup, so it's in no count and not in this list.
  expect((await gtm.waiting(P)).some((t) => t.kind === "count" && !isDecision(t))).toBe(true);
  await expect(rail(page).getByRole("button", { name: /to count booked calls|counted the prediction/ })).toHaveCount(0);
  await page.screenshot({ path: `${RUN_DIR}waiting-count.png` });

  await call.click();
  await page.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: "Keep and scale" }).click();
  await expect(page.getByText("Cleared: Keep or kill Landlords?")).toBeVisible();
  await expect.poll(() => readFileSync(FILE, "utf8").includes("stage: scaling"), { timeout: 12_000 }).toBe(true);
  await page.reload();
  await expect(rail(page).getByRole("heading")).toBeVisible();
  expect(await listed(page)).toBe(n - 1);
  await expect(call).toHaveCount(0);
  await page.screenshot({ path: `${RUN_DIR}waiting-kept.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(rail(page)).toBeVisible();
  await page.screenshot({ path: `${RUN_DIR}waiting-kept-phone.png`, fullPage: true });
});
