// The app on demand: an agent (through gtm mcp) or a command can ask for the board,
// and if nothing answers on the port yet, it starts the app in the background.

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { GtmError } from "../shared/errors.ts";

const CLI = fileURLToPath(new URL("../cli.ts", import.meta.url));

export const appUrl = (port = Number(process.env.TRACT_PORT ?? process.env.GTM_PORT ?? 4317)): string => `http://127.0.0.1:${port}`;

// A link that opens the board on one product, with one block selected and in view.
export const boardLink = (product: string, block?: string): string => `${appUrl()}/#/p/${encodeURIComponent(product)}${block ? `/b/${encodeURIComponent(block)}` : ""}`;

const answers = async (): Promise<boolean> => {
  try {
    return (await fetch(`${appUrl()}/api/state`, { signal: AbortSignal.timeout(800) })).ok;
  } catch {
    return false; // nothing listening yet: the caller starts it
  }
};

export const ensureApp = async (): Promise<string> => {
  if (await answers()) return appUrl();
  spawn(process.execPath, [CLI, "open", "--no-open"], { detached: true, stdio: "ignore", env: process.env }).unref();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await answers()) return appUrl();
  }
  throw new GtmError(`The board didn't start on ${appUrl()}. Run \`gtm\` in a terminal to see why.`, 503, "no_app");
};
