// An offer tried on everyone on record (docs/adr/0057): a person drags the price and the companies slide
// past break-even, forks a way of selling it, and drafts the letter; an agent reads the same answer.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { startRepo } from "../src/truth/start.ts";

const BASE = `http://127.0.0.1:${PORT}`;
const P = "sealco";
const KIND = "sealco.example/company";
const AT = `/#/in/${P}?at=workspace%2Fwho-pays`;
let bot: Client;
const say = async (s: Record<string, unknown>) => {
  const [r] = await bot.say({ id: newId(), space: P, ...s } as Parameters<Client["say"]>[0]);
  expect(["kept", "done"], JSON.stringify(r)).toContain(r?.was);
};
const count = (page: Page) => page.locator('[data-surface="offer"] p[aria-live]');
const told = async () => ((await bot.look({ at: `${P}/surface/who-pays.offer` })).thing?.more ?? []).join(" ");
const open = async (page: Page) => {
  await page.goto(AT);
  await expect(count(page)).toContainText("come out ahead");
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  const dir = `${RUN_DIR}${P}`;
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/README.md`, "Checks a sealed house for a month.\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    startRepo(dir, { draft: { name: "Sealco", promise: "Know the seal held.", buyer: "Companies that seal houses", offer: "A check", audiences: [{ id: "sealers", who: "Companies that seal houses" }], claims: [{ id: "month", text: "Checks a house for a month", source: "README.md#for a month" }] } });
  }
  expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
  const { token } = await gtm.statements.addKey({ name: "Claude", is: "agent" });
  await gtm.close();
  bot = createClient({ url: `${BASE}/tract/v0`, token });
  const day = (id: string, label: string) => ({ id, label, is: "day" });
  await say({ is: "want", act: "pack", input: { pack: { id: "sealco.example", version: "1", name: "Companies", says: "Who seals houses.", kinds: [{ id: KIND, one: "Company", many: "Companies", says: "A company that seals houses.", fields: [{ id: "years", label: "Guarantee", is: "number", unit: "years" }, day("written_on", "Written to"), day("answered_on", "Answered"), day("paid_on", "Paid")], states: [{ id: "found", label: "Found", tone: "quiet" }] }] } } });
  for (const [key, name, years] of [["one", "One Year Co", 1], ["ten", "Ten Year Co", 10], ["five", "Five Year Co", 5], ["quiet", "Quiet Co", null]] as const) await say({ is: "saw", from: "its site", record: { kind: KIND, key, name, fields: { ...(years ? { years } : {}) } } });
  const model = { months: 1, inputs: [{ id: "price", name: "Price", value: 95, min: 5, max: 205, step: 5, unit: "$" }, { id: "saves", name: "Saved a year", value: 12, min: 2, max: 40, unit: "$" }, { id: "luck", name: "Weather", value: 1, min: 0, max: 2 }], outputs: [{ id: "left", name: "Better or worse off", is: "saves * years - price", unit: "$" }, { id: "mine", name: "You keep", is: "price - 30", unit: "$" }], cases: [{ id: "pays", name: "They pay", set: {} }, { id: "cheap", name: "Half price", set: { price: 45 } }] };
  const offer = { yours: ["price"], fits: "left > 0", by: "left", mine: "mine", shows: ["years"], words: { all: { title: "For {name}", body: "You guarantee it for {years} years. A check is {price}." } }, page: "<!doctype html><h1>{name}, {price}</h1>", steps: [{ id: "written", name: "Written to", is: "known.written_on" }, { id: "answered", name: "Answered", is: "known.answered_on" }, { id: "paid", name: "Paid", is: "known.paid_on" }], passes: { step: "paid", n: 2, by: "2099-02-28" } };
  await say({ is: "want", act: "workspace", input: { id: "who-pays", name: "Who pays", surfaces: [{ id: "offer", shows: "offer", name: "The offer", look: { kind: KIND }, model, offer, pick: "pays", w: 12 }] } });
});

test("dragging the price moves everyone, is kept, and an agent reads the same", async ({ page }) => {
  await open(page);
  await expect(count(page)).toContainText("1 of 4");
  const price = page.getByRole("slider", { name: "Price" });
  await price.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowLeft");
  await expect(count(page)).toContainText("2 of 4");
  await expect.poll(told).toContain("They pay (the one open): pays off for 2 of 4 companies, 1 can't be told yet.");
  await page.reload();
  await expect(count(page)).toContainText("2 of 4");
  // What nobody has read is named, never counted as a no.
  await expect(page.getByRole("button", { name: /Quiet Co/ })).toContainText("Nobody has read: guarantee");
  // A guess that changes nothing is out of the way.
  await expect(page.getByText("1 that change nothing here")).toBeVisible();
});

test("an offer on some of them is counted over those, for the person and the agent", async ({ page }) => {
  const whole = (await bot.look({ at: `${P}/surface/who-pays.offer` })).thing?.data as { model: unknown; offer: unknown };
  await say({ is: "want", act: "workspace", input: { id: "some-pay", name: "Some pay", surfaces: [{ id: "offer", shows: "offer", name: "The offer", look: { kind: KIND, where: [{ field: "years", over: 2 }] }, model: whole.model, offer: whole.offer, pick: "cheap", w: 12 }] } });
  await page.goto(AT.replace("who-pays", "some-pay"));
  await expect(count(page)).toContainText("2 of 2");
  const words = ((await bot.look({ at: `${P}/surface/some-pay.offer` })).thing?.more ?? []).join(" ");
  expect(words).toContain("Half price (the one open): pays off for 2 of 2 companies.");
});

test("picking one shows what they'd get, and it follows the price", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /Five Year Co/ }).click();
  const gets = page.getByRole("region", { name: "What Five Year Co would get" });
  await expect(gets).toContainText("You guarantee it for 5 years. A check is $55.");
  await page.getByRole("button", { name: "Half price" }).click();
  await expect(gets).toContainText("A check is $45.");
  await page.getByRole("button", { name: "Fork", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "What this way is called" })).toHaveValue("Half price, changed");
});

test("drafting sends nothing and leaves words that can be read", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "They pay", exact: true }).click();
  await page.getByRole("button", { name: "Draft for these 2" }).click();
  await page.getByRole("link", { name: "See the first of 2" }).click();
  await expect(page.getByText("A check is $55.").first()).toBeVisible();
  const copy = (await bot.look({ at: P, kind: "copy" })).groups[0]?.things ?? [];
  expect(copy.map((c) => [c.name, c.state?.id]).sort()).toEqual([["For Five Year Co", "draft"], ["For Ten Year Co", "draft"]]);
});

test("what came back is counted, and says whether the sums were right about who", async ({ page }) => {
  await say({ is: "saw", from: "the inbox", record: { kind: KIND, key: "ten", fields: { written_on: "2026-12-01", answered_on: "2026-12-02", paid_on: "2026-12-09" } } });
  await say({ is: "saw", from: "the inbox", record: { kind: KIND, key: "one", fields: { written_on: "2026-12-01" } } });
  await open(page);
  const back = page.getByRole("region", { name: "What came back" });
  await expect(back).toContainText("1 of 2 by Feb 28");
  await expect(back).toContainText("Answered: 1 of 1 we said would come out ahead, 0 of 1 we said wouldn't.");
});

test("it reads and works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.getByRole("slider", { name: "Saved a year" }).scrollIntoViewIfNeeded();
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 200);
  // The count stays in sight over what moves it.
  await expect(count(page)).toBeInViewport();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 300)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
