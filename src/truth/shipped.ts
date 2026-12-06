// What you shipped that nobody has heard about yet: commits since the changelog was last
// published, read straight from git. Merges and housekeeping (chore, tests, ci, formatting,
// dependency bumps) are left out: they're not news to a buyer.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export interface Shipped {
  sha: string;
  subject: string;
  at: string;
}

const HOUSEKEEPING = /^(chore|test|tests|ci|build|style|refactor|wip|lint|format|deps?|bump|typo|revert|merge)\b|^merge (pull request|branch)/i;
// Enough for a changelog entry; older work was either announced or isn't news any more.
const MAX = 50;

// `since`: when the changelog was last published (ISO), or null for the last two weeks.
// A folder with no git history has nothing to announce; git failing is reported, not hidden.
export const unannounced = (repo: string, since: string | null): { commits: Shipped[]; problem: string | null } => {
  if (!existsSync(join(repo, ".git"))) return { commits: [], problem: null };
  let out: string;
  try {
    out = execFileSync("git", ["-C", repo, "log", "--no-merges", `--since=${since ?? "14 days ago"}`, "--format=%h%x1f%s%x1f%cI", "-n", String(MAX * 2)], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 5000 });
  } catch (e) {
    return { commits: [], problem: `Couldn't read git history: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}` };
  }
  const commits = out
    .split("\n")
    .map((l) => l.split("\x1f"))
    .filter((p): p is [string, string, string] => p.length === 3 && Boolean(p[0]))
    .map(([sha, subject, at]) => ({ sha, subject: subject.trim(), at }))
    .filter((c) => c.subject && !HOUSEKEEPING.test(c.subject))
    .slice(0, MAX);
  return { commits, problem: null };
};

// The same commits with what an agent needs to write them up: a short body and the files each
// touched. Read here, by Tract, so a run that has no shell still sees what changed, and the list
// never rides in the person's capped ask.
export interface ShippedDetail extends Shipped {
  body: string;
  files: string[];
  // How many files it touched, when that's more than `files` lists.
  more: number;
}
const BODY_MAX = 400;
const FILES_MAX = 12;
export const unannouncedDetail = (repo: string, since: string | null): { commits: ShippedDetail[]; problem: string | null } => {
  const listed = unannounced(repo, since);
  if (!listed.commits.length) return { commits: [], problem: listed.problem };
  const want = new Set(listed.commits.map((c) => c.sha));
  let out: string;
  try {
    out = execFileSync("git", ["-C", repo, "log", "--no-merges", `--since=${since ?? "14 days ago"}`, "--format=%x1e%h%x1f%b%x1f", "--name-only", "-n", String(MAX * 2)], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 5000, maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    return { commits: listed.commits.map((c) => ({ ...c, body: "", files: [], more: 0 })), problem: `Couldn't read what each commit changed: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}` };
  }
  const bySha = new Map<string, { body: string; files: string[] }>();
  for (const rec of out.split("\x1e")) {
    const [sha = "", body = "", names = ""] = rec.split("\x1f");
    if (!want.has(sha.trim())) continue;
    // Trailers (Co-Authored-By, Signed-off-by) say who, not what changed.
    const said = body.split("\n").filter((l) => !/^[\w-]+-by:/i.test(l.trim())).join("\n").trim();
    bySha.set(sha.trim(), { body: said, files: names.split("\n").map((f) => f.trim()).filter(Boolean) });
  }
  return {
    commits: listed.commits.map((c) => {
      const d = bySha.get(c.sha) ?? { body: "", files: [] };
      const body = d.body.length > BODY_MAX ? `${d.body.slice(0, BODY_MAX).replace(/\s+\S*$/, "")}…` : d.body;
      return { ...c, body, files: d.files.slice(0, FILES_MAX), more: Math.max(0, d.files.length - FILES_MAX) };
    }),
    problem: null,
  };
};
