// The trust boundary (docs/canvas.md "Trust"): who may talk to the local API, and what's recorded
// when a person says yes.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const KEY = "k".repeat(32);
const PORT = 4861;
const BASE = `http://127.0.0.1:${PORT}`;

let gtm: Gtm;
let dir: string;
beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  dir = mkdtempSync(join(tmpdir(), "tract-trust-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("the local API's door", () => {
  const app = () => createApp(gtm, null, null, { key: KEY, port: PORT });
  const ok = { "x-tract-key": KEY, "content-type": "application/json" };

  it("answers the app: its own Host, its own Origin, its key, a JSON body", async () => {
    expect((await app().request(`${BASE}/api/state`, { headers: { "x-tract-key": KEY } })).status).toBe(200);
    const r = await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { ...ok, origin: BASE, "sec-fetch-site": "same-origin" }, body: JSON.stringify({ kind: "avoid", value: "mine" }) });
    expect(r.status).toBe(200);
    // A write with no body at all still reaches the route (its schema then answers).
    expect((await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { "x-tract-key": KEY } })).status).toBe(400);
  });

  it("refuses a request made to another Host (DNS rebinding), even a read", async () => {
    const r = await app().request(`http://attacker.example:${PORT}/api/state`, { headers: { "x-tract-key": KEY } });
    expect(r.status).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe("bad_host");
    expect((await app().request(`http://127.0.0.1:9999/api/state`, { headers: { "x-tract-key": KEY } })).status).toBe(403);
    expect((await app().request(`http://localhost:${PORT}/api/state`, { headers: { "x-tract-key": KEY } })).status).toBe(200);
  });

  it("refuses a write from another website, by Origin or by Sec-Fetch-Site", async () => {
    const post = (headers: Record<string, string>) => app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { ...ok, ...headers }, body: JSON.stringify({ kind: "avoid", value: "csrf" }) });
    expect((await post({ origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ origin: "http://localhost:3000" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await app().request(`${BASE}/api/state`, { headers: { "x-tract-key": KEY, "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await app().request(`${BASE}/api/shots/1`, { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await gtm.truth.offer("strelva")).rules.some((r) => r.value === "csrf")).toBe(false);
  });

  it("refuses a body that isn't JSON (a plain form can't post) and JSON that doesn't parse", async () => {
    const r = await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { "x-tract-key": KEY, "content-type": "text/plain" }, body: JSON.stringify({ kind: "avoid", value: "csrf" }) });
    expect(r.status).toBe(415);
    expect((await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { "x-tract-key": KEY, "content-type": "application/x-www-form-urlencoded" }, body: "kind=avoid&value=csrf" })).status).toBe(415);
    expect((await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: ok, body: "{nope" })).status).toBe(400);
  });

  it("refuses any API call without this launch's key, and says to reload", async () => {
    const r = await app().request(`${BASE}/api/state`);
    expect(r.status).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe("no_key");
    expect((await app().request(`${BASE}/api/state`, { headers: { "x-tract-key": "x".repeat(32) } })).status).toBe(403);
    // The live stream and pictures can't carry a header, and are same-origin reads.
    expect((await app().request(`${BASE}/api/shots/1`, { headers: { "sec-fetch-site": "same-origin" } })).status).toBe(404);
  });

  it("keeps the view's origin only when the browser's Origin is this server", async () => {
    const view = { page: "", mode: "run", layout: "map", viewport: null, screen: null, selection: [], card: null };
    const put = (headers: Record<string, string>) => app().request(`${BASE}/api/products/strelva/view`, { method: "PUT", headers: { ...ok, ...headers }, body: JSON.stringify(view) });
    expect((await put({})).status).toBe(200);
    expect((await gtm.views.latest("strelva"))?.origin).toBe("");
    expect((await put({ origin: BASE })).status).toBe(200);
    expect((await gtm.views.latest("strelva"))?.origin).toBe(BASE);
  });
});
