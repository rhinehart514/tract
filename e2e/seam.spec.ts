// The product seam (docs/adr/0023): an activation event the product's own code sends is a fact's proof.
// Onboarding copy that cites it reads as backed; take the call out of the code and, after Check, the fact
// says nothing sends it and the copy is flagged.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { updateDoc } from "../src/truth/files.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const CODE = `${REPO}/app/onboarding/page.tsx`;
let before = "";

const sends = (yes: boolean) =>
  writeFileSync(CODE, `export default function Onboarding() {\n  const connected = () => ${yes ? `posthog.capture("site_connected", { from: "onboarding" })` : "null"};\n  return <button onClick={connected}>Add the site</button>;\n}\n`);

const command = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};
const mode = (page: Page, m: "Think" | "Run") => page.getByRole("radiogroup", { name: "Mode" }).getByRole("radio", { name: m }).click();
const card = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  mkdirSync(`${REPO}/app/onboarding`, { recursive: true });
  sends(true);
  updateDoc(FILE, (d) => {
    d.facts.push({ id: "site-connected", says: "People connect their first site from the first screen", proof: "event:site_connected" });
  });
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  await gtm.assets.save("strelva", "welcome", { kind: "hero", title: "Connect your first site", body: "Strelva checks it before anything goes live. {site-connected}.\n- Add the site\n- Connect your agent\n- Send the owner a yes" });
  const base = await gtm.truth.architecture("strelva");
  const right = Math.max(...base.nodes.map((n) => n.at?.[0] ?? 0)) + 400;
  const next = structuredClone(base);
  next.nodes.push({ id: "seam-fact", kind: "fact", label: "", claim: "site-connected", at: [right, 0] }, { id: "seam-copy", kind: "copy", label: "", copy: "welcome", frame: "onboarding", at: [right + 320, 0] });
  await gtm.truth.saveProduction("strelva", next, base);
});

test.afterAll(() => {
  writeFileSync(FILE, before);
  rmSync(`${REPO}/app/onboarding`, { recursive: true, force: true });
});
test.afterEach(async ({ page }) => {
  await page.evaluate(() => localStorage.removeItem("tract:mode"));
});

test("an event the code sends backs onboarding copy; take the call out and Check finds it gone", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await mode(page, "Run");
  // The fact: backed, with the event's name and where it's sent.
  await expect(card(page, "seam-fact")).toContainText("Backed");
  await expect(card(page, "seam-fact")).toContainText("site_connected · sent in onboarding/page.tsx");
  // The copy: drawn as the product's first screen, its first step the button, nothing flagged.
  const screen = card(page, "seam-copy").locator('[data-frame-id="onboarding"]');
  await expect(screen).toContainText("First screen after sign-up");
  await expect(screen).toContainText("Connect your first site");
  await expect(screen).toContainText("0 of 3 done");
  await command(page, "Check the board");
  await expect(page.getByText(/Checked the board/)).toBeVisible();
  // Other specs leave rules on the shared fixture that may flag its wording; none of the seam's checks does.
  await expect(page.locator('[data-flags="seam-copy"]:visible[aria-label*="site_connected"], [data-flags="seam-copy"]:visible[aria-label*="no event fact"]')).toHaveCount(0);
  await page.screenshot({ path: "test-results/seam-backed.png" });

  // The product stops sending it.
  sends(false);
  await page.reload();
  await mode(page, "Run");
  await command(page, "Check the board");
  await expect(page.getByText(/Checked the board/)).toBeVisible();
  await expect(card(page, "seam-fact")).toContainText("Not sent any more");
  await expect(card(page, "seam-fact")).toContainText("site_connected · not sent");
  const flag = page.locator('[data-flags="seam-copy"]:visible');
  await expect(flag).toBeVisible();
  await expect(flag).toHaveAccessibleName(/no code sends site_connected any more/);
  await page.screenshot({ path: "test-results/seam-gone.png" });
});
