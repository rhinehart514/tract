// Starts Tract for the browser tests against a throwaway copy of the Strelva fixture: its own
// database, its own repo folder, its own port, and no agent (requests wait, as with no Claude installed).
// Nothing here touches your real data.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KEY, PORT } from "../playwright.config.ts";
import { stopHost } from "../src/shared/storehost.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const run = fileURLToPath(new URL("./.run/", import.meta.url));
// The last run's store host may still hold its folder for a moment: stop it before the folder goes.
await stopHost(`${run}tract.pg`);
rmSync(run, { recursive: true, force: true });
mkdirSync(`${run}strelva`, { recursive: true });
cpSync(`${root}tests/fixtures/strelva`, `${run}strelva`, { recursive: true });
execFileSync("git", ["init", "-q"], { cwd: `${run}strelva` });
writeFileSync(`${run}you.tract`, "");

const server = spawn(process.execPath, ["bin/tract.mjs", "open", "--no-open"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, TRACT_DB: `${run}tract.db`, TRACT_STORE: `${run}tract.pg`, TRACT_STORE_IDLE_MS: "5000", TRACT_PORT: String(PORT), TRACT_YOU: `${run}you.tract`, TRACT_CLAUDE: "tract-test-no-agent", TRACT_LAUNCH_KEY: KEY, TRACT_COUNT_CHECK: "off" },
});
const stop = () => server.kill();
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
server.on("exit", (code) => process.exit(code ?? 0));
