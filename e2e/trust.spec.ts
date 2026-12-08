// The launch key (src/server/guard.ts): the app reads it from the page the server serves and sends it
// on every call, so a browser with no key of its own still works; a request without it is refused.
import { expect, test } from "@playwright/test";
import { PORT } from "../playwright.config.ts";

const BASE = `http://127.0.0.1:${PORT}`;

test("the app sends the key the server wrote into its page; a call without it is refused", async ({ browser, playwright }) => {
  // A context with none of the specs' own headers: only the page's key can get the app through.
  const ctx = await browser.newContext({ baseURL: BASE });
  try {
    const page = await ctx.newPage();
    const state = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/state");
    await page.goto("/#/");
    expect((await state).status()).toBe(200);
    expect(await page.locator('meta[name="tract-key"]').getAttribute("content")).toBeTruthy();
  } finally {
    await ctx.close();
  }
  const bare = await playwright.request.newContext({ baseURL: BASE });
  try {
    const r = await bare.get("/api/state");
    expect(r.status()).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe("no_key");
  } finally {
    await bare.dispose();
  }
});
