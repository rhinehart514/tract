// A product whose .tract file is gone: find the commit that deleted it, so it can come back
// exactly as it was. Reads git; restoring puts the file back in the working tree only (nothing
// is committed), the same as `git checkout <commit>^ -- <file>` by hand.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { GtmError } from "../shared/errors.ts";

export interface Lost {
  sha: string;
  subject: string;
  at: string;
  file: string;
  cards: number;
}

const git = (repo: string, args: string[]): string => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 5000 });

export const findLost = (repo: string): Lost | null => {
  if (!existsSync(join(repo, ".git"))) return null;
  try {
    const out = git(repo, ["log", "--diff-filter=D", "-n", "1", "--format=%h%x1f%s%x1f%cI", "--name-only", "--", "*.tract"]).trim();
    if (!out) return null;
    const [head = "", ...files] = out.split("\n").filter(Boolean);
    const [sha = "", subject = "", at = ""] = head.split("\x1f");
    const file = files.find((f) => f.endsWith(".tract") && !f.includes("/")) ?? files[0];
    if (!sha || !file) return null;
    // How much comes back: the cards on its open board just before it went.
    let cards = 0;
    try {
      const doc = parse(git(repo, ["show", `${sha}^:${file}`])) as { board?: { nodes?: unknown[] } } | null;
      cards = doc?.board?.nodes?.length ?? 0;
    } catch {
      cards = 0;
    }
    return { sha, subject, at, file, cards };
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
