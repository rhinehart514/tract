// Going wide on Strelva (docs/explorations/go-wide.md, items 3 to 5 and 8): one angle drafted for four kinds
// of agency client on three channels in one step, fake results fed by ref, each kind's frame showing its
// visits and sign-ups, kinds of customer beside channels on home with the scoreboard, then the call: cut
// real estate (it comes back from the board) and write the next ten for home services. Nothing is sent.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const SHOTS = "docs/explorations/ux/shots";
const P = "strelva";
const KINDS = [
  { name: "Restaurants", asks: "change the hours, swap the menu, add a holiday notice" },
  { name: "Dental", asks: "add a new dentist, update insurance, change the booking link" },
  { name: "Home services", asks: "add a service area, swap the seasonal promo, change the phone number" },
  { name: "Real estate", asks: "add a listing, mark one sold, change the agent photo" },
];
// What came back by ref, per kind of customer and channel: [visits, sign-ups].
const RESULTS: Record<string, [number, number]> = {
  "x-home-services": [60, 5],
  "li-home-services": [50, 3],
  "rd-home-services": [30, 1],
  "x-dental": [40, 2],
  "li-dental": [20, 1],
  "x-restaurants": [25, 1],
  "x-real-estate": [30, 0],
  "li-real-estate": [10, 0],
};
let before = "";
let gtm: Gtm;

const shoot = async (page: Page, name: string) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
});

test.afterAll(async () => {
  writeFileSync(FILE, before);
  for (const ref of Object.keys(RESULTS)) await gtm.store.run("delete from signal_outcomes where product = ? and ref = ?", P, ref);
  await gtm.store.run("delete from canvas_live where product = ?", P);
  await gtm.store.run("delete from product_settings where product = ? and key like ?", P, "wide:%");
  await gtm.store.run("delete from race_steps where product = ?", P);
  await gtm.store.run("delete from yeses where product = ? and kind in ('cut', 'double_down')", P);
  await gtm.close();
});

test("one angle for four kinds of customer, counted per frame, then cut the weakest and double down on the leader", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/#/p/${P}`);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill("Go wide");
  await page.getByRole("option", { name: /^Go wide/ }).first().click();

  // One step: the angle, four kinds of customer with their everyday asks, three channels.
  const sheet = page.getByRole("dialog", { name: "One angle, every kind of customer" });
  await sheet.getByRole("textbox", { name: "The angle" }).fill("The owner's yes is the slow part");
  for (const [i, k] of KINDS.entries()) {
    await sheet.getByRole("button", { name: "Add a kind of customer" }).click();
    await sheet.getByRole("textbox", { name: "Kind of customer" }).nth(i).fill(k.name);
    await sheet.getByRole("textbox", { name: `What ${k.name} ask for every day` }).fill(k.asks);
  }
  for (const c of ["Post on X", "Post on LinkedIn", "Post on Reddit"]) await expect(sheet.getByRole("button", { name: c })).toHaveAttribute("aria-pressed", "true");
  await shoot(page, "wide-step");
  await sheet.getByRole("button", { name: "Draft 12 pieces" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/^Went wide: The owner's yes is the slow part/)).toBeVisible();

  await expect.poll(async () => (await gtm.truth.architecture(P)).frames?.filter((f) => f.subject).map((f) => f.label)).toEqual(["Restaurants", "Dental", "Home services", "Real estate"]);
  const doc = await gtm.assets.list(P);
  for (const id of Object.keys(RESULTS)) expect(doc.find((a) => a.id === id)?.body, id).toBeTruthy();
  // Drafts, not approved: the person reads each one.
  expect(doc.filter((a) => /^(x|li|rd)-(restaurants|dental|home-services|real-estate)$/.test(a.id) && a.approved)).toHaveLength(0);

  // They went out (the person posted them) and results came back by ref.
  const wide = (await gtm.truth.architecture(P)).nodes.flatMap((n) => (n.copy && /^(x|li|rd)-/.test(n.copy) ? [n.copy] : []));
  for (const id of wide) await gtm.live.mark(P, id, new Date(Date.now() - 86_400_000).toISOString());
  let k = 0;
  for (const [ref, [visits, signups]] of Object.entries(RESULTS))
    for (const [kind, n] of [["visit", visits], ["signup", signups]] as const)
      for (let i = 0; i < n; i++) await gtm.outcomes.record({ product: P, ref, asset: ref, kind, observedAt: new Date().toISOString(), source: "vercel", sourceRef: `wide-${k++}`, createdBy: "claude" });

  // Each kind of customer's frame says what it brought.
  await page.reload();
  await expect(page.locator('[data-frame="for-home-services"] [data-frame-note]')).toHaveText("· 140 visits · 9 sign-ups");
  await expect(page.locator('[data-frame="for-real-estate"] [data-frame-note]')).toHaveText("· 40 visits · 0 sign-ups");
  await page.locator('[data-frame="for-home-services"]').click();
  await shoot(page, "wide-board");

  // Home: the scoreboard, and kinds of customer beside channels.
  await page.goto("/#/");
  await expect(page.getByRole("region", { name: "The scoreboard" })).toContainText(/traced to your links/);
  const side = page.getByRole("article", { name: "Strelva: kinds of customer and channels" });
  await expect(side).toContainText("Home services");
  await expect(side).toContainText("9 sign-ups · 140 visits");
  await expect(side).toContainText("Posts on X");
  // The call comes a week after they went live; the person moves it to today.
  await side.getByRole("button", { name: "Change the day" }).click();
  await side.getByLabel("The day the call comes").fill(localDay());
  await side.getByLabel("The day the call comes").blur();
  const call = page.getByRole("list", { name: "Decisions, first things first" }).locator("li", { hasText: "Cut real estate" });
  await expect(call).toContainText("Home services brought 9 sign-ups, real estate 0. Cut real estate and write the next ten for home services?");
  await shoot(page, "wide-home");

  // On a phone, the same call with its other answers, and the scoreboard on top.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("region", { name: "The scoreboard" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Not yet" }).first()).toBeVisible();
  await shoot(page, "wide-home-phone");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Cut and write ten: real estate is cut (kept, dimmed) and home services gets ten more drafts.
  const count = (await gtm.assets.list(P)).length;
  await call.getByRole("button", { name: "Cut and write ten" }).click();
  await expect.poll(async () => (await gtm.truth.architecture(P)).frames?.find((f) => f.id === "for-real-estate")?.cut, { timeout: 15_000 }).toBeTruthy();
  await expect.poll(async () => (await gtm.assets.list(P)).length, { timeout: 15_000 }).toBe(count + 10);
  expect((await gtm.truth.yeses.list(P)).map((y) => y.kind)).toEqual(expect.arrayContaining(["cut", "double_down"]));
  await expect(page.getByRole("article", { name: "Strelva: kinds of customer and channels" })).toContainText(/Cut /);

  // The cut frame stays on the board, and comes back.
  await page.goto(`/#/p/${P}`);
  await expect(page.locator('[data-frame="for-real-estate"] [data-frame-note]')).toHaveText(/^· Cut /);
  await page.locator('[data-frame="for-real-estate"]').click();
  await shoot(page, "wide-cut");
  await page.getByRole("button", { name: "Bring it back" }).click();
  await expect.poll(async () => (await gtm.truth.architecture(P)).frames?.find((f) => f.id === "for-real-estate")?.cut ?? null).toBeNull();
  await expect(page.locator('[data-frame="for-real-estate"] [data-frame-note]')).toHaveText("· 40 visits · 0 sign-ups");
});
