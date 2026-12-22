// `pnpm loop-speed`: how long a saved change takes to reach the Tract you're using, per path:
//   - a screen: `pnpm dev`'s page shows the edit, and whether what was on screen stayed (no full reload);
//   - the server: `pnpm dev`'s server answers again from the edited code;
//   - Tract's tools: `tract mcp` tells the agent its tools changed, and lists the edited one.
// Each path edits one line in this checkout, waits for it to show, and puts the line back. It runs on
// its own store in a temp folder and free ports, and stops everything it started.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { stopHost } from "../src/shared/storehost.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "tract-loop-"));
const STORE = join(tmp, "tract.pg");
const env = { ...process.env, TRACT_STORE: STORE, TRACT_DB: join(tmp, "tract.db"), TRACT_YOU: join(tmp, "you.tract"), TRACT_CLAUDE: "tract-no-agent", TRACT_PULLS: "off", TRACT_PAGE_PICTURES: "off" };
writeFileSync(join(tmp, "you.tract"), "");
const children: ChildProcess[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const free = (): Promise<number> =>
  new Promise((r) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => r(port));
    });
  });
const until = async (ok: () => boolean | Promise<boolean>, ms = 30_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!(await ok())) {
    if (Date.now() > end) throw new Error("timed out");
    await sleep(10);
  }
};

// Edit one line, time until `shows`, put it back (and wait for that to land too).
const edit = async (file: string, from: string, to: string, shows: () => boolean | Promise<boolean>, back: () => boolean | Promise<boolean>): Promise<number> => {
  const path = join(ROOT, file);
  const was = readFileSync(path, "utf8");
  if (!was.includes(from)) throw new Error(`${file} no longer has ${from}`);
  const t0 = performance.now();
  writeFileSync(path, was.replace(from, to));
  try {
    await until(shows);
    return Math.round(performance.now() - t0);
  } finally {
    writeFileSync(path, was);
    await until(back).catch(() => undefined);
  }
};

const say = (line: string) => void process.stdout.write(`${line}\n`);
try {
  // ---------------------------------------------------------------- Tract's tools
  const mcp = spawn(process.execPath, [join(ROOT, "bin", "tract.mjs"), "mcp"], { cwd: ROOT, env, stdio: ["pipe", "pipe", "ignore"] });
  children.push(mcp);
  let lines: string[] = [];
  let buf = "";
  mcp.stdout.setEncoding("utf8");
  mcp.stdout.on("data", (c: string) => {
    buf += c;
    const parts = buf.split("\n");
    buf = parts.pop() ?? "";
    lines.push(...parts.filter(Boolean));
  });
  let id = 0;
  const call = async (method: string, params: unknown = {}): Promise<{ result?: { tools?: { name: string; title?: string }[] } }> => {
    const i = ++id;
    mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: i, method, params })}\n`);
    let hit: string | undefined;
    await until(() => !!(hit = lines.find((l) => l.includes(`"id":${i},`) || l.endsWith(`"id":${i}}`))));
    return JSON.parse(hit ?? "{}") as { result?: { tools?: { name: string; title?: string }[] } };
  };
  await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "loop-speed", version: "1" } });
  mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  await call("tools/list");
  const changed = () => lines.some((l) => l.includes("notifications/tools/list_changed"));
  const titleNow = async () => (await call("tools/list")).result?.tools?.find((t) => t.name === "list_products")?.title ?? "";
  const tools = await edit(
    "src/mcp/server.ts",
    'title: "List products",',
    'title: "List products (loop-speed)",',
    async () => changed() && (await titleNow()).includes("loop-speed"),
    async () => {
      lines = lines.filter((l) => !l.includes("list_changed"));
      return changed() || !(await titleNow()).includes("loop-speed");
    },
  );
  say(`Tract's tools: ${tools}ms from save to the agent told its tools changed, and listing the edited one (before: only after restarting Claude Code)`);
  mcp.kill();

  // ---------------------------------------------------------------- pnpm dev: the server, then a screen
  const api = await free();
  const web = await free();
  const dev = spawn(process.execPath, ["scripts/dev.ts"], { cwd: ROOT, env: { ...env, TRACT_PORT: String(api), TRACT_WEB_PORT: String(web) }, stdio: "ignore", detached: true });
  children.push(dev);
  const runDir = join(tmp, "run");
  const apps = (): number[] => {
    try {
      return readdirSync(runDir).flatMap((f) => {
        const r = JSON.parse(readFileSync(join(runDir, f), "utf8")) as { role: string; pid: number };
        return r.role === "app" ? [r.pid] : [];
      });
    } catch {
      return [];
    }
  };
  await until(() => apps().length > 0, 60_000);
  const before = apps()[0];
  const server = await edit(
    "src/server/http.ts",
    "// Which code this server runs,",
    "// (loop-speed) Which code this server runs,",
    () => apps().some((p) => p !== before),
    () => true,
  );
  say(`The server: ${server}ms from save to answering from the edited code (before: a restart by hand)`);
  await until(() => apps().length === 1 && apps()[0] !== before, 30_000).catch(() => undefined);
  await sleep(1500); // the restart after putting the line back

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await until(async () => (await fetch(`http://127.0.0.1:${web}/`).catch(() => null))?.ok === true, 60_000);
  await page.goto(`http://127.0.0.1:${web}/`);
  await page.getByRole("heading", { name: "Portfolio", exact: true }).waitFor({ timeout: 60_000 }).catch(() => page.getByText("Portfolio").first().waitFor());
  await page.evaluate(() => ((window as unknown as { kept: number }).kept = 1));
  const screen = await edit(
    "web/src/views/PortfolioHome.tsx",
    '<h1 className="text-sm font-medium text-foreground">Portfolio</h1>',
    '<h1 className="text-sm font-medium text-foreground">Portfolio (loop-speed)</h1>',
    async () => (await page.getByText("Portfolio (loop-speed)").count()) > 0,
    async () => (await page.getByText("Portfolio (loop-speed)").count()) === 0,
  );
  const kept = await page.evaluate(() => (window as unknown as { kept?: number }).kept === 1);
  say(`A screen: ${screen}ms from save to the page showing it, ${kept ? "without reloading the page" : "BUT the page reloaded"} (before: pnpm build, about 1.5s, then a reload by hand)`);
  await browser.close();
  if (dev.pid) process.kill(-dev.pid);
} finally {
  for (const c of children) if (c.exitCode === null) c.kill();
  await stopHost(STORE).catch(() => undefined);
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
