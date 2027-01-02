// The page inside the Mac app (app/Tract.swift): it leaves room for the window's buttons, tells the app
// what needs the person, and says so once when something new does. The app's side is stood in for here.
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";

type Said = { do: string; count?: number; places?: { name: string; to: string; waits: number }[]; title?: string; body?: string; to?: string };
const inApp = (page: Page) =>
  page.addInitScript(() => {
    const said: unknown[] = [];
    Object.assign(window, { said, webkit: { messageHandlers: { tract: { postMessage: (m: unknown) => said.push(m) } } } });
    document.addEventListener("DOMContentLoaded", () => (document.documentElement.dataset.mac = "window"));
  });
const said = (page: Page, what: string) => page.evaluate((w) => (window as unknown as { said: Said[] }).said.filter((m) => m.do === w), what);
test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
});

test("the Dock says Home's own number, and something new is said once", async ({ page }) => {
  await inApp(page);
  await page.goto("/");
  await expect.poll(async () => (await said(page, "waiting")).at(-1)?.places?.[0], { timeout: 15_000 }).toMatchObject({ name: "Strelva", to: "#/in/strelva" });
  const home = page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: /^Every product/ });
  const same = async () => {
    const shows = Number(/(\d+) waiting for you/.exec((await home.getAttribute("aria-label")) ?? "")?.[1] ?? 0);
    return (await said(page, "waiting")).at(-1)?.count === shows ? shows : -1;
  };
  await expect.poll(same).toBeGreaterThanOrEqual(0);
  const before = await same();
  // What was already there when the app opened isn't news.
  expect(await said(page, "notify")).toEqual([]);

  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  try {
    await gtm.changes.propose("strelva", { title: "Say the price on the home page", why: "Three people asked.", change: "Add it under the headline.", by: "Codex" });
  } finally {
    await gtm.store.close();
  }
  await expect.poll(same, { timeout: 20_000 }).toBe(before + 1);
  await expect.poll(async () => (await said(page, "notify")).length, { timeout: 15_000 }).toBe(1);
  expect((await said(page, "notify"))[0]).toMatchObject({ title: "Waiting on you", body: expect.stringContaining("Say the price on the home page"), to: "#/" });
  // And it isn't said again.
  await page.waitForTimeout(5000);
  expect(await said(page, "notify")).toHaveLength(1);
});

test("its menu lands where each thing is now", async ({ page }) => {
  await inApp(page);
  await page.goto("/#/agents");
  await expect(page.getByRole("navigation", { name: "Where you are" })).toContainText("Agents");
  const go = (to: string) => page.evaluate((h) => void (window.location.hash = h), to);
  // From the app he has now, and from the next one.
  await go("#/waiting");
  await expect(page).toHaveURL(/#\/$/);
  await go("#/agents");
  await go("#/s/start");
  await expect(page.locator("textarea, [contenteditable]").filter({ visible: true }).first()).toHaveValue("New business: ");
  await expect(page).toHaveURL(/#\/$/);
  await go("#/s/settings");
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
});

test("it comes back with the same key, kept nowhere but the page", async ({ page }) => {
  await inApp(page);
  await page.goto("/");
  const token = () => page.evaluate(() => localStorage.getItem("tract:mac:token"));
  await expect.poll(token).toMatch(/^tract_/);
  const first = await token();
  await page.reload();
  await expect.poll(token).not.toBe(first);
  await expect(page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: /^Strelva/ })).toBeVisible();
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain("tract-protocol");
});

// Everything with words or a press in the corner the three buttons take.
const under = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("a,button,h1,h2,h3,p,span,input")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1 || r.left >= 80 || r.right <= 14 || r.top >= 36 || r.bottom <= 12 || !e.textContent) return false;
        const top = document.elementFromPoint(Math.max(r.left, 0) + 1, r.top + r.height / 2);
        return top !== null && (e.contains(top) || top.contains(e));
      })
      .map((e) => e.textContent),
  );
const SEEN = [
  ["home", 1360, "#/"],
  ["the sidebar opened", 1360, "#/", "unfold"],
  ["a narrow window", 700, "#/"],
  ["the smallest window", 420, "#/"],
  ["the places, over a narrow window", 700, "#/", "places"],
  ["a business", 1360, "#/in/strelva"],
  ["a business in a narrow window", 700, "#/in/strelva"],
  ["agents", 700, "#/agents"],
  ["settings", 1360, "#/s/settings"],
  ["settings as wide as the window", 620, "#/s/settings"],
  ["settings over the smallest window", 420, "#/s/settings"],
] as const;
for (const [name, width, hash, press] of SEEN)
  test(`nothing sits under the window's buttons: ${name}`, async ({ page }) => {
    await inApp(page);
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`/${hash}`);
    // A sheet hides what's behind it from everything but the eye.
    if (hash.endsWith("settings")) await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    else await expect(page.getByRole("navigation", { name: "Where you are" })).toBeVisible();
    if (press === "unfold") await page.getByRole("button", { name: "Show every name" }).click();
    if (press === "places") await page.getByRole("button", { name: "Places", exact: true }).click();
    if (press === "places") await expect(page.getByRole("dialog", { name: "Places" })).toBeVisible();
    await expect.poll(() => under(page)).toEqual([]);
    // Made smaller, the page still leaves the buttons their room.
    await page.evaluate(() => document.documentElement.style.setProperty("--mac-zoom", "0.6"));
    const room = await page.locator('[data-bar="lights"], [data-bar="sheet"], [data-bar="beside"]').filter({ visible: true }).first().evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft));
    // Beside the rail the buttons have only a little of the bar left to cover.
    expect(room).toBeGreaterThan(hash.endsWith("settings") && width > 700 ? 10 : width > 700 && press !== "unfold" ? 60 : 120);
  });

test("a browser and a phone are as they were", async ({ page }) => {
  for (const [width, was] of [[1360, { beside: "12px" }], [700, { lights: "8px" }], [390, { lights: "8px", sheet: "16px" }]] as const) {
    await page.setViewportSize({ width, height: 860 });
    for (const [bar, room] of Object.entries(was)) {
      await page.goto(bar === "sheet" ? "/#/s/settings" : "/#/");
      await expect(page.locator(`[data-bar="${bar}"]`).filter({ visible: true }).first()).toHaveCSS("padding-left", room);
    }
  }
  expect(await page.evaluate(() => localStorage.getItem("tract:mac:token"))).toBeNull();
});
