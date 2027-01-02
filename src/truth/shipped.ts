// What you shipped that nobody has heard about yet: commits since the changelog was last
// published, read straight from git. Only work since Tract started following the product counts:
// the commit that added its .tract file and everything before it is the product's history, not news
// (a five-year-old repo would otherwise open on "50+ changes"). A .tract file not committed yet
// counts from when it was written. Merges, housekeeping (chore, tests, ci, formatting,
// dependency bumps) and commits that only touch the .tract file are left out: they're not news to a buyer.

import { execFile } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { perCommit } from "../shared/gitref.ts";

export interface Shipped {
  sha: string;
  subject: string;
  at: string;
}

// Never waited for by the whole server: a git history takes a while to read, and every screen asks.
const git = (repo: string, args: string[]): Promise<string> =>
  new Promise((ok, no) => execFile("git", ["-C", repo, ...args], { encoding: "utf8", timeout: 5000, maxBuffer: 16 * 1024 * 1024 }, (e, out) => (e ? no(new Error(e.message, { cause: e })) : ok(out))));

const HOUSEKEEPING = /^(chore|test|tests|ci|build|style|refactor|wip|lint|format|deps?|bump|typo|revert|merge)\b|^merge (pull request|branch)/i;
// A commit that only touched the go-to-market itself (the .tract file, and the .ignore that keeps it
// out of search) changed nothing a buyer can use.
const gtmOnly = (files: string[]): boolean => files.length > 0 && files.every((f) => f.endsWith(".tract") || f === ".ignore" || f.endsWith("/.ignore"));
// Enough for a changelog entry; older work was either announced or isn't news any more.
const MAX = 50;

// The git log arguments for "since the changelog, and only since Tract started following".
const sinceArgs = async (repo: string, since: string | null): Promise<string[]> => {
  const f = await followedSince(repo);
  // A bare day means from its start: git reads "2026-12-08" alone as that day at the current time of
  // day, so a commit from this morning would drop out by the afternoon.
  const window = `--since=${since ? (/^\d{4}-\d{2}-\d{2}$/.test(since) ? `${since} 00:00:00` : since) : "14 days ago"}`;
  if (!f) return [window];
  // After the commit that added the .tract file (never it, never before it); uncommitted, after it was written.
  if (f.sha) return [window, `${f.sha}..HEAD`];
  // Not committed yet: from when the file was written, or the window, whichever is later.
  const from = Math.max(Date.parse(f.at), since ? Date.parse(since) || 0 : Date.now() - 14 * 86_400_000);
  return [`--since=${new Date(from).toISOString()}`];
};

// Where Tract started following a repo: the commit that first added a .tract file at its root, or
// (not committed yet) when the file was written. Null when the repo has no .tract file at all.
export interface Followed {
  // The commit that added the file; commits after it are news. Null while the file isn't committed.
  sha: string | null;
  at: string;
}
// The adding commit never changes, so it's read once per repo.
const added = new Map<string, Followed>();
// Until it's committed, git is asked once for each commit that lands.
const adding = perCommit<string>();
export const followedSince = async (repo: string): Promise<Followed | null> => {
  const known = added.get(repo);
  if (known) return known;
  let files: string[];
  try {
    files = readdirSync(repo).filter((f) => f.endsWith(".tract"));
  } catch {
    return null;
  }
  if (!files.length) return null;
  try {
    // Oldest last: the first commit to add any root .tract file.
    const log = await adding(repo, files.join("\0"), () => git(repo, ["log", "--diff-filter=A", "--format=%H%x1f%cI", "--", ...files.map((f) => `:(top,literal)${f}`)]), () => true);
    const [sha, at] = (log.trim().split("\n").pop() ?? "").split("\x1f");
    if (sha && at) {
      const f = { sha, at };
      added.set(repo, f);
      return f;
    }
  } catch {
    // Not a repo git can read: fall through to the file's own age.
  }
  const born = Math.min(...files.map((f) => {
    const st = statSync(join(repo, f));
    return st.birthtimeMs > 0 ? st.birthtimeMs : st.mtimeMs;
  }));
  return { sha: null, at: new Date(born).toISOString() };
};

// `since`: when the changelog was last published (ISO), or null for the last two weeks.
// A folder with no git history has nothing to announce; git failing is reported, not hidden.
type Listed<T> = { commits: T[]; problem: string | null };
// "14 days ago" moves on by itself, so an answer is kept for the hour it was worked out in.
const windowOf = async (repo: string, since: string | null): Promise<string> => JSON.stringify([since, await followedSince(repo), Math.floor(Date.now() / 3_600_000)]);
const listings = perCommit<Listed<Shipped>>();
const details = perCommit<Listed<ShippedDetail>>();
export const unannounced = async (repo: string, since: string | null): Promise<Listed<Shipped>> =>
  existsSync(join(repo, ".git")) ? listings(repo, await windowOf(repo, since), () => listSince(repo, since), (l) => !l.problem) : { commits: [], problem: null };
const listSince = async (repo: string, since: string | null): Promise<Listed<Shipped>> => {
  let out: string;
  try {
    out = await git(repo, ["log", "--no-merges", ...(await sinceArgs(repo, since)), "--format=%x1e%h%x1f%s%x1f%cI", "--name-only", "-n", String(MAX * 2)]);
  } catch (e) {
    return { commits: [], problem: `Couldn't read git history: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}` };
  }
  const commits = out
    .split("\x1e")
    .map((rec) => {
      const [head = "", ...names] = rec.split("\n");
      return { parts: head.split("\x1f"), files: names.map((f) => f.trim()).filter(Boolean) };
    })
    .filter((r) => r.parts.length === 3 && Boolean(r.parts[0]) && !gtmOnly(r.files))
    .map(({ parts: [sha = "", subject = "", at = ""] }) => ({ sha, subject: subject.trim(), at }))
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
export const unannouncedDetail = async (repo: string, since: string | null): Promise<Listed<ShippedDetail>> => details(repo, await windowOf(repo, since), () => detailSince(repo, since), (l) => !l.problem);
const detailSince = async (repo: string, since: string | null): Promise<Listed<ShippedDetail>> => {
  const listed = await unannounced(repo, since);
  if (!listed.commits.length) return { commits: [], problem: listed.problem };
  const want = new Set(listed.commits.map((c) => c.sha));
  let out: string;
  try {
    out = await git(repo, ["log", "--no-merges", ...(await sinceArgs(repo, since)), "--format=%x1e%h%x1f%b%x1f", "--name-only", "-n", String(MAX * 2)]);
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

// The work of the last few days, whatever it was announced as: what Claude reads for drift (work
// that serves no current intent). Merges and housekeeping are left out; each commit keeps the files
// it touched, so the subject isn't all there is to go on.
export interface Work {
  sha: string;
  subject: string;
  at: string;
  files: string[];
  more: number;
}
const WORK_MAX = 30;
const WORK_FILES = 8;
export const recentWork = async (repo: string, days = 14): Promise<{ commits: Work[]; problem: string | null }> => {
  if (!existsSync(join(repo, ".git"))) return { commits: [], problem: null };
  let out: string;
  try {
    out = await git(repo, ["log", "--no-merges", `--since=${days} days ago`, "--format=%x1e%h%x1f%s%x1f%cI%x1f", "--name-only", "-n", String(WORK_MAX * 2)]);
  } catch (e) {
    return { commits: [], problem: `Couldn't read git history: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}` };
  }
  const commits = out
    .split("\x1e")
    .map((rec) => rec.split("\x1f"))
    .filter((p) => p.length === 4 && Boolean(p[0]?.trim()))
    .map(([sha = "", subject = "", at = "", names = ""]) => {
      const files = names.split("\n").map((f) => f.trim()).filter(Boolean);
      return { sha: sha.trim(), subject: subject.trim(), at: at.trim(), files: files.slice(0, WORK_FILES), more: Math.max(0, files.length - WORK_FILES) };
    })
    .filter((c) => c.subject && !HOUSEKEEPING.test(c.subject))
    .slice(0, WORK_MAX);
  return { commits, problem: null };
};
