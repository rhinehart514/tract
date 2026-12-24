// `pnpm check`, the gate: typecheck, lint, unit tests, build, then the browser tests.
// Types and the build go first: they take seconds, and the browser tests run the built app. Lint, unit
// tests and browser tests don't touch each other's files, so a machine with cores to spare runs them
// together; a small one (CI's runners) or a busy one (another checkout's gate) runs them in turn. Every step runs even after a failure, so one
// run lists everything there is to fix.

import { spawn } from "node:child_process";
import { availableParallelism, loadavg } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const failed: string[] = [];

const step = async (name: string): Promise<boolean> => {
  const started = Date.now();
  const { code, output } = await new Promise<{ code: number; output: string }>((resolve) => {
    const chunks: Buffer[] = [];
    const child = spawn("pnpm", ["run", name], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.stderr.on("data", (c: Buffer) => chunks.push(c));
    child.on("error", (e) => resolve({ code: 1, output: String(e) }));
    child.on("close", (c) => resolve({ code: c ?? 1, output: Buffer.concat(chunks).toString("utf8") }));
  });
  if (code !== 0) failed.push(name);
  process.stdout.write(`\n> ${name} (${code === 0 ? "passed" : "FAILED"} in ${((Date.now() - started) / 1000).toFixed(1)}s)\n${output}`);
  return code === 0;
};

const started = Date.now();
await step("typecheck");
const built = await step("build");
// Without a build the browser tests would run the last one, and pass or fail for the wrong reason.
const rest = ["lint", "test", ...(built ? ["e2e"] : [])];
const cores = availableParallelism();
if (cores >= 10 && (loadavg()[0] ?? 0) < cores) await Promise.all(rest.map(step));
else for (const name of rest) await step(name);
if (!built) failed.push("e2e (not run: the build failed)");

process.stdout.write(`\ncheck: ${failed.length ? `FAILED: ${failed.join(", ")}` : "everything passed"} (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
process.exitCode = failed.length ? 1 : 0;
