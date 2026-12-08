// The local API's door (src/server/guard.ts, docs/canvas.md "Trust"), in the real app. The other specs send
// the launch key from playwright.config.ts; this one opens a browser with no extra headers, so the app has
// to send the key it was served, and a post is approved from the browser with it. Then other callers are
// refused: no key, another site's Origin, a body that isn't JSON.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, request as api, test } from "@playwright/test";
import { KEY, PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const BASE = `http://127.0.0.1:${PORT}`;
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });

// No key from the config in this file: the page has to send the one it was served.
test.use({ extraHTTPHeaders: {} });

let original = "";
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO }, headers: { "x-tract-key": KEY } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
test.afterAll(() => writeFileSync(FILE, original));

test("the app sends the key it was served: a browser with no extra headers loads, and approves a post", async ({ page, context }) => {
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.assets.save("strelva", "door-note", { kind: "post", card: "home", title: "Door note", body: "Client sites, checked before they break: https://strelva.com/check" });
    await context.route(/^https:\/\/(x\.com|bsky\.app)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>compose</title>" }));
    // This browser carries no key of its own.
    expect((await context.request.get("/api/state")).status()).toBe(403);
    const refused: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/") && r.status() === 403) refused.push(r.url());
    });
    await page.addInitScript(() => localStorage.setItem("tract:laid-out:strelva", "1"));
    await page.goto("/#/p/strelva");
    await expect(page.locator('meta[name="tract-key"]')).toHaveAttribute("content", /.{16,}/);
    await page.getByRole("button", { name: /^Door note/ }).first().click();
    const copy = page.locator('aside[role="dialog"]');
    const open = copy.getByRole("button", { name: /^(Yes, )?[Aa]pprove and open X$/ });
    await expect(open).toBeEnabled({ timeout: 5000 });
    const popup = context.waitForEvent("page");
    await open.click();
    const yes = copy.getByRole("button", { name: "Yes, approve and open X" });
    await Promise.race([popup, yes.waitFor({ timeout: 3000 }).then(() => yes.click(), () => undefined)]);
    await (await popup).close();
    await expect.poll(async () => Boolean((await gtm.assets.list("strelva")).find((a) => a.id === "door-note")?.approved), { timeout: 5000 }).toBe(true);
    // The approval is recorded as said in the app, so tract check finds nothing forged.
    expect((await gtm.truth.yeses.list("strelva", "approve")).filter((y) => y.subject === "door-note").map((y) => y.by)).toEqual(["app"]);
    expect(await gtm.truth.unexplained(REPO)).toEqual([]);
    expect(refused).toEqual([]);
  } finally {
    await gtm.assets.remove("strelva", "door-note").catch(() => undefined);
    await gtm.close();
  }
});

test("anyone else is refused: no key, another site, a body that isn't JSON", async () => {
  const bare = await api.newContext({ baseURL: BASE });
  try {
    expect((await bare.get("/api/state")).status()).toBe(403);
    expect(((await (await bare.get("/api/state")).json()) as { code: string }).code).toBe("no_key");
    const key = /name="tract-key" content="([^"]+)"/.exec(await (await bare.get("/")).text())?.[1] ?? "";
    expect(key.length).toBeGreaterThan(15);
    const write = (headers: Record<string, string>, data: string) => bare.post("/api/products/strelva/rules", { headers: { "x-tract-key": key, ...headers }, data });
    const body = JSON.stringify({ kind: "avoid", value: "csrf-probe" });
    expect((await write({ "content-type": "application/json", origin: "https://evil.example", "sec-fetch-site": "cross-site" }, body)).status()).toBe(403);
    expect((await write({ "content-type": "text/plain" }, body)).status()).toBe(415);
    expect(readFileSync(FILE, "utf8")).not.toContain("csrf-probe");
  } finally {
    await bare.dispose();
  }
});
