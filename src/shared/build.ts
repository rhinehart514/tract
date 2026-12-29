// Which code this process runs, and which code every other Cofork process on this computer runs.
// Cofork is used while it's being changed (the app, `cofork mcp`, the store's host are separate
// processes that start at different times), so two of them can run different commits and both write
// the same .tract file and store: version skew. Each process says what it runs here; the app shows
// the person when they differ (GET /api/build).

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultStorePath } from "./store.ts";

export interface Build {
  // The checkout's commit (short), or "" for an installed package, which has no git.
  commit: string;
  // Uncommitted changes to the code in that checkout.
  dirty: boolean;
  // The npm version: what an installed package is known by.
  version: string;
  // The folder the code runs from.
  source: string;
}

// src/shared/build.ts and dist/shared/build.js both sit two folders below the package's root.
const ROOT = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");

const git = (args: string[]): string | null => {
  const r = spawnSync("git", ["-C", ROOT, ...args], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
};

let mine: Build | null = null;
export const build = (): Build => {
  if (mine) return mine;
  const version = (() => {
    try {
      return (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version?: string }).version ?? "";
    } catch {
      return "";
    }
  })();
  const inGit = existsSync(join(ROOT, ".git"));
  const commit = inGit ? (git(["rev-parse", "--short=10", "HEAD"]) ?? "") : "";
  const dirty = inGit && !!git(["status", "--porcelain", "--untracked-files=no", "--", "src", "web", "bin", "package.json"]);
  mine = { commit, dirty, version, source: ROOT };
  return mine;
};

// "a1b2c3d4e5", "a1b2c3d4e5 with changes", or "0.1.0" for an installed package.
export const buildLabel = (b: Build): string => (b.commit ? `${b.commit}${b.dirty ? " with changes" : ""}` : b.version || "unknown");

// The same code, as far as anyone can tell: same commit, or the same installed version.
export const sameBuild = (a: Build, b: Build): boolean => (a.commit || b.commit ? a.commit === b.commit : a.version === b.version);

// ------------------------------------------------------------------ every Cofork process

export type Role = "app" | "tools" | "store";

export interface Running {
  role: Role;
  pid: number;
  started: string;
  // A dev build: it writes a dev copy of each .tract file, never the real one (src/truth/files.ts).
  dev: boolean;
  build: Build;
}

// Beside the store, so a test's own store has its own list.
const runDir = (): string => join(dirname(defaultStorePath()), "run");

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

// Say what this process runs, for as long as it runs.
export const announce = (role: Role): void => {
  const dir = runDir();
  const file = join(dir, `${process.pid}.json`);
  const me: Running = { role, pid: process.pid, started: new Date().toISOString(), dev: process.env.TRACT_DEV === "1", build: build() };
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(me));
  } catch {
    return; // nowhere to say it: the app just won't list this one
  }
  process.once("exit", () => rmSync(file, { force: true }));
};

// Every Cofork process still running. A file left by one that died is cleared on the way.
export const running = (): Running[] => {
  const dir = runDir();
  if (!existsSync(dir)) return [];
  const out: Running[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    const path = join(dir, f);
    try {
      const r = JSON.parse(readFileSync(path, "utf8")) as Running;
      if (alive(r.pid)) out.push(r);
      else rmSync(path, { force: true });
    } catch {
      rmSync(path, { force: true });
    }
  }
  return out.sort((a, b) => a.started.localeCompare(b.started));
};

// The processes that run other code than `me`, each in a line the person reads.
export const skewOf = (me: Running, all: Running[]): string[] =>
  all.filter((r) => r.pid !== me.pid && !sameBuild(r.build, me.build)).map((r) => `${ROLE_WORDS[r.role]} runs ${buildLabel(r.build)}, the app runs ${buildLabel(me.build)}`);

export const ROLE_WORDS: Record<Role, string> = { app: "Another app", tools: "Cofork's tools for agents", store: "The store's host" };
