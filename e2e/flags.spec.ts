// The opt-in reality check (docs/explorations/visual-canvas.md, section 3): in Run every open flag shows
// on its card; in Think nothing does until a check runs; "Check the board" pins a too-long post's flag,
// and fixing the words and checking again clears it. "Not a problem" clears one by hand.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const LONG = "Every change ships with an undo, checked by Strelva. ".repeat(7).trim();
let before = "";

const command = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};
// Zoomed out, the card's own badge is hidden and the board draws one over its compact face: the visible one.
const badge = (page: Page) => page.locator('[data-flags="launch-card"]:visible');
const mode = (page: Page, m: "Think" | "Run") => page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: m }).click();

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  // A post on the board, in X's frame, longer than X lets it be.
  await gtm.assets.save("strelva", "launch-post", { kind: "post", title: "", body: LONG });
  const base = await gtm.truth.architecture("strelva");
  const right = Math.max(...base.nodes.map((n) => n.at?.[0] ?? 0)) + 400;
  const next = structuredClone(base);
  next.nodes.push({ id: "launch-card", kind: "copy", label: "", status: "idea", copy: "launch-post", frame: "x-post", at: [right, 0] });
  await gtm.truth.saveProduction("strelva", next, base);
  // An agent checked it earlier, over MCP: one open flag on the post.
  type Tool = { handler: (a: unknown) => Promise<unknown> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  await (tools.check_board as Tool).handler({ product: "strelva", agent: "Codex", scope: { cards: ["launch-card"] }, checks: ["limit"] });
});

test.afterAll(() => writeFileSync(FILE, before));
test.afterEach(async ({ page }) => {
  await page.evaluate(() => localStorage.removeItem("tract:mode"));
});

test("Run shows open flags, Think shows none until a check runs, and a fixed post clears on the next check", async ({ page, request }) => {
  await page.goto("/#/p/strelva");
  await mode(page, "Run");
  await expect(badge(page)).toBeVisible();
  await expect(badge(page)).toHaveAccessibleName(/chars where this frame fits 280/);
  // Hovering says what it found, what it rests on, and offers Not a problem.
  await badge(page).hover();
  const found = page.getByRole("dialog", { name: /What the check/ });
  await expect(found).toContainText("rests on launch-card, launch-post");
  await expect(found.getByRole("button", { name: "Not a problem" })).toBeVisible();
  await page.mouse.move(10, 400);

  // Thinking: nothing turns red until someone runs a check.
  await mode(page, "Think");
  await expect(badge(page)).toHaveCount(0);
  await command(page, "Check the board");
  await expect(page.getByText(/Checked the board: .* to look at/)).toBeVisible();
  await expect(badge(page)).toBeVisible();
  await expect(badge(page)).toHaveAccessibleName(/chars where this frame fits 280/);

  // Fix the words; the next check clears the flag.
  expect((await request.put("/api/products/strelva/assets/launch-post", { data: { body: "Every change ships with an undo." } })).ok()).toBe(true);
  await command(page, "Check the board");
  await expect(page.getByText(/Checked the board: nothing to fix, 1 flag cleared/)).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await mode(page, "Run");
  await expect(badge(page)).toHaveCount(0);
});

test("Not a problem clears a flag by hand", async ({ page, request }) => {
  expect((await request.put("/api/products/strelva/assets/launch-post", { data: { body: LONG } })).ok()).toBe(true);
  expect((await request.post("/api/products/strelva/check", { data: { scope: { cards: ["launch-card"] } } })).ok()).toBe(true);
  await page.goto("/#/p/strelva");
  await mode(page, "Run");
  await expect(badge(page)).toBeVisible();
  await badge(page).hover();
  await page.getByRole("dialog", { name: /What the check/ }).getByRole("button", { name: "Not a problem" }).click();
  await expect(badge(page)).toHaveCount(0);
});
