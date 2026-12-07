// The canvas of real things, end to end against the Strelva fixture and the real server: the product
// opens on its pages (pictures taken by the server's own Chromium), every sentence that states a fact
// listed under its page with its proof; selecting one opens the proof beside it; Claude's new words
// show as a tracked change; a rival shows what changed; asking sends the selection; the board is the Map.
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

const sentence = (page: Page, text: string) => page.getByRole("button", { name: new RegExp(`^${text}`) });

test("a product opens on its real things, with proof under every sentence that states a fact", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await expect(page.getByRole("radio", { name: "Things" })).toBeChecked();
  await expect(sentence(page, "Strelva gets the owner's yes")).toBeVisible();
  // Its proof is a doc, so only the person can vouch for it.
  await expect(sentence(page, "Strelva gets the owner's yes")).toContainText("DECISIONS.md");
  await expect(sentence(page, "Strelva gets the owner's yes")).toContainText("only your docs say it");
  await expect(page.getByText("No sentence on this page states one of your facts yet.")).toBeVisible();
  // Audiences in the words someone wrote for them, saying no buyer has been quoted.
  await expect(page.getByText("Your words, not a buyer's.").first()).toBeVisible();
  // The rival's page, and what changed since its last snapshot.
  await expect(page.getByText(/Changed since/)).toBeVisible();
  await expect(page.getByText("Plans from $199 a month, with a free trial for every agency.")).toBeVisible();
  // The server's own Chromium takes each page's picture.
  await expect(page.locator('img[src^="/api/shots/"]').first()).toBeVisible({ timeout: 20_000 });
  // What waits on you opens from the pill in the top bar, the same as on the Map.
  await page.getByRole("button", { name: /^To look at:/ }).click();
  await expect(page.getByRole("region", { name: "Inbox" }).getByRole("button", { name: /Write the bet/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await shot(page, "1-strelva-canvas");

  // The board of strategy cards is the Map, one click away, and back.
  await page.getByRole("radio", { name: "Map" }).click();
  await expect(page.getByRole("button", { name: /^Agency owners( |$)/ }).first()).toBeVisible();
  // What a product opened on before the canvas of real things.
  await page.waitForTimeout(400);
  await shot(page, "0-before-the-map");
  await page.getByRole("radio", { name: "Things" }).click();
  await expect(sentence(page, "Strelva gets the owner's yes")).toBeVisible();
});

test("selecting a sentence opens its proof; Claude's new words show as a tracked change; asking sends the selection", async ({ page }) => {
  // Claude suggests new words for the fact the second sentence states.
  const g = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  await g.truth.propose("strelva", "claim", { claim: "check", text: "A change counts as done only once Strelva has seen it live on the client's site" }, "Say where Strelva looks, in the words the home page uses.", "claude");
  await page.goto("/#/p/strelva");
  await sentence(page, "Only work Strelva saw live counts").click();
  const proof = page.getByRole("dialog", { name: "Proof" });
  await expect(proof).toBeVisible();
  await expect(proof).toContainText("DECISIONS.md");
  await expect(proof).toContainText("Said in 1 place");
  await expect(proof).toContainText("Claude suggests new words");
  await expect(proof.locator("ins").first()).toBeVisible();
  await expect(proof.getByRole("button", { name: /Keep edit/ })).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, "2-sentence-selected");

  // The selection is what Claude is asked about.
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/products/strelva/requests"));
  await page.getByPlaceholder("Ask about this sentence").fill("Is this how agencies say it?");
  await page.keyboard.press("Enter");
  expect((await sent).postDataJSON().selection).toEqual(["claim:check"]);

  // Undo takes Claude's words back; the fact keeps its own.
  await sentence(page, "Only work Strelva saw live counts").click();
  await page.getByRole("dialog", { name: "Proof" }).getByRole("button", { name: /^Undo/ }).click();
  await expect(page.getByRole("dialog", { name: "Proof" }).locator("ins")).toHaveCount(0);
  expect(readFileSync(FILE, "utf8")).toContain("says: A change counts as done only when Strelva sees it live");
  await g.close();
});

test("where you put a thing is kept", async ({ page, request }) => {
  await page.goto("/#/p/strelva");
  const caption = page.getByText(/^Rival · Agency site builders/);
  await expect(caption).toBeVisible();
  const box = await caption.boundingBox();
  if (!box) throw new Error("no rival card");
  await page.mouse.move(box.x + 20, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 120, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Object.keys((await (await request.get("/api/products/strelva/things")).json()).layout as object)).toContain("webflow-agencies");
});

test("the top bar and the Inbox take a mouse: nothing invisible sits over Things/Map or what waits", async ({ page }) => {
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/p/strelva");
    await page.reload();
    const map = page.getByRole("radio", { name: "Map" });
    const pill = page.getByRole("button", { name: /^To look at:/ });
    // What a real mouse would land on is the control itself, not a layer over it.
    for (const target of [pill, map]) {
      const hit = await target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      expect(hit, `${width}px`).toBe(true);
    }
    // The pill opens the Inbox, whose first item opens beside the canvas; a real click on Map switches the view.
    await pill.click();
    const first = page.getByRole("region", { name: "Inbox" }).getByRole("button").first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page.getByRole("dialog", { name: "Waiting on you" }), `${width}px`).toBeVisible();
    await map.click();
    await expect(map).toBeChecked();
    await page.getByRole("radio", { name: "Things" }).click();
    await expect(page.getByRole("radio", { name: "Things" })).toBeChecked();
  }
});
