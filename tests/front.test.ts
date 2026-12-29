// `cofork mcp`'s front (src/mcp/front.ts): a change to the code reaches an agent mid-session. The worker
// here is a stand-in that serves the tools listed in its checkout's src/tools.json, so the test can
// change "the code" and watch the front swap workers: the agent is told the tools changed, a call in
// flight still gets its answer, broken code never replaces working code, and stage0 serves when the
// code can't start at all.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const FRONT = fileURLToPath(new URL("../src/mcp/front.ts", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "tract-front-"));
const children: ChildProcess[] = [];
afterAll(() => {
  for (const c of children) if (c.exitCode === null) c.kill();
  rmSync(tmp, { recursive: true, force: true });
});

const WORKER = `import { existsSync, readFileSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
if (existsSync(root + "src/broken")) process.exit(1);
const tools = JSON.parse(readFileSync(root + "src/tools.json", "utf8"));
let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => {
  buf += c;
  let i;
  while ((i = buf.indexOf("\\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
    if (m.method === "initialize" && existsSync(root + "src/no-hello")) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "Internal server error" } }) + "\\n");
    else if (m.method === "initialize") reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "stand-in", version: "1" } });
    else if (m.method === "ping") reply({});
    else if (m.method === "tools/list") reply({ tools });
    else if (m.method === "tools/call") setTimeout(() => reply({ content: [{ type: "text", text: "served by " + tools[0].name } ] }), m.params.name === "slow" ? 600 : 0);
  }
});
`;

let n = 0;
const checkout = (tools: string[], broken = false): string => {
  const dir = join(tmp, `checkout-${++n}`);
  mkdirSync(join(dir, "bin"), { recursive: true });
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "bin", "tract.mjs"), WORKER);
  writeFileSync(join(dir, "src", "tools.json"), JSON.stringify(tools.map((name) => ({ name, inputSchema: { type: "object" } }))));
  if (broken) writeFileSync(join(dir, "src", "broken"), "");
  return dir;
};

type Msg = { id?: number; method?: string; result?: { tools?: { name: string }[]; capabilities?: { tools?: { listChanged?: boolean } }; content?: { text: string }[] }; error?: { message: string } };

const front = (source: string, stage0: string) => {
  const c = spawn(process.execPath, ["--input-type=module", "-e", `import { startFront } from ${JSON.stringify(FRONT)}; startFront({ source: process.argv[1], stage0: process.argv[2], startMs: 5000 });`, source, stage0], { stdio: ["pipe", "pipe", "pipe"] });
  children.push(c);
  const got: Msg[] = [];
  let buf = "";
  c.stdout.setEncoding("utf8");
  c.stdout.on("data", (d: string) => {
    buf += d;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const l of lines) if (l.trim()) got.push(JSON.parse(l) as Msg);
  });
  let next = 0;
  const wait = async (ok: () => boolean, ms = 10_000) => {
    const end = Date.now() + ms;
    while (!ok()) {
      if (Date.now() > end) throw new Error(`waited ${ms}ms; got ${JSON.stringify(got)}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  const send = (m: object) => c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  const call = async (method: string, params: object = {}): Promise<Msg> => {
    const id = ++next;
    send({ id, method, params });
    await wait(() => got.some((m) => m.id === id && !m.method));
    return got.find((m) => m.id === id && !m.method) as Msg;
  };
  const start = async () => {
    const hello = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    send({ method: "notifications/initialized" });
    return hello;
  };
  const names = async () => ((await call("tools/list")).result?.tools ?? []).map((t) => t.name);
  const changes = () => got.filter((m) => m.method === "notifications/tools/list_changed").length;
  return { call, start, names, changes, wait, send, got };
};

describe("cofork mcp's front", () => {
  it("tells the agent its tools can change, and that they did, when the code changes", async () => {
    const src = checkout(["first"]);
    const f = front(src, join(tmp, "no-stage0"));
    const hello = await f.start();
    expect(hello.result?.capabilities?.tools?.listChanged).toBe(true);
    expect(await f.names()).toEqual(["first"]);
    writeFileSync(join(src, "src", "tools.json"), JSON.stringify([{ name: "second", inputSchema: { type: "object" } }]));
    await f.wait(() => f.changes() === 1);
    expect(await f.names()).toEqual(["second"]);
    expect((await f.call("tools/call", { name: "any" })).result?.content?.[0]?.text).toBe("served by second");
  });

  it("answers a call that was running when the code changed", async () => {
    const src = checkout(["old"]);
    const f = front(src, join(tmp, "no-stage0"));
    await f.start();
    await f.names();
    const slow = f.call("tools/call", { name: "slow" });
    await new Promise((r) => setTimeout(r, 50));
    writeFileSync(join(src, "src", "tools.json"), JSON.stringify([{ name: "new", inputSchema: { type: "object" } }]));
    expect((await slow).result?.content?.[0]?.text).toBe("served by old");
    await f.wait(() => f.changes() === 1);
    expect((await f.call("tools/call", { name: "any" })).result?.content?.[0]?.text).toBe("served by new");
  });

  it("keeps the working tools when the changed code can't start", async () => {
    const src = checkout(["working"]);
    const f = front(src, join(tmp, "no-stage0"));
    await f.start();
    await f.names();
    writeFileSync(join(src, "src", "broken"), "");
    writeFileSync(join(src, "src", "tools.json"), JSON.stringify([{ name: "never", inputSchema: { type: "object" } }]));
    await new Promise((r) => setTimeout(r, 1500));
    expect(f.changes()).toBe(0);
    expect(await f.names()).toEqual(["working"]);
    // Fixed: the next change comes through.
    rmSync(join(src, "src", "broken"));
    writeFileSync(join(src, "src", "tools.json"), JSON.stringify([{ name: "fixed", inputSchema: { type: "object" } }]));
    await f.wait(() => f.changes() === 1);
    expect(await f.names()).toEqual(["fixed"]);
  });

  it("answers the agent's hello from stage0 when the code starts but can't say hello", async () => {
    const src = checkout(["mine"]);
    writeFileSync(join(src, "src", "no-hello"), "");
    const stage0 = checkout(["trusted"]);
    const f = front(src, stage0);
    const hello = await f.start();
    expect(hello.error).toBeUndefined();
    expect(hello.result?.capabilities?.tools?.listChanged).toBe(true);
    expect(await f.names()).toEqual(["trusted"]);
  });

  it("runs stage0 when the code can't start at all, until it's fixed", async () => {
    const src = checkout(["mine"], true);
    const stage0 = checkout(["trusted"]);
    const f = front(src, stage0);
    await f.start();
    expect(await f.names()).toEqual(["trusted"]);
    rmSync(join(src, "src", "broken"));
    writeFileSync(join(src, "src", "tools.json"), JSON.stringify([{ name: "mine", inputSchema: { type: "object" } }]));
    await f.wait(() => f.changes() === 1);
    expect(await f.names()).toEqual(["mine"]);
  });
});
