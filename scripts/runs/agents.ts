// What every paid run needs of the agent CLIs: whether they can run here, an environment that doesn't say
// it's inside another agent's session, a Codex home with only the sign-in, and Tract installed as npm
// would. Used by scripts/runs.ts and scripts/side.ts.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Agent } from "./score.ts";
import type { Place } from "./tract.ts";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const sh = (cmd: string, a: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) => spawnSync(cmd, a, { cwd: o.cwd ?? ROOT, env: o.env ?? process.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// The person's environment minus whatever says "you're inside another agent's session".
export const ownEnv = (): Record<string, string> => Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && !/^(CLAUDE|T3CODE|CODEX_THREAD|CODEX_SANDBOX)/.test(e[0])));

// Can it run here: installed and signed in. Never faked: a missing agent is reported, not scored.
export const ready = (a: Agent): string | null => {
  const which = sh("which", [a]);
  if (which.status !== 0) return `${a} isn't installed`;
  if (a === "claude") {
    const r = sh("claude", ["auth", "status"], { env: ownEnv() });
    try {
      return (JSON.parse(r.stdout) as { loggedIn?: boolean }).loggedIn ? null : "Claude Code isn't signed in (claude auth login)";
    } catch {
      return `claude auth status said: ${r.stdout.slice(0, 200)}`;
    }
  }
  const r = sh("codex", ["login", "status"], { env: ownEnv() });
  return r.status === 0 && /logged in/i.test(`${r.stdout}${r.stderr}`) ? null : "Codex isn't signed in (codex login)";
};

// Codex's home for one run: only the person's sign-in, linked (Codex writes a refreshed token through
// the link, into the real file, with the real lock files), and nothing else of theirs: no AGENTS.md,
// config, skills, plugins or memories. The same one again for the next agent in the same place.
export const codexHome = (p: Place): string => {
  const real = process.env.CODEX_HOME ?? join(homedir(), ".codex");
  const home = join(p.dir, "codex-home");
  mkdirSync(home, { recursive: true });
  for (const f of ["auth.json", "auth.json.lock", "auth.lock"]) if (existsSync(join(real, f)) && !existsSync(join(home, f))) symlinkSync(join(real, f), join(home, f));
  return home;
};

// The tarball as npm publishes it, installed globally into a prefix of its own.
export const installTract = (work: string): string => {
  const packs = join(work, "pack");
  mkdirSync(packs);
  console.log("… Packing tract-gtm");
  const packed = sh("pnpm", ["pack", "--pack-destination", packs]);
  if (packed.status !== 0) throw new Error(`pnpm pack failed:\n${packed.stdout}${packed.stderr}`);
  const prefix = join(work, "prefix");
  console.log("… Installing it with npm i -g");
  const tarball = join(packs, readdirSync(packs).find((f) => f.endsWith(".tgz")) ?? "");
  const installed = sh("npm", ["install", "-g", "--prefix", prefix, "--no-audit", "--no-fund", tarball], { cwd: work });
  if (installed.status !== 0) throw new Error(`npm install failed:\n${installed.stdout}${installed.stderr}`);
  return prefix;
};
