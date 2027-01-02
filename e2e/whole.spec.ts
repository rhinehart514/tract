// The whole product as one picture (docs/adr/0067), on a made-up Next.js one: what it's drawn from, what's
// known of each part, who says they're on it, the one thing that leads, and a change said in words.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { makeRelay, SESSION, sampleNumbers } from "../scripts/demoproduct.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";

const AT = "/#/in/sample";
const FLOW = 'flowchart LR\n  s(["signal: Someone asks about it / sample.example/asked"])\n  w[["agent: Writer / Write a first hello / as they come / asks first"]]\n  n["note: Done"]\n  s --> w\n  w --> n';
let you: Client;
const want = async (act: string, input: Record<string, unknown>, on?: string) => {
  const [r] = await you.say({ id: newId(), space: "sample", is: "want", act, ...(on ? { on } : {}), input });
  if (r?.was === "waiting") expect((await you.answer({ space: "sample", at: r.at, digest: r.digest }, true)).was).toBe("done");
  else expect(r?.was, JSON.stringify(r)).toBe("done");
};
const main = (page: Page) => page.getByRole("main");
const piece = (page: Page, key: string) => page.locator(`[data-piece="${key}"]`);
const lead = (page: Page) => page.getByRole("region", { name: "What needs you" });
const line = (page: Page) => main(page).getByRole("textbox").last();
// `but`: what's dimmed on purpose while something else is pointed out.
const clean = async (page: Page, but?: string) => {
  await page.waitForTimeout(700);
  // A page is drawn inside its own button, in its own words, and the button is named for the page.
  const axe = new AxeBuilder({ page }).disableRules(["label-content-name-mismatch"]);
  const { violations } = await (but ? axe.exclude(but) : axe).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 400)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}sample` } })).ok()).toBe(true);
  expect((await request.post("/api/register", { data: { dir: makeRelay(RUN_DIR) } })).ok()).toBe(true);
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "You" } })).json()) as { token: string };
  you = createClient({ url: `http://127.0.0.1:${PORT}/tract/v0`, token, key: k.key.privateKey });
  const days = Array.from({ length: 7 }, (_, i) => addDays(localDay(), i - 7));
  const [r] = await you.say({ id: newId(), space: "sample", is: "saw", from: "Its own counter", numbers: sampleNumbers(days) });
  expect(r?.was, JSON.stringify(r)).toBe("kept");
  await want("draw", { id: "asked", name: "Someone asks", text: FLOW });
  await want("turn-on", { text: FLOW, a_day: 10, spend: 5, until: addDays(localDay(), 20) }, "sample/flow/asked");
});

test("the picture is the product's own pages and what holds them up, with only what a source says", async ({ page }) => {
  await page.goto(AT);
  await expect(piece(page, "request")).toContainText("New request");
  await expect(piece(page, "report")).toHaveAttribute("data-state", "failing");
  await expect(piece(page, "report")).toContainText("errors");
  // Live is GitHub's word, and a merge it hasn't put live yet is said to be one.
  await expect(main(page).getByRole("heading", { level: 1 })).toHaveText("Sample is live. Reports has errors.");
  await expect(piece(page, "request")).toHaveAttribute("data-state", "live");
  await expect(piece(page, "join")).toContainText("Not live yet");
  await expect(piece(page, "code:reminder")).toHaveAttribute("data-state", "changing");
  await expect(main(page)).not.toContainText(/\bstuck\b|half.built/i);
  await expect(main(page).getByText("Resend")).toBeVisible();
  await clean(page);
  await page.screenshot({ path: `${RUN_DIR}whole.png` });
});

test("a part opens close up at an address of its own, by key, and Escape goes back to all of it", async ({ page }) => {
  await page.goto(AT);
  await piece(page, "request").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/at=picture/);
  await expect(main(page).getByRole("heading", { level: 1, name: "Request" })).toBeVisible();
  await expect(main(page)).toContainText("Uses");
  await clean(page);
  await page.reload();
  await expect(main(page).getByRole("heading", { level: 1, name: "Request" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(piece(page, "request")).toBeVisible();
});

test("an agent is shown as its own word, and one press puts it where the person says", async ({ page }) => {
  await page.goto(AT);
  const off = main(page).getByRole("button", { name: /^Waiting\. Claude Code hasn’t said which part it’s on/ });
  await off.click();
  await expect(page.getByText("Keep the date on the request page").first()).toBeVisible();
  await expect(page.getByText("Cofork didn’t start this one, so it can’t stop or pause it.").first()).toBeVisible();
  await clean(page);
  await page.getByRole("group", { name: "Move it to" }).getByRole("button", { name: "Request", exact: true }).click();
  await expect(main(page).locator("[data-coder]").filter({ hasText: "You put it here" })).toBeVisible();
  // It's kept as the person's answer, whatever asks next.
  await page.reload();
  await expect(main(page).locator("[data-coder]").filter({ hasText: "You put it here" })).toBeVisible();
  const coder = (await you.look({ at: "sample", kind: "coder" })).groups[0]?.things.find((t) => String(t.data?.session).includes(SESSION));
  expect(coder?.data).toMatchObject({ on: { key: "request", yours: true }, doing: "waiting" });
});

test("a change said in words lights what it touches, and a question isn't taken for one", async ({ page }) => {
  await page.goto(AT);
  await expect(piece(page, "request")).toBeVisible();
  await page.keyboard.press("/");
  await expect(line(page)).toBeFocused();
  await page.keyboard.type("Ask for the date before the details on the new request page");
  await expect(piece(page, "request")).toHaveAttribute("data-lit", "on");
  await expect(piece(page, "about")).toHaveAttribute("data-lit", "off");
  await expect(main(page).getByRole("button", { name: /Give it to an agent/ })).toBeVisible();
  await clean(page, '[data-lit="off"]');
  await line(page).fill("what is live right now?");
  await expect(main(page).getByRole("button", { name: /Give it to an agent/ })).toHaveCount(0);
});

test("a change to a flow leads, says what it covers, and one yes runs exactly that", async ({ page }) => {
  await want("draw", { text: FLOW.replace("Write a first hello", "Write one friendly line") }, "sample/flow/asked");
  await page.goto(AT);
  await lead(page).getByRole("button", { name: /Show all of them$/ }).click();
  await page.getByRole("menuitem").filter({ hasText: "Someone asks" }).click();
  await lead(page).getByRole("button", { name: "See the change" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("Write one friendly line");
  await sheet.getByRole("button", { name: "Yes, run it" }).click();
  await expect.poll(async () => String((await you.look({ at: "sample/flow/asked" })).thing?.values?.find((v) => v.id === "on-text")?.value ?? "")).toContain("Write one friendly line");
  await page.reload();
  await expect(lead(page)).toBeVisible();
  await expect(page.getByText("Write one friendly line")).toHaveCount(0);
});

test("a product whose AI does the work shows that, says no jobs were seen, and one tap shows its parts instead", async ({ page }) => {
  await page.goto("/#/in/relay");
  const work = main(page).locator(".wp-work");
  await expect(work).toContainText("AI does the work");
  await expect(work).toContainText("No jobs seen yet");
  await expect(work).toContainText("Not sure: ");
  await clean(page);
  await main(page).getByRole("button", { name: /^Showing the work its AI does/ }).click();
  await clean(page);
  await page.getByRole("button", { name: /^Just its parts/ }).click();
  await expect(work).toHaveCount(0);
  await page.keyboard.press("Escape");
  // No tile is drawn over another one.
  const over = await page.locator("[data-piece]").evaluateAll((all) => all.flatMap((a, i) => all.slice(i + 1).filter((b) => ((x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)(a.getBoundingClientRect(), b.getBoundingClientRect())).map((b) => `${a.textContent} / ${b.textContent}`)));
  expect(over).toEqual([]);
  await page.reload();
  await expect(main(page).getByRole("button", { name: /^Showing just its parts\. You picked this/ })).toBeVisible();
});

test("every old way in lands somewhere that has it", async ({ page }) => {
  await page.goto("/#/in/sample?at=business%2Fnow");
  await expect(page.locator('[data-part="offer"]')).toBeVisible();
  await page.goto(AT);
  await page.getByRole("button", { name: "All records", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("its pages added up");
  await expect(page.getByRole("dialog").getByRole("region", { name: "On record" })).toBeVisible();
  // An address that names nothing is the product they were on last.
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page).toHaveURL(/#\/in\/sample$/);
  await page.getByRole("link", { name: "All products" }).click();
  await expect(page.getByRole("list", { name: "Your products" }).getByRole("link", { name: /Sample/ })).toBeVisible();
  await clean(page);
});

for (const [name, viewport, touch] of [["a small laptop", { width: 1280, height: 720 }, false], ["a phone", { width: 390, height: 844 }, true]] as const)
  test.describe(name, () => {
    test.use({ viewport, hasTouch: touch, isMobile: touch, reducedMotion: "reduce" } as Parameters<typeof test.use>[0]);
    test("nothing is cut off or covered", async ({ page }) => {
      await page.goto(AT);
      await expect(piece(page, "request")).toBeVisible();
      await clean(page);
      const cut = await page.locator("[data-piece] .font-medium, [data-piece] .wp-head").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3).map((e) => e.textContent));
      expect(cut).toEqual([]);
      for (const b of await lead(page).getByRole("button").all()) {
        const box = await b.boundingBox();
        if (!box) continue;
        expect(await b.evaluate((e) => ((r) => e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))(e.getBoundingClientRect()))).toBe(true);
      }
    });
  });
