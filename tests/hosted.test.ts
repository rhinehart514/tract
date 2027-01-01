// Hosted Cofork (docs/adr/0048), with its real processes: one workspace can't reach another, an agent's
// key stops working the moment it's ended, everything leaves as one file and comes back the same, and a
// deleted workspace is out of reach at once and gone on its day.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { request, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Carried } from "../src/carry.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt } from "../src/protocol/types.ts";
import { ASKS_HEADER, BOX_HEADER, createCells, NET, type Cells } from "../src/hosted/cells.ts";
import { createGate } from "../src/hosted/gate.ts";
import { folderShelf, KEPT_DAYS, type Shelf } from "../src/hosted/shelf.ts";

const root = mkdtempSync(join(tmpdir(), "hosted-"));
let shelf: Shelf;
let cells: Cells;
let gate: Server;
let origin = "";

type Got = { status: number; headers: IncomingHttpHeaders; text: string; json: Record<string, unknown> };
const call = (method: string, path: string, o: { cookie?: string; key?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Got> =>
  new Promise((ok, no) => {
    const text = o.body === undefined ? undefined : JSON.stringify(o.body);
    const r = request(`${origin}${path}`, { method, headers: { ...(method === "GET" ? {} : { origin }), ...(text ? { "content-type": "application/json" } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.key ? { authorization: `Bearer ${o.key}` } : {}), ...o.headers } }, (res) => {
      let got = "";
      res.setEncoding("utf8").on("data", (c: string) => (got += c)).once("end", () => {
        const read = (): Record<string, unknown> => {
          try {
            return JSON.parse(got) as Record<string, unknown>;
          } catch {
            return {};
          }
        };
        ok({ status: res.statusCode ?? 0, headers: res.headers, text: got, json: read() });
      });
    });
    r.once("error", no);
    r.end(text);
  });
const enter = async (id: string): Promise<string> => {
  const r = await call("POST", "/enter", { body: { link: shelf.link(id) } });
  expect(r.status).toBe(200);
  return String(r.headers["set-cookie"]?.[0]).split(";")[0] ?? "";
};
const access = async (cookie: string, name: string, spaces: string[] | null): Promise<string> => String((await call("POST", "/workspace/access", { cookie, body: { name, spaces } })).json.token);
const look = (id: string, key: string, q: Record<string, unknown> = {}) => call("POST", `/w/${id}/tract/v0/look`, { key, body: q });
const say = (id: string, key: string, s: Record<string, unknown>) => call("POST", `/w/${id}/tract/v0/say`, { key, body: { say: [s] } });
const mcp = async (id: string, key: string): Promise<Client> => {
  const c = new Client({ name: "any-agent", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${origin}/w/${id}/mcp`), { requestInit: { headers: { authorization: `Bearer ${key}` } } }));
  return c;
};
// What a person does in the app: this browser gets a key of its own, asks, and signs the yes.
const start = async (cookie: string, name: string): Promise<string> => {
  const page = await call("GET", "/", { cookie });
  const launch = /name="tract-key" content="([^"]+)"/.exec(page.text)?.[1] ?? "";
  const made = await makeKey();
  if (!launch) throw new Error(`No key in the page: ${page.status} ${page.text.slice(0, 500)}`);
  const { token } = (await call("POST", "/api/key", { cookie, headers: { "x-tract-key": launch }, body: { public: made.public } })).json as { token: string };
  const one = async (s: Record<string, unknown>) => ((await call("POST", "/tract/v0/say", { cookie, key: token, body: { say: [{ id: newId(), space: "~", ...s }] } })).json as unknown as { receipts: Receipt[] }).receipts[0];
  const w = await one({ is: "want", act: "start", input: { name } });
  if (w?.was !== "waiting") throw new Error(JSON.stringify(w));
  const yes = { to: w.at, yes: true, digest: w.digest };
  expect(await one({ is: "answer", ...yes, signed: await signAnswer(made.key.privateKey, yes) })).toMatchObject({ was: "done" });
  return token;
};
const words = (r: unknown): string => JSON.stringify((r as { content: unknown }).content);

let a = "";
let b = "";
let ann = "";
let ben = "";
let annKey = "";
let annsOwn = "";

beforeAll(async () => {
  shelf = folderShelf(root);
  cells = createCells((id) => shelf.boxOf(id));
  // The port has to be known before the address is.
  const probe = createGate({ shelf, cells, origin: "http://127.0.0.1" });
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
  const port = (probe.address() as AddressInfo).port;
  await new Promise((r) => probe.close(r));
  origin = `http://127.0.0.1:${port}`;
  gate = createGate({ shelf, cells, origin });
  await new Promise<void>((r) => gate.listen(port, "127.0.0.1", r));
  a = shelf.create("Ann's").id;
  b = shelf.create("Ben's").id;
  ann = await enter(a);
  ben = await enter(b);
  annsOwn = await start(ann, "Candle shop");
  await start(ben, "Bike repair");
  annKey = await access(ann, "Ann's agent", null);
}, 120_000);
afterAll(async () => {
  gate.close();
  gate.closeAllConnections();
  await cells.stopAll();
  rmSync(root, { recursive: true, force: true });
});


describe("a workspace is its own", () => {
  it("runs the whole app for whoever is signed in, and nothing for anyone else", async () => {
    expect((await call("GET", "/", { cookie: ann })).text).toContain("tract-key");
    expect((await call("GET", "/")).status).toBe(401);
    expect((await call("GET", "/api/state")).status).toBe(401);
    expect((await call("GET", "/", { cookie: `cofork=${b}.${"x".repeat(32)}` })).status).toBe(401);
    // It asks for nothing only a computer with the code on it could do.
    expect((await look(a, annKey, { kind: "waiting" })).text).not.toMatch(/commit/i);
    // A sign-in link works once.
    const link = shelf.link(a);
    expect((await call("POST", "/enter", { body: { link } })).status).toBe(200);
    expect((await call("POST", "/enter", { body: { link } })).status).toBe(401);
  });
  it("shows each only its own businesses", async () => {
    const benKey = await access(ben, "Ben's agent", null);
    expect((await look(a, annKey)).text).toContain("Candle shop");
    expect((await look(a, annKey)).text).not.toContain("Bike repair");
    expect((await look(b, benKey)).text).not.toContain("Candle shop");
    // A key opens the workspace it was made in and no other.
    expect((await look(b, annKey)).status).toBe(401);
    expect((await look("a".repeat(16), annKey)).status).toBe(404);
  });
  it("keeps a person's own key to where they're signed in", async () => {
    expect((await call("POST", "/tract/v0/look", { cookie: ann, key: annsOwn, body: {} })).status).toBe(200);
    expect((await call("POST", "/tract/v0/look", { key: annsOwn, body: {} })).status).toBe(401);
    expect((await look(a, annsOwn)).status).toBe(401);
  });
  it("takes no request from another site, and none that says it's the gate", async () => {
    expect((await call("POST", "/workspace/access", { cookie: ann, headers: { origin: "https://evil.example" }, body: { name: "x", spaces: null } })).status).toBe(403);
    expect((await call("GET", "/workspace", { cookie: ann, headers: { host: "evil.example" } })).status).toBe(421);
    const sly = { [ASKS_HEADER]: "1", [BOX_HEADER]: "guess" };
    expect((await call("GET", "/pack", { cookie: ann, headers: sly })).text).not.toContain("cofork-business");
    expect((await call("GET", `/w/${a}/pack`, { key: annKey, headers: sly })).status).toBe(404);
    for (const path of [`/w/${a}/tract/v0/../../pack`, `/w/${a}/tract/v0/%2e%2e/%2e%2e/pack`, `/w/${a}/tract/v0/..%2f..%2fpack`]) expect((await call("GET", path, { key: annKey, headers: sly })).text).not.toContain("cofork-business");
  });
  it("holds its process to its own folder, the public web and no programs", async () => {
    // The very process a workspace runs in, asked to do what it mustn't.
    const box = realpathSync(shelf.boxOf(a));
    const probe = join(box, "probe.mjs");
    const seal = new URL("../src/hosted/seal.ts", import.meta.url);
    writeFileSync(join(root, "secret.txt"), "the gate's");
    writeFileSync(probe, `
      import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
      import { execFile, spawnSync } from "node:child_process";
      import { connect } from "node:net";
      const { seal } = await import(${JSON.stringify(seal.href)});
      const tried = {};
      const t = async (name, f) => { try { await f(); tried[name] = "ALLOWED"; } catch (e) { tried[name] = e.cause?.code ?? e.code ?? e.message; } };
      seal();
      await t("other", () => readFileSync(${JSON.stringify(join(shelf.boxOf(b), "store", "PG_VERSION"))}));
      await t("gate", () => readFileSync(${JSON.stringify(join(root, "secret.txt"))}));
      await t("card", () => readFileSync(${JSON.stringify(join(box, "..", "workspace.json"))}));
      await t("write", () => writeFileSync(${JSON.stringify(join(root, "x"))}, "x"));
      await t("local", () => fetch(${JSON.stringify(origin)}));
      await t("name", () => fetch(${JSON.stringify(origin.replace("127.0.0.1", "localhost"))}));
      await t("number", () => fetch("http://2130706433:${new URL(origin).port}"));
      await t("socket", () => new Promise((ok, no) => connect(${JSON.stringify(join(box, "any.sock"))}).once("connect", ok).once("error", no)));
      await t("port", () => new Promise((ok, no) => connect(${new URL(origin).port}, "127.0.0.1").once("connect", ok).once("error", no)));
      await t("program", () => new Promise((ok, no) => execFile("ls", [], (e) => (e ? no(e) : ok()))));
      tried.there = existsSync("/etc/passwd");
      tried.stat = statSync("/etc/passwd", { throwIfNoEntry: false }) === undefined;
      await t("asked", () => statSync("/etc/passwd"));
      tried.sync = spawnSync("ls").error?.code;
      await t("own", () => readFileSync(${JSON.stringify(join(box, "store", "PG_VERSION"))}));
      process.stdout.write(JSON.stringify(tried));`);
    const code = ["src", "node_modules", "package.json"].map((c) => `--allow-fs-read=${new URL(`../${c}`, import.meta.url).pathname}`);
    const r = spawnSync(process.execPath, ["--permission", ...NET, ...code, `--allow-fs-read=${box}`, `--allow-fs-write=${box}`, probe], { encoding: "utf8", env: { HOME: box } });
    rmSync(probe);
    const no = "ERR_ACCESS_DENIED";
    expect(JSON.parse(r.stdout || JSON.stringify(r.stderr))).toEqual({ other: no, gate: no, card: no, write: no, local: "EPRIVATE", name: "EPRIVATE", number: "EPRIVATE", socket: "EPRIVATE", port: "EPRIVATE", program: "ENOENT", there: false, stat: true, asked: no, sync: "ENOENT", own: "ALLOWED" });
  });
});

describe("agents, from anywhere", () => {
  it("connect over MCP with two tools, as who their key says", async () => {
    const key = await access(ann, "Far agent", ["candle-shop"]);
    const c = await mcp(a, key);
    expect((await c.listTools()).tools.map((t) => t.name).sort()).toEqual(["look", "say"]);
    expect(words(await c.callTool({ name: "look", arguments: { at: "candle-shop" } }))).toContain("Candle shop");
    // Its own business needn't be named.
    expect(words(await c.callTool({ name: "say", arguments: { say: [{ id: "t1", is: "think", says: "Start with one kit." }] } }))).toContain("Kept");
    // It can't say yes, whoever's it is.
    expect(words(await c.callTool({ name: "say", arguments: { say: [{ id: "t2", is: "answer", to: "candle-shop/said/1", yes: true, digest: "x", signed: "x" }] } }))).toContain("Refused");
    await c.close();
  });
  it("lose access the moment it's ended, even while they wait for an answer", async () => {
    const key = await access(ann, "Short stay", null);
    const list = async () => (await call("GET", "/workspace/access", { cookie: ann })).json.access as { key: string; name: string; endedAt: string | null; looks: number }[];
    const q = { at: "candle-shop", kind: "said" };
    const v = (await look(a, key, q)).json.version;
    const waiting = look(a, key, { ...q, unless: v, wait: 20 });
    await new Promise((r) => setTimeout(r, 300));
    const mine = (await list()).find((x) => x.name === "Short stay");
    expect((await call("POST", `/workspace/access/${mine?.key ?? ""}/end`, { cookie: ann, body: {} })).status).toBe(200);
    expect((await look(a, key)).status).toBe(401);
    expect((await say(a, key, { id: "late", space: "candle-shop", is: "think", about: "candle-shop", says: "Too late" })).status).toBe(401);
    // Something changes, which answers the one that was waiting: it gets none of it.
    await say(a, annKey, { id: "wake", space: "candle-shop", is: "think", about: "candle-shop", says: "Something new" });
    const from = Date.now();
    const r = await waiting;
    expect(Date.now() - from).toBeLessThan(8000);
    expect(r.status).toBe(401);
    expect(r.text).not.toContain("Something new");
    expect((await list()).find((x) => x.name === "Short stay")).toMatchObject({ endedAt: expect.any(String) as string });
  }, 30_000);
  it("lose a stream and a waiting look over MCP with it", async () => {
    const key = await access(ann, "Streamer", null);
    const abort = new AbortController();
    const post = (id: number, method: string, params: Record<string, unknown>) => fetch(`${origin}/w/${a}/mcp`, { method: "POST", signal: abort.signal, headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
    const q = { at: "candle-shop", kind: "said" };
    const v = (await look(a, key, q)).json.version;
    const stream = await post(1, "events/stream", { name: "work.ready", heartbeatMs: 1000 });
    const waited = post(2, "tools/call", { name: "look", arguments: { ...q, unless: v, wait: 20 } }).then((r) => r.text());
    await new Promise((r) => setTimeout(r, 500));
    const mine = ((await call("GET", "/workspace/access", { cookie: ann })).json.access as { key: string; name: string }[]).find((x) => x.name === "Streamer");
    await call("POST", `/workspace/access/${mine?.key ?? ""}/end`, { cookie: ann, body: {} });
    await say(a, annKey, { id: "after-end", space: "candle-shop", is: "think", about: "candle-shop", says: "Only for those let in" });
    expect(await waited).not.toContain("Only for those let in");
    // It was open, and closes by itself: nobody has to hang up.
    const told = await stream.text();
    expect(told).toContain("notifications/events/active");
    expect(told).toContain("ended");
    abort.abort();
  }, 30_000);
  it("leave a trail of what they read and said", async () => {
    const access = (await call("GET", "/workspace/access", { cookie: ann })).json.access as { key: string; name: string }[];
    const far = access.find((x) => x.name === "Far agent")?.key ?? "";
    const trail = (await call("GET", `/workspace/access/${far}`, { cookie: ann })).json.trail as { did: string; what: string }[];
    expect(trail.map((t) => t.did)).toEqual(expect.arrayContaining(["looked", "said"]));
    expect(trail.map((t) => t.what)).toContain("candle-shop");
  });
});

describe("a business can leave", () => {
  it("as one file with everything but the keys, and come back the same", async () => {
    await say(a, annKey, { id: "q1", space: "candle-shop", is: "saw", from: "a forum", words: { text: "I'd pay for a kit with wicks in it", url: "https://forum.example/9", who: "waxfan" } });
    const file = await call("GET", "/workspace/export", { cookie: ann });
    expect(file.headers["content-disposition"]).toContain("attachment");
    const packed = JSON.parse(file.text) as Carried;
    expect(packed.files.map((f) => f.name)).toContain("candle-shop.tract");
    expect(file.text).toContain("wicks in it");
    // Nothing in it opens anything.
    expect(file.text).not.toContain(annKey);
    expect(packed.tables.env_keys?.every((k) => String(k.token_hash).startsWith("left:") && k.ended_at)).toBe(true);

    const c = shelf.create("Moved").id;
    writeFileSync(join(shelf.boxOf(c), "incoming.json"), file.text);
    const cookie = await enter(c);
    const key = await access(cookie, "New agent", null);
    const people = await look(c, key, { at: "candle-shop", kind: "person" });
    expect(people.text).toContain("wicks in it");
    expect((await look(c, annKey)).status).toBe(401);
    // What was said keeps its place, and the next thing said goes after it.
    expect((await say(c, key, { id: "n1", space: "candle-shop", is: "think", about: "candle-shop", says: "Moved in" })).text).toContain('"kept"');
    const again = JSON.parse((await call("GET", "/workspace/export", { cookie })).text) as Carried;
    const kept = (x: Carried) => (x.tables.env_statements ?? []).map((s) => s.body);
    expect(kept(again).slice(0, -1)).toEqual(kept(packed));
    expect(again.files).toEqual(packed.files);
    expect(existsSync(join(shelf.boxOf(c), "incoming.json"))).toBe(false);
  }, 60_000);
  it("and a file that isn't one is refused, with nothing made of it", async () => {
    const d = shelf.create("Wrong").id;
    for (const bad of [{ format: "something else" }, { format: "cofork-business/1", packedAt: "", schema: 27, leftBehind: [], you: null, files: [{ product: "x", name: "../../escape.tract", text: "" }], tables: {} }, { format: "cofork-business/1", packedAt: "", schema: 27, leftBehind: [], you: null, files: [], tables: { pg_authid: [] } }]) {
      writeFileSync(join(shelf.boxOf(d), "incoming.json"), JSON.stringify(bad));
      await expect(cells.open(d)).rejects.toThrow(/can't be brought in/);
    }
  }, 60_000);
});

describe("deleting", () => {
  it("shuts everyone out at once, can be undone for a while, then leaves nothing", async () => {
    const key = await access(ben, "Ben's other agent", null);
    expect((await call("POST", "/workspace/delete", { cookie: ben, body: { name: "not it" } })).status).toBe(400);
    expect((await call("POST", "/workspace/delete", { cookie: ben, body: { name: "Ben's" } })).status).toBe(200);
    expect((await look(b, key)).status).toBe(404);
    expect((await call("GET", "/", { cookie: ben })).status).toBe(401);
    expect(cells.awake()).not.toContain(b);

    expect(shelf.sweep()).toEqual([]);
    shelf.bringBack(b);
    expect((await look(b, key)).text).toContain("Bike repair");
    // Signing in again is part of coming back.
    expect((await call("GET", "/", { cookie: ben })).status).toBe(401);

    await cells.stop(b);
    shelf.remove(b);
    expect(shelf.sweep(Date.now() + (KEPT_DAYS - 1) * 86_400_000)).toEqual([]);
    expect(shelf.sweep(Date.now() + (KEPT_DAYS + 1) * 86_400_000)).toEqual([b]);
    expect([...readdirSync(root), ...readdirSync(join(root, "gone"))]).not.toContain(b);
  }, 60_000);
});

describe("nothing goes wrong quietly", () => {
  it("in the log of a workspace that did all this", () => {
    expect(readFileSync(join(root, a, "box.log"), "utf8")).toBe("");
  });
});

describe("a quiet workspace", () => {
  it("goes to sleep, and wakes with everything there", async () => {
    const short = createCells((id) => shelf.boxOf(id), { idleMs: 50 });
    await cells.stop(a);
    (await short.open(a)).release();
    for (let n = 0; n < 100 && short.awake().length; n++) await new Promise((r) => setTimeout(r, 50));
    expect(short.awake()).toEqual([]);
    await short.stopAll();
    expect((await look(a, annKey)).text).toContain("Candle shop");
  }, 60_000);
});
