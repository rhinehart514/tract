// An offer per GTM, seen in the app: Compare shows and changes each GTM's own offer, and copy that
// names {price} reads filled in, asks for a fresh look when the price changes, approves a template
// once after its sample, and offers a pull request beside the direct write.
// TRACT_SHOTS=1 also saves the screens under docs/explorations/ux/shots/offer-per-gtm/.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const SHOTS = fileURLToPath(new URL("../docs/explorations/ux/shots/offer-per-gtm/", import.meta.url));
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const fileHas = (text: string | RegExp) => {
  const f = readFileSync(FILE, "utf8");
  return typeof text === "string" ? f.includes(text) : text.test(f);
};
const shot = async (target: Page | Locator, name: string) => {
  if (process.env.TRACT_SHOTS) await target.screenshot({ path: `${SHOTS}${name}.png`, animations: "disabled" });
};

let original = "";
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
test.beforeEach(async ({ page }) => {
  // These journeys are on the Map, the board of strategy cards; a product opens on its real things.
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  writeFileSync(FILE, original);
  // Taller for the saved screens, so a whole panel fits.
  if (process.env.TRACT_SHOTS) await page.setViewportSize({ width: 1440, height: 1500 });
  await page.goto("/#/p/strelva");
  await expect(page.getByRole("button", { name: /^Agency owners( |$)/ }).first()).toBeVisible();
});
test.afterAll(() => writeFileSync(FILE, original));

// A ⌘K command, run by name: the GTMs list and Compare live there while a product has one GTM.
const command = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};

test("Compare shows each GTM's offer, and changes one in place", async ({ page }) => {
  await command(page, "GTMs:");
  await page.getByRole("button", { name: "New GTM" }).click();
  await page.getByRole("menuitem", { name: /Blank GTM/ }).click();
  await page.getByLabel("GTM name").fill("Solo developers");
  await page.getByLabel("GTM name").press("Enter");
  await expect.poll(() => fileHas("name: Solo developers"), { timeout: 5000 }).toBe(true);

  if (await page.getByRole("region", { name: "GTMs" }).isVisible()) await page.keyboard.press("Escape");
  await command(page, "Compare branches");
  const compare = page.getByRole("dialog", { name: /^Compare main and 1 branch/ });
  const solo = compare.getByRole("region", { name: "Solo developers" });
  await expect(solo.getByText("The product's offer")).toBeVisible();
  await solo.getByRole("button", { name: "Change" }).click();
  const form = solo.getByRole("form", { name: "Offer for Solo developers" });
  await form.getByLabel("Promise").fill("Ship client changes safely, on your own.");
  await form.getByLabel("Price").fill("$49 a month");
  await form.getByRole("button", { name: "Freelance developers" }).click();
  await shot(compare, "compare-editing");
  await form.getByRole("button", { name: "Save for this GTM" }).click();

  await expect(solo.getByText("Its own promise, buyers and price")).toBeVisible();
  await expect(solo.getByText("$49 a month")).toBeVisible();
  await expect(compare.getByRole("region", { name: "Main" }).getByText("The product's offer")).toBeVisible();
  await expect.poll(() => fileHas(/offer:\n\s+promise: Ship client changes safely, on your own\.\n\s+audiences:\n\s+- freelancers\n\s+price: \$49 a month/), { timeout: 5000 }).toBe(true);
  await shot(compare, "compare");
});

test("a promise branch that pins main's buyers says only its promise is its own", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    const id = await gtm.truth.addPage("strelva", "Know by morning", false);
    // Pinned to main's buyers, so main stays one variable (as a branch from main does), and a promise of its own.
    const main = (await gtm.truth.pages("strelva")).pages.find((p) => p.id === "main")?.offer;
    const subjects = (await gtm.truth.subjects("strelva")).filter((x) => main?.audiences.some((a) => a.who === x.name)).map((x) => x.id);
    await gtm.truth.setGtmOffer("strelva", id, { message: "Know by morning which client site broke.", ...(subjects.length ? { audiences: subjects } : {}) });
    expect((await gtm.truth.pages("strelva")).pages.find((p) => p.id === id)?.offer.own).toEqual(["promise", "audiences"]);
    await page.reload();
    await command(page, "Compare branches");
    const compare = page.getByRole("dialog", { name: /^Compare main and 1 branch/ });
    const branch = compare.getByRole("region", { name: "Know by morning" });
    await expect(branch.getByText("Its own promise", { exact: true })).toBeVisible();
    await expect(compare.getByText(/Its own promise and buyers|buyers and/)).toHaveCount(0);
    await compare.screenshot({ path: "e2e/.run/compare-own-promise.png" });
  } finally {
    await gtm.close();
  }
});

test("copy names {price}, reads filled in, and asks for a fresh look when the price changes", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.truth.setGtmOffer("strelva", "main", { price: "$49 a month" });
    await gtm.assets.save("strelva", "pricing", { kind: "pricing", card: "home", title: "One plan", body: "{price} per agency. Nothing goes live without the owner's yes on the exact version they saw.", file: "content/pricing.md" });
    const a = (await gtm.assets.list("strelva")).find((x) => x.id === "pricing");
    await gtm.assets.approve("strelva", "pricing", a?.hash ?? "", "Short on purpose", a?.reads);
    await gtm.truth.setGtmOffer("strelva", "main", { price: "$59 a month" });
    await page.reload();
    await page.getByRole("button", { name: /^One plan/ }).first().click();
    const copy = page.locator("aside[data-canvas-panel]");
    await copy.getByRole("tab", { name: "Copy" }).click();
    const reads = copy.getByRole("region", { name: "As it reads" });
    await expect(reads.getByText("$59 a month per agency.", { exact: false })).toBeVisible();
    await expect(copy.getByText(/\{price\} changed from “\$49 a month” to “\$59 a month” since you approved it/)).toBeVisible();
    await expect(copy.getByRole("button", { name: "Open a pull request" })).toBeVisible();
    await copy.getByText(/\{price\} changed from/).scrollIntoViewIfNeeded();
    await shot(copy, "copy-fresh-look");
    // The pull request path says what it does before it does it.
    await copy.getByRole("button", { name: "Open a pull request" }).click();
    await expect(copy.getByText(/opens a pull request with your own gh\. Merging it is your yes/)).toBeVisible();
    await copy.getByText(/opens a pull request with your own gh/).scrollIntoViewIfNeeded();
    await shot(copy, "copy-pull-request");
  } finally {
    await gtm.close();
  }
});

test("a template is approved once, after reading its sample, and a failing item comes back on its own", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.assets.save("strelva", "invite", { kind: "email", card: "home", title: "A yes for {item.name}", body: "Hi {item.name}, nothing goes live without the owner's yes on the exact version they saw. Want to try it on one client site?" });
    await gtm.assets.save("strelva", "invite", {
      items: [
        { to: "ana@northpeak.test", with: { name: "Ana" } },
        { to: "ben@fernwork.test", with: { name: "Ben" } },
        { to: "cy@lumen.test", with: { name: "Cy, who saves 40 hours" } },
        { to: "dee@harbor.test", with: { name: "Dee" } },
        { to: "eve@quill.test", with: { name: "Eve" } },
      ],
    });
    await page.reload();
    await page.getByRole("button", { name: /^A yes for/ }).first().click();
    const copy = page.locator("aside[data-canvas-panel]");
    await copy.getByRole("tab", { name: "Copy" }).click();
    const panel = copy.getByRole("region", { name: "Approve the template" });
    await expect(panel.getByRole("heading", { name: "Read these 3 of 5 first" })).toBeVisible();
    await expect(panel.getByText("This approves 5 emails to 5 people, each sent from your own account. Sends can't be undone.")).toBeVisible();
    await panel.scrollIntoViewIfNeeded();
    await shot(panel, "template-sample");
    await panel.getByRole("button", { name: "Approve the template" }).click();
    await panel.getByRole("button", { name: "Yes, approve all 5" }).click();
    const each = panel.getByRole("list", { name: "Each one" });
    await expect(each.getByText("Held back", { exact: true })).toHaveCount(1);
    await expect(each.getByText(/^Numbers backed \(40\)/)).toBeVisible();
    await expect(panel.getByText(/Fix what's held back, then approve the template again/)).toBeVisible();
    await expect(each.getByText("Approved", { exact: true })).toHaveCount(4);
    await each.scrollIntoViewIfNeeded();
    await shot(panel, "template-approved");
  } finally {
    await gtm.close();
  }
});
