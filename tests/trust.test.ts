// The trust boundary (docs/canvas.md "Trust"): who may talk to the local API, and what's recorded
// when a person says yes.

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createApp } from "../src/server/http.ts";
import { buildServer } from "../src/mcp/server.ts";
import { readPolicy } from "../src/canvas/runner.ts";
import { ORIGIN_WORDS, originOf, PULLED_BY } from "../src/core/outcomes.ts";
import { memoryStore } from "../src/shared/store.ts";
import { stopHost } from "../src/shared/storehost.ts";
import { confirmAtKeyboard, NO_KEYBOARD } from "../src/shared/keyboard.ts";
import { FORMAT, readDoc, updateDoc } from "../src/truth/files.ts";

const BIN = fileURLToPath(new URL("../bin/tract.mjs", import.meta.url));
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

const file = () => join(dir, "strelva.tract");
const forge = (from: string, to: string) => writeFileSync(file(), readFileSync(file(), "utf8").replace(from, to));

describe("each yes, with where it was said", () => {

  it("takes what the file already says yes to as before, the first time it sees a product", async () => {
    const before = await gtm.truth.yeses.list("strelva");
    expect(before.filter((y) => y.kind === "lock").map((y) => [y.subject, y.by])).toEqual(expect.arrayContaining([["approval", "before"], ["keys", "before"]]));
    expect(await gtm.truth.unexplained(dir)).toEqual([]);
  });

  it("records an approval, a confirmed fact and a kept change as the app's or the terminal's", async () => {
    await gtm.assets.save("strelva", "hero", { kind: "hero", title: "Ship with a yes", body: "Every change waits for the owner's yes." });
    const hash = (await gtm.assets.list("strelva")).find((a) => a.id === "hero")?.hash ?? "";
    await gtm.assets.approve("strelva", "hero", hash);
    forge("print: 5b09d2d82fb367e1", "print: deadbeefdeadbeef");
    await gtm.confirmClaim("strelva", "approval", "terminal");
    const ys = await gtm.truth.yeses.list("strelva");
    expect(ys.find((y) => y.kind === "approve" && y.subject === "hero")?.by).toBe("app");
    expect(ys.filter((y) => y.kind === "lock" && y.subject === "approval").at(-1)?.by).toBe("terminal");
    expect(await gtm.truth.unexplained(dir)).toEqual([]);
  });

  it("names an approval or a fact lock written into the file by hand, until a person adopts it", async () => {
    forge("print: 3449679cc2f8806e", "print: a1a1a1a1a1a1a1a1");
    const raw = readFileSync(file(), "utf8");
    writeFileSync(file(), `${raw}assets:\n  forged:\n    kind: post\n    title: Forged\n    body: An agent wrote this and marked it approved.\n    approved:\n      hash: abcdefabcdefabcd\n      on: 2026-12-08T00:00:00.000Z\n`);
    const open = (await gtm.truth.unexplained(dir)) ?? [];
    expect(open.map((u) => [u.yes.kind, u.yes.subject])).toEqual([["approve", "forged"], ["lock", "keys"]]);
    expect(open[0]?.says).toContain("nobody said yes to it in Tract on this computer");
    expect(open[0]?.says).toContain("tract check --adopt");
    await gtm.truth.adopt(dir, "terminal");
    expect(await gtm.truth.unexplained(dir)).toEqual([]);
  });

  it("knows nothing to hold a file to in a store that never saw the product (CI)", async () => {
    const other = await createGtm(await memoryStore());
    try {
      expect(await other.truth.unexplained(dir)).toBeNull();
    } finally {
      await other.close();
    }
  });
});

describe("a yes at the keyboard", () => {
  const io = (tty: boolean, typed: string) => {
    const input = Object.assign(new PassThrough(), { isTTY: tty });
    const output = Object.assign(new PassThrough(), { isTTY: tty });
    setTimeout(() => input.write(`${typed}\n`), 10);
    return { input, output };
  };

  it("refuses with no terminal, in one sentence", async () => {
    await expect(confirmAtKeyboard(["Confirm this"], "yes", io(false, "yes"))).rejects.toThrow(NO_KEYBOARD);
  });

  it("goes ahead only when the person types the word", async () => {
    expect(await confirmAtKeyboard(["Confirm this"], "confirm", io(true, "confirm"))).toBe(true);
    expect(await confirmAtKeyboard(["Confirm this"], "confirm", io(true, "y"))).toBe(false);
  });

  it("from the CLI: confirming facts, adding a result and raising the budget refuse without a terminal", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "tract-kb-"));
    const env = { ...process.env, TRACT_STORE: join(tmp, "tract.pg"), TRACT_DB: join(tmp, "tract.db"), TRACT_YOU: join(tmp, "you.tract"), TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_STORE_IDLE_MS: "2000" };
    const run = (...args: string[]) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    try {
      forge("print: 5b09d2d82fb367e1", "print: deadbeefdeadbeef");
      for (const args of [["facts", "confirm", "--all"], ["facts", "confirm", "approval"], ["outcomes", "add", "launch", "signup"], ["budget", "50"]]) {
        const r = run(...args);
        expect(r.status, args.join(" ")).toBe(1);
        expect(r.stderr).toContain("This needs a person at the keyboard");
      }
      const capped = run("budget", "20000");
      expect(capped.status).toBe(1);
      expect(capped.stderr).toContain("at most $10,000");
      // Lowering it is fine without a keyboard.
      expect(run("budget", "1").status).toBe(0);
    } finally {
      await stopHost(join(tmp, "tract.pg"));
    }
  }, 60_000);
});

describe("one writer at a time on the .tract file", () => {
  it("waits for another process's lock, and takes over a lock whose writer is gone", async () => {
    const file = join(dir, "strelva.tract");
    // A lock held by a process that isn't running is stale: the write goes ahead.
    writeFileSync(`${file}.lock`, `999999 ${Date.now()}`);
    updateDoc(file, (d) => {
      d.name = "Strelva (renamed)";
    });
    expect(readDoc(file).name).toBe("Strelva (renamed)");
    expect(existsSync(`${file}.lock`)).toBe(false);
    // Another live process holds it for a moment: this write waits for it, then goes ahead.
    const lock = `${file}.lock`;
    const other = spawn(process.execPath, ["-e", `const fs=require("fs");fs.writeFileSync(${JSON.stringify(lock)}, process.pid+" "+Date.now());setTimeout(()=>fs.rmSync(${JSON.stringify(lock)}),400)`]);
    while (!existsSync(lock)) await new Promise((r) => setTimeout(r, 5));
    const started = Date.now();
    updateDoc(file, (d) => {
      d.name = "Strelva";
    });
    expect(Date.now() - started).toBeGreaterThanOrEqual(200);
    expect(readDoc(file).name).toBe("Strelva");
    await new Promise((r) => other.on("exit", r));
  });

  it("writes the file's format, and a newer format refuses in one sentence", () => {
    const file = join(dir, "strelva.tract");
    updateDoc(file, () => undefined);
    expect(readFileSync(file, "utf8")).toContain(`format: ${FORMAT}`);
    writeFileSync(file, readFileSync(file, "utf8").replace(`format: ${FORMAT}`, `format: ${FORMAT + 1}`));
    expect(() => readDoc(file)).toThrow(/This file was written by a newer Tract.*Update with/);
  });
});

describe("undoing one agent change", () => {
  const board = () => gtm.truth.architecture("strelva");
  const on = async () => (await board()).nodes[0]?.id ?? "";
  const add = async (id: string, why: string, run?: string) => {
    const b = await board();
    return gtm.truth.applyByAgent("strelva", { ...b, nodes: [...b.nodes, { id, kind: "note", label: id, on: await on() }] }, "claude", why, run ? { run } : {});
  };

  it("takes back only that change; later changes and their history stay", async () => {
    const first = await add("pod-a", "Add a");
    await add("pod-b", "Add b");
    await gtm.truth.keep("strelva", (await gtm.truth.history("strelva"))[0]?.at ?? "");
    await gtm.truth.undo("strelva", first.at);
    const ids = (await board()).nodes.map((n) => n.id);
    expect(ids).not.toContain("pod-a");
    expect(ids).toContain("pod-b");
    const left = await gtm.truth.history("strelva");
    expect(left.map((h) => h.why)).toContain("Add b");
    expect(left.find((h) => h.why === "Add b")?.settled).toBe(true);
    expect(left.map((h) => h.why)).not.toContain("Add a");
  });

  it("refuses, naming the card, when a later change touched the same card", async () => {
    const first = await add("pod-c", "Add c");
    const b = await board();
    await gtm.truth.applyByAgent("strelva", { ...b, nodes: b.nodes.map((n) => (n.id === "pod-c" ? { ...n, label: "Pod c, sharper" } : n)) }, "claude", "Sharpen c");
    await expect(gtm.truth.undo("strelva", first.at)).rejects.toThrow(/Claude changed “Pod c, sharper” again after this \(“Sharpen c”\)\. Undo that change first\./);
    expect((await board()).nodes.some((n) => n.id === "pod-c")).toBe(true);
    // Newest first works.
    await gtm.truth.undo("strelva", (await gtm.truth.history("strelva"))[0]?.at ?? "");
    await gtm.truth.undo("strelva", first.at);
    expect((await board()).nodes.some((n) => n.id === "pod-c")).toBe(false);
  });

  it("puts a frame it added or changed back as it was", async () => {
    const r = await gtm.truth.applyOps("strelva", { base: await gtm.truth.rev("strelva"), by: "claude", why: "Frame it", ops: [{ op: "frame", frame: { id: "market", label: "Market", at: [0, 0], size: [800, 600] } }] });
    expect(r.ok && r.change.frames).toEqual(["market"]);
    await gtm.truth.undo("strelva", r.ok ? r.change.at : "");
    expect((await board()).frames?.some((f) => f.id === "market") ?? false).toBe(false);
  });

  it("undoes a run as one, refusing all of it when another run touched its cards since", async () => {
    await add("pod-d", "Add d", "run-d");
    const b = await board();
    await gtm.truth.applyByAgent("strelva", { ...b, nodes: b.nodes.map((n) => (n.id === "pod-d" ? { ...n, label: "Pod d, by another run" } : n)) }, "claude", "Change d", { run: "run-e" });
    await expect(gtm.undoRun("strelva", "run-d")).rejects.toThrow(/Pod d, by another run/);
    await gtm.undoRun("strelva", "run-e");
    await gtm.undoRun("strelva", "run-d");
    expect((await board()).nodes.some((n) => n.id === "pod-d")).toBe(false);
  });
});

describe("results a person can say aren't real", () => {
  const today = new Date().toISOString().slice(0, 10);
  const signup = (by: string, ref: string) => gtm.recordOutcome({ product: "strelva", ref, kind: "signup", value: 1, currency: null, observedAt: today, source: "PostHog", sourceRef: `${by}:${ref}:${Math.random()}`, key: null, event: null, createdBy: by });

  it("says where each came from, and the bet's count says how many an agent recorded", async () => {
    await gtm.assets.save("strelva", "launch", { kind: "post", title: "Launch", body: "We launched." });
    await gtm.truth.setBet("strelva", { stage: "testing", says: "Agencies sign up", test: { by: "2027-06-01", pass: "30 sign-ups" }, primary: "Sign-ups", count: null, log: [{ on: today, stage: "testing", why: "" }] });
    await signup(PULLED_BY, "launch");
    await signup("Claude Code", "launch");
    await signup("you", "launch");
    const r = await gtm.results("strelva");
    expect(r.outcomes.map((o) => ORIGIN_WORDS[originOf(o)])).toEqual(["pulled from a tool", "recorded by an agent", "added by a person"]);
    const ws = await gtm.workspace("strelva");
    expect(ws.betCount?.n).toBe(3);
    expect(ws.betCount?.agents).toBe(1);
  });

  it("Not real takes one out of every count, over HTTP only, and Real puts it back", async () => {
    await gtm.assets.save("strelva", "launch", { kind: "post", title: "Launch", body: "We launched." });
    const forged = (await signup("Some Agent", "launch")).outcome;
    await signup(PULLED_BY, "launch");
    expect((await gtm.results("strelva")).byAsset.launch?.outcomes).toBe(2);
    const app = createApp(gtm, null, null, { key: KEY, port: PORT });
    const post = (path: string) => app.request(`${BASE}${path}`, { method: "POST", headers: { "x-tract-key": KEY } });
    expect((await post(`/api/products/strelva/results/${forged.id}/not-real`)).status).toBe(200);
    expect((await gtm.results("strelva")).byAsset.launch?.outcomes).toBe(1);
    expect((await gtm.workspace("strelva")).recentResults.some((o) => o.id === forged.id)).toBe(false);
    expect((await gtm.outcomes.list("strelva", { removed: true })).find((o) => o.id === forged.id)?.removedAt).toBeTruthy();
    expect((await gtm.truth.yeses.list("strelva", "outcome")).map((y) => [y.subject, y.print, y.by])).toEqual([[String(forged.id), "not_real", "app"]]);
    expect((await post(`/api/products/strelva/results/${forged.id}/real`)).status).toBe(200);
    expect((await gtm.results("strelva")).byAsset.launch?.outcomes).toBe(2);
  });

  it("an agent can't record a result as a person's or as Tract's own pull", async () => {
    const server = buildServer(gtm) as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>) => Promise<{ structuredContent?: { outcome: { createdBy: string } } }> }> };
    const record = (agent: string, ref: string) => server._registeredTools.record_outcome?.handler({ product: "strelva", ref, kind: "signup", value: 1, observed_at: today, source: "PostHog", source_ref: `x:${ref}`, agent });
    expect((await record("you", "a"))?.structuredContent?.outcome.createdBy).toBe("an agent");
    expect((await record(PULLED_BY, "b"))?.structuredContent?.outcome.createdBy).toBe("an agent");
    process.env.TRACT_MCP_RUN = "results";
    try {
      expect((await record("claude", "c"))?.structuredContent?.outcome.createdBy).toBe(PULLED_BY);
    } finally {
      delete process.env.TRACT_MCP_RUN;
    }
    // And no MCP tool removes one.
    expect(Object.keys(server._registeredTools).filter((n) => /remove|not_real|delete/.test(n) && /outcome|result/.test(n))).toEqual([]);
  });
});

describe("what a board run may read", () => {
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
