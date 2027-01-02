// Which code this process runs: what `tract mcp` gives as its version.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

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
