// What has been merged, whether its checks passed, and what was last put live. Merges are read from git;
// checks and deployments from GitHub through the person's own gh, read-only, asked now and then and never
// waited for. When GitHub can't be asked, or says nothing, that's unknown here and never a yes.

import { execFile } from "node:child_process";
import { headOf, perCommit, shippingHeadOf } from "../shared/gitref.ts";
import { git } from "./picture.ts";
import { originOf } from "./pullrequest.ts";

export interface Merge {
  sha: string;
  at: string;
  says: string;
  files: string[];
}
export type Checks = { is: "passed" | "failed" | "running"; failed: string[]; url: string; at: string } | { is: "none" | "unknown" };
export interface Live {
  sha: string;
  at: string;
  url: string;
}
export interface Shipping {
  // The branch that ships, newest first. Its commits are numbered by where they stand in this list.
  merges: Merge[];
  checks: Checks;
  live: Live | null;
  // Merged since what was last put live, by commit. Null when that can't be told.
  after: string[] | null;
  // Why GitHub's part isn't known: nothing to ask it about, it can't be asked, or it hasn't answered yet.
  github: "ok" | "no-remote" | "cant-ask" | "asking";
}

const histories = perCommit<Merge[]>();
const history = (repo: string, head: string): Promise<Merge[]> =>
  histories(repo, head, async () =>
    (await git(repo, ["log", head, "--no-merges", "--since=180 days ago", "-n", "400", "--format=%x1e%H%x1f%cI%x1f%s%x1f", "--name-only"])).split("\x1e").flatMap((rec) => {
      const [sha = "", at = "", says = "", files = ""] = rec.split("\x1f");
      return sha.trim() && at ? [{ sha: sha.trim(), at, says: says.trim(), files: files.split("\n").map((f) => f.trim()).filter(Boolean) }] : [];
    }), () => true);

// One read of GitHub's own API. Null when it can't be asked. Never anything but a GET.
export type GhRead = (repo: string, path: string) => Promise<unknown>;
export const readWithGh: GhRead = (repo, path) =>
  new Promise((done) => {
    execFile(process.env.TRACT_GH?.trim() || "gh", ["api", "--method", "GET", path], { cwd: repo, timeout: 12_000, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" } }, (e, out) => {
      if (e) return done(null);
      try {
        done(JSON.parse(out));
      } catch {
        done(null);
      }
    });
  });

interface Run { name?: string; status?: string; conclusion?: string | null; html_url?: string; completed_at?: string | null }
const BAD = new Set(["failure", "timed_out", "startup_failure", "action_required"]);
const checksOf = (raw: unknown): Checks => {
  const runs = (raw as { check_runs?: Run[] } | null)?.check_runs;
  if (!runs) return { is: "unknown" };
  if (!runs.length) return { is: "none" };
  const failed = runs.filter((r) => BAD.has(r.conclusion ?? ""));
  const at = runs.map((r) => r.completed_at ?? "").sort().at(-1) ?? "";
  if (failed.length) return { is: "failed", failed: failed.map((r) => r.name ?? "a check").slice(0, 5), url: failed[0]?.html_url ?? "", at };
  if (runs.some((r) => r.status !== "completed")) return { is: "running", failed: [], url: runs[0]?.html_url ?? "", at };
  return runs.some((r) => r.conclusion === "success") ? { is: "passed", failed: [], url: runs[0]?.html_url ?? "", at } : { is: "none" };
};
interface Deployment { id?: number; sha?: string; created_at?: string; environment?: string; production_environment?: boolean }
const liveOf = async (read: GhRead, repo: string): Promise<Live | null> => {
  const all = (await read(repo, "repos/{owner}/{repo}/deployments?per_page=30")) as Deployment[] | null;
  if (!Array.isArray(all)) return null;
  const out = all.filter((d) => d.production_environment === true || /^production\b/i.test(d.environment ?? ""));
  for (const d of out.slice(0, 4)) {
    const said = (await read(repo, `repos/{owner}/{repo}/deployments/${d.id ?? 0}/statuses?per_page=10`)) as { state?: string; environment_url?: string; created_at?: string }[] | null;
    const ok = Array.isArray(said) ? said.find((s) => s.state === "success") : undefined;
    if (ok && d.sha) return { sha: d.sha, at: ok.created_at ?? d.created_at ?? "", url: ok.environment_url ?? "" };
  }
  return null;
};

const sinces = perCommit<string[] | null>();
const sinceLive = (repo: string, head: string, sha: string): Promise<string[] | null> =>
  sinces(repo, `${head} ${sha}`, async () => (await git(repo, ["rev-list", "-n", "2000", `${sha}..${head}`]).catch(() => null))?.split("\n").filter(Boolean) ?? null, () => true);

const EVERY = 5 * 60_000;
// While checks are running, or nothing has been heard, it's asked sooner.
const SOON = 45_000;
type Said = Omit<Shipping, "merges" | "after">;
export type ShippingOf = (repo: string) => Promise<Shipping>;
export const createShipping = (read: GhRead = readWithGh, now: () => number = Date.now): ShippingOf => {
  const held = new Map<string, { at: number; head: string; said: Said; busy: boolean }>();
  const ask = async (repo: string, head: string): Promise<Said> => {
    const raw = await read(repo, `repos/{owner}/{repo}/commits/${head}/check-runs?per_page=100`);
    if (raw === null) return { checks: { is: "unknown" }, live: null, github: "cant-ask" };
    return { checks: checksOf(raw), live: await liveOf(read, repo), github: "ok" };
  };
  return async (repo) => {
    // With nowhere to ship from, its own last commits are what there is.
    const head = shippingHeadOf(repo) ?? headOf(repo);
    const merges = head ? await history(repo, head).catch(() => []) : [];
    if (!head || !/github\.com/i.test(originOf(repo) ?? "")) return { merges, checks: { is: "unknown" }, live: null, after: null, github: "no-remote" };
    const had = held.get(repo);
    const wait = had?.said.checks.is === "running" || had?.said.github === "cant-ask" ? SOON : EVERY;
    if (!had || (!had.busy && (now() - had.at > wait || had.head !== head))) {
      const e = { at: now(), head, said: had?.head === head ? had.said : { checks: { is: "unknown" } as const, live: had?.said.live ?? null, github: "asking" as const }, busy: true };
      held.set(repo, e);
      ask(repo, head).then((s) => (e.said = s), () => (e.said = { checks: { is: "unknown" }, live: null, github: "cant-ask" })).finally(() => (e.busy = false));
    }
    const said = held.get(repo)?.said ?? { checks: { is: "unknown" } as const, live: null, github: "asking" as const };
    return { merges, ...said, after: said.live ? await sinceLive(repo, head, said.live.sha) : null };
  };
};
