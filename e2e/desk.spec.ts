// Home (docs/adr/0059): what's ready is already made, and is answered where it lies. A change that was
// drawn and isn't running yet is the quickest one to come by, so it stands for the rest here.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";

const FLOW = 'flowchart LR\n  s(["signal: Someone asks for a demo / demo.example/asked"])\n  w[["agent: Writer / Write a first hello / as they come / asks first"]]\n  n["note: Done"]\n  s --> w\n  w --> n';
const AT = "strelva/flow/demo-asked";
let you: Client;
const want = async (act: string, input: Record<string, unknown>, on?: string) => {
  const [r] = await you.say({ id: newId(), space: "strelva", is: "want", act, ...(on ? { on } : {}), input });
  if (r?.was === "waiting") expect((await you.answer({ space: "strelva", at: r.at, digest: r.digest }, true)).was).toBe("done");
  else expect(r?.was, JSON.stringify(r)).toBe("done");
};
const value = async (id: string) => String((await you.look({ at: AT })).thing?.values?.find((v) => v.id === id)?.value ?? "");
const redraw = async (job: string) => want("draw", { text: FLOW.replace("Write a first hello", job) }, AT);
const ready = (page: Page) => page.getByRole("region", { name: "Ready for you" });
// The one in front, left for later until it's the change.
const toChange = async (page: Page) => {
  const no = ready(page).getByRole("button", { name: "Not this" });
  await expect(ready(page)).toBeVisible();
  await expect(async () => {
    // Never the change itself, come to the front since it was looked for.
    if (!(await no.count())) await ready(page).locator('[data-front]:not(:has-text("Not this")) [data-answer=later]').click({ timeout: 1000 });
    await expect(no).toBeVisible({ timeout: 800 });
  }).toPass();
};
const clean = async (page: Page) => {
  await page.waitForTimeout(600);
  const found = await new AxeBuilder({ page }).analyze();
  expect(found.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "You" } })).json()) as { token: string };
  you = createClient({ url: `http://127.0.0.1:${PORT}/tract/v0`, token, key: k.key.privateKey });
  await want("draw", { id: "demo-asked", name: "Demo asked", text: FLOW });
  await want("turn-on", { text: FLOW, a_day: 10, spend: 5, until: addDays(localDay(), 20) }, AT);
});

test("a change that's ready says what it covers, and one yes runs exactly that", async ({ page }) => {
  await redraw("Write one friendly line");
  await page.goto("/");
  await toChange(page);
  await expect(ready(page)).toContainText("Demo asked");
  await expect(ready(page)).toContainText("Write one friendly line");
  await ready(page).getByText("Everything it does").click();
  await clean(page);
  await page.screenshot({ path: `${RUN_DIR}desk-change.png` });
  await ready(page).getByRole("button", { name: "Yes, run it" }).click();
  await expect.poll(() => value("on-text")).toContain("Write one friendly line");
  expect((await you.look({ at: AT })).thing?.state?.id).toBe("on");
  // Nothing of it is left waiting for a second yes.
  await page.reload();
  await expect(page.getByRole("region", { name: "Your businesses" })).toBeVisible();
  await expect(page.getByText("Write one friendly line")).toHaveCount(0);
});

test("a no by keyboard is kept, and what runs stays as it was", async ({ page }) => {
  await redraw("Write a long letter");
  await page.goto("/");
  await toChange(page);
  await page.waitForTimeout(700);
  await page.keyboard.press("n");
  await expect(page.getByText("Left out.")).toBeVisible();
  expect(await value("on-text")).toContain("Write one friendly line");
  await page.reload();
  await expect(page.getByRole("region", { name: "Your businesses" })).toBeVisible();
  await expect(page.getByText("Write a long letter")).toHaveCount(0);
  // Drawn again, it's another thing to answer.
  await redraw("Write a short letter");
  await page.reload();
  await toChange(page);
  await expect(ready(page)).toContainText("Write a short letter");
});

test("each business is its own drawing, and opens on all of it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("region", { name: "Your businesses" }).getByRole("link", { name: /Strelva/ }).click();
  await expect(page).toHaveURL(/#\/in\/strelva$/);
  await expect(page.locator('[data-part="loop:demo-asked"]')).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" } as Parameters<typeof test.use>[0]);
  test("it fits, and every answer is big enough to press", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Your businesses" })).toBeVisible();
    await clean(page);
    for (const b of await page.locator("[data-front] [data-answer]").all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
  });
});
