// What Tract reads from the real world, on the one board, end to end against the Strelva fixture and
// the real server: a page's card says its facts at a glance (pictures taken by the server's own
// Chromium); its panel lists every sentence that states a fact with its proof; Claude's new words show
// as a tracked change; a rival's panel shows what changed; every card has Claude's four capabilities.
// The pages are served from this test, so nothing depends on the network.
// TRACT_SHOTS=1 also saves the screens under docs/explorations/ux/shots/real-things-built/.
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const SHOTS = fileURLToPath(new URL("../docs/explorations/ux/shots/real-things-built/", import.meta.url));
const shot = async (page: Page, name: string) => {
  if (process.env.TRACT_SHOTS) await page.screenshot({ path: `${SHOTS}${name}.png`, animations: "disabled" });
};

let rival = "<h1>Agency builder</h1><p>Plans from $259 a month for every agency.</p>";
const pages: Record<string, () => string> = {
  "/": () => "<h1>Twenty small client changes a month.</h1><p>Your agent makes them.</p><p>Strelva gets the owner's yes on the exact version, puts it live, checks it and puts it on the care report.</p><p>Only work Strelva saw live counts.</p>",
  "/website-check": () => "<h1>Check a website for free.</h1><p>Enter an address and get a report in a minute.</p>",
  "/rival": () => rival,
};
let server: Server;
let base = "";
let original = "";

test.beforeAll(async ({ request }) => {
  server = createServer((req, res) => {
    const body = pages[new URL(req.url ?? "/", "http://x").pathname];
    res.writeHead(body ? 200 : 404, { "content-type": "text/html" });
    res.end(`<!doctype html><html><head><title>Strelva</title><style>body{font:16px system-ui;margin:48px}</style></head><body><main>${body?.() ?? "Not here"}</main></body></html>`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
test.beforeEach(async ({ request }) => {
  // The product's pages are this test's, and the rival has an address.
  writeFileSync(FILE, original.replaceAll("https://strelva.com", base));
  // The rival gets an address the way a person gives it one on the Map: an edit to its card.
  const ws = (await (await request.get("/api/products/strelva/workspace")).json()) as { architecture: { nodes: { id: string; url?: string }[] } };
  const architecture = { ...ws.architecture, nodes: ws.architecture.nodes.map((n) => (n.id === "webflow-agencies" ? { ...n, url: `${base}/rival` } : n)) };
  expect((await request.put("/api/products/strelva/architecture", { data: { architecture, base: ws.architecture } })).ok()).toBe(true);
  rival = "<h1>Agency builder</h1><p>Plans from $259 a month for every agency.</p>";
  for (const u of [`${base}/`, `${base}/website-check`, `${base}/rival`]) expect((await request.post("/api/previews", { data: { url: u } })).ok()).toBe(true);
  rival = "<h1>Agency builder</h1><p>Plans from $199 a month, with a free trial for every agency.</p>";
  expect((await request.post("/api/previews", { data: { url: `${base}/rival` } })).ok()).toBe(true);
});
test.afterAll(async () => {
  writeFileSync(FILE, original);
  await new Promise((r) => server.close(r));
});

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${esc(label)}( |$)`) });
// A click docks the card above the box; Details opens its inspector.
const openCard = async (page: Page, label: string) => {
  await cardNamed(page, label).first().click();
  await page.getByRole("region", { name: `Picked: ${label}` }).getByRole("button", { name: "Details" }).click();
};
// What Tract read from a card's real page, in its panel.
const live = (page: Page) => page.getByRole("region", { name: "What Tract read from it" });
// The board has its pictures and has stopped fitting itself: cards sit still under the mouse.
const settled = async (page: Page) => {
  await expect(page.locator('img[src^="/api/shots/"]').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(400);
};

test("one board: a page's card says its facts at a glance, and its panel shows the page with the proof under every sentence", async ({ page }) => {
  await page.goto("/#/p/strelva");
  // No second view to pick: the board is the product's one canvas, in five sections.
  await expect(page.getByRole("radio", { name: "Things" })).toHaveCount(0);
  await settled(page);
  // The card leads with what Tract read from its page, not a sentence.
  await expect(cardNamed(page, "strelva.com").first()).toContainText(/\d+ facts? · \d+ (not proven yet|proven)/);
  await shot(page, "1-strelva-board");

  await openCard(page, "strelva.com");
  const said = live(page).getByRole("button", { name: /^Strelva gets the owner's yes/ });
  await expect(said).toContainText("DECISIONS.md");
  await expect(said).toContainText("only your docs say it");
});

test("a rival's panel shows what changed on its page", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await settled(page);
  await openCard(page, "Agency site builders");
  await expect(live(page)).toContainText(/Changed since/);
  await expect(live(page)).toContainText("Plans from $199 a month, with a free trial for every agency.");
});

test("the board at rest draws no links; a selected card draws its own", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await settled(page);
  // Each drawn link has one wide transparent path to click it by.
  const links = page.locator("svg path.stroke-transparent");
  await page.mouse.move(2, 400);
  await expect(links).toHaveCount(0);
  await cardNamed(page, "Agency owners").first().click();
  await page.mouse.move(2, 400);
  await expect.poll(() => links.count()).toBeGreaterThan(0);
});

test("every card has Claude's four capabilities in its own verbs, and each asks about that card", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await settled(page);
  await cardNamed(page, "Agency owners").first().click();
  // Picked, the card docks above the box with them.
  const caps = page.getByRole("region", { name: "Picked: Agency owners" });
  // Observe, Explore, Execute and Measure, said as what they'd do for these people.
  for (const c of ["What they're saying", "Who else feels it", "Find 5 to talk to", "Count them"]) await expect(caps.getByRole("button", { name: c })).toBeVisible();
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/products/strelva/requests"));
  await caps.getByRole("button", { name: "What they're saying" }).click();
  const body = (await sent).postDataJSON() as { selection: string[]; asked: string };
  expect(body.asked).toBe("What they're saying");
  expect(body.selection).toEqual(["agency-owners"]);
});

test("picking a sentence in the panel shows its proof; Claude's new words show as a tracked change you can undo", async ({ page }) => {
  const g = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  await g.truth.propose("strelva", "claim", { claim: "check", text: "A change counts as done only once Strelva has seen it live on the client's site" }, "Say where Strelva looks, in the words the home page uses.", "claude");
  await page.goto("/#/p/strelva");
  await settled(page);
  await openCard(page, "strelva.com");
  await live(page).getByRole("button", { name: /^Only work Strelva saw live counts/ }).click();
  await expect(live(page)).toContainText("DECISIONS.md");
  await expect(live(page)).toContainText("Claude suggests new words");
  await expect(live(page).locator("ins").first()).toBeVisible();
  await expect(live(page).getByRole("button", { name: "Keep edit" })).toBeVisible();
  await shot(page, "2-sentence-proof");
  await live(page).getByRole("button", { name: "Undo" }).click();
  await expect(live(page).locator("ins")).toHaveCount(0);
  expect(readFileSync(FILE, "utf8")).toContain("says: A change counts as done only when Strelva sees it live");
  await g.close();
});

test("the top bar and the rail take a mouse: nothing invisible sits over what waits", async ({ page }) => {
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/p/strelva");
    await page.reload();
    const pill = page.getByRole("button", { name: /^Waiting on you and checks:/ });
    // What a real mouse would land on is the control itself, not a layer over it.
    const hit = await pill.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    expect(hit, `${width}px`).toBe(true);
    // What waits leads the rail; its first item opens there.
    const first = page.getByRole("region", { name: "Waiting on you" }).getByRole("button").first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page.getByRole("complementary", { name: "Waiting on you" }), `${width}px`).toBeVisible();
  }
});
