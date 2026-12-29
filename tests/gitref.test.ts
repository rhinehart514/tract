// What a repo is on, read from git's files: always what git itself would say.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { headOf, shippingHeadOf } from "../src/shared/gitref.ts";
import { unannounced } from "../src/truth/shipped.ts";

const tmp = mkdtempSync(join(tmpdir(), "tract-gitref-"));
const origin = join(tmp, "origin");
const repo = join(tmp, "repo");
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commit = (dir: string, says: string) => {
  writeFileSync(join(dir, "a.txt"), says);
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", says);
};
beforeAll(() => {
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  commit(origin, "feat: one");
  execFileSync("git", ["clone", "-q", origin, repo], { stdio: "ignore" });
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

it("says what git says, through commits, branches, packing, worktrees and a fetch", () => {
  const same = (dir: string) => {
    expect(headOf(dir)).toBe(git(dir, "rev-parse", "HEAD"));
    expect(shippingHeadOf(dir)).toBe(git(dir, "rev-parse", "origin/HEAD"));
  };
  same(repo);
  commit(repo, "feat: two");
  same(repo);
  git(repo, "checkout", "-q", "-b", "side/branch");
  commit(repo, "feat: three");
  same(repo);
  git(repo, "pack-refs", "--all");
  same(repo);
  git(repo, "worktree", "add", "-q", "--detach", join(tmp, "tree"), "main");
  same(join(tmp, "tree"));
  git(repo, "checkout", "-q", "--detach", "main");
  same(repo);
  mkdirSync(join(repo, "in", "side"), { recursive: true });
  same(join(repo, "in", "side"));
  commit(origin, "feat: four");
  git(repo, "fetch", "-q");
  same(repo);
  expect(shippingHeadOf(repo)).toBe(git(origin, "rev-parse", "HEAD"));
});

it("can't tell where there's no repo, and says so", () => {
  expect(headOf(join(tmp, "nowhere"))).toBeNull();
  const empty = join(tmp, "empty");
  mkdirSync(empty);
  git(empty, "init", "-q");
  expect(headOf(empty)).toBeNull();
  expect(shippingHeadOf(empty)).toBeNull();
});

it("lists a commit the moment it lands, though the list before it was kept", () => {
  const said = () => unannounced(repo, null).commits.map((c) => c.subject);
  git(repo, "checkout", "-q", "main");
  const before = said();
  expect(said()).toEqual(before);
  commit(repo, "feat: five");
  expect(said()).toEqual(["feat: five", ...before]);
  // The day the .tract file is committed, only what comes after it is news.
  writeFileSync(join(repo, "x.tract"), "{}");
  commit(repo, "gtm");
  expect(said()).toEqual([]);
  commit(repo, "feat: six");
  expect(said()).toEqual(["feat: six"]);
});
