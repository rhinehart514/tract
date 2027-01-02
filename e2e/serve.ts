// Starts Tract for the browser tests against a throwaway copy of the Strelva fixture: its own
// database, its own repo folder, its own port, and no agent (requests wait, as with no Claude installed).
// Nothing here touches your real data.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { KEY, PORT, RUN_DIR as run } from "../playwright.config.ts";
import { makeCaptain } from "../scripts/democaptain.ts";
import { makeHome } from "../scripts/demohome.ts";
import { makeSample } from "../scripts/demoproduct.ts";
import { stopHost } from "../src/shared/storehost.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
// The last run's store host may still hold its folder for a moment: stop it before the folder goes.
await stopHost(`${run}tract.pg`);
rmSync(run, { recursive: true, force: true });
mkdirSync(`${run}strelva`, { recursive: true });
cpSync(`${root}tests/fixtures/strelva`, `${run}strelva`, { recursive: true });
execFileSync("git", ["init", "-q"], { cwd: `${run}strelva` });
writeFileSync(`${run}you.tract`, "");
// Never the GitHub anybody here is signed in to: nothing a test says yes to can leave this computer.
mkdirSync(`${run}bin`);
for (const p of ["gh", "vercel", "wrangler"]) writeFileSync(`${run}bin/${p}`, "#!/bin/sh\necho \"No account here.\"\nexit 1\n", { mode: 0o755 });

// Projects to find, only where a spec is about finding them: everywhere else this computer has none.
mkdirSync(`${run}home`);
// That one starts from an empty folder too: where it starts is brought in by itself, and nobody new has any.
const fresh = process.env.E2E_SLOT === "found";
if (fresh) makeHome(`${run}home`);
mkdirSync(`${run}empty`);
// The one about the whole product has made-up answers from GitHub, Claude Code and T3 Code. The captain's
// has a stand-in for Claude Code that answers as it would. Everywhere else none of them is asked.
const pretend = process.env.E2E_SLOT === "whole" ? makeSample(run).env : process.env.E2E_SLOT === "captain" ? makeCaptain(run).env : { TRACT_CLAUDE: "tract-test-no-agent", TRACT_T3: "tract-test-no-t3" };

const server = spawn(process.execPath, [`${root}bin/tract.mjs`, "open", "--no-open"], {
  cwd: fresh ? `${run}empty` : root,
  stdio: "inherit",
  env: { ...process.env, PATH: `${run}bin${delimiter}${process.env.PATH ?? ""}`, TRACT_DB: `${run}tract.db`, TRACT_STORE: `${run}tract.pg`, TRACT_STORE_IDLE_MS: "5000", TRACT_PORT: String(PORT), TRACT_YOU: `${run}you.tract`, TRACT_FOLDER: `${run}businesses`, ...pretend, TRACT_LAUNCH_KEY: KEY, TRACT_HOME: `${run}home` },
});
const stop = () => server.kill();
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
server.on("exit", (code) => process.exit(code ?? 0));
