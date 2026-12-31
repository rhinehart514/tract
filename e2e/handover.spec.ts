// A goal handed over once, by a person in the app: the limits typed, one yes to all of them in words, then
// another client works inside them without asking, is held at the edge, and it's taken back.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";

const SPACE = "strelva";
const ADS = { id: "ads.example", version: "1", name: "Ads", says: "Buys ads.", acts: [{ id: "ads.example/run", label: "Run an ad", then: "It buys the ad.", undo: "Pause it.", spends: true }] };
let bot: Client;
let goal = "";
test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } });
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "Scout" } })).json()) as { token: string };
  bot = createClient({ url: `http://127.0.0.1:${PORT}/tract/v0`, token, key: k.key.privateKey });
  const [pack] = await bot.say({ id: newId(), space: "~", is: "want", act: "pack", input: { pack: ADS } });
  if (pack?.was !== "waiting") throw new Error(JSON.stringify(pack));
  const a = { to: pack.at, yes: true, digest: pack.digest };
  await bot.say({ id: newId(), space: "~", is: "answer", ...a, signed: await signAnswer(k.key.privateKey, a) });
  await bot.say({ id: newId(), space: SPACE, is: "want", act: "goal", input: { goal: "Sell the first ten inspection kits" } });
  goal = (await bot.look({ at: SPACE, kind: "goal" })).groups[0]?.things[0]?.at ?? "";
});
const ad = async (spends: number) => (await bot.say({ id: newId(), space: SPACE, is: "want", act: "ads.example/run", input: {}, for: goal, spends }))[0];
const open = (page: Page) => page.goto(`/#/in/${SPACE}?at=${encodeURIComponent(goal.split("/").slice(1).join("/"))}`);
const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

test("a person hands a goal over with its limits, and says yes to them in words", async ({ page }) => {
  await open(page);
  expect((await ad(5))?.was).toBe("waiting");
  await page.getByRole("button", { name: "Hand it over" }).click();
  const form = page.getByRole("form", { name: "Hand it over" });
  await form.getByLabel(/^Sales to reach/).fill("10");
  await form.getByLabel(/^Most it may spend/).fill("50");
  await form.getByLabel(/^Last day/).fill(addDays(localDay(), 30));
  await form.getByRole("checkbox", { name: "Have an agent do a piece of work" }).check();
  await form.getByRole("checkbox", { name: "Run an ad (Ads, spends money)" }).check();
  await form.getByLabel(/^Your rules/).fill("Never offer a discount");
  await page.screenshot({ path: "test-results/handover-form.png", fullPage: true });
  await clean(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/handover-form-phone.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await form.getByRole("button", { name: "Hand it over" }).click();
  const yes = page.getByRole("button", { name: "Yes", exact: true });
  await expect(page.getByText("run an ad (Ads, which spends money)")).toBeVisible();
  await page.screenshot({ path: "test-results/handover-after.png", fullPage: true });
  await yes.click();
  await expect(page.getByRole("main").getByText("Handed over").first()).toBeVisible();
});

test("inside the limits nothing waits, past them it does, and the page keeps count", async ({ page }) => {
  await open(page);
  const first = await ad(40);
  expect(first?.was).toBe("done");
  if (first?.was === "done") await bot.say({ id: newId(), space: SPACE, is: "did", says: "Ran it", day: localDay(), for: first.at, spent: 31 });
  expect(await ad(30)).toMatchObject({ was: "waiting", says: expect.stringContaining("$19 left") });
  await expect(page.getByText("$31").first()).toBeVisible();
  await page.getByRole("button", { name: /^What was said about it/ }).click();
  await expect(page.getByText("Run an ad").first()).toBeVisible();
  await page.screenshot({ path: "test-results/handover-going.png", fullPage: true });
  await clean(page);
});

test("it's taken back, and at once agents have to ask again", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("main").getByText("Handed over").first()).toBeVisible();
  await page.getByRole("button", { name: "Take it back" }).click();
  await page.getByRole("form", { name: "Take it back" }).getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByRole("form", { name: "Take it back" })).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Handed over")).toHaveCount(0);
  expect((await ad(1))?.was).toBe("waiting");
});
