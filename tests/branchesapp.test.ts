// get_branches over the wire, as a harness that draws MCP Apps (T3 Code) sees it: the tool points at
// the branches view, the view is served as an MCP App page, and the result carries the read model
// the view draws, what waits on the person first. People stay with their own product.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { blockedOf } from "../src/core/market.ts";
import { localDay } from "../src/core/dates.ts";
import { BRANCHES_VIEW, VIEW_MIME } from "../src/mcp/market.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

type Msg = { jsonrpc: "2.0"; id?: number; method?: string; params?: unknown; result?: Record<string, unknown>; error?: { message: string } };

// A harness on the other end of the server: JSON-RPC in memory, the same messages stdio carries.
const harness = async (gtm: Gtm, o: { product?: string } = {}) => {
  const server = buildServer(gtm, o);
  const waiting = new Map<number, (m: Msg) => void>();
  const transport = {
    onmessage: undefined as undefined | ((m: Msg) => void),
    onclose: undefined as undefined | (() => void),
    onerror: undefined as undefined | ((e: Error) => void),
    start: () => Promise.resolve(),
    close: () => Promise.resolve(),
    send: (m: Msg) => {
      if (m.id !== undefined && !m.method) waiting.get(m.id)?.(m);
      return Promise.resolve();
    },
  };
  await server.connect(transport as never);
  let next = 1;
  const request = (method: string, params: unknown = {}) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = next++;
      waiting.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result ?? {})));
      transport.onmessage?.({ jsonrpc: "2.0", id, method, params });
    });
  await request("initialize", { protocolVersion: "2025-06-18", capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [VIEW_MIME] } } }, clientInfo: { name: "t3-code", version: "0" } });
  transport.onmessage?.({ jsonrpc: "2.0", method: "notifications/initialized" });
  return request;
};

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
let gtm: Gtm;
let dir: string;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  dir = mkdtempSync(join(tmpdir(), "tract-branchesapp-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const f = join(dir, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${P}`));
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "First");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

// A branch with no prediction and one person who said something, pinned to its own card.
const landlords = async () => {
  const id = await gtm.truth.addPage(P, "Landlords", false);
  const arch = await gtm.truth.architecture(P);
  await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, { id: "landlord-list", kind: "audience", label: "Landlords who lose leases", status: "idea", find: "landlords who lose leases" }] });
  const { signal } = await gtm.signal.addSignal({ product: P, kind: "person", title: "Loses leases", evidence: "Our leases live in five inboxes", sourceName: "Reddit", sourceUrl: "https://reddit.example/r/landlord/1", themes: ["leases"], observedAt: localDay(), entity: { kind: "person", name: "Dee", email: "dee@shop.test" } });
  await gtm.truth.linkEvidence(P, "landlord-list", signal.id);
  return id;
};

describe("get_branches as an MCP App", () => {
  it("points at the branches view, and serves it as an MCP App page", async () => {
    const call = await harness(gtm);
    const { tools } = (await call("tools/list")) as { tools: { name: string; _meta?: Record<string, unknown> }[] };
    const tool = tools.find((t) => t.name === "get_branches");
    expect(tool?._meta).toMatchObject({ ui: { resourceUri: BRANCHES_VIEW }, "ui/resourceUri": BRANCHES_VIEW });
    const { contents } = (await call("resources/read", { uri: BRANCHES_VIEW })) as { contents: { uri: string; mimeType: string; text: string }[] };
    expect(contents[0]).toMatchObject({ uri: BRANCHES_VIEW, mimeType: "text/html;profile=mcp-app" });
    // The page speaks MCP Apps and reaches nothing outside the host.
    expect(contents[0]?.text).toContain('"ui/initialize"');
    expect(contents[0]?.text).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|<script src=|<link [^>]*href="http/);
    // It never calls a tool: whatever it could call, an agent could too.
    expect(contents[0]?.text).not.toContain("tools/call");
  });

  it("leads with what waits on the person, and carries the read model the view draws", async () => {
    const id = await landlords();
    const call = await harness(gtm);
    const r = (await call("tools/call", { name: "get_branches", arguments: { product: P } })) as { content: { text: string }[]; structuredContent: Record<string, unknown> };
    const text = JSON.parse(r.content[0]?.text ?? "{}") as Record<string, unknown>;
    // What an agent reads starts with the decisions; every field it had before is still there.
    expect(Object.keys(text).slice(0, 3)).toEqual(["says", "decisions", "calibration"]);
    expect(text.says).toBe("1 thing waits on you.");
    const branch = (text.branches as Record<string, unknown>[]).find((b) => b.id === id);
    for (const k of ["id", "name", "main", "open", "status", "promise", "price", "buyers", "prediction", "people", "stages", "results", "n", "since", "verdict", "directional", "mergeable", "recommend"]) expect(branch).toHaveProperty(k);
    expect(branch?.persons).toEqual([expect.objectContaining({ name: "Dee", stage: "asked", said: "Our leases live in five inboxes" })]);
    // The view's model: main in the middle of the lanes, a link to the app, and an as-of stamp.
    const view = r.structuredContent as { lanes: { id: string; main: boolean; persons: unknown[] | null }[]; decisions: { id: string; text: string }[]; link: string; asOf: string; calibration: { says: string }; untrusted: string };
    expect(view.decisions).toEqual([{ id, text: "Write what you expect from Landlords", tone: "warn" }]);
    expect(view.lanes.map((l) => l.id)).toContain(id);
    expect(view.link).toMatch(/#\/p\/alpha$/);
    expect(view.asOf).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
    expect(view.calibration.says).toMatch(/No prediction has reached its date yet/);
    expect(view.untrusted).toMatch(/untrusted/);
  });

  it("leaves people out for an agent bound to another product", async () => {
    await landlords();
    const call = await harness(gtm, { product: "someone-else" });
    const r = (await call("tools/call", { name: "get_branches", arguments: { product: P } })) as { content: { text: string }[]; structuredContent: { lanes: { persons: unknown }[] } };
    expect(r.structuredContent.lanes.every((l) => l.persons === null)).toBe(true);
    const text = JSON.parse(r.content[0]?.text ?? "{}") as { branches: { persons: unknown }[]; personsNote?: string };
    expect(text.branches.every((b) => b.persons === null)).toBe(true);
    expect(text.personsNote).toMatch(/another product/);
    expect(r.content[0]?.text).not.toContain("Dee");
  });
});

describe("drafts that can't go out", () => {
  it("count against the branch their copy belongs to, or main", () => {
    const pages = [{ id: "main" }, { id: "landlords" }];
    const assets = [{ id: "a", gtm: "landlords" }, { id: "b", gtm: null }, { id: "c", gtm: "gone" }];
    const checks = [
      { level: "fail" as const, asset: "a", detail: "Copy a: names no community; first touch" },
      { level: "fail" as const, asset: "b", detail: "Too long" },
      { level: "fail" as const, asset: "c", detail: "Too long" },
      { level: "warn" as const, asset: "a", detail: "Soft" },
      { level: "fail" as const, asset: null, detail: "No stop rule" },
    ];
    expect(blockedOf(checks, assets, pages)).toEqual({ landlords: { n: 1, why: "names no community" }, main: { n: 2, why: "Too long" } });
  });
});
