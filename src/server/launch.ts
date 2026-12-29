// The app on demand: an agent (through cofork mcp) or a command can ask for the board,
// and if nothing answers on the port yet, it starts the app in the background. What the server
// prints (its jobs, their failures) goes to a log under XDG_STATE_HOME, not into the void.

import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Gtm } from "../app.ts";
import { GtmError } from "../shared/errors.ts";

const CLI = fileURLToPath(new URL("../cli.ts", import.meta.url));

export const appUrl = (port = Number(process.env.TRACT_PORT ?? process.env.GTM_PORT ?? 4317)): string => `http://127.0.0.1:${port}`;

// A link that opens the board on one product, with one block selected and in view.
export const boardLink = (product: string, block?: string): string => `${appUrl()}/#/p/${encodeURIComponent(product)}${block ? `/b/${encodeURIComponent(block)}` : ""}`;

// Where Cofork keeps what it did while nobody watched: ~/.local/state/tract (XDG_STATE_HOME wins).
export const stateDir = (): string => join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "tract");
export const serverLog = (): string => join(stateDir(), "server.log");

// Over this, the log keeps only its newest part.
export const LOG_MAX_BYTES = 1024 * 1024;
const LOG_KEEP_BYTES = 256 * 1024;

// Trims a log over `max` to its newest `keep` bytes, starting at a whole line.
export const trimLog = (path: string, max = LOG_MAX_BYTES, keep = LOG_KEEP_BYTES): boolean => {
  if (!existsSync(path) || statSync(path).size <= max) return false;
  const text = readFileSync(path).subarray(-keep).toString("utf8");
  writeFileSync(path, `… older lines trimmed\n${text.slice(text.indexOf("\n") + 1)}`);
  return true;
};

// Appends to a log under the state folder, trimming it first when it grew too big.
export const openLog = (path: string): number => {
  mkdirSync(dirname(path), { recursive: true });
  trimLog(path);
  return openSync(path, "a");
};

// Whether Cofork answers at `url`: its own state, not just any server on the port.
// Whether anything at all is listening there. Asked by trying to: a Cofork that's too busy to answer still has it.
export const portFree = (port: number): Promise<boolean> =>
  new Promise((done) => {
    const s = createServer();
    s.once("error", () => done(false));
    s.listen(port, "127.0.0.1", () => s.close(() => done(true)));
  });
export const tractAt = async (url = appUrl()): Promise<boolean> => {
  try {
    const r = await fetch(`${url}/api/state?lean=1`, { signal: AbortSignal.timeout(800) });
    // The API wants the app's launch key (src/server/guard.ts), so Cofork answering is a 403 that says so.
    if (r.status === 403) return ((await r.json().catch(() => ({}))) as { code?: unknown }).code === "no_key";
    if (!r.ok) return false;
    const s = (await r.json()) as { products?: unknown; channels?: unknown };
    return Array.isArray(s.products) && Array.isArray(s.channels);
  } catch {
    return false; // nothing listening, or not Cofork: the caller decides
  }
};
const answers = (): Promise<boolean> => tractAt();

export const ensureApp = async (): Promise<string> => {
  if (await answers()) return appUrl();
  const log = serverLog();
  const fd = openLog(log);
  try {
    writeFileSync(fd, `\n— ${new Date().toISOString()} starting Cofork on ${appUrl()}\n`);
    spawn(process.execPath, [CLI, "open", "--no-open"], { detached: true, stdio: ["ignore", fd, fd], env: process.env }).unref();
  } finally {
    closeSync(fd);
  }
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await answers()) return appUrl();
  }
  throw new GtmError(`The board didn't start on ${appUrl()}. See why in ${log}, or run \`cofork --no-open\` in a terminal.`, 503, "no_app");
};

// ---- Work asked for by a command that's about to end ----

// The app's server watches for this and finds the product's branches their people (src/server/http.ts,
// watchFills), now or when it next starts. It only says which product, so there's no key to hold.
export const FILL_ASKED = "fill:asked";
export const askForPeople = (gtm: Gtm, product: string): Promise<void> => gtm.activity.setSetting(product, FILL_ASKED, new Date().toISOString());

// ---- Finding node when the app launches ----

// A zsh script that runs Cofork with the node found now, not the one setup saw: the node on PATH
// (a login shell, so it's the terminal's), then Homebrew's, the newest nvm, Volta and fnm, then
// the path setup found. A Node upgrade or a moved install no longer breaks the app or the digest.
export const nodeLauncher = (bin: string, args: string[], setupNode: string): string => {
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  return [
    "#!/bin/zsh -l",
    "# Cofork: find node at launch time, so a Node upgrade doesn't break this.",
    "setopt null_glob",
    `for n in "$(command -v node)" /opt/homebrew/bin/node /usr/local/bin/node $HOME/.nvm/versions/node/*/bin/node(nOn) $HOME/.volta/bin/node $HOME/.local/share/fnm/aliases/default/bin/node ${q(setupNode)}; do`,
    `  [ -n "$n" ] && [ -x "$n" ] && exec "$n" ${q(bin)} ${args.map(q).join(" ")}`,
    "done",
    `echo "cofork: node wasn't found. Install Node 24 or newer, then run cofork setup." >&2`,
    "exit 127",
    "",
  ].join("\n");
};
