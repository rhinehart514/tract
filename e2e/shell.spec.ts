// The shell around every screen: links to the old board, settings, and a .tract file that's gone.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;

let original = "";
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
test.afterAll(() => writeFileSync(FILE, original));

test("links to the old board land on their product", async ({ page }) => {
  for (const link of ["/#/p/strelva", "/#/p/strelva/b/agency-owners"]) {
    await page.goto(link);
    await expect(page).toHaveURL(/#\/in\/strelva$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Strelva");
  }
});

test("settings opens over where you are, with the day's budget, and Back closes it", async ({ page }) => {
  await page.goto("/#/in/strelva?at=env%2Fpeople");
  // Settings is at the foot of the places.
  await page.getByRole("button", { name: "Settings" }).first().click();
  await expect(page).toHaveURL(/#\/in\/strelva\/s\/settings/);
  const sheet = page.getByRole("dialog", { name: "Settings" });
  await expect(sheet.getByRole("region", { name: "Tools" })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "You" })).toBeVisible();
  const budget = sheet.getByLabel(/Most agents may spend in a day/);
  await budget.fill("7");
  await sheet.getByRole("region", { name: "Daily budget" }).getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText(/of|left/).first()).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/in\/strelva\?at=env%2Fpeople$/);
});

test("a .tract file deleted in a commit comes back from git", async ({ page }) => {
  const git = (...a: string[]) => execFileSync("git", ["-C", REPO, "-c", "user.email=t@t", "-c", "user.name=t", ...a], { stdio: "pipe" });
  git("add", "strelva.tract");
  git("commit", "-q", "--no-verify", "-m", "Keep the GTM in git", "--", "strelva.tract");
  git("rm", "-q", "strelva.tract");
  git("commit", "-q", "--no-verify", "-m", "Move notes into docs");
  try {
    await page.goto("/#/p/strelva");
    await expect(page.getByRole("heading", { name: "Strelva lost its .tract file" })).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("“Move notes into docs”", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Bring it back from git" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Strelva", { timeout: 8000 });
    await expect(page.getByRole("heading", { name: "Strelva lost its .tract file" })).toBeHidden();
    expect(existsSync(FILE)).toBe(true);
  } finally {
    if (!existsSync(FILE)) writeFileSync(FILE, original);
  }
});

// Last: it takes the business out.
test("a business is taken out of Cofork from Settings in two presses, and its folder stays", async ({ page }) => {
  await page.goto("/#/in/strelva/s/settings");
  const sheet = page.getByRole("dialog", { name: "Settings" });
  const remove = sheet.getByRole("region", { name: "Remove" });
  await remove.getByRole("button", { name: "Remove" }).click();
  await remove.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("navigation", { name: "Places", includeHidden: true }).getByRole("link", { name: /^Strelva/, includeHidden: true })).toHaveCount(1);
  await remove.getByRole("button", { name: "Remove" }).click();
  await remove.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole("navigation", { name: "Places", includeHidden: true }).getByRole("link", { name: /^Strelva/, includeHidden: true })).toHaveCount(0);
  expect(existsSync(FILE)).toBe(true);
});
