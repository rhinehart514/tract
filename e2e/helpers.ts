// What both specs share: the Strelva fixture's file, a card by its name, and a fresh file and
// database rows before every test, so no test leans on another.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { openDb } from "../src/shared/db.ts";
import { sql } from "../src/shared/sql.ts";

export const REPO = `${RUN_DIR}strelva`;
export const FILE = `${REPO}/strelva.tract`;
// A card's face, by its name (its sentence follows in the same button).
export const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`) });
export const fileHas = (text: string | RegExp) => {
  const f = readFileSync(FILE, "utf8");
  return typeof text === "string" ? f.includes(text) : text.test(f);
};
export const db = () => sql(openDb(`${RUN_DIR}tract.db`));
export const original = { text: "" };

// Register Strelva once; start every test from its file as found, on its board.
export function onStrelva() {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
    original.text ||= readFileSync(FILE, "utf8");
  });
  test.beforeEach(async ({ page }) => {
    writeFileSync(FILE, original.text);
    for (const t of ["activity", "agent_runs", "checkpoints", "product_settings", "signal_readings", "signal_outcomes", "signal_pulls"]) db().run(`delete from ${t} where product = 'strelva'`);
    await page.goto("/#/p/strelva");
    await expect(cardNamed(page, "Agency owners")).toBeVisible();
  });
  test.afterAll(() => writeFileSync(FILE, original.text));
}
