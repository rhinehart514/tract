// Your repos, found where you already work, so starting a product is a click and not
// a path to remember: every folder Claude Code has run in, and the git repos in your
// usual code folders. Worktrees, scratch and temp folders are left out. Most recently
// used first. Read on this machine only.

import { closeSync, existsSync, openSync, readdirSync, readSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export interface Repo {
  dir: string;
  name: string;
  // When you last worked in it, in milliseconds.
  active: number;
  // Already has a .tract file.
  tract: boolean;
}

const ROOTS = ["Projects", "projects", "code", "Code", "dev", "Developer", "src", "repos", "github", "Sites", "Desktop"];
const SKIP = /\/\.t3\/|\/worktrees?\/|\/scratch|\/tmp\/|\/private\/|\/node_modules\/|\/\.pencil\/|\/Library\//;

const mtime = (p: string): number => (existsSync(p) ? statSync(p).mtimeMs : 0);

// The first "cwd" in a Claude Code session file, read from its first 64 KB only.
const cwdOf = (file: string): string | null => {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(65536);
    const n = readSync(fd, buf, 0, buf.length, 0);
    const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(buf.subarray(0, n).toString("utf8"));
    return m?.[1] ? (JSON.parse(`"${m[1]}"`) as string) : null;
  } finally {
    closeSync(fd);
  }
};

const fromClaude = (home: string): { dir: string; at: number }[] => {
  const root = join(home, ".claude", "projects");
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => join(root, e.name))
    .map((p) => ({ p, at: mtime(p) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 120)
    .flatMap(({ p, at }) => {
      const newest = readdirSync(p)
        .filter((f) => f.endsWith(".jsonl"))
        .map((f) => join(p, f))
        .sort((a, b) => mtime(b) - mtime(a))[0];
      const dir = newest ? cwdOf(newest) : null;
      return dir ? [{ dir, at }] : [];
    });
};

const fromRoots = (home: string): { dir: string; at: number }[] =>
  ROOTS.map((r) => join(home, r))
    .filter((r) => existsSync(r) && statSync(r).isDirectory())
    .flatMap((r) =>
      readdirSync(r, { withFileTypes: true })
        // Never inside an app: macOS checks the whole of it first, and a big one on the Desktop held Cofork up
        // for the best part of a minute.
        .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !e.name.endsWith(".app"))
        .map((e) => join(r, e.name)),
    )
    .map((dir) => ({ dir, at: Math.max(mtime(join(dir, ".git", "index")), mtime(join(dir, ".git", "HEAD"))) }));

export const findRepos = (home = homedir(), limit = 40): Repo[] => {
  const seen = new Map<string, Repo>();
  for (const { dir, at } of [...fromClaude(home), ...fromRoots(home)]) {
    // Scratch and worktree folders are judged by the path below home, so a home that itself sits in
    // a temp folder (a test's, or CI's) doesn't hide every repo in it.
    const below = dir.startsWith(`${home}/`) ? dir.slice(home.length) : dir;
    if (!existsSync(dir) || SKIP.test(`${below}/`) || dir === home) continue;
    // A real repo, not a worktree (whose .git is a file) or a plain folder.
    if (!existsSync(join(dir, ".git")) || !statSync(join(dir, ".git")).isDirectory()) continue;
    const real = realpathSync(dir);
    // macOS folders ignore case by default: ~/Projects and ~/projects are one folder.
    const key = process.platform === "darwin" ? real.toLowerCase() : real;
    const was = seen.get(key);
    if (was) {
      was.active = Math.max(was.active, at);
      continue;
    }
    seen.set(key, { dir: real, name: basename(real), active: at, tract: readdirSync(real).some((f) => f.endsWith(".tract")) });
  }
  return [...seen.values()].sort((a, b) => b.active - a.active).slice(0, limit);
};
