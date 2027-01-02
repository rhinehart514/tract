// A product's captain as a person meets it (docs/adr/0069): turned on in one press that shows all its limits,
// it reads the product, does a piece of work and brings it, and a yes puts it in their own copy.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";

const lead = (page: Page) => page.getByRole("region", { name: "What needs you" });
const clean = async (page: Page) => {
  await page.waitForTimeout(600);
  const { violations } = await new AxeBuilder({ page }).disableRules(["label-content-name-mismatch"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 400)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/captain-${name}.png` });
const git = (...a: string[]) => execFileSync("git", ["-C", `${RUN_DIR}trap`, ...a], { encoding: "utf8" }).trim();

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}trap` } })).ok()).toBe(true);
});

test("one press turns it on inside limits that are all on screen, and it brings back finished work", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/#/in/trap");
  await expect(lead(page)).toContainText("Give Trap a captain");
  await expect(lead(page)).toContainText("At most $5 of agent work in any 24 hours");
  await expect(lead(page)).toContainText("It can’t message anyone, spend, merge, put anything live");
  await clean(page);
  await shot(page, "offer");
  await lead(page).getByRole("button", { name: "Turn it on" }).click();
  await expect(lead(page)).toContainText("Reading the whole product", { timeout: 15_000 });
  // The reading is the picture: its parts by name, not folders.
  await expect(page.locator("[data-piece]").filter({ hasText: "Alerts" })).toBeVisible({ timeout: 20_000 });
  await expect(lead(page)).toContainText("Sign-up now counts everyone who opens it.", { timeout: 40_000 });
  await clean(page);
  await shot(page, "brought");
  await page.setViewportSize({ width: 390, height: 844 });
  await clean(page);
  await shot(page, "brought-phone");
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("the change can be read, and a yes puts it in their own copy and pushes nothing", async ({ page }) => {
  await page.goto("/#/in/trap");
  await lead(page).getByRole("button", { name: "See the change" }).click();
  await expect(page.getByLabel("What changed in web/signup.html")).toContainText("count('signup')");
  await clean(page);
  await shot(page, "change");
  const yes = page.getByRole("dialog").getByRole("button", { name: "Yes, put it in" });
  await yes.click();
  await expect.poll(() => readFileSync(`${RUN_DIR}trap/web/signup.html`, "utf8")).toContain("count('signup')");
  expect(git("branch", "--show-current")).toBe("main");
  await expect(lead(page)).not.toContainText("Sign-up now counts everyone");
});

test("stopping it takes one press, and it says what it did", async ({ page }) => {
  await page.goto("/#/in/trap");
  await page.locator("[data-captain]").click();
  const panel = page.getByRole("dialog", { name: "Trap’s captain" });
  await panel.getByRole("button", { name: /^(Pause|Stop it now)$/ }).click();
  await expect(page.locator("[data-captain]")).toHaveAttribute("data-captain", "paused");
  if (!(await panel.isVisible())) await page.locator("[data-captain]").click();
  await panel.getByRole("button", { name: "What it did, and why" }).click();
  await expect(panel).toContainText("Count who opens sign-up");
  await clean(page);
  await shot(page, "log");
});
