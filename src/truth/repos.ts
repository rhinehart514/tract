// Your projects, found where you already work, so nobody has to remember a path: every folder a coding
// agent has been opened in, and what's in your usual code folders. Worktrees, scratch and temp folders are
// left out. Most recently used first. Read on this machine only. Which folders an agent was opened in comes
// from its own settings; what was said in them is never opened (docs/adr/0062).

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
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

const textOf = (path: string): string => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return ""; // not there, or not ours to read
  }
};
const fromAgents = (home: string): string[] => {
  let claude: string[];
  try {
    claude = Object.keys((JSON.parse(textOf(join(home, ".claude.json")) || "{}") as { projects?: Record<string, unknown> }).projects ?? {});
  } catch {
    claude = []; // being written just now: the next look has it
  }
  const codex = [...textOf(join(home, ".codex", "config.toml")).matchAll(/^\[projects\."((?:[^"\\]|\\.)+)"\]/gm)].map((m) => (m[1] ?? "").replace(/\\(.)/g, "$1"));
  return [...claude, ...codex];
};

// What makes a folder a project when it was never under git, as one downloaded from a builder isn't.
const MADE = ["package.json", "index.html", "pyproject.toml", "requirements.txt", "pubspec.yaml", "Gemfile", "go.mod", "Cargo.toml", "manifest.json"];
const isRepo = (dir: string): boolean => existsSync(join(dir, ".git"));
const isProject = (dir: string): boolean => isRepo(dir) || MADE.some((f) => existsSync(join(dir, f)));
// Never inside an app: macOS checks the whole of it first, and a big one on the Desktop held Tract up
// for the best part of a minute.
const inside = (dir: string): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules" && !e.name.endsWith(".app")).map((e) => join(dir, e.name));
  } catch {
    return []; // not allowed in
  }
};
// One deeper where a folder only holds others: ~/Projects/clients/acme.
const fromRoots = (home: string): string[] =>
  ROOTS.map((r) => join(home, r))
    .filter((r) => existsSync(r) && statSync(r).isDirectory())
    .flatMap((r) => inside(r).flatMap((d) => (isProject(d) ? [d] : inside(d).slice(0, 60).filter(isProject))));

export const findRepos = (home: string, limit = 60): Repo[] => {
  const seen = new Map<string, Repo>();
  for (const dir of [...fromAgents(home), ...fromRoots(home)]) {
    // Scratch and worktree folders are judged by the path below home, so a home that itself sits in
    // a temp folder (a test's, or CI's) doesn't hide every repo in it.
    const below = dir.startsWith(`${home}/`) ? dir.slice(home.length) : dir;
    if (!existsSync(dir) || SKIP.test(`${below}/`) || dir === home || ROOTS.some((r) => dir === join(home, r))) continue;
    // Not a worktree, whose .git is a file.
    if (!isProject(dir) || (isRepo(dir) && !statSync(join(dir, ".git")).isDirectory())) continue;
    const real = realpathSync(dir);
    // macOS folders ignore case by default: ~/Projects and ~/projects are one folder.
    const key = process.platform === "darwin" ? real.toLowerCase() : real;
    if (seen.has(key)) continue;
    const active = Math.max(...[join(".git", "index"), join(".git", "HEAD"), ...(isRepo(real) ? [] : MADE)].map((f) => mtime(join(real, f))));
    seen.set(key, { dir: real, name: basename(real), active, tract: readdirSync(real).some((f) => f.endsWith(".tract")) });
  }
  return [...seen.values()].sort((a, b) => b.active - a.active).slice(0, limit);
};
