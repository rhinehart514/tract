// A product shared through its repo (adr 0027 point 5): a teammate who clones it gets the same market,
// their coding agent gets Cofork from the repo's .mcp.json, and two people's edits to the .tract file
// merge in git through Cofork's merge rule. Who said yes is recorded by the teammate's git name.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { approvalAddedBy } from "./files.ts";

// The person at this keyboard, as their commits name them: git's user.name in the repo, else the
// computer's login. A teammate's own name, never a buyer's.
const names = new Map<string, string>();
export const teammateName = (repo: string): string => {
  const known = names.get(repo);
  if (known) return known;
  const git = spawnSync("git", ["-C", repo, "config", "user.name"], { encoding: "utf8" });
  const name = (git.status === 0 ? git.stdout.trim() : "") || (() => {
    try {
      return userInfo().username;
    } catch {
      return "";
    }
  })() || "you";
  names.set(repo, name.slice(0, 80));
  return name.slice(0, 80);
};

// ---- The MCP, for everyone who clones the repo ----

// Runs the Cofork this computer has (setup puts `cofork` on PATH), else the published one, so the
// founder's own build and a teammate's fresh clone both work and talk to the same store format.
export const PROJECT_MCP_COMMAND = "command -v cofork >/dev/null 2>&1 && exec cofork mcp || exec npx -y cofork mcp";
const BEFORE_RENAME = { type: "stdio", command: "sh", args: ["-c", "command -v tract >/dev/null 2>&1 && exec tract mcp || exec npx -y tract-gtm mcp"] };
export const PROJECT_MCP = { type: "stdio", command: "sh", args: ["-c", PROJECT_MCP_COMMAND] } as const;
export const MCP_FILE = ".mcp.json";

// Codex reads a trusted project's .codex/config.toml (its [mcp_servers] too). Printed, not written.
export const CODEX_PROJECT = `[mcp_servers.cofork]\ncommand = "sh"\nargs = ["-c", ${JSON.stringify(PROJECT_MCP_COMMAND)}]`;

// Adds cofork to the repo's .mcp.json, keeping every other server and setting. A cofork entry that's
// already there, or a file that isn't JSON, is left exactly as it is. The entry written before the rename is replaced.
export const writeProjectMcp = (repo: string): "added" | "already" | "kept" | "unreadable" => {
  const path = join(repo, MCP_FILE);
  let doc: Record<string, unknown> = {};
  if (existsSync(path)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "unreadable";
      doc = parsed as Record<string, unknown>;
    } catch {
      return "unreadable";
    }
  }
  const servers = doc.mcpServers ?? {};
  if (typeof servers !== "object" || Array.isArray(servers)) return "unreadable";
  const { tract: old, ...rest } = servers as Record<string, unknown>;
  const had = rest.cofork;
  if (had) return JSON.stringify(had) === JSON.stringify(PROJECT_MCP) ? "already" : "kept";
  if (old && JSON.stringify(old) !== JSON.stringify(BEFORE_RENAME)) return "kept";
  writeFileSync(path, `${JSON.stringify({ ...doc, mcpServers: { ...rest, cofork: PROJECT_MCP } }, null, 2)}\n`);
  return "added";
};

// ---- The merge rule ----

export const ATTRIBUTES_LINE = "*.tract merge=tract";
// What a teammate runs once in their clone, when Cofork hasn't set it up for them already.
export const TEAMMATE_DRIVER = "npx -y cofork merge-file %O %A %B";
export const teammateCommand = (): string => `git config merge.tract.driver "${TEAMMATE_DRIVER}"`;

// The line in .gitattributes that sends .tract files to the merge rule (committed, so every clone has it).
export const writeAttributes = (repo: string): "added" | "already" => {
  const path = join(repo, ".gitattributes");
  const now = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (now.split("\n").some((l) => /^\*\.tract\s.*\bmerge=tract\b/.test(l.trim()))) return "already";
  writeFileSync(path, `${now}${now && !now.endsWith("\n") ? "\n" : ""}${ATTRIBUTES_LINE}\n`);
  return "added";
};

const sh = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

// This clone's git config runs the merge rule. Git's config is per clone, never committed, so each
// clone sets its own; one set already (by hand, or to another command) is left alone.
export const configureDriver = (repo: string, node: string, bin: string): "added" | "already" | "no-git" => {
  if (!existsSync(join(repo, ".git"))) return "no-git";
  const now = spawnSync("git", ["-C", repo, "config", "--local", "merge.tract.driver"], { encoding: "utf8" });
  if (now.status === 0 && now.stdout.trim()) return "already";
  const set = (k: string, v: string) => spawnSync("git", ["-C", repo, "config", "--local", k, v], { stdio: "ignore" }).status === 0;
  if (!set("merge.tract.name", "Cofork: merge two branches' .tract files field by field")) return "no-git";
  set("merge.tract.driver", `${sh(node)} ${sh(bin)} merge-file %O %A %B`);
  return "added";
};

// Whether the repo asks for the merge rule (its .gitattributes) and this clone doesn't run it yet.
export const driverMissing = (repo: string): boolean => {
  const attrs = join(repo, ".gitattributes");
  if (!existsSync(attrs) || !/merge=tract\b/.test(readFileSync(attrs, "utf8"))) return false;
  const now = spawnSync("git", ["-C", repo, "config", "--local", "merge.tract.driver"], { encoding: "utf8" });
  return !(now.status === 0 && now.stdout.trim());
};

// A teammate's yes, pulled through git. Their Cofork recorded it in their own store, which this machine
// can't read, so it counts here when the approval names who gave it (`by`, not this machine's person)
// and git shows it arrived in a commit by that same name. An approval written into this clone's file by
// hand or by an agent isn't in such a commit, so it still waits for the person's look. Committing under
// someone else's name gets past this; that's a deliberate act, and the commit says who made it. So does
// an agent on the teammate's own machine that writes the approval and commits as them: their Cofork
// never recorded that yes, and this clone can't see their store. Their deny rules and their own
// Cofork's "approved outside Cofork" are what stop it there.
const authors = new Map<string, string>();
export const teammateYes = (repo: string, file: string, id: string, hash: string, by: string | undefined): boolean => {
  if (!by || by === teammateName(repo)) return false;
  const key = `${repo}\0${file}\0${id}\0${hash}`;
  let author = authors.get(key);
  if (author === undefined) {
    author = approvalAddedBy(repo, file, id, hash);
    // Only a found author is kept: a teammate's approval can arrive with the next pull.
    if (author) authors.set(key, author);
  }
  return author === by;
};
