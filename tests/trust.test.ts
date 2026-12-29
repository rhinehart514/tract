// The trust boundary: who may talk to the local API (src/server/guard.ts), and what a run that reads
// the product's repo may read (readPolicy in src/canvas/runner.ts).

import { cpSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { readPolicy } from "../src/canvas/runner.ts";
import { withKey } from "../src/server/guard.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const KEY = "k".repeat(32);
const PORT = 4861;
const BASE = `http://127.0.0.1:${PORT}`;

describe("the local API's door", () => {
  let gtm: Gtm;
  beforeEach(async () => {
    gtm = await createGtm(await memoryStore());
    const dir = mkdtempSync(join(tmpdir(), "tract-trust-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    await gtm.truth.register(dir);
  });
  afterEach(async () => {
    await gtm.close();
  });

  const app = () => createApp(gtm, null, null, { key: KEY, port: PORT });
  const ok = { "x-tract-key": KEY, "content-type": "application/json" };
  const avoided = async (value: string) => (await gtm.truth.offer("strelva")).rules.some((r) => r.value === value);

  it("answers the app: its own Host, its own Origin, its key, a JSON body", async () => {
    expect((await app().request(`${BASE}/api/state`, { headers: { "x-tract-key": KEY } })).status).toBe(200);
    const r = await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { ...ok, origin: BASE, "sec-fetch-site": "same-origin" }, body: JSON.stringify({ kind: "avoid", value: "mine" }) });
    expect(r.status).toBe(200);
    expect(await avoided("mine")).toBe(true);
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
    expect((await app().request(`${BASE}/api/events`, { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect(await avoided("csrf")).toBe(false);
  });

  it("refuses a body that isn't JSON (a plain form can't post) and JSON that doesn't parse", async () => {
    expect((await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { "x-tract-key": KEY, "content-type": "text/plain" }, body: JSON.stringify({ kind: "avoid", value: "csrf" }) })).status).toBe(415);
    expect((await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { "x-tract-key": KEY, "content-type": "application/x-www-form-urlencoded" }, body: "kind=avoid&value=csrf" })).status).toBe(415);
    expect((await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: ok, body: "{nope" })).status).toBe(400);
    expect(await avoided("csrf")).toBe(false);
  });

  it("refuses any API call without this launch's key (a script's curl), and says to reload", async () => {
    const r = await app().request(`${BASE}/api/state`);
    expect(r.status).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe("no_key");
    expect((await app().request(`${BASE}/api/state`, { headers: { "x-tract-key": "x".repeat(32) } })).status).toBe(403);
    const curl = await app().request(`${BASE}/api/products/strelva/rules`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "avoid", value: "curl" }) });
    expect(curl.status).toBe(403);
    expect(await avoided("curl")).toBe(false);
    // The live stream can't carry a header, and is a same-origin read.
    const stream = await app().request(`${BASE}/api/events`, { headers: { "sec-fetch-site": "same-origin" } });
    expect(stream.status).toBe(200);
    await stream.body?.cancel();
  });

  it("writes the key into the page the server serves, and only there", () => {
    expect(withKey("<html><head><title>Cofork</title></head></html>", KEY)).toContain(`<meta name="tract-key" content="${KEY}" />`);
    expect(withKey("<html><head></head></html>", null)).not.toContain("tract-key");
  });
});

describe("what a board or start run may read", () => {
  const home = mkdtempSync(join(tmpdir(), "tract-home-"));
  const repo = join(home, "code", "app");
  mkdirSync(repo, { recursive: true });
  const policy = readPolicy(repo, home);

  it("reads the product's repo, its code and docs", () => {
    expect(policy("Read", { file_path: join(repo, "src/index.ts") })).toBeNull();
    expect(policy("Read", { file_path: "README.md" })).toBeNull();
    expect(policy("Grep", { pattern: "price", path: repo })).toBeNull();
    expect(policy("Glob", { pattern: "**/*.md" })).toBeNull();
  });

  it("never reads outside the repo, the home folder, ~/.ssh or a secret inside the repo", () => {
    expect(policy("Read", { file_path: join(home, ".ssh", "id_ed25519") })).toMatch(/outside the product's repo/);
    expect(policy("Read", { file_path: "../../.zshrc" })).toMatch(/outside/);
    expect(policy("Grep", { pattern: "x", path: home })).toMatch(/outside/);
    expect(policy("Read", { file_path: join(repo, ".env") })).toMatch(/secret/);
    expect(policy("Read", { file_path: join(repo, ".env.local") })).toMatch(/secret/);
    expect(policy("Read", { file_path: join(repo, "certs", "server.pem") })).toMatch(/secret/);
    expect(policy("Read", { file_path: join(repo, ".aws", "credentials") })).toMatch(/secret/);
    expect(policy("Glob", { pattern: "**/.env*" })).toMatch(/secrets/);
    expect(policy("Grep", { pattern: "KEY", glob: "*.pem" })).toMatch(/secrets/);
    // A repo that is the home folder reads nothing.
    expect(readPolicy(home, home)("Read", { file_path: join(home, "notes.md") })).toMatch(/home folder/);
  });
});
