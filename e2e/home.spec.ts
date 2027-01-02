// What's going on across every business. Home has what needs a yes, each read whole and answered with a
// thumb, and the words that are the person's to post. Agents has what goes on without them: the work, who
// they're waiting to hear from, what they've allowed, what got done and what happened that nobody is on.
// Everything here is filled in through the protocol, by another client, as a person's agents would.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Receipt, Statement } from "../src/protocol/types.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { startRepo } from "../src/truth/start.ts";

const BASE = `http://127.0.0.1:${PORT}`;
type Loose = Statement extends infer T ? (T extends Statement ? Omit<T, "id" | "space"> : never) : never;
let request: APIRequestContext;
let bot: Client;
let you: Client;

const enrol = async (name: string): Promise<Client> => {
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name } })).json()) as { token: string };
  return createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey });
};
const say = async (space: string, s: Loose, c = bot): Promise<Receipt> => {
  const [r] = await c.say({ id: newId(), space, ...s } as Statement);
  if (!r || r.was === "refused") throw new Error(JSON.stringify(r));
  return r;
};
const yes = async (r: Receipt) => {
  if (r.was !== "waiting") throw new Error(JSON.stringify(r));
  expect((await you.answer({ space: r.at.split("/")[0] ?? "", at: r.at, digest: r.digest }, true)).was).toBe("done");
};
const things = async (at: string, kind: string) => (await bot.look({ ...(at ? { at } : {}), kind, limit: 200 })).groups[0]?.things ?? [];
const product = async (id: string) => {
  const dir = `${RUN_DIR}${id}`;
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/README.md`, "Ships boxes in a day.\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    startRepo(dir, { draft: { name: id.charAt(0).toUpperCase() + id.slice(1), promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [{ id: "day", text: "Ships in a day", source: "README.md#in a day" }] } });
  }
  expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
};

const flow = (sort: string, how: "asks first" | "on its own", job: string) => `flowchart LR
  s(["signal: Someone signs up / ${sort}"])
  w[["agent: Welcomer / ${job} / as they come / ${how}"]]
  n["note: That's all"]
  s --> w
  w --> n`;
const turnOn = async (space: string, name: string, text: string) => {
  await say(space, { is: "want", act: "draw", on: space, input: { name, text } });
  const at = `${space}/flow/${name.toLowerCase().replace(/ /g, "-")}`;
  await yes(await say(space, { is: "want", act: "turn-on", on: at, input: { text, a_day: 50, spend: 20, until: addDays(localDay(), 30) } }));
};
const happens = (space: string, sort: string, says: string, who?: string) => say(space, { is: "saw", from: "the shop", event: { sort, says, key: newId(), url: "https://example.com/thread", ...(who ? { who } : {}) } });
// Another agent takes every open piece of work and hands it back with words.
const work = async (space: string, n: number, words: (i: number) => string) => {
  await expect.poll(async () => (await things(space, "wake")).filter((w) => w.state?.id === "open").length, { timeout: 20_000 }).toBe(n);
  const open = (await things(space, "wake")).filter((w) => w.state?.id === "open").reverse();
  for (const [i, w] of open.entries()) {
    await say(space, { is: "want", act: "take", on: w.at });
    await say(space, { is: "want", act: "hand-back", on: w.at, input: { says: "Wrote a first hello.", words: words(i), url: "https://example.com/thread" } });
  }
};
const hello = (who: string) => `Hi ${who}, thanks for joining. What made you look for this?`;
const NAMES = ["Dana", "Priya", "Marcus", "Lee", "Sam", "Noor"];
const LONG = `Write up what every shop said this month and what to change first.\n\n${Array.from({ length: 24 }, (_, i) => `${i + 1}. Look at what shop ${i + 1} asked for and whether the box fits it.`).join("\n")}`;

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  await product("acme");
  // An agent's key, not a person's: what it does is done without them, and it can't say yes.
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
  const { token } = await gtm.statements.addKey({ name: "Helper bot", is: "agent" });
  await gtm.close();
  bot = createClient({ url: `${BASE}/tract/v0`, token });
  you = await enrol("Someone");
  // `tract open` also adds the repo it's run from: not one of these.
  await request.delete("/api/products/tract");
});

const ready = (page: Page) => page.getByRole("region", { name: "What needs you" });
const front = (page: Page) => ready(page).locator("[data-front]");
const all = (page: Page) => ready(page).getByRole("button", { name: /Show all of them$/ });
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
// The one about these words, brought to the front from everything that waits on this product.
const bring = async (page: Page, words: string) => {
  await expect(front(page)).toBeVisible();
  if (!((await front(page).textContent()) ?? "").includes(words)) {
    await all(page).click();
    await page.getByRole("menuitem").filter({ hasText: words }).first().click();
  }
  await expect(front(page)).toContainText(words);
};
const waits = async () => (await things("", "waiting")).filter((t) => t.waits);
const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}home-${name}.png` });
const clean = async (page: Page) => {
  // One card takes the other's place first.
  await page.waitForTimeout(600);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 300)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test("with nothing set to happen, Agents leads to the sentence box", async ({ page }) => {
  await page.goto("/#/agents");
  await expect(part(page, "What runs without you")).toContainText("Nothing happens by itself yet.");
  await expect(part(page, "Under way")).toContainText("Nothing is being worked on.");
  await page.getByRole("link", { name: "Say what should happen" }).click();
  await expect(page.getByRole("textbox", { name: "What should happen" })).toBeVisible();
});

test("what other clients do is on its product when it needs a yes, and with the agents when it doesn't", async ({ page }) => {
  for (const id of ["corner", "kiln"]) await product(id);
  // What a new product asks on its own is answered first, so what's counted below is only what's made here.
  for (const t of await waits()) await yes({ id: "", was: "waiting", at: t.at, ...(t.waits as NonNullable<typeof t.waits>) });
  await turnOn("acme", "Welcome", flow("joined", "asks first", "write a first hello"));
  await turnOn("corner", "Welcome", flow("joined", "asks first", "write a first hello"));
  await turnOn("kiln", "Tidy up", flow("waitlist", "on its own", "note who joined"));
  for (const [i, who] of NAMES.entries()) await happens(i < 3 ? "acme" : "corner", "joined", `${who} signed up`, who);
  await work("acme", 3, (i) => hello(NAMES[i] ?? ""));
  await work("corner", 3, (i) => hello(NAMES[i + 3] ?? ""));
  await happens("kiln", "waitlist", "Ada joined the list", "Ada");
  await work("kiln", 1, () => "Noted.");
  await say("acme", { is: "did", says: "Answered a question on the landlord forum", day: localDay() });
  await say("kiln", { is: "want", act: "work", on: "kiln", input: { ask: "Find out why the quote page lost people" } });
  await say("acme", { is: "want", act: "work", on: "acme", input: { ask: LONG } });
  await happens("kiln", "cancelled", "Cancelled the Pro plan: too dear for one van", "Ray");
  await happens("kiln", "cancelled", "Cancelled: moved to a spreadsheet", "Jo");
  await happens("corner", "complaint", "The box arrived crushed", "Mo");
  await expect.poll(async () => (await waits()).length, { timeout: 20_000 }).toBe(8);

  // An old link to the list of what waits is every product now, each with what waits on it.
  await page.goto("/#/waiting");
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole("status").filter({ hasText: "8 things wait for you" })).toBeVisible();
  await page.getByRole("list", { name: "Your products" }).getByRole("link", { name: /Corner/ }).click();
  for (const who of NAMES.slice(3)) await bring(page, who);
  await page.goto("/#/in/acme");
  for (const who of NAMES.slice(0, 3)) await bring(page, who);
  await bring(page, "Dana");
  await front(page).getByRole("button", { name: "Read the answer" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("textbox")).toHaveValue(hello("Dana"));
  await expect(sheet).toContainText("Cofork sends nothing.");
  await expect(sheet.getByRole("link", { name: "See it there" })).toHaveAttribute("href", /example\.com\/thread/);
  await page.keyboard.press("Escape");
  // A long plan is on screen whole before it can be agreed to.
  await bring(page, "Write up what every shop said");
  await front(page).locator("[data-answer=yes]").click();
  await expect(page.getByRole("dialog").getByText("24. Look at what shop 24 asked for")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // At most one solid button is on screen.
  await expect(page.getByRole("main").locator("button.bg-primary")).toHaveCount(1);
  await clean(page);

  await page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: /^Agents/ }).click();
  await expect(part(page, "Done without you")).toContainText("Answered a question on the landlord forum");
  const happened = part(page, "Happened");
  await expect(happened).toContainText("And 1 more like it.");
  await expect(happened.getByRole("button", { name: "Draw what happens next" })).toHaveCount(1);
  await expect(happened.getByRole("button", { name: "Have an agent on it" })).toHaveCount(1);
  await expect(part(page, "What runs without you")).toContainText(/“Welcome” in .* is on until/);
  await shot(page, "agents");
  await clean(page);
});

test("by thumb on a phone: yes, copy and open, posted or not, and what came back", async ({ browser }) => {
  test.slow();
  const ctx = await browser.newContext({ baseURL: BASE, ...phone, permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>there</p>" }));
  const page = await ctx.newPage();
  await page.goto("/#/in/acme");
  await expect(ready(page)).toBeVisible();
  await clean(page);
  const sheet = page.getByRole("dialog");
  const went = sheet.getByRole("button", { name: "Yes, it’s sent" });
  for (const who of ["Dana", "Priya", "Marcus"]) {
    await bring(page, who);
    const read = front(page).getByRole("button", { name: "Read the answer" });
    expect((await read.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    await read.tap();
    await expect(sheet.getByRole("textbox")).toHaveValue(hello(who));
    // Priya's is put in the person's own words first, and those exact words are what's agreed to.
    const words = who === "Priya" ? `Hello ${who}! What were you looking for?` : hello(who);
    if (who === "Priya") await sheet.getByRole("textbox").fill(words);
    // Nothing covers the press: one tap is the yes, the copy and the page it goes to.
    const popup = ctx.waitForEvent("page");
    await sheet.getByRole("button", { name: /^Yes, copy it and open/ }).tap();
    await (await popup).close();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(words);
    await expect(went).toBeVisible();
    // Dana's is left for after the reload.
    if (who === "Dana") await sheet.getByRole("button", { name: "Close" }).tap();
    else await went.tap();
    await expect(sheet).toHaveCount(0);
  }
  // Written down once Cofork has moved each step on, which is a moment after the yes.
  await expect.poll(async () => (await things("acme", "sent")).length, { timeout: 20_000 }).toBe(2);
  await clean(page);
  await page.reload();
  await bring(page, "Dana");
  await front(page).getByRole("button", { name: "Send your answer" }).tap();
  await went.tap();
  await expect(ready(page)).not.toContainText("Dana");
  await expect.poll(async () => (await things("acme", "sent")).length, { timeout: 20_000 }).toBe(3);
  await page.goto("/#/in/corner");
  await bring(page, "Lee");
  await front(page).getByRole("button", { name: "Read the answer" }).tap();
  await sheet.getByRole("button", { name: "Don’t answer" }).tap();
  await expect(page.getByText("You said no. Nothing was sent.").first()).toBeVisible();

  // Who was written to is a tap from heard, on the product and for all of them.
  await page.goto("/#/in/acme");
  await page.getByRole("button", { name: /^Waiting to hear/ }).tap();
  await expect(sheet.getByRole("listitem")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.goto("/#/agents");
  const sent = part(page, "Waiting to hear");
  await expect(sent.getByRole("listitem")).toHaveCount(3);
  await shot(page, "agents-phone");
  await clean(page);
  const priya = sent.getByRole("listitem").filter({ hasText: "Priya" });
  await priya.getByRole("button", { name: "They paid" }).tap();
  await priya.getByRole("textbox").fill("22");
  await priya.getByRole("button", { name: "Save" }).tap();
  await expect(priya).toHaveCount(0);
  const marcus = sent.getByRole("listitem").filter({ hasText: "Marcus" });
  await marcus.getByRole("button", { name: "They replied" }).tap();
  await expect(marcus).toHaveCount(0);
  await ctx.close();
});

test("agent work is seen and stopped from Agents, and an old link to what was allowed lands there", async ({ page }) => {
  const plan = (await waits()).find((t) => t.name.includes("quote page") || t.waits?.plan.shows.includes("quote page"));
  if (!plan?.waits) throw new Error("the ask isn't waiting");
  await yes({ id: "", was: "waiting", at: plan.at, ...plan.waits });
  await page.goto("/#/in/kiln?at=env%2Fauthority");
  await expect(page).toHaveURL(/#\/agents$/);
  const row = part(page, "Under way").getByRole("listitem").filter({ hasText: "Find out why the quote page lost people" });
  await expect(row).toContainText("Kiln");
  await row.getByRole("button", { name: /^Stop/ }).click();
  await expect(row).toHaveCount(0);
  const after = (await things("kiln", "work")).find((w) => w.name.includes("quote page"));
  expect(["running", "open", "queued"]).not.toContain(after?.state?.id);
});

test("what happened is one press from an agent or a drawing", async ({ page }) => {
  await page.goto("/#/agents");
  const happened = part(page, "Happened");
  await happened.getByRole("button", { name: "Draw what happens next" }).click();
  const form = page.getByRole("form", { name: "Draw what happens next" });
  await expect(form.getByRole("textbox").first()).toHaveValue("When something like this happens (cancelled), draft what I'd say for me to check");
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await happened.getByRole("button", { name: "Have an agent on it" }).click();
  await page.getByRole("form", { name: "Have an agent on it" }).getByRole("button", { name: "Have an agent on it" }).click();
  await expect(happened.getByText("The box arrived crushed")).toHaveCount(0);
});
