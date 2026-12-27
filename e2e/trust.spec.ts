// The launch key (src/server/guard.ts): the app reads it from the page the server serves and sends it
// on every call, so a browser with no key of its own still works; a request without it is refused.
import { expect, test } from "@playwright/test";
import { PORT } from "../playwright.config.ts";

const BASE = `http://127.0.0.1:${PORT}`;

test("the app sends the key the server wrote into its page; a call without it is refused", async ({ browser }) => {
  // The test runner hands new contexts the config's options, the specs' key among them: clear it, so
  // only the page's own key can get the app through.
  const ctx = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: {} });
  try {
    const page = await ctx.newPage();
    const sent: (string | null)[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/state") sent.push(r.headers()["x-tract-key"] ?? null);
    });
    const state = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/state");
    await page.goto("/#/waiting/boards");
    expect((await state).status()).toBe(200);
    const key = await page.locator('meta[name="tract-key"]').getAttribute("content");
    expect(key).toBeTruthy();
    expect(sent[0]).toBe(key);
  } finally {
    await ctx.close();
  }
  // A script that calls the API without reading the page first.
  const r = await fetch(`${BASE}/api/state`);
  expect(r.status).toBe(403);
  expect(((await r.json()) as { code: string }).code).toBe("no_key");
});
