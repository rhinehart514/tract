// Holes an audit found, each closed and kept closed: an agent deleting what it never saw, a paid run
// or a person's word taken from inside a harness, one product's people or requests reaching another's
// agent, pages that lost rows, and a yes nobody would have noticed.

import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { personOnly, withoutHarness } from "../src/core/guardrails.ts";
import type { Architecture } from "../src/core/types.ts";
import { setPeopleGroup } from "../src/mcp/scope.ts";
import { buildServer } from "../src/mcp/server.ts";
import { makeKey } from "../src/protocol/sign.ts";
import { createApp, NOT_A_YES, watchFills, YESES } from "../src/server/http.ts";
import { askForPeople } from "../src/server/launch.ts";
import { memoryStore } from "../src/shared/store.ts";
import { connectStore, stopHost } from "../src/shared/storehost.ts";
import { fakeGh, kitshop } from "./kitshop.ts";

const BIN = fileURLToPath(new URL("../bin/tract.mjs", import.meta.url));
const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

// A product called `id`, in its own repo folder.
const repoOf = (id: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `tract-holes-${id}-`));
  cpSync(FIXTURE, dir, { recursive: true });
  const f = join(dir, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${id}`));
  return dir;
};
const person = (product: string, name: string, words: string) => ({ product, kind: "person" as const, title: `${name} asked`, evidence: words, sourceName: "forum", themes: ["export"], entity: { kind: "person" as const, name, email: `${name.toLowerCase()}@example.com` } });

let gtm: Gtm;
let acme: string;
beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  acme = repoOf("acme");
  await gtm.truth.register(acme);
  await gtm.truth.register(repoOf("birch"));
});
afterEach(() => gtm.close());

type Tool = { inputSchema: { parse(a: unknown): unknown }; handler: (a: unknown, extra?: unknown) => Promise<{ content: { text: string }[] }> };
const agentIn = (o: { product?: string; cwd?: string } = {}) => {
  const tools = (buildServer(gtm, o) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return async (name: string, args: object): Promise<Record<string, unknown>> => {
    const t = tools[name];
    if (!t) throw new Error(`no tool ${name}`);
    return JSON.parse((await t.handler(t.inputSchema.parse(args), {})).content[0]?.text ?? "{}") as Record<string, unknown>;
  };
};
const note = (id: string) => ({ id, kind: "note" as const, label: `Note ${id}`, status: "idea" as const });
const ids = async (product = "acme") => (await gtm.truth.architecture(product)).nodes.map((n) => n.id);

describe("leaving a card out of the board", () => {
  const send = (call: ReturnType<typeof agentIn>, architecture: Architecture, more: object = {}) => call("propose_architecture", { product: "acme", description: "x", architecture, ...more });

  it("doesn't delete one another agent added since the board was read", async () => {
    const [one, two] = [agentIn(), agentIn()];
    const early = await gtm.truth.architecture("acme");
    await send(two, { ...early, nodes: [...early.nodes, note("theirs")] });
    await expect(send(one, { ...early, nodes: [...early.nodes, note("mine")] })).rejects.toThrow(/theirs \(Note theirs\).*get_architecture.*remove/s);
    expect(await ids()).toContain("theirs");
    expect(await ids()).not.toContain("mine");
  });
  it("takes away what it names, and still adds and changes as before", async () => {
    const call = agentIn();
    const a = await gtm.truth.architecture("acme");
    await send(call, { ...a, nodes: [...a.nodes, note("one"), note("two")], edges: [...a.edges, { from: "one", to: "two" }] });
    const now = await gtm.truth.architecture("acme");
    await send(call, { ...now, nodes: now.nodes.map((n) => (n.id === "one" ? { ...n, label: "Changed" } : n)) });
    expect((await gtm.truth.architecture("acme")).nodes.find((n) => n.id === "one")?.label).toBe("Changed");
    // Named and still sent, or named and left out: either way it goes, with its lines.
    await send(call, now, { remove: ["two"] });
    expect(await ids()).not.toContain("two");
    const last = await gtm.truth.architecture("acme");
    await send(call, { ...last, nodes: last.nodes.filter((n) => n.id !== "one") }, { remove: ["one"] });
    expect(await ids()).toEqual(a.nodes.map((n) => n.id));
  });
  it("adds new cards sent on their own to what's there", async () => {
    const before = await ids();
    await send(agentIn(), { nodes: [note("alone")], edges: [] });
    expect(await ids()).toEqual([...before, "alone"]);
  });
  it("keeps a frame it left out too", async () => {
    const a = await gtm.truth.architecture("acme");
    const frame = (id: string) => ({ id, label: id, at: [0, 0] as [number, number], size: [600, 400] as [number, number] });
    await send(agentIn(), { ...a, nodes: [...a.nodes, note("one")], frames: [frame("pricing")] });
    const now = await gtm.truth.architecture("acme");
    const next = { ...now, nodes: [...now.nodes, note("two")], frames: [frame("launch")] };
    await expect(send(agentIn(), next)).rejects.toThrow(/pricing/);
    await send(agentIn(), next, { remove: ["pricing"] });
    expect((await gtm.truth.architecture("acme")).frames?.map((f) => f.id)).toEqual(["launch"]);
  });
});

describe("one product's agent and another product", () => {
  it("can't answer another product's request, or pin its people to a card", async () => {
    const r = await gtm.requests.file("birch", [], "Say what's next");
    const { signal } = await gtm.signal.addSignal(person("birch", "Ana", "Can I export it?"));
    const call = agentIn({ product: "acme" });
    await expect(call("resolve_agent_request", { request_id: r.id, response: "Done" })).rejects.toThrow(/can't change "birch"/);
    expect((await gtm.requests.get(r.id)).status).toBe("open");
    const card = (await ids())[0] ?? "";
    await expect(call("link_evidence", { product: "acme", node_id: card, signal_id: signal.id })).rejects.toThrow(/belongs to another product/);
    expect((await gtm.truth.evidence("acme")).get(card) ?? []).not.toContain(signal.id);
    // A request answered on the way through another tool is held to the same line.
    await expect(call("propose_rule", { product: "acme", scope: "global", kind: "note", value: "x", rationale: "y" })).resolves.toBeTruthy();
    await expect(call("comment_on_board", { product: "acme", text: "Look here", request_id: r.id })).rejects.toThrow(/belongs to another product/);
    expect((await gtm.requests.get(r.id)).status).toBe("open");
  });
  it("can't write to it, by run or by repo, but reads it", async () => {
    for (const call of [agentIn({ product: "acme" }), agentIn({ cwd: acme })]) {
      await expect(call("write_brief", { product: "birch", node_id: "", text: "Sell to vets." })).rejects.toThrow(/works on "acme", so it can't change "birch".*tract share acme birch/s);
      await expect(call("add_signal", { product: "birch", kind: "person", title: "x" })).rejects.toThrow(/can't change "birch"/);
      expect(await call("get_offer", { product: "birch" })).toHaveProperty("claims");
      await call("write_brief", { product: "acme", node_id: "", text: "Sell to vets." });
    }
    expect((await gtm.board.briefs("birch"))[""]).toBeUndefined();
  });
  it("may when the person grouped them, or when it works in no product's repo", async () => {
    await agentIn({ cwd: tmpdir() })("write_brief", { product: "birch", node_id: "", text: "Sell to vets." });
    await setPeopleGroup(gtm, ["acme", "birch"]);
    await agentIn({ product: "acme" })("write_brief", { product: "birch", node_id: "", text: "Sell to dentists." });
    expect((await gtm.board.briefs("birch"))[""]?.text).toBe("Sell to dentists.");
  });
  it("isn't told a name by the portfolio's next line", async () => {
    await gtm.signal.addSignal(person("birch", "Ana", "Can I export it to a spreadsheet?"));
    // Whatever comes first for a product, its line never carries a hidden decision's words.
    const { withoutPeople } = await import("../src/mcp/portfolio.ts");
    const home = await gtm.home();
    const find = { product: "birch", name: "Birch", id: "find-1", kind: "find" as const, title: "“Can I export it?”", sub: "forum", ref: null, score: 1 };
    const seen = withoutPeople({ products: home.products.map((r) => (r.product === "birch" ? { ...r, next: find.title } : r)), decisions: [find] }, (p) => p === "birch");
    expect(JSON.stringify(seen)).not.toContain("export it?");
    expect(JSON.stringify(withoutPeople({ products: [], decisions: [find] }, () => false))).toContain("export it?");
  });
});

describe("reading a page at a time", () => {
  it("get_activity gives every line once, however many came since", async () => {
    await gtm.activity.record("acme", { who: "you", kind: "page", said: "start" });
    const since = (await gtm.activity.list("acme"))[0]?.id ?? 0;
    for (let i = 0; i < 7; i++) await gtm.activity.record("acme", { who: "you", kind: "page", said: `line ${i}` });
    const call = agentIn();
    const seen: string[] = [];
    let at = since;
    for (let page = 0; page < 5; page++) {
      const r = (await call("get_activity", { product: "acme", since: at, limit: 3 })) as { last: number; more?: boolean; lines: { said: string }[] };
      seen.push(...r.lines.map((l) => l.said).reverse());
      at = r.last;
      if (!r.more) break;
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => `line ${i}`));
    // With no since, the newest, as before.
    expect(((await call("get_activity", { product: "acme", limit: 2 })) as { lines: { said: string }[] }).lines.map((l) => l.said)).toEqual(["line 6", "line 5"]);
  });
  it("a busy product's requests don't push another's off the list", async () => {
    const quiet = await gtm.requests.file("birch", [], "The quiet one");
    for (let i = 0; i < 205; i++) await gtm.requests.file("acme", [], `Ask ${i}`);
    expect((await gtm.requests.list("birch")).map((r) => r.id)).toEqual([quiet.id]);
    expect((await gtm.requests.list("birch", "done")).length).toBe(0);
    expect((await gtm.requests.list(undefined, "open")).length).toBe(200);
  });
});

const KEY = "launch-key-for-the-holes-test-0123456789";
const BASE = "http://127.0.0.1:4871";
const guarded = (runner: AgentRunner | null = null) => createApp(gtm, runner, null, { key: KEY, port: 4871 });

describe("finding people when a start ends", () => {
  it("is asked for through the store, since the app's API refuses a command without its key", async () => {
    const card = (await agentIn()("branch_from_main", { product: "acme", name: "Vets", buyer: "Vets with one clinic", find: "Vets who lose records between visits" })).card as string;
    const ran: string[] = [];
    const runner = { name: "Claude", run: async (r: { selection: string[] }) => void ran.push(...r.selection) } as unknown as AgentRunner;
    const r = await guarded(runner).request(`${BASE}/api/products/acme/branches/fill`, { method: "POST" });
    expect(r.status).toBe(403);
    expect(ran).toEqual([]);

    const until = async (ok: () => boolean) => {
      for (let i = 0; i < 200 && !ok(); i++) await new Promise((done) => setTimeout(done, 25));
      expect(ok()).toBe(true);
    };
    // Asked while a server is up; two servers on one store run it once.
    const off = await Promise.all([watchFills(gtm, runner), watchFills(gtm, runner)]);
    await askForPeople(gtm, "acme");
    await until(() => ran.length > 0);
    await Promise.all(off.map((stop) => stop()));
    expect(ran).toEqual([card]);
    // Asked while none was: the next one to start does it.
    const next = (await agentIn()("branch_from_main", { product: "acme", name: "Farms", buyer: "Small farms", find: "Farmers who track animals on paper" })).card as string;
    await askForPeople(gtm, "acme");
    await (await watchFills(gtm, runner))();
    expect(ran).toContain(next);
    const kept = await gtm.store.all("select value from product_settings");
    expect(JSON.stringify(kept)).not.toContain(KEY);
  });
});

describe("a person's yes over the API", () => {
  const post = (path: string, method: string, body: unknown, headers: Record<string, string> = {}) => guarded().request(`${BASE}${path}`, { method, headers: { "x-tract-key": KEY, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const flags = async (product = "acme") => (await gtm.activity.list(product)).filter((e) => e.who === "Not the app").map((e) => e.said);

  it("every write route says whether it is one", () => {
    const writes = guarded()
      .routes.filter((r) => r.method !== "GET" && r.method !== "ALL")
      .map((r) => `${r.method} ${r.path}`);
    const yes = Object.keys(YESES);
    const not = Object.values(NOT_A_YES).flat();
    expect(yes.filter((r) => not.includes(r))).toEqual([]);
    // A new route here? Put it in YESES or NOT_A_YES (src/server/http.ts).
    expect([...new Set(writes)].filter((r) => !yes.includes(r) && !not.includes(r))).toEqual([]);
    // And nothing listed that's gone.
    expect([...yes, ...not].filter((r) => !writes.includes(r))).toEqual([]);
  });
  it("is flagged on the product when it decides a suggestion, drops a fact, chooses words or lets a change go", async () => {
    const p = await gtm.truth.propose("acme", "rule", { scope: "global", kind: "note", value: "Say the price first." }, "Asked for", "Codex");
    expect((await post(`/api/proposals/${p.id}`, "POST", { decision: "accepted" })).status).toBe(200);
    expect((await flags())[0]).toMatch(/^A suggestion was decided/);
    const fact = (await gtm.truth.offer("acme")).claims[0]?.id ?? "";
    expect((await post(`/api/products/acme/claims/${fact}`, "DELETE", {})).status).toBe(200);
    expect((await flags())[0]).toMatch(/^A fact was dropped/);
    await gtm.assets.suggest("acme", "hello", { kind: "post", title: "", body: "We ship client sites.", why: "First words", by: "Codex" });
    expect((await post("/api/products/acme/assets/hello/suggestion", "POST", { accept: true })).status).toBe(200);
    expect((await flags())[0]).toMatch(/^Suggested words were decided/);
    const c = await gtm.changes.propose("acme", { title: "Carry the ref", change: "Carry ?ref= through checkout", why: "", by: "Codex" });
    expect((await post(`/api/changes/${c.id}`, "DELETE", {})).status).toBe(200);
    expect((await flags())[0]).toMatch(/^A change to the code was turned down/);
    expect(await flags("birch")).toEqual([]);
  });
  it("is flagged on every product when it makes a key that can say yes for the person", async () => {
    const body = { public: (await makeKey()).public };
    expect((await post("/api/key", "POST", body, { "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", origin: BASE })).status).toBe(200);
    expect(await flags()).toEqual([]);
    expect((await post("/api/key", "POST", body)).status).toBe(200);
    expect((await flags())[0]).toMatch(/^A key that can say yes/);
    expect(await flags("birch")).toHaveLength(1);
  });
});

describe("the protocol's door beside the app's", () => {
  it("answers another host with a key and never shows the launch key, while /api refuses other sites", async () => {
    const app = guarded();
    const { token } = await gtm.statements.addKey({ name: "Helper", is: "agent" });
    const ask = (path: string, method: string, body?: unknown, headers: Record<string, string> = {}) => app.request(`${BASE}${path}`, { method, headers: { host: "tract.example", origin: "https://elsewhere.example", "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const auth = { authorization: `Bearer ${token}` };
    const say = [{ id: "h1", space: "acme", is: "think", says: "Too long.", about: "acme" }];
    const answers = await Promise.all([
      ask("/tract/v0", "GET"),
      ask("/tract/v0/", "GET"),
      ask("/tract/v0/anything", "GET"),
      ask("/tract/v0/anything", "GET", undefined, auth),
      ask("/tract/v0/look", "OPTIONS"),
      ask("/tract/v0/look", "POST", {}),
      ask("/tract/v0/look", "POST", {}, { authorization: `Bearer ${KEY}` }),
      ask("/tract/v0/look", "POST", {}, auth),
      ask("/tract/v0/look", "POST", { at: "acme" }, auth),
      ask("/tract/v0/look", "POST", { at: "nope" }, auth),
      ask("/tract/v0/look", "POST", { at: 7 }, auth),
      ask("/tract/v0/say", "POST", { say }, auth),
      ask("/tract/v0/say", "POST", { say: "no" }, auth),
    ]);
    expect(answers.map((r) => r.status).slice(5, 9)).toEqual([401, 401, 200, 200]);
    for (const r of answers) expect(`${JSON.stringify([...r.headers])}${await r.text()}`).not.toContain(KEY);
    // The app's own API: neither another host nor another site, whatever key it carries.
    const own = { "x-tract-key": KEY, ...auth };
    expect((await ask("/api/key", "POST", { public: "x".repeat(60) }, own)).status).toBe(403);
    expect((await ask("/api/key", "POST", { public: "x".repeat(60) }, { ...own, host: "127.0.0.1:4871" })).status).toBe(403);
    expect((await ask("/api/state", "GET", undefined, { ...own, host: "127.0.0.1:4871", "sec-fetch-site": "cross-site" })).status).toBe(403);
    // A door key isn't the app's.
    expect((await ask("/api/state", "GET", undefined, { ...auth, host: "127.0.0.1:4871" })).status).toBe(403);
  });
});

describe("the CLI inside an agent harness", () => {
  const tmp = mkdtempSync(join(tmpdir(), "tract-holes-"));
  const STORE = join(tmp, "tract.pg");
  const claude = join(tmp, "claude");
  const claudeRan = join(tmp, "claude.log");
  const gh = fakeGh();
  const BASE_ENV = { ...withoutHarness(process.env), XDG_DATA_HOME: join(tmp, "data"), XDG_STATE_HOME: join(tmp, "state"), TRACT_STORE: STORE, TRACT_DB: join(tmp, "tract.db"), TRACT_YOU: join(tmp, "you.tract"), TRACT_CLAUDE: claude, TRACT_GH: gh.log.replace(/log$/, "gh"), PATH: `${gh.log.replace(/\/log$/, "")}:${process.env.PATH ?? ""}`, TRACT_PULLS: "off", TRACT_PROVE: "off", TRACT_LAUNCHCTL: "off", TRACT_STORE_IDLE_MS: "3000" };
  const cli = (cwd: string, env: Record<string, string>, ...args: string[]) => {
    const r = spawnSync(process.execPath, [BIN, ...args], { cwd, env: { ...BASE_ENV, ...env }, encoding: "utf8", timeout: 60_000 });
    return { code: r.status, all: `${r.stdout}${r.stderr}` };
  };
  const inClaude = { CLAUDECODE: "1" };
  const birch = repoOf("birch");
  const { dir: shop } = kitshop();
  const stored = async <T>(f: (g: Gtm) => Promise<T>): Promise<T> => {
    const g = await createGtm(await connectStore(STORE, { sqlite: join(tmp, "tract.db") }));
    try {
      return await f(g);
    } finally {
      await g.close();
    }
  };
  beforeAll(async () => {
    writeFileSync(claude, `#!/bin/sh\necho "$@" >> "${claudeRan}"\necho "1.0.0"\n`);
    chmodSync(claude, 0o755);
    await stored(async (g) => {
      await g.truth.register(birch);
      await g.truth.register(shop);
      await g.signal.addSignal(person("birch", "Ana", "Can I export it to a spreadsheet?"));
      await g.assets.save("birch", "launch-post", { kind: "post", body: "Birch keeps your records." });
      await g.budget.setDaily(0);
    });
  }, 60_000);
  afterAll(() => stopHost(STORE));

  it("doesn't start a paid run, and says what the agent can do instead", { timeout: 120_000 }, () => {
    for (const args of [["build", "dark mode"], ["change", "carry the ref through checkout"], ["change", "--why", "x", "carry it"]]) {
      expect(personOnly(args[0] ?? "", args.slice(1))).not.toBeNull();
      const r = cli(shop, inClaude, ...args);
      expect(r.code).toBe(1);
      expect(r.all).toMatch(/paid run.*is the person's call.*propose_code_change/s);
    }
    for (const args of [["build"], ["changes"], ["changes", "--card", "home"]]) expect(personOnly(args[0] ?? "", args.slice(1))).toBeNull();
  });
  it("and a person's own run waits for the day's budget", { timeout: 120_000 }, () => {
    const r = cli(shop, {}, "change", "Carry the ref through checkout");
    expect(r.all).toMatch(/for agent work across every product is spent/);
    expect(r.code).toBe(1);
    // Asked its version at most, never started on the work.
    expect((existsSync(claudeRan) ? readFileSync(claudeRan, "utf8") : "").split("\n").filter((l) => l && l !== "--version")).toEqual([]);
  });
  it("doesn't read the people of a product it isn't in", { timeout: 180_000 }, () => {
    for (const args of [["people", "birch", "--json"], ["people", "birch"], ["said", "Ana replied", "--product", "birch"]]) {
      const r = cli(shop, inClaude, ...args);
      expect(r.code, args.join(" ")).toBe(1);
      expect(r.all).toMatch(/can't read who birch's people are/);
      expect(r.all).not.toContain("example.com");
    }
    // Nor from no product's repo at all.
    expect(cli(tmp, inClaude, "people", "birch").code).toBe(1);
    for (const args of [["branches", "birch", "--json"], ["status"]]) {
      const r = cli(shop, inClaude, ...args);
      expect(r.code, r.all).toBe(0);
      expect(r.all).not.toMatch(/Ana|spreadsheet/);
    }
    expect(cli(birch, inClaude, "people", "--json").all).toContain("ana@example.com");
    expect(cli(shop, {}, "people", "birch", "--json").all).toContain("ana@example.com");
  });
  it("records what it says under its own name", { timeout: 180_000 }, async () => {
    expect(cli(birch, inClaude, "outcomes", "add", "launch-post", "signup", "2").code).toBe(0);
    const said = cli(birch, inClaude, "said", "Ana signed up", "--ref", "launch-post");
    expect(said.all).toMatch(/Recorded .* from Ana/);
    expect(cli(birch, {}, "outcomes", "add", "launch-post", "visit").code).toBe(0);
    expect(cli(shop, inClaude, "outcomes", "add", "launch-post", "signup", "--product", "birch").all).toMatch(/can't change "birch"/);
    await stored(async (g) => {
      const all = (await g.outcomes.list("birch", {})).map((o) => `${o.kind} ${o.value} ${o.createdBy} ${o.source}`).sort();
      expect(all).toEqual(["signup 1 Claude Code Claude Code", "signup 2 Claude Code Claude Code", "visit 1 you you"]);
      expect((await g.relationships("birch"))[0]?.stage).toBe("tried");
    });
  });
});
