// A business on its canvas (docs/adr/0060): asked something, its parts answer; picked, a part can be
// changed or tried another way; and it can be gone back through.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createClient, newId } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";

const FLOW = 'flowchart LR\n  s(["signal: Someone asks for a demo / demo.example/asked"])\n  w[["agent: Writer / Write a first hello / as they come / asks first"]]\n  n["note: Done"]\n  s --> w\n  w --> n';
const AT = "/#/in/strelva?at=business%2Fnow";
const part = (page: Page, id: string) => page.locator(`[data-part="${id}"]`);
const line = (page: Page) => page.getByRole("textbox", { name: "Say what you're after, or what should change" });
const say = async (page: Page, words: string) => {
  await line(page).fill(words);
  await line(page).press("Enter");
};
const says = (page: Page) => page.getByRole("status").first();
const clean = async (page: Page) => {
  await page.waitForTimeout(900);
  const found = await new AxeBuilder({ page }).analyze();
  expect(found.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "You" } })).json()) as { token: string };
  const you = createClient({ url: `http://127.0.0.1:${PORT}/tract/v0`, token, key: k.key.privateKey });
  const [r] = await you.say({ id: newId(), space: "strelva", is: "want", act: "draw", input: { id: "demo-asked", name: "Demo asked", text: FLOW } });
  expect(r?.was, JSON.stringify(r)).toBe("done");
});

test("the whole of it, with what nobody knows shown as not known", async ({ page }) => {
  await page.goto(AT);
  for (const id of ["offer", "price", "money", "make", "loop:demo-asked"]) await expect(part(page, id)).toBeVisible();
  await expect(part(page, "make")).toContainText("nobody knows yet");
  await page.screenshot({ path: `${RUN_DIR}business-whole.png` });
  await clean(page);
});

test("asked something, it answers at an address of its own, and Back comes back", async ({ page }) => {
  await page.goto(AT);
  await expect(part(page, "offer")).toBeVisible();
  await say(page, "What can agents do without me");
  await expect(page).toHaveURL(/at=view%2F/);
  await expect(page.locator('[data-fig="rules"]')).toBeVisible();
  await clean(page);
  await page.goBack();
  await expect(page.locator('[data-fig="rules"]')).toHaveCount(0);
  await expect(part(page, "offer")).toBeVisible();
});

test("a change is worked through before anyone makes it", async ({ page }) => {
  await page.goto(AT);
  await expect(part(page, "price")).toBeVisible();
  await say(page, "charge $123");
  await expect(says(page)).toContainText("New buyers pay $123.");
  await expect(page.getByRole("region", { name: "What would happen" })).toBeVisible();
  await page.getByRole("button", { name: "Back to all of it" }).click();
  await expect(part(page, "price")).not.toContainText("123");
});

test("what only you know is said on the part it's about", async ({ page }) => {
  await page.goto(AT);
  await part(page, "make").click();
  await page.getByRole("textbox", { name: "What one costs you to make" }).fill("7");
  await page.getByRole("button", { name: "Use it", exact: true }).click();
  await expect(part(page, "make")).toContainText("$7");
  await expect(part(page, "make")).toContainText("someone's number, not counted");
});

test("on a phone it goes down the page and everything fits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(AT);
  await expect(part(page, "offer")).toBeVisible();
  await page.screenshot({ path: `${RUN_DIR}business-phone.png` });
  await clean(page);
  await say(page, "what's left after costs");
  await expect(part(page, "money")).toBeVisible();
  await clean(page);
});
