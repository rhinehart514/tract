// Pull requests through the person's own GitHub account (docs/adr/0010): publishing copy, and
// changes to the product's code (src/canvas/changes.ts). For copy, Tract
// writes one file on a new branch, pushes that branch, and asks the person's gh to open a pull request
// against the default branch. Merging it is the person's yes. Tract never pushes to the default branch,
// never merges, and never touches the person's working tree or their checked-out branch: the commit is
// made in a throwaway worktree off the remote's default branch, which is removed after.

import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { GtmError } from "../shared/errors.ts";
import { perSettings } from "../shared/gitref.ts";

// How a command runs: git and gh, in a folder. Tests pass a fake gh through TRACT_GH.
export type GhRun = (cmd: "git" | "gh", args: string[], cwd: string) => string;

const ghBin = (): string => process.env.TRACT_GH?.trim() || "gh";

export const runCommand: GhRun = (cmd, args, cwd) =>
  execFileSync(cmd === "gh" ? ghBin() : "git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" } }).trim();

const why = (e: unknown): string => {
  const err = e as { stderr?: string | Buffer; message?: string; code?: string };
  return (String(err.stderr ?? "").trim() || err.message || String(e)).split("\n")[0] ?? "";
};

// The branch the remote treats as its default, from the remote itself.
const defaultBranch = (run: GhRun, repo: string): string => {
  const out = run("git", ["ls-remote", "--symref", "origin", "HEAD"], repo);
  const m = /^ref: refs\/heads\/(\S+)\s+HEAD/m.exec(out);
  if (!m?.[1]) throw new GtmError("Couldn't tell which branch is the repo's default on origin.", 409, "no_default_branch");
  return m[1];
};

// The repo's origin remote as written ("git@github.com:acme/widget.git"), or null when it has none.
// Every screen asks, so git is only asked again once the repo's settings have changed.
const origins = perSettings<string | null>();
export const originOf = (repo: string, run: GhRun = runCommand): string | null => {
  const ask = (): string | null => {
    try {
      return run("git", ["remote", "get-url", "origin"], repo) || null;
    } catch {
      return null;
    }
  };
  return run === runCommand ? origins(repo, ask) : ask();
};

// What's missing before Tract can open a pull request, in plain words, or null when nothing is.
export const pullRequestReady = (repo: string, run: GhRun = runCommand): string | null => {
  try {
    run("git", ["rev-parse", "--is-inside-work-tree"], repo);
  } catch {
    return "This product's folder isn't a git repo, so there's nothing to open a pull request on.";
  }
  try {
    run("git", ["remote", "get-url", "origin"], repo);
  } catch {
    return "The repo has no remote called origin to push a branch to.";
  }
  try {
    run("gh", ["--version"], repo);
  } catch {
    return "GitHub's gh tool isn't installed here. Install it (brew install gh), run gh auth login, then try again.";
  }
  try {
    run("gh", ["auth", "status"], repo);
  } catch {
    return "gh isn't signed in to GitHub. Run gh auth login, then try again.";
  }
  return null;
};

export interface PullRequestDraft {
  // Relative to the repo root; already checked to stay inside it.
  file: string;
  text: string;
  branch: string;
  title: string;
  body: string;
}

// ---- Learning that it merged ----

// Where a pull request stands, as the person's gh reports it.
export type PullRequestState = { state: "open" | "merged" | "closed"; at: string | null };
export type PullRequestLook = (url: string, repo: string) => Promise<PullRequestState | null>;

// Asks the person's gh (read-only: `gh pr view`). Null when gh can't say (not installed, signed
// out, offline): the pull request stays as it was, and it's asked again later.
export const lookWithGh: PullRequestLook = (url, repo) =>
  new Promise((resolve) => {
    execFile(ghBin(), ["pr", "view", url, "--json", "state,mergedAt,closedAt"], { cwd: repo, timeout: 10_000, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" } }, (err, stdout) => {
      if (err) return resolve(null);
      try {
        const j = JSON.parse(stdout) as { state?: string; mergedAt?: string | null; closedAt?: string | null };
        const state = j.state?.toLowerCase();
        if (state === "merged") return resolve({ state, at: j.mergedAt ?? null });
        if (state === "closed") return resolve({ state, at: j.closedAt ?? null });
        if (state === "open") return resolve({ state, at: null });
        resolve(null);
      } catch {
        resolve(null);
      }
    });
  });

// Asks about each pull request at most once per `ttlMs`, however often the app reads: one gh call
// every few minutes per open pull request. Once it has merged or closed, that's written to the
// .tract file and never asked again.
export const watchPullRequests = (look: PullRequestLook = lookWithGh, ttlMs = 5 * 60_000): PullRequestLook => {
  const asked = new Map<string, { at: number; answer: Promise<PullRequestState | null> }>();
  return (url, repo) => {
    const hit = asked.get(url);
    if (hit && Date.now() - hit.at < ttlMs) return hit.answer;
    const answer = look(url, repo).catch(() => null);
    asked.set(url, { at: Date.now(), answer });
    return answer;
  };
};

// A fresh worktree of origin's default branch, in a temp folder, detached: no local branch is made
// or switched, and the person's working copy is never touched. `done` removes it.
export interface Worktree {
  work: string;
  base: string;
  done(): void;
}

export const freshWorktree = (repo: string, run: GhRun = runCommand): Worktree => {
  const missing = pullRequestReady(repo, run);
  if (missing) throw new GtmError(missing, 409, "no_gh");
  const base = defaultBranch(run, repo);
  try {
    run("git", ["fetch", "--quiet", "origin", `refs/heads/${base}`], repo);
  } catch (e) {
    throw new GtmError(`Couldn't fetch ${base} from origin: ${why(e)}`, 502, "fetch_failed");
  }
  const tmp = mkdtempSync(join(tmpdir(), "tract-pr-"));
  const work = join(tmp, "work");
  const done = () => {
    try {
      run("git", ["worktree", "remove", "--force", work], repo);
    } catch {
      // Already gone, or never made: nothing to clean.
    }
    rmSync(tmp, { recursive: true, force: true });
  };
  try {
    run("git", ["worktree", "add", "--quiet", "--detach", work, "FETCH_HEAD"], repo);
  } catch (e) {
    done();
    throw new GtmError(`Couldn't make a fresh copy of ${base}: ${why(e)}`, 502, "worktree_failed");
  }
  return { work, base, done };
};

// The branch the person's own copy is on, when it's one of theirs.
const onBranch = (repo: string, run: GhRun): string | null => {
  try {
    const b = run("git", ["symbolic-ref", "--quiet", "--short", "HEAD"], repo);
    return b && !b.startsWith("tract/") ? b : null;
  } catch {
    return null;
  }
};
// A copy for work that stays on this computer: off the branch the person's own copy is on, which is the code
// that was read and where a yes puts it back, or off a branch of Tract's that's being gone on with. Nothing is asked of the remote, and none is needed.
export const localWorktree = (repo: string, from = "", run: GhRun = runCommand): Worktree => {
  const has = (b: string): boolean => {
    try {
      run("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${b}`], repo);
      return true;
    } catch {
      return false;
    }
  };
  let base: string;
  try {
    base = onBranch(repo, run) ?? ["main", "master"].find(has) ?? run("git", ["symbolic-ref", "--short", "HEAD"], repo);
  } catch {
    throw new GtmError("This product's folder isn't a git repo with a branch to work from.", 409, "no_repo");
  }
  const tmp = mkdtempSync(join(tmpdir(), "tract-work-"));
  const work = join(tmp, "work");
  const done = () => {
    try {
      run("git", ["worktree", "remove", "--force", work], repo);
    } catch {
      // Already gone, or never made: nothing to clean.
    }
    rmSync(tmp, { recursive: true, force: true });
  };
  try {
    run("git", ["worktree", "add", "--quiet", "--detach", work, from && has(from) ? `refs/heads/${from}` : `refs/heads/${base}`], repo);
  } catch (e) {
    done();
    throw new GtmError(`Couldn't make a copy of ${base}: ${why(e)}`, 502, "worktree_failed");
  }
  return { work, base, done };
};
// Commit what's staged in a copy and leave it on a tract/ branch on this computer. Nothing is pushed.
export const keepBranch = (repo: string, wt: Worktree, c: { branch: string; title: string; body: string }, run: GhRun = runCommand): { branch: string; base: string } => {
  const branch = branchName(c.branch, wt.base);
  try {
    run("git", ["commit", "--quiet", "--no-verify", "-m", c.title, "-m", c.body], wt.work);
    run("git", ["branch", branch, run("git", ["rev-parse", "HEAD"], wt.work)], repo);
  } catch (e) {
    throw new GtmError(`Couldn't keep the work on a branch: ${why(e)}`, 409, "commit_failed");
  }
  return { branch, base: wt.base };
};
// Whether a branch kept here has gone into the main branch, or is gone.
export const branchState = (repo: string, branch: string, base: string, run: GhRun = runCommand): "open" | "merged" | "closed" => {
  try {
    run("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], repo);
  } catch {
    return "closed";
  }
  try {
    run("git", ["merge-base", "--is-ancestor", `refs/heads/${branch}`, `refs/heads/${base}`], repo);
    return "merged";
  } catch {
    return "open";
  }
};

// Puts a branch kept here into the branch it was made from, on this computer, for the person who said yes to it. Nothing is
// pushed. It only happens where the person's own copy is on that branch with nothing unsaved, and only when
// the two fit together (the product's own record aside, which no branch of Tract's touches); `dry` says whether it would, and changes nothing.
export const takeBranch = (repo: string, branch: string, base: string, dry: boolean, run: GhRun = runCommand): void => {
  branchName(branch, base);
  const mine = `Your copy is as it was. To do it yourself: git merge ${branch}`;
  const on = run("git", ["rev-parse", "--abbrev-ref", "HEAD"], repo);
  if (on !== base) throw new GtmError(`Your copy of the code is on ${on}, not ${base}, so this can't be put in from here. ${mine}`, 409, "merge_blocked");
  if (run("git", ["status", "--porcelain", "--untracked-files=no", "--", ".", ":(exclude)*.tract"], repo)) throw new GtmError(`Your copy of the code has unsaved changes, so this can't be put in from here. ${mine}`, 409, "merge_blocked");
  try {
    run("git", ["merge-tree", "--write-tree", `refs/heads/${base}`, `refs/heads/${branch}`], repo);
  } catch {
    throw new GtmError(`The code changed since in the same places, so this doesn't fit any more. Ask for it again and it starts from the code as it is now. ${mine}`, 409, "merge_blocked");
  }
  if (dry) return;
  try {
    run("git", ["-c", "core.hooksPath=/dev/null", "merge", "--quiet", "--no-ff", "--no-edit", `refs/heads/${branch}`], repo);
  } catch (e) {
    try {
      run("git", ["merge", "--abort"], repo);
    } catch {
      // It never got as far as starting.
    }
    throw new GtmError(`It couldn't be put in: ${why(e)}. ${mine}`, 409, "merge_blocked");
  }
};

// The one rule that matters most here: the default branch is never the one pushed.
export const branchName = (raw: string, base: string): string => {
  const branch = raw.replace(/[^A-Za-z0-9._/-]+/g, "-").replace(/\.{2,}/g, ".").replace(/\/+$/, "");
  if (!branch || branch === base || branch === "HEAD" || !branch.startsWith("tract/")) throw new GtmError("Tract only pushes branches of its own, never the default branch.", 409, "bad_branch");
  return branch;
};

// Commit what's staged in a worktree, push it to a tract/ branch and open the pull request.
export const pushAndOpen = (repo: string, wt: Worktree, pr: { branch: string; title: string; body: string; noVerify?: boolean }, run: GhRun = runCommand): { url: string; branch: string; base: string } => {
  const branch = branchName(pr.branch, wt.base);
  try {
    run("git", ["commit", "--quiet", ...(pr.noVerify ? ["--no-verify"] : []), "-m", pr.title], wt.work);
  } catch (e) {
    const said = why(e);
    throw new GtmError(/nothing to commit|no changes added/i.test(said) ? `Nothing changed against ${wt.base}.` : `Couldn't commit: ${said}`, 409, "commit_failed");
  }
  try {
    run("git", ["push", "--quiet", "origin", `HEAD:refs/heads/${branch}`], wt.work);
  } catch (e) {
    throw new GtmError(`Couldn't push the branch ${branch}: ${why(e)}`, 502, "push_failed");
  }
  let out: string;
  try {
    out = run("gh", ["pr", "create", "--head", branch, "--base", wt.base, "--title", pr.title, "--body", pr.body], repo);
  } catch (e) {
    throw new GtmError(`The branch ${branch} is pushed, but gh couldn't open the pull request: ${why(e)}`, 502, "pr_failed");
  }
  const url = /https?:\/\/\S+/.exec(out)?.[0];
  if (!url) throw new GtmError(`The branch ${branch} is pushed, but gh didn't say where the pull request is.`, 502, "pr_failed");
  return { url, branch, base: wt.base };
};

export const openPullRequest = (repo: string, draft: PullRequestDraft, run: GhRun = runCommand): { url: string; branch: string; base: string } => {
  const wt = freshWorktree(repo, run);
  try {
    branchName(draft.branch, wt.base);
    const target = join(wt.work, draft.file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, draft.text);
    run("git", ["add", "--", draft.file], wt.work);
    try {
      return pushAndOpen(repo, wt, draft, run);
    } catch (e) {
      if (e instanceof GtmError && e.code === "commit_failed" && /^Nothing changed/.test(e.message)) throw new GtmError(`${draft.file} on ${wt.base} already says exactly this.`, 409, "commit_failed");
      throw e;
    }
  } finally {
    wt.done();
  }
};
