// A business from words, before there's any code or a customer: what you want, ideas brought by another
// client while you look, side by side, with their sums, and one tried or put away.
import { existsSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";

const SPACE = "corner-shop-care";
const idea = (name: string, more: Record<string, string> = {}) => ({ name, says: `${name}, done every month for a flat price.`, who: "Owners of shops with under five staff", pays: "They pay someone by the hour today", price: "$120 a month", wrong_if: "Ten owners say they do it themselves", ...more });
let bot: Client;
let goal = "";
test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } });
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "Scout" } })).json()) as { token: string };
  bot = createClient({ url: `http://127.0.0.1:${PORT}/tract/v0`, token, key: k.key.privateKey });
});
const says = async (act: string, on: string, input: Record<string, unknown>) => {
  const [r] = await bot.say({ id: newId(), space: SPACE, is: "want", act, on, input });
  expect(r?.was, JSON.stringify(r)).toBe("done");
  return `${SPACE}/${act}/${r && "at" in r ? r.at.split("/").at(-1) : ""}`;
};
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const rail = (page: Page) => page.getByRole("complementary", { name: "Businesses" });
const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
const goTo = async (page: Page, at: string) => {
  const [space = "", ...rest] = at.split("/");
  await page.goto(`/#/in/${space}${rest.length ? `?at=${encodeURIComponent(rest.join("/"))}` : ""}`);
};

test("a business is started from words typed at the top, with no code", async ({ page }) => {
  await page.goto("/");
  await expect(h1(page)).toContainText("Everything");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Find something small shops near me would pay for every single month without fail");
  await page.getByRole("button", { name: "Start a business…" }).click();
  // The sentence went where a sentence goes; the name is asked for.
  await expect(page.getByLabel(/^Goal/)).toHaveValue(/^Find something small shops/);
  await page.getByLabel("Name").fill("Corner Shop Care");
  await page.keyboard.press("Enter");
  await expect(h1(page)).toContainText("Find something small shops near me");
  await expect(h1(page)).toContainText("No ideas yet.");
  goal = `${SPACE}/${new URL(page.url()).hash.split("at=")[1]?.replaceAll("%2F", "/") ?? ""}`;
  expect(existsSync(`${RUN_DIR}businesses/${SPACE}/.git`)).toBe(true);
  await expect(rail(page).getByRole("link", { name: "Corner Shop Care" })).toBeVisible();
  await expect(rail(page).getByRole("link", { name: /^Find something small shops/ })).toHaveAttribute("aria-current", "page");
  await clean(page);
});

test("another client's ideas land while you look, and stand side by side", async ({ page }) => {
  await goTo(page, goal);
  await expect(h1(page)).toContainText("No ideas yet.");
  const a = await says("idea", goal, idea("Window cleaning on a plan"));
  await says("idea", goal, idea("Shelf labels that print themselves", { price: "$40 a month", who: "Shops that change prices weekly" }));
  await says("idea", goal, idea("A bookkeeper for an hour a week"));
  await says("assume", a, { people: 400, buy: 2, price: 120, cost: 300, because: "Guesses" });
  await says("evidence", a, { way: "for", says: "Shops already pay for it", words: "we pay ninety dollars every month", url: "https://example.invalid/thread" });
  await expect(page.getByRole("link", { name: "Shelf labels that print themselves" })).toBeVisible();
  await page.getByRole("radio", { name: "Side by side" }).click();
  const table = page.getByRole("region", { name: "Ideas, side by side" });
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await expect(table.getByRole("row", { name: /^Who it's for/ })).toContainText("Shops that change prices weekly");
  await expect(table.getByRole("row", { name: /^Left in the first month/ })).toContainText("$660");
  await clean(page);
  await page.screenshot({ path: "test-results/ideas-side.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rail(page)).toBeHidden();
  expect(await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest("table")).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)}`).slice(0, 5).concat(document.documentElement.scrollWidth <= innerWidth ? [] : [`page is ${document.documentElement.scrollWidth} wide`]))).toEqual([]);
  await page.screenshot({ path: "test-results/ideas-side-phone.png" });
  // Let go of from there, with why.
  await table.getByRole("button", { name: /^Put it away: A bookkeeper/ }).click();
  await page.getByLabel("Why").fill("Too much of my own time");
  await page.getByRole("form", { name: "Put it away" }).getByRole("button", { name: "Put it away" }).click();
  await expect(table.getByRole("columnheader")).toHaveCount(2);
});

test("its numbers move as you move them, and only what you keep is kept", async ({ page }) => {
  await goTo(page, goal);
  await page.getByRole("link", { name: "Window cleaning on a plan" }).click();
  const money = page.getByRole("region", { name: "Does the money work?" });
  await expect(money).toContainText("$660");
  // A page Tract couldn't open says so, and doesn't count.
  await expect(page.getByText(/Couldn't be checked, so it doesn't count/)).toBeVisible();
  await money.getByLabel("Of 100, how many buy").fill("0.5");
  await expect(money).toContainText("-$60");
  await expect(money).toContainText("lost in the first month");
  await expect(rail(page).getByRole("link", { name: "Strelva" })).toBeVisible();
  await page.screenshot({ path: "test-results/idea.png", fullPage: true });
  await clean(page);
  expect((await bot.look({ at: `${goal.split("/")[0] ?? ""}`, kind: "idea" })).groups[0]?.things.find((t) => t.name.startsWith("Window"))?.values?.find((v) => v.id === "left")?.value).toBe(660);
  await money.getByRole("button", { name: "Keep these numbers" }).click();
  await expect(money.getByRole("status")).toHaveText("Kept, as your guesses.");
  expect((await bot.look({ at: SPACE, kind: "idea" })).groups[0]?.things.find((t) => t.name.startsWith("Window"))?.values?.find((v) => v.id === "left")?.value).toBe(-60);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/idea-phone.png", fullPage: true });
});

test("one is moved along the scale among the others, and kept from there", async ({ page }) => {
  await goTo(page, goal);
  const mark = page.getByRole("slider", { name: /Window cleaning on a plan$/ });
  const first = page.getByRole("list", { name: "Where they stand" }).getByRole("listitem").first();
  await expect(mark).toHaveAttribute("aria-valuetext", /^0\.5 in 100 buy, -\$60 lost/);
  await expect(first).toContainText("Shelf labels");
  await mark.focus();
  await page.keyboard.press("End");
  await expect(first).toContainText("Window cleaning on a plan");
  await expect(first).toContainText("Ahead, on guesses alone");
  await expect(mark).toBeFocused();
  await clean(page);
  // Down past losing money and back up in one go: it stays in hand the whole way.
  for (const k of ["Home", "PageUp"]) await page.keyboard.press(k);
  await expect(mark).toHaveAttribute("aria-valuetext", /^1 in 100 buy, \$180 left/);
  const left = async () => (await bot.look({ at: SPACE, kind: "idea" })).groups[0]?.things.find((t) => t.name.startsWith("Window"))?.values?.find((v) => v.id === "left")?.value;
  expect(await left()).toBe(-60);
  await page.getByRole("button", { name: "Keep these numbers: Window cleaning on a plan" }).click();
  await expect.poll(left).toBe(180);
  await expect(page.getByRole("button", { name: /^Keep these numbers/ })).toHaveCount(0);
});

test("words typed at an idea go to an agent, not to why it's being put away", async ({ page }) => {
  await goTo(page, goal);
  await page.getByRole("link", { name: "Window cleaning on a plan" }).click();
  await expect(page.getByRole("button", { name: "Try it for real" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("who near here does this already and what do they charge for it each month?");
  await expect(page.getByRole("form", { name: "Find or ask" }).getByRole("button", { name: "Ask an agent" })).toBeEnabled();
});

test("an idea is tried for real with the keyboard, and says so", async ({ page }) => {
  await goTo(page, goal);
  await page.getByRole("link", { name: "Window cleaning on a plan" }).click();
  await page.getByRole("button", { name: "Try it for real" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Find" }).fill("shop owners asking who cleans their windows");
  await page.getByRole("form", { name: "Try it for real" }).getByRole("button", { name: "Try it for real" }).click();
  await expect(h1(page)).toContainText("Being tried");
  await expect(page.getByText(/^Being tried as:/)).toBeVisible();
});

test("the start sheet takes words too", async ({ page }) => {
  await page.goto("/");
  await rail(page).getByRole("button", { name: "Start a business" }).click();
  await page.getByRole("radio", { name: /Nothing built yet/ }).click();
  await page.getByLabel("What do you want, or wonder about?").fill("Sell a class on fixing bikes");
  await page.getByLabel("Call it something for now").fill("Bike class");
  await page.screenshot({ path: "test-results/start.png" });
  await page.getByRole("button", { name: "Start it" }).click();
  await expect(h1(page)).toContainText("Sell a class on fixing bikes");
  await page.goto("/");
  await expect(h1(page)).toContainText("Everything");
  await page.screenshot({ path: "test-results/everything.png" });
  await rail(page).getByRole("link", { name: "Bike class" }).click();
  await expect(h1(page)).toContainText("Working it out");
  await expect(page.getByText("tract overhear")).toHaveCount(0);
});
