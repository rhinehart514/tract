// What was done to a product, read from its git history each time it's asked for: nothing to record,
// nothing to keep in step. Reads the branch that ships (origin's default, else the one checked out).

import { execFile } from "node:child_process";
import type { Change } from "../core/record.ts";
import { isShared, routesOf } from "../core/routes.ts";
import { headOf, inGit, shippingHeadOf } from "../shared/gitref.ts";

// Work nobody outside the repo can see.
const UNSEEN = /^(tests?|docs?|chore|ci|build|style)(\(.*?\))?!?:/i;

const git = (repo: string, args: string[]): Promise<string | null> =>
  new Promise((resolve) => {
    execFile("git", ["-C", repo, ...args], { encoding: "utf8", timeout: 15_000, maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
      resolve(err ? null : out);
    });
  });

const shippingRef = async (repo: string): Promise<string> => {
  const head = (await git(repo, ["rev-parse", "--abbrev-ref", "origin/HEAD"]))?.trim();
  if (head && head !== "origin/HEAD") return head;
  for (const ref of ["origin/main", "origin/master"]) if (await git(repo, ["rev-parse", "--verify", "--quiet", ref])) return ref;
  return "HEAD";
};

// The commit that's live, so an answer worked out for it can be said again.
// Read from git's own files where they can be: a folder with no git in it never starts one.
export const shippedAt = async (repo: string): Promise<string> => (inGit(repo) ? (shippingHeadOf(repo) ?? headOf(repo) ?? (await git(repo, ["rev-parse", await shippingRef(repo)]))?.trim() ?? "") : "");

// Null when git can't be read here: that's different from nothing having changed.
export const changesIn = async (repo: string, since: string): Promise<Change[] | null> => {
  if (!inGit(repo)) return null;
  const ref = await shippingRef(repo);
  const out = await git(repo, ["log", ref, "--no-merges", `--since=${since}T00:00:00`, "--date=short-local", "--format=%x1e%h%x1f%cd%x1f%s", "--name-only"]);
  // A repo with no commits yet has no history to miss: that's nothing done, not unreadable.
  if (out === null) return (await git(repo, ["rev-parse", "--git-dir"])) && !(await git(repo, ["rev-parse", "--verify", "--quiet", "HEAD"])) ? [] : null;
  return out.split("\x1e").flatMap((rec): Change[] => {
    const [head = "", ...files] = rec.split("\n");
    const [sha = "", day = "", says = ""] = head.split("\x1f");
    if (!sha || !day || UNSEEN.test(says)) return [];
    const touched = files.map((f) => f.trim()).filter(Boolean);
    return [{ id: sha, day, says: says.trim(), about: routesOf(touched), source: "git", ...(touched.some(isShared) ? { shared: true } : {}) }];
  });
};
