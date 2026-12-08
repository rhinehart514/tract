// get_view's picture end to end, through the real MCP: the app tells the server where the person is
// looking (PUT view, as web/src/lib/seenview.ts does), an agent's `tract mcp` (a real child process on
// stdio, the way Claude Code runs it) calls get_view with picture: true, and gets back the cards in that
// view and a PNG of it taken from the running app (playwright.config.ts starts `tract open` through
// e2e/serve.ts, on this checkout's own port).
//
// The MCP client here is MCP's stdio wire format written out (newline-delimited JSON-RPC 2.0): the repo
// has the v2 server SDK only, and its client package isn't a dependency.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { rectOf, touches } from "../src/core/placement.ts";
import { connectStore } from "../src/shared/storehost.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// ------------------------------------------------------------------ a stdio MCP client

type Rpc = { jsonrpc: "2.0"; id?: number; result?: unknown; error?: { code: number; message: string } };
const mcpClient = (env: NodeJS.ProcessEnv) => {
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [join(ROOT, "bin/tract.mjs"), "mcp"], { cwd: `${RUN_DIR}strelva`, env, stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map<number, (r: Rpc) => void>();
  let buf = "";
  let err = "";
  child.stderr.on("data", (d: Buffer) => (err += d.toString()));
  child.stdout.on("data", (d: Buffer) => {
    buf += d.toString();
    for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line) as Rpc;
      if (typeof msg.id === "number") waiting.get(msg.id)?.(msg);
    }
  });
  let next = 1;
  const send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  const request = (method: string, params: object, timeoutMs = 60_000): Promise<unknown> => {
    const id = next++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} timed out. stderr: ${err.slice(-2000)}`)), timeoutMs);
      waiting.set(id, (r) => {
        clearTimeout(t);
        waiting.delete(id);
        if (r.error) reject(new Error(`${method}: ${r.error.message}`));
        else resolve(r.result);
      });
      send({ id, method, params });
    });
  };
  return {
    async start() {
      const init = (await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "tract-e2e", version: "0" } })) as { serverInfo: { name: string } };
      send({ method: "notifications/initialized" });
      return init;
    },
    tools: async () => ((await request("tools/list", {})) as { tools: { name: string }[] }).tools.map((t) => t.name),
    call: async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
      const r = (await request("tools/call", { name, arguments: args })) as { content: { text: string }[]; structuredContent?: T; isError?: boolean };
      if (r.isError) throw new Error(r.content[0]?.text);
      return r.structuredContent ?? (JSON.parse(r.content[0]?.text ?? "null") as T);
    },
    close: () => child.kill(),
  };
};

// A PNG's own header: its signature, then IHDR's width and height.
const pngSize = (file: string): { w: number; h: number } => {
  const b = readFileSync(file);
  expect([...b.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(b.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

type View = { open: boolean; viewport: { x: number; y: number; w: number; h: number; zoom: number } | null; inView: { id: string; size: [number, number] }[]; picture?: string; problem?: string };

let gtm: Gtm;
let mcp: ReturnType<typeof mcpClient>;
// Pictures land in the state folder: a throwaway one, so a run never writes into the real one.
const state = mkdtempSync(join(tmpdir(), "tract-e2e-state-"));

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  mcp = mcpClient({ ...process.env, TRACT_DB: `${RUN_DIR}tract.db`, TRACT_STORE: `${RUN_DIR}tract.pg`, TRACT_YOU: `${RUN_DIR}you.tract`, TRACT_CLAUDE: "tract-test-no-agent", XDG_STATE_HOME: state });
});
test.afterAll(async () => {
  mcp?.close();
});

test("get_view over a real `tract mcp` returns the cards in the person's view and a PNG of it", async ({ request }) => {
  test.setTimeout(120_000);
  const init = await mcp.start();
  expect(init.serverInfo.name).toBeTruthy();
  expect(await mcp.tools()).toContain("get_view");

  // The person looks at the board's top-left part, as the app reports it while they pan.
  const board = await gtm.truth.architecture("strelva");
  const placed = board.nodes.filter((n) => n.at);
  expect(placed.length).toBeGreaterThan(3);
  const xs = placed.map((n) => (n.at as [number, number])[0]);
  const ys = placed.map((n) => (n.at as [number, number])[1]);
  const viewport = { x: Math.min(...xs) - 40, y: Math.min(...ys) - 40, w: 1200, h: 700, zoom: 1 };
  // The app's own Origin is what lets the server picture the view (a request without one is never pictured).
  const put = await request.put("/api/products/strelva/view", { headers: { origin: `http://127.0.0.1:${PORT}` }, data: { page: "", mode: "run", layout: "map", viewport, screen: [1280, 800], selection: [], card: null } });
  expect(put.ok()).toBe(true);

  const v = await mcp.call<View>("get_view", { product: "strelva", picture: true });
  expect(v.open).toBe(true);
  expect(v.viewport).toEqual(viewport);

  // The cards listed are exactly the board's cards that touch the view, at their real sizes.
  const rect = { at: [viewport.x, viewport.y] as [number, number], size: [viewport.w, viewport.h] as [number, number] };
  const want = board.nodes.filter((n) => touches(rectOf(n), rect, 0)).map((n) => n.id).sort();
  expect(want.length).toBeGreaterThan(0);
  expect(v.inView.map((c) => c.id).sort()).toEqual(want);
  for (const c of v.inView) expect(c.size).toEqual(rectOf(board.nodes.find((n) => n.id === c.id) ?? { id: "", kind: "note", label: "" }).size);

  // A real PNG of the board at the person's screen size, in the throwaway state folder.
  expect(v.problem ?? null).toBeNull();
  expect(v.picture?.startsWith(join(state, "tract", "views"))).toBe(true);
  const { w, h } = pngSize(v.picture as string);
  // The board fills the screen but for the top bar and the side panel.
  expect(w).toBeGreaterThan(600);
  expect(w).toBeLessThanOrEqual(1280);
  expect(h).toBeGreaterThan(400);
  expect(h).toBeLessThanOrEqual(800);
  // Not a blank frame: a board with cards on it compresses to well over a few kilobytes.
  expect(statSync(v.picture as string).size).toBeGreaterThan(20_000);

  // Taking it didn't post its own view over the person's.
  expect((await gtm.views.latest("strelva"))?.viewport).toEqual(viewport);
});
