// The ripple, seen in the app (docs/explorations/visual-canvas.md, sections 2 and 3): a value card's price
// changed in place re-reads in every copy card that names it, live, in its frame; saving it once lapses
// their approvals, and the Inbox lists each one to read again. Then a value and a copy card placed by hand.
// TRACT_SHOTS=1 also saves the screens under docs/explorations/ux/shots/.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { updateDoc } from "../src/truth/files.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const SHOTS = fileURLToPath(new URL("../docs/explorations/ux/shots/", import.meta.url));
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const shot = async (target: Page | Locator, name: string) => {
  if (process.env.TRACT_SHOTS) await target.screenshot({ path: `${SHOTS}canvas-ripple-${name}.png`, animations: "disabled" });
};

const COPY = [
  { id: "hero-price", card: "copy-hero", frame: "hero-mobile" as const, kind: "hero" as const, title: "Your agent builds it. Your client says yes.", body: "{price} per agency, every client site included." },
  { id: "invite", card: "copy-invite", frame: "email-inbox" as const, kind: "email" as const, title: "{price}, every site", body: "Nothing goes live without the owner's yes on the exact version they saw." },
  { id: "launch-post", card: "copy-post", frame: "x-post" as const, kind: "post" as const, title: "", body: "Strelva is {price} per agency. Nothing goes live without the owner's yes on the exact version they saw." },
];

let original = "";
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  writeFileSync(FILE, original);
});
test.afterAll(() => writeFileSync(FILE, original));

// The price, three pieces of copy that name it (approved), and their cards on the board, side by side.
const seed = async () => {
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.truth.setGtmOffer("strelva", "main", { price: "$49 a month" });
    for (const c of COPY) {
      await gtm.assets.save("strelva", c.id, { kind: c.kind, title: c.title, body: c.body, ...(c.kind === "email" ? { to: "ana@northpeak.test" } : {}) });
      const a = (await gtm.assets.list("strelva")).find((x) => x.id === c.id);
      await gtm.assets.approve("strelva", c.id, a?.hash ?? "", "Short on purpose", a?.reads);
    }
  } finally {
    await gtm.close();
  }
  updateDoc(FILE, (d) => {
    d.board.nodes.push({ id: "value-price", kind: "named", label: "", value: "price", at: [3000, 3000] } as (typeof d.board.nodes)[number]);
    COPY.forEach((c, i) => d.board.nodes.push({ id: c.card, kind: "copy", label: "", copy: c.id, frame: c.frame, at: [3280 + i * 400, 3000] } as (typeof d.board.nodes)[number]));
  });
};

test("changing the price on a value card re-reads every copy card live, then lapses their approvals", async ({ page }) => {
  await seed();
  await page.goto("/#/p/strelva/b/value-price");
  const value = page.locator("#card-value-price");
  await expect(value.getByRole("button", { name: "Change price: $49 a month" })).toBeVisible();
  const cards = COPY.map((c) => page.locator(`#card-${c.card}`));
  for (const c of cards) await expect(c).toContainText("$49 a month");
  for (const c of cards) await expect(c).toContainText("Approved");
  // The faint "uses" lines run from the value to each copy card that names it.
  for (const c of COPY) await expect(page.locator(`[data-wire="uses"][data-line="value-price->${c.card}"]`)).toHaveCount(1);

  await value.getByRole("button", { name: /^Change price/ }).click();
  const field = value.getByRole("textbox", { name: "Price, its words" });
  await field.fill("");
  // The emptied field settles (the board re-reads the empty price) before the first key lands.
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await page.waitForTimeout(150);
  await field.pressSequentially("$59 a month");
  await expect(field).toHaveValue("$59 a month");
  // Live, before anything is saved: every frame reads the new price, and says its approval would lapse.
  for (const c of cards) await expect(c).toContainText("$59 a month");
  for (const c of cards) await expect(c.getByText("Saving this takes its approval back until you read it again")).toBeVisible();
  await expect(value.getByRole("status")).toContainText("3 pieces of copy read it · 3 approvals would lapse");
  expect(readFileSync(FILE, "utf8")).toContain("price: $49 a month");
  await shot(page, "typing");

  await field.press("Enter");
  await expect.poll(() => readFileSync(FILE, "utf8").includes("price: $59 a month"), { timeout: 5000 }).toBe(true);
  for (const c of cards) await expect(c).toContainText("Approval lapsed", { timeout: 10_000 });
  for (const c of cards) await expect(c).toContainText("$59 a month");
  await shot(page, "lapsed");

  // The Inbox lists each one to read again, with what changed.
  await page.getByRole("button", { name: /^To look at:/ }).click();
  const inbox = page.getByRole("region", { name: "Inbox" });
  await expect(inbox.getByText(/^Read “Your agent builds it\. Your client says yes\.” again/)).toBeVisible();
  await expect(inbox.getByText(/^Read “\$59 a month, every site” again|^Read “\{price\}, every site” again/)).toBeVisible();
  await expect(inbox.getByText(/^Read the post again/)).toBeVisible();
  await shot(inbox, "inbox");
});

test("a proposed price shows its ripple in the Inbox before anyone accepts it", async ({ page }) => {
  await seed();
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.truth.propose("strelva", "offer", { gtm: "main", price: "$39 a month" }, "Three agencies said $49 was the line they hesitated at.", "Claude");
  } finally {
    await gtm.close();
  }
  await page.goto("/#/p/strelva/b/value-price");
  // On the board, each copy card shows Claude's words as a tracked change.
  await expect(page.locator("#card-copy-hero").getByText("Claude proposes this. Accepting it takes the approval back")).toBeVisible();
  await page.getByRole("button", { name: /^To look at:/ }).click();
  await page.getByRole("region", { name: "Inbox" }).getByText("A new price “$39 a month”").click();
  const what = page.getByRole("region", { name: "What it changes" });
  await expect(what.getByText(/The price goes from “\$49 a month” to “\$39 a month”/)).toBeVisible();
  await expect(what.getByText("3 pieces of copy", { exact: false })).toBeVisible();
  await expect(what.getByRole("figure")).toHaveCount(3);
  await expect(what.locator("ins").first()).toContainText("$39");
  await shot(page.locator('aside[role="dialog"]'), "proposal");
});

test("a value card and a copy card are placed from ⌘K", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await expect(page.getByRole("button", { name: /^Agency owners( |$)/ }).first()).toBeVisible();
  const command = async (name: string) => {
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await page.getByRole("combobox").fill(name);
    await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
    await expect(page.getByRole("combobox")).toBeHidden();
  };
  await command("Add a value card");
  await page.mouse.click(900, 470);
  await page.getByRole("button", { name: "Promise" }).click();
  await expect.poll(() => readFileSync(FILE, "utf8").includes("value: promise"), { timeout: 5000 }).toBe(true);

  await command("Add a copy card");
  await page.mouse.click(880, 600);
  await page.getByRole("button", { name: "Write new copy" }).click();
  await page.getByRole("radio", { name: "Post" }).click();
  await page.getByLabel("Words").fill("Nothing goes live without the owner's yes. {promise}");
  await page.getByRole("button", { name: "Next: where it's read" }).click();
  await page.getByRole("button", { name: "Post on Bluesky" }).click();
  await expect.poll(() => /kind: copy\n\s+copy: nothing-goes-live[\s\S]*frame: bluesky-post|frame: bluesky-post/.test(readFileSync(FILE, "utf8")), { timeout: 5000 }).toBe(true);
  await shot(page, "placed");
});
