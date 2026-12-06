// What git knows about a product: what you shipped that nobody has heard about yet (commits
// since the changelog was last published), and, when its .tract file is gone, the commit that
// deleted it so it can come back exactly as it was. Restoring puts the file back in the working
// tree only, the same as `git checkout <commit>^ -- <file>` by hand.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { GtmError } from "../shared/sql.ts";

const git = (repo: string, args: string[]): string => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 5000 });
const isRepo = (repo: string): boolean => existsSync(join(repo, ".git"));
// One commit per line: short sha, subject, commit date.
const FORMAT = "--format=%h%x1f%s%x1f%cI";
const commit = (line: string) => {
  const [sha = "", subject = "", at = ""] = line.split("\x1f");
  return { sha, subject: subject.trim(), at };
};

// Merges and housekeeping (chore, tests, ci, formatting, dependency bumps) aren't news to a buyer.
const HOUSEKEEPING = /^(chore|test|tests|ci|build|style|refactor|wip|lint|format|deps?|bump|typo|revert|merge)\b|^merge (pull request|branch)/i;
// Enough for a changelog entry; older work was either announced or isn't news any more.
const MAX = 50;

// `since`: when the changelog was last published (ISO), or null for the last two weeks. A folder
// with no git history has nothing to announce; git failing is reported, not hidden.
export const unannounced = (repo: string, since: string | null): { commits: { sha: string; subject: string; at: string }[]; problem: string | null } => {
  if (!isRepo(repo)) return { commits: [], problem: null };
  try {
    const lines = git(repo, ["log", "--no-merges", `--since=${since ?? "14 days ago"}`, FORMAT, "-n", String(MAX * 2)]).split("\n");
    const commits = lines.filter((l) => l.split("\x1f").length === 3).map(commit);
    return { commits: commits.filter((c) => c.sha && c.subject && !HOUSEKEEPING.test(c.subject)).slice(0, MAX), problem: null };
  } catch (e) {
    return { commits: [], problem: `Couldn't read git history: ${e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e)}` };
  }
};

export interface Lost {
  sha: string;
  subject: string;
  at: string;
  file: string;
  // How much comes back: the cards on its open board just before it went.
  cards: number;
}

const cardsAt = (repo: string, rev: string): number => {
  try {
    const doc = parse(git(repo, ["show", rev])) as { board?: { nodes?: unknown[] } } | null;
    return doc?.board?.nodes?.length ?? 0;
  } catch {
    return 0;
  }
};

export const findLost = (repo: string): Lost | null => {
  if (!isRepo(repo)) return null;
  try {
    const [head = "", ...files] = git(repo, ["log", "--diff-filter=D", "-n", "1", FORMAT, "--name-only", "--", "*.tract"]).trim().split("\n").filter(Boolean);
    const { sha, subject, at } = commit(head);
    const file = files.find((f) => f.endsWith(".tract") && !f.includes("/")) ?? files[0];
    return sha && file ? { sha, subject, at, file, cards: cardsAt(repo, `${sha}^:${file}`) } : null;
  } catch {
    return null;
  }
};

export const restoreLost = (repo: string): Lost => {
  const lost = findLost(repo);
  if (!lost) throw new GtmError("Git has no deleted .tract file for this repo.", 404, "nothing_to_restore");
  if (existsSync(join(repo, lost.file))) throw new GtmError(`${lost.file} is already there.`, 409, "already_there");
  git(repo, ["checkout", `${lost.sha}^`, "--", lost.file]);
  return lost;
};
