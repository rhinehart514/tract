// `pnpm dev`: Cofork from this checkout, updating as it's changed, beside the Cofork you use.
//   - screens: Vite serves the app, and an edit swaps in place, keeping what's open (HMR, Fast Refresh);
//   - the server: restarts on every save of a file it imports (node --watch), with the same launch
//     key, so the open page keeps working; the page's live feed reconnects and refetches on its own;
//   - it's a dev build (TRACT_DEV=1): it writes a dev copy of each .tract file, never the real one,
//     until you run `cofork promote` in that repo; it runs no agents and no schedules.
// Ports: TRACT_PORT for the server (4327), TRACT_WEB_PORT for the page (5173). One per worktree.
// Ctrl-C stops both.

import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const api = process.env.TRACT_PORT ?? "4327";
const web = process.env.TRACT_WEB_PORT ?? "5173";
const env = { ...process.env, TRACT_DEV: "1", TRACT_PORT: api, TRACT_PULLS: "off", TRACT_LAUNCH_KEY: randomBytes(24).toString("base64url") };

const children: ChildProcess[] = [
  spawn(process.execPath, ["--watch", "--watch-preserve-output", "src/cli.ts", "open", "--no-open"], { cwd: ROOT, env, stdio: "inherit" }),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--config", "web/vite.config.ts", "--host", "127.0.0.1", "--port", web, "--strictPort"], { cwd: ROOT, env, stdio: "inherit" }),
];
process.stdout.write(`Dev Cofork: http://127.0.0.1:${web}  (server on ${api}; writes go to a dev copy until \`cofork promote\`)\n`);

const stop = () => {
  for (const c of children) if (c.exitCode === null) c.kill();
  process.exit(0);
};
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, stop);
for (const c of children) c.on("exit", stop);
