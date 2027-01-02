// What's changed and not merged yet, on every working copy of a product: the project's own folder and each
// worktree git knows about. Read from git and nothing else, and nothing is written. A copy whose changes
// are already on the branch that ships, or that nobody has touched for a week, says nothing.

import { stat } from "node:fs/promises";
import { join } from "node:path";
import { headOf, shippingHeadOf } from "../shared/gitref.ts";
import { git, unsaved } from "./picture.ts";

export interface Copy {
  dir: string;
  // The project's own folder, rather than one made beside it.
  main: boolean;
  branch: string;
  files: string[];
  // When a file in it, or its last commit, was last written (ms).
  at: number;
}

const WEEK = 7 * 86_400_000;
const MOST = 24;

const listed = async (repo: string): Promise<{ dir: string; branch: string }[]> =>
  (await git(repo, ["worktree", "list", "--porcelain"])).split("\n\n").flatMap((b) => {
    const dir = /^worktree (.+)$/m.exec(b)?.[1];
    return dir && !/^(bare|prunable)/m.test(b) ? [{ dir, branch: /^branch refs\/heads\/(.+)$/m.exec(b)?.[1] ?? "" }] : [];
  });

// Every folder a product is worked on in. Asked often and changed rarely, so it's kept a few seconds.
const folders = new Map<string, { at: number; list: Promise<string[]> }>();
export const foldersOf = (repo: string): Promise<string[]> => {
  const had = folders.get(repo);
  if (had && Date.now() - had.at < 5_000) return had.list;
  const list = listed(repo).then((all) => [...new Set([repo, ...all.map((w) => w.dir)])], () => [repo]);
  folders.set(repo, { at: Date.now(), list });
  return list;
};

const lately = async (dir: string, files: readonly string[]): Promise<number> =>
  Math.max(0, ...(await Promise.all(files.slice(0, 400).map((f) => stat(join(dir, f)).then((s) => s.mtimeMs, () => 0)))));

const copyIn = async (repo: string, w: { dir: string; branch: string }, main: boolean, now: number): Promise<Copy | null> => {
  const loose = await unsaved(w.dir);
  const head = headOf(w.dir);
  const base = shippingHeadOf(repo);
  let ahead: string[] = [];
  let at = await lately(w.dir, loose);
  if (base && head && head !== base) {
    // Changed here since it left the branch that ships, and still different from it: a change that was
    // merged as one commit is on both, and isn't waiting for anything.
    const [since, now] = await Promise.all([git(w.dir, ["diff", "--name-only", "-z", `${base}...${head}`]), git(w.dir, ["diff", "--name-only", "-z", base, head])]);
    const differs = new Set(now.split("\0"));
    ahead = since.split("\0").filter((f) => f && differs.has(f));
    if (ahead.length) at = Math.max(at, Number(await git(w.dir, ["log", "-1", "--format=%ct", head])) * 1000);
  }
  const files = [...new Set([...loose, ...ahead])];
  return files.length && now - at < WEEK ? { dir: w.dir, main, branch: w.branch, files, at } : null;
};

const FRESH = 4_000;
export type Copies = (repo: string) => Promise<Copy[]>;
export const createCopies = (now: () => number = Date.now): Copies => {
  const held = new Map<string, { at: number; list: Promise<Copy[]>; last: Copy[] | null }>();
  const read = async (repo: string): Promise<Copy[]> => {
    const all = await listed(repo).catch(() => []);
    const out: Copy[] = [];
    let next = 0;
    const one = async () => {
      for (let i = next++; i < Math.min(all.length, MOST); i = next++) {
        const w = all[i];
        const c = w ? await copyIn(repo, w, i === 0, now()).catch(() => null) : null;
        if (c) out.push(c);
      }
    };
    await Promise.all([one(), one(), one()]);
    return out.sort((a, b) => b.at - a.at);
  };
  return (repo) => {
    const had = held.get(repo);
    if (had && now() - had.at < FRESH) return had.last ? Promise.resolve(had.last) : had.list;
    const e = { at: now(), list: read(repo), last: had?.last ?? null };
    held.set(repo, e);
    e.list.then((l) => (e.last = l), () => undefined);
    // What was true a moment ago is shown while it's read again.
    return e.last ? Promise.resolve(e.last) : e.list;
  };
};
