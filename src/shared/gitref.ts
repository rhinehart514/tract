// Which commit a repo is on, read from git's own files instead of by starting git. The home screen
// asks this of every repo each time anything is looked at; starting a process each time is what made
// it slow. Null when it can't be told this way (no repo, or refs kept in a form not read here):
// the caller asks git itself.

import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const read = (file: string): string | null => {
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
};

// A worktree has its own HEAD and shares everything else with the repo it came from.
const dirsOf = (repo: string): { own: string; shared: string } | null => {
  for (let at = resolve(repo); ; at = dirname(at)) {
    const git = join(at, ".git");
    let own: string | null = null;
    try {
      own = statSync(git).isDirectory() ? git : (/^gitdir:\s*(.+)$/m.exec(read(git) ?? "")?.[1]?.trim() ?? null);
    } catch {
      // Not here: one folder up.
    }
    if (own) {
      const dir = resolve(at, own);
      return { own: dir, shared: resolve(dir, read(join(dir, "commondir")) ?? ".") };
    }
    if (dirname(at) === at) return null;
  }
};

// Whether there's a repository here at all, without asking git: a checkout, or a bare one.
export const inGit = (repo: string): boolean => dirsOf(repo) !== null || read(join(repo, "HEAD")) !== null;

const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const shaOf = (repo: string, ref: string): string | null => {
  const d = dirsOf(repo);
  if (!d) return null;
  let name = ref;
  for (let hops = 0; hops < 5; hops++) {
    const said = read(join(name === "HEAD" ? d.own : d.shared, name));
    if (said === null) break;
    if (SHA.test(said)) return said;
    const next = /^ref:\s*(\S+)$/.exec(said)?.[1];
    if (!next) return null;
    name = next;
  }
  const packed = read(join(d.shared, "packed-refs"))?.split("\n").find((l) => l.endsWith(` ${name}`))?.split(" ")[0] ?? "";
  return SHA.test(packed) ? packed : null;
};

export const headOf = (repo: string): string | null => shaOf(repo, "HEAD");
// The branch that ships: origin's default, else its main or master.
export const shippingHeadOf = (repo: string): string | null => {
  for (const b of ["HEAD", "main", "master"]) {
    const sha = shaOf(repo, `refs/remotes/origin/${b}`);
    if (sha) return sha;
  }
  return null;
};

// An answer worked out from a commit is the same answer until the commit moves. `key` holds
// everything else it depends on. Asked for twice at once, it's worked out once.
export const perCommit = <T>(max = 60) => {
  const kept = new Map<string, Promise<T>>();
  return (repo: string, key: string, work: () => Promise<T>, keep: (v: T) => boolean): Promise<T> => {
    const head = headOf(repo);
    if (!head) return work();
    const k = `${resolve(repo)}\0${head}\0${key}`;
    const had = kept.get(k);
    if (had) return had;
    const v = work();
    kept.set(k, v);
    const drop = () => {
      if (kept.get(k) === v) kept.delete(k);
    };
    v.then((x) => {
      if (!keep(x)) drop();
    }, drop);
    for (const old of kept.keys()) if (kept.size > max) kept.delete(old);
    return v;
  };
};

// What a repo's settings say is the same until the file is written again.
export const perSettings = <T>() => {
  const kept = new Map<string, { stamp: string; v: T }>();
  return (repo: string, work: () => T): T => {
    const d = dirsOf(repo);
    if (!d) return work();
    let stamp: string;
    try {
      const s = statSync(join(d.shared, "config"));
      stamp = `${s.mtimeMs} ${s.size} ${s.ino}`;
    } catch {
      return work();
    }
    const had = kept.get(repo);
    if (had?.stamp === stamp) return had.v;
    const v = work();
    kept.set(repo, { stamp, v });
    return v;
  };
};
