// One temp folder for a whole test run, deleted when the run ends. Tests make hundreds of folders
// (repos, stores) through tmpdir(), and left behind they filled a disk within a day. TMPDIR points
// here before any worker starts, so a new test is covered without doing anything.

import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Short, and in /tmp, on purpose: stores put their sockets in here, some of them several folders down,
// and macOS allows a socket path 104 bytes. Its own temp folder takes half of that.
const SHORT = existsSync("/tmp") ? "/tmp" : tmpdir();
const NAME = /^tt-(\d+)-[A-Za-z0-9]{6}$/;

const running = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

// A store host can still be closing its files, so deleting tries again for a moment. What it can't
// delete never fails a run: the next run takes it.
const drop = (dir: string): void => {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Left for the next run.
  }
};

export const runTemp = (base = SHORT): (() => void) => {
  // Folders of runs that were killed before they could clean up.
  for (const name of readdirSync(base)) {
    const pid = NAME.exec(name)?.[1];
    if (pid && !running(Number(pid))) drop(join(base, name));
  }
  const was = process.env.TMPDIR;
  const dir = mkdtempSync(join(base, `tt-${process.pid}-`));
  process.env.TMPDIR = dir;
  return () => {
    if (was === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = was;
    drop(dir);
  };
};

// Vitest's globalSetup: what it returns runs when the run ends.
export default (): (() => void) => runTemp();
