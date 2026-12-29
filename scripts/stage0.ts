// `pnpm stage0 [ref]`: keep a trusted build of Cofork beside its data, a checkout of `ref` (origin/main
// by default: what passed the gate and merged). When the code being changed can't start, Cofork's tools
// run this one instead (src/mcp/front.ts), so a broken Cofork never takes away the tools to fix it with.
// Run it again to move stage0 forward.

import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stage0Dir } from "../src/shared/store.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ref = process.argv[2] ?? "origin/main";
const dir = stage0Dir();

const run = (cmd: string, args: string[], cwd = ROOT): void => {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (r.status !== 0) {
    process.stderr.write(`stage0: \`${cmd} ${args.join(" ")}\` failed; stage0 is as it was.\n`);
    process.exit(1);
  }
};

if (ref.startsWith("origin/")) spawnSync("git", ["fetch", "--quiet", "origin"], { cwd: ROOT, stdio: "inherit" });
const commit = spawnSync("git", ["rev-parse", "--short=10", `${ref}^{commit}`], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
if (!commit) {
  process.stderr.write(`stage0: no commit called ${ref}.\n`);
  process.exit(1);
}
if (existsSync(join(dir, ".git"))) run("git", ["checkout", "--quiet", "--detach", "--force", commit], dir);
else run("git", ["worktree", "add", "--quiet", "--detach", dir, commit]);
run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline", "--silent"], dir);
writeFileSync(join(dir, ".stage0.json"), `${JSON.stringify({ ref, commit, at: new Date().toISOString() })}\n`);
process.stdout.write(`stage0 is ${commit} (${ref}) at ${dir}. Cofork's tools run it when this checkout's code can't start.\n`);
