// Every Cofork process at once on one PGlite folder: the app's server, `cofork mcp` (as an agent
// spawns it), the CLI, a second agent, all writing while the app's live feed listens. One host owns
// the folder; nothing is lost, nothing lands twice, and the feed hears the other processes' writes.
// Also: the CLI with the app closed, and the store coming back after its host stops.
import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { afterAll, describe, expect, it } from "vitest";
import { localDay } from "../src/core/dates.ts";
import { connectStore, socketOf, stopHost } from "../src/shared/storehost.ts";

const BIN = fileURLToPath(new URL("../bin/cofork.mjs", import.meta.url));
const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

const tmp = mkdtempSync(join(tmpdir(), "tract-multi-"));
const repo = join(tmp, "strelva");
cpSync(FIXTURE, repo, { recursive: true });
execFileSync("git", ["init", "-q"], { cwd: repo });
writeFileSync(join(tmp, "you.tract"), "");
const STORE = join(tmp, "tract.pg");
const env = { ...process.env, TRACT_STORE: STORE, TRACT_DB: join(tmp, "tract.db"), TRACT_YOU: join(tmp, "you.tract"), TRACT_CLAUDE: "tract-test-no-agent", TRACT_PULLS: "off", TRACT_STORE_IDLE_MS: "3000" };

const children: ChildProcess[] = [];
afterAll(async () => {
  // Only the processes this test started, by their own handles.
  for (const c of children) if (c.exitCode === null) c.kill();
  await stopHost(STORE);
});

const freePort = (): Promise<number> =>
  new Promise((r) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => r(port));
    });
  });

const cli = (...args: string[]): Promise<{ code: number | null; out: string; err: string }> =>
  new Promise((r) => {
    const c = spawn(process.execPath, [BIN, ...args], { cwd: repo, env });
    children.push(c);
    let out = "";
    let err = "";
    c.stdout.on("data", (d: Buffer) => (out += d.toString()));
    c.stderr.on("data", (d: Buffer) => (err += d.toString()));
    c.on("close", (code) => r({ code, out, err }));
  });

// `cofork mcp` over stdio, the way an agent harness runs it.
const mcp = async () => {
  const c = spawn(process.execPath, [BIN, "mcp"], { cwd: repo, env });
  children.push(c);
  let buf = "";
  let next = 1;
  const waiting = new Map<number, (m: { result?: unknown; error?: unknown }) => void>();
  c.stdout.on("data", (d: Buffer) => {
    buf += d.toString();
    let nl = buf.indexOf("\n");
    while (nl !== -1) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      nl = buf.indexOf("\n");
      if (!line.trim()) continue;
      const m = JSON.parse(line) as { id?: number; result?: unknown; error?: unknown };
      if (m.id !== undefined) waiting.get(m.id)?.(m);
    }
  });
  const call = (method: string, params: Record<string, unknown>) =>
    new Promise<{ result?: unknown; error?: unknown }>((r) => {
      const id = next++;
      waiting.set(id, r);
      c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  await call("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "multi-test", version: "0" } });
  c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  return { call, close: () => c.kill() };
};

const until = async (check: () => boolean | Promise<boolean>, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
};

describe("several processes on one store", () => {
  it("the server, two MCP servers and the CLI write at once; one host, nothing lost, the feed hears it all", async () => {
    // The app isn't open: the CLI starts the host on its own.
    const first = await cli("outcomes", "add", "launch", "visit", "1", "--source", "cli", "--source-ref", "cli:first", "--product", "strelva");
    expect(first.err).toBe("");
    expect(first.code).toBe(0);
    const owner = Number(readFileSync(`${STORE}.lock`, "utf8"));
    expect(owner).toBeGreaterThan(0);

    // Now the app.
    const port = await freePort();
    // The app's launch key (src/server/guard.ts): this test stands in for the app's page, so it knows it.
    const key = "multiprocess-test-launch-key";
    const app = { "x-tract-key": key, "content-type": "application/json" };
    const server = spawn(process.execPath, [BIN, "open", "--no-open"], { cwd: repo, env: { ...env, TRACT_PORT: String(port), TRACT_LAUNCH_KEY: key } });
    children.push(server);
    const base = `http://127.0.0.1:${port}`;
    await until(async () => (await fetch(`${base}/api/state`, { headers: app }).catch(() => null))?.ok === true);

    // The board's live feed, listening.
    const events: { product: string | null; kind: string }[] = [];
    const sse = await fetch(`${base}/api/events`);
    const reader = sse.body?.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    const listening = (async () => {
      for (;;) {
        const r = await reader?.read().catch(() => null);
        if (!r || r.done) return;
        pending += decoder.decode(r.value);
        for (const m of pending.matchAll(/event: change\ndata: (.*)\n/g)) events.push(JSON.parse(m[1] as string) as { product: string | null; kind: string });
        pending = pending.slice(pending.lastIndexOf("\n\n") + 2);
      }
    })();
    await new Promise((r) => setTimeout(r, 1500));

    const a = await mcp();
    const b = await mcp();
    const N = 6;
    const today = localDay();
    const writes: Promise<unknown>[] = [];
    for (let i = 0; i < N; i++) {
      writes.push(a.call("tools/call", { name: "record_outcome", arguments: { product: "strelva", ref: "launch", kind: "signup", observed_at: today, source: "Agent A", source_ref: `a:${i}` } }));
      writes.push(b.call("tools/call", { name: "record_outcome", arguments: { product: "strelva", ref: "launch", kind: "signup", observed_at: today, source: "Agent B", source_ref: `b:${i}` } }));
      // The same result from two agents at once is kept once.
      writes.push(a.call("tools/call", { name: "record_outcome", arguments: { product: "strelva", ref: "launch", kind: "payment", value: 29, currency: "USD", observed_at: today, source: "Stripe", source_ref: `cs_${i}` } }));
      writes.push(b.call("tools/call", { name: "record_outcome", arguments: { product: "strelva", ref: "launch", kind: "payment", value: 29, currency: "USD", observed_at: today, source: "Stripe", source_ref: `cs_${i}` } }));
      writes.push(cli("outcomes", "add", "launch", "visit", "1", "--source", "cli", "--source-ref", `cli:${i}`, "--product", "strelva"));
      writes.push(fetch(`${base}/api/products/strelva/checkpoints`, { method: "POST", headers: app, body: JSON.stringify({ name: `cp ${i}` }) }));
      writes.push(fetch(`${base}/api/products/strelva/trust`, { method: "PUT", headers: app, body: JSON.stringify({ on: i % 2 === 0 }) }));
      writes.push(fetch(`${base}/api/state`, { headers: app }));
    }
    const done = await Promise.all(writes);
    for (const r of done) {
      if (r instanceof Response) expect(r.status, await r.clone().text()).toBe(200);
      else if (r && typeof r === "object" && "code" in r) {
        const ran = r as { code: number; err: string };
        expect(ran.code, ran.err).toBe(0);
      }
      else expect((r as { error?: unknown }).error).toBeUndefined();
    }
    for (const r of done) if (r && typeof r === "object" && "result" in r) expect((r as { result: { isError?: boolean } }).result.isError).toBeFalsy();

    const store = await connectStore(STORE);
    const count = async (sql: string, ...p: string[]) => Number((await store.one(sql, ...p))?.n);
    expect(await count("select count(*) n from signal_outcomes where kind = 'signup'")).toBe(2 * N);
    // Payments wait for a person: each is asked about once, though two agents told of it, and none counts yet.
    expect(await count("select count(*) n from env_statements e where is_a = 'want' and not exists (select 1 from env_statements u where u.is_a = 'unsay' and u.at_ref = e.space || '/said/' || e.seq)")).toBe(N);
    expect(await count("select count(*) n from signal_outcomes where kind = 'payment'")).toBe(0);
    expect(await count("select count(*) n from signal_outcomes where source = 'cli'")).toBe(N + 1);
    expect(await count("select count(*) n from checkpoints")).toBe(N);
    expect(await count("select count(*) n from activity where kind = 'checkpoint'")).toBe(N);
    // Still the one host that started first.
    expect(Number(readFileSync(`${STORE}.lock`, "utf8"))).toBe(owner);

    // The feed heard what the other processes wrote.
    await until(() => events.some((e) => e.kind === "signals" && e.product === "strelva"));
    await until(() => events.some((e) => e.kind === "activity" && e.product === "strelva"));
    await reader?.cancel();
    await listening;

    // The app goes; the CLI keeps working on the same host.
    server.kill();
    a.close();
    b.close();
    const after = await cli("outcomes", "--json", "strelva");
    expect(after.code).toBe(0);
    expect((JSON.parse(after.out) as { outcomes: unknown[] }).outcomes).toHaveLength(2 * N + N + 1);

    // When everyone has let go, the host stops on its own and frees the folder; the next command starts it again.
    await store.close();
    await until(() => !existsSync(`${STORE}.lock`), 15_000);
    const again = await cli("outcomes", "--json", "strelva");
    expect(again.code).toBe(0);
    expect((JSON.parse(again.out) as { outcomes: unknown[] }).outcomes).toHaveLength(3 * N + 1);
    expect(Number(readFileSync(`${STORE}.lock`, "utf8"))).not.toBe(owner);
  }, 120_000);
  it("a host whose socket was swept from the temp folder gives way: the next process reaches a new one", async () => {
    // The last test's command left a host that idles out in 3 seconds; on a slow machine it could go on
    // its own before the next process looks, and nothing would have to give way. Start from none.
    await stopHost(STORE);
    // A host started by older code never notices its socket going; stand in for it with a host that doesn't watch.
    process.env.TRACT_STORE_WATCH_MS = "600000";
    const store = await connectStore(STORE, { sqlite: env.TRACT_DB });
    // The host starts on the first question, so the setting has to last until then.
    await store.all("select 1");
    delete process.env.TRACT_STORE_WATCH_MS;
    const stuck = Number(readFileSync(`${STORE}.lock`, "utf8"));
    rmSync(socketOf(STORE));
    // Before, this waited for the stuck host forever; now the new host stops it and serves.
    const r = await cli("outcomes", "--json", "strelva");
    expect(r.code).toBe(0);
    const owner = Number(readFileSync(`${STORE}.lock`, "utf8"));
    expect(owner).not.toBe(stuck);
    expect(readFileSync(`${STORE}.log`, "utf8")).toContain(`host ${stuck} lost its socket`);
    // The process that held the old host carries on with the new one.
    expect(await store.all("select 1 as one")).toEqual([{ one: 1 }]);
    await store.close();
  }, 60_000);
});
