// What a yes covers, on the screens there are now: the words are whole before there's a button to
// press, it takes no mouse, words that change while they're read are read again, and nothing that
// couldn't be read is taken for calm.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Receipt, Statement } from "../src/protocol/types.ts";

const BASE = `http://127.0.0.1:${PORT}`;
type Loose = Statement extends infer T ? (T extends Statement ? Omit<T, "id" | "space"> & { space?: string } : never) : never;
const other = async (request: APIRequestContext, name: string) => {
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name } })).json()) as { token: string };
  const c: Client = createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey });
  return {
    c,
    async say(s: Loose): Promise<Receipt> {
      const [r] = await c.say({ id: newId(), space: "strelva", ...s });
      if (!r) throw new Error("no receipt");
      return r;
    },
    async yes(r: Receipt) {
      if (r.was !== "waiting") throw new Error(JSON.stringify(r));
      expect((await c.answer({ space: r.at.split("/")[0] ?? "", at: r.at, digest: r.digest }, true)).was).toBe("done");
    },
  };
};
const pack = (then: string) => ({
  judge: false,
  pack: {
    id: "citewatch.example",
    version: "1",
    name: "Citewatch",
    says: "Counts how often AI answers name the product.",
    acts: [{ id: "citewatch.example/recheck", label: "Ask the questions again", input: { type: "object", properties: { questions: { type: "integer", minimum: 1 } }, required: ["questions"], additionalProperties: false }, then, undo: null }],
  },
});

let bot: Awaited<ReturnType<typeof other>>;
let you: Awaited<ReturnType<typeof other>>;
test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  [bot, you] = await Promise.all([other(request, "Citewatch"), other(request, "Someone")]);
  await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack("It asks them today.") }));
});

const activity = (page: Page) => page.getByRole("dialog", { name: "Activity" });
const openRow = async (page: Page, words: string) => {
  // The row in the list of what waits, not the move over it, which can be there first.
  const row = activity(page).locator("li[data-row]").filter({ hasText: words }).first();
  await row.getByRole("button", { expanded: false }).click();
  return row;
};
const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

test("the whole of what a yes covers is there before it, and it's given by keyboard", async ({ page }) => {
  const r = await bot.say({ is: "want", act: "work", why: "It carried most of what was lost.", input: { ask: "Find out what the prices page used to say" } });
  await page.goto("/#/waiting");
  const row = await openRow(page, "Find out what the prices page used to say");
  await expect(row.getByText("Why: It carried most of what was lost.")).toBeVisible();
  await expect(row.getByText("To undo: Stop it any time.")).toBeVisible();
  const yes = row.getByRole("button", { name: "Yes", exact: true });
  for (let n = 0; n < 60 && !(await yes.evaluate((el) => el === document.activeElement)); n++) await page.keyboard.press("Tab");
  await expect(yes).toBeFocused();
  await page.keyboard.press("Enter");
  if (r.was !== "waiting") throw new Error("not waiting");
  await expect.poll(async () => (await bot.c.look({ at: r.at })).thing?.state?.id).toBe("done");
});

test("words that changed while being read are read again before anyone can agree to them", async ({ page }) => {
  await bot.say({ is: "want", act: "citewatch.example/recheck", input: { questions: 41 } });
  await page.goto("/#/waiting");
  const row = await openRow(page, "Ask the questions again");
  await expect(row.getByText(/It asks them today\./)).toBeVisible();
  await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack("It asks them today, and bills your card.") }));
  await expect(row.getByText(/bills your card/)).toHaveCount(0);
  await row.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(row.getByText(/It changed while you were reading/)).toBeVisible();
  await expect(row.getByText(/bills your card/)).toBeVisible();
  await row.getByRole("button", { name: "No", exact: true }).click();
  await expect(activity(page).getByText(/You said no/).first()).toBeVisible();
});

test("nothing serious stands in anyone's way, wide or on a phone", async ({ page }) => {
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const at of ["/#/", "/#/in/strelva", "/#/in/strelva?at=env%2Fstand", "/#/in/strelva?at=experiments", "/#/waiting"]) {
      await page.goto(at);
      await expect(page.locator("h1, [role=dialog] h2").first()).toBeVisible();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForTimeout(1500);
      await clean(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at} at ${size.width}`).toBe(true);
    }
  }
});

test("what can't be read says so, never that nothing needs you", async ({ page }) => {
  await page.route("**/tract/v0/look", (r) => r.fulfill({ status: 500, json: { code: "internal", says: "Something went wrong." } }));
  await page.goto("/#/waiting");
  await expect(activity(page)).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.getByText("Nothing needs you.")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
