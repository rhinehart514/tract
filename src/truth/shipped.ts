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
