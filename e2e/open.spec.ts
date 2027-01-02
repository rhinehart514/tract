// How it opens: with the last screen at once and its age said, however slow the answer; in two tabs at
// once; and with no request held open that another tab, or a small file, would have to wait behind.
import { expect, test, type Page, type Request } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
});
const business = (page: Page) => page.getByRole("list", { name: "Your products" }).getByRole("link", { name: /Strelva/ });
// No code is in its folder to draw, so it says that and stands on what it has.
const drawn = (page: Page) => page.getByRole("heading", { level: 1, name: /^There’s no code for .+ here to read\.$/ });

test("opened again, the last screen is there before anything answers, and says how old it is", async ({ page }) => {
  for (const [path, there] of [["/#/", business], ["/#/in/strelva", drawn]] as const) {
    await page.goto(path);
    await expect(there(page)).toBeVisible();
    // Kept a moment after it's read.
    await page.waitForTimeout(1200);
    let go: () => void = () => undefined;
    const slow = new Promise<void>((r) => (go = r));
    await page.route("**/tract/v0/look", async (r) => (await slow, r.fallback()));
    await page.route("**/api/state", async (r) => (await slow, r.fallback()));
    await page.goto("about:blank");
    await page.goto(path, { waitUntil: "commit" });
    await expect(there(page)).toBeVisible({ timeout: 3000 });
    await expect(page.getByRole("status").filter({ hasText: /As of .*Getting the latest/ })).toBeVisible();
    go();
    await expect(page.getByText(/^As of /)).toHaveCount(0);
    await expect(there(page)).toBeVisible();
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("two tabs work at once, and neither keeps a request open that the other waits for", async ({ context }) => {
  const held = new Map<string, number>();
  const tab = async () => {
    const page = await context.newPage();
    page.on("request", (r) => held.set(r.url(), (held.get(r.url()) ?? 0) + 1));
    const over = (r: Request) => void held.set(r.url(), (held.get(r.url()) ?? 1) - 1);
    page.on("requestfinished", over);
    page.on("requestfailed", over);
    return page;
  };
  const [one, two, three] = [await tab(), await tab(), await tab()];
  await one.goto("/#/");
  await expect(business(one)).toBeVisible();
  await two.goto("/#/in/strelva");
  await expect(drawn(two)).toBeVisible();
  await three.goto("/#/agents");
  await expect(three.getByRole("region", { name: "What runs without you" })).toBeVisible();
  // At rest the only thing open is the news, once for all of them.
  await expect.poll(() => [...held].filter(([, n]) => n > 0).map(([u, n]) => `${new URL(u).pathname} ${n}`), { timeout: 15_000 }).toEqual(["/api/events 1"]);
});

test("a small file doesn't wait behind a slow screen", async ({ page, request }) => {
  await page.goto("/#/");
  await expect(business(page)).toBeVisible();
  const src = await page.locator("link[rel=stylesheet]").first().getAttribute("href");
  const looks = Promise.all(Array.from({ length: 6 }, () => page.reload().catch(() => null)));
  const times: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    expect((await request.get(src ?? "/")).ok()).toBe(true);
    times.push(performance.now() - t);
  }
  await looks;
  expect(times.sort((a, b) => a - b)[5]).toBeLessThan(500);
});
