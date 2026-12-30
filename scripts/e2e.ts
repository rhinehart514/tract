// `pnpm e2e`: every browser spec file at once, a few at a time. Run one after another the suite spends
// most of its time waiting on pages, so files run side by side, each through its own `playwright test`
// with its own server, store and repo copy (E2E_SLOT and E2E_PORT, read by playwright.config.ts).
// With arguments it is plain `playwright test`, for one file, one test or updating screenshots.

import { spawn, spawnSync } from "node:child_process";
import { readdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { runTemp } from "./runtemp.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = fileURLToPath(new URL("../node_modules/@playwright/test/cli.js", import.meta.url));

// Every child inherits the run's temp folder, and it goes however this process ends normally.
process.on("exit", runTemp());

const args = process.argv.slice(2);
if (args.length > 0) process.exit(spawnSync(process.execPath, [CLI, "test", ...args], { cwd: ROOT, stdio: "inherit" }).status ?? 1);

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close(() => {
        if (a && typeof a === "object") resolve(a.port);
        else reject(new Error("no free port"));
      });
    });
  });

const run = async (file: string): Promise<boolean> => {
  const slot = file.replace(/\.spec\.ts$/, "");
  const port = await freePort();
  const started = Date.now();
  const { code, output } = await new Promise<{ code: number; output: string }>((resolve) => {
    const chunks: Buffer[] = [];
    const child = spawn(process.execPath, [CLI, "test", `e2e/${file}`, "--reporter=list"], { cwd: ROOT, env: { ...process.env, E2E_SLOT: slot, E2E_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.stderr.on("data", (c: Buffer) => chunks.push(c));
    child.on("error", (e) => resolve({ code: 1, output: String(e) }));
    child.on("close", (c) => resolve({ code: c ?? 1, output: Buffer.concat(chunks).toString("utf8") }));
  });
  process.stdout.write(`\n> ${file} (${code === 0 ? "passed" : "FAILED"} in ${((Date.now() - started) / 1000).toFixed(1)}s)\n${output}`);
  return code === 0;
};

// Leaves cores free for whatever else the machine is doing. The biggest files start first, so none is left running alone at the end.
const limit = Math.min(6, Math.max(1, Math.floor(availableParallelism() / 2)));
const files = readdirSync(`${ROOT}e2e`).filter((f) => f.endsWith(".spec.ts"));
const queue = files.sort((a, b) => statSync(`${ROOT}e2e/${b}`).size - statSync(`${ROOT}e2e/${a}`).size);
rmSync(`${ROOT}test-results`, { recursive: true, force: true });
const total = queue.length;
const failed: string[] = [];
const started = Date.now();
await Promise.all(
  Array.from({ length: limit }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) if (!(await run(f))) failed.push(f);
  }),
);
process.stdout.write(`\ne2e: ${failed.length ? `FAILED in ${failed.sort().join(", ")}` : `all ${total} spec files passed`} (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
process.exitCode = failed.length ? 1 : 0;
