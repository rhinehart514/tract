// Who gets what (docs/adr/0058): a person shares out an objective's work, money and decisions, an agent
// is given the next approach, and both see the same thing.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { startRepo } from "../src/truth/start.ts";

const BASE = `http://127.0.0.1:${PORT}`;
const P = "sharebake";
const AT = `/#/in/${P}?at=env%2Fbets`;
let bot: Client;
const want = async (act: string, input: Record<string, unknown>, on?: string) => {
  const [r] = await bot.say({ id: newId(), space: P, is: "want", act, input, ...(on ? { on } : {}) } as Parameters<Client["say"]>[0]);
  return r;
};
const first = async (kind: string) => (await bot.look({ at: P, kind })).groups[0]?.things[0]?.at ?? "";

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  const dir = `${RUN_DIR}${P}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/README.md`, "Bakes a cake for a birthday.\n");
  execFileSync("git", ["init", "-q"], { cwd: dir });
  startRepo(dir, { draft: { name: "Sharebake", promise: "A cake on the day.", buyer: "Offices", offer: "A cake", audiences: [{ id: "offices", who: "Offices" }], claims: [{ id: "bakes", text: "Bakes a cake", source: "README.md#Bakes a cake" }] } });
  expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
  const { token } = await gtm.statements.addKey({ name: "Claude", is: "agent" });
  await gtm.close();
  bot = createClient({ url: `${BASE}/tract/v0`, token });
  await want("goal", { goal: "Ten offices", measure: "10 pay", due: addDays(localDay(), 30) });
  const goal = await first("goal");
  for (const name of ["Ask nearby", "Search page"]) {
    await want("idea", { name, says: `${name}, in a sentence`, who: "Offices" }, goal);
    await want("set-terms", { steps: [{ if: [{ of: "reply", at_least: 3 }], by: addDays(localDay(), 10) }] }, await first("idea"));
  }
});

test("a form that opens never takes somebody out of the field they're already in", async ({ page }) => {
  await page.goto(AT);
  await page.getByLabel("Which objective").selectOption({ label: "Ten offices" });
  // Into the second field the moment it's there, sooner than the form picks the first one itself.
  await page.evaluate(() => {
    new MutationObserver((_, o) => {
      const field = document.querySelectorAll<HTMLInputElement>("[data-act-sheet] input")[1];
      if (!field) return;
      o.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(() => field.focus()));
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("button", { name: "Share out" }).click();
  await expect(page.getByLabel("Last day")).toBeFocused();
  await page.waitForTimeout(150);
  await page.keyboard.type("x");
  await expect(page.getByLabel("Last day")).toHaveValue("x");
  await expect(page.getByLabel("Agents' work, in dollars")).toHaveValue("");
});

test("a person shares it out, and an agent is given the next one", async ({ page }) => {
  await page.goto(AT);
  await page.getByLabel("Which objective").selectOption({ label: "Ten offices" });
  await page.getByRole("button", { name: "Share out" }).click();
  await page.getByLabel("Agents' work, in dollars").fill("12");
  await page.getByLabel("Last day").fill(addDays(localDay(), 30));
  const form = page.locator("[data-act-sheet]");
  await form.getByRole("button", { name: "Give it something to work with" }).click();
  // Read back in full before it's given.
  await form.getByRole("button", { name: "Yes", exact: true }).click();
  const shared = page.getByRole("region", { name: "Ten offices" });
  await expect(shared).toContainText("$12 of $12");
  await expect(shared).toContainText("By ");
  expect(await want("take-turn", {}, await first("goal"))).toMatchObject({ was: "done" });
  await expect(shared).toContainText("Claude is on it");
  expect(await want("look-into", { ask: ["what offices pay for cakes"] })).toMatchObject({ was: "done" });
  await expect(page.getByText("what offices pay for cakes")).toBeVisible();
});

test("changing it starts from what it is, and it reads on a phone", async ({ page }) => {
  await page.goto(AT);
  await page.getByRole("button", { name: "Change amounts" }).click();
  await expect(page.getByLabel("Agents' work, in dollars")).toHaveValue("12");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const found = await new AxeBuilder({ page }).include("[data-surface]").analyze();
  expect(found.violations.map((v) => v.id)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("region", { name: "Ten offices" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
