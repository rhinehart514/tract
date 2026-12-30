import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runTemp } from "../scripts/runtemp.ts";

describe("a test run's temp folder", () => {
  const was = process.env.TMPDIR;
  let base: string;
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "rt-"));
    process.env.TMPDIR = base;
  });
  afterEach(() => {
    if (was === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = was;
  });

  it("is where this run's own folders go", () => {
    expect(basename(was ?? "")).toMatch(/^tt-\d+-/);
  });

  it("goes when the run ends, with everything in it", () => {
    const end = runTemp(base);
    const made = mkdtempSync(join(tmpdir(), "tract-x-"));
    writeFileSync(join(made, "a.txt"), "a");
    expect(made.startsWith(join(base, `tt-${process.pid}-`))).toBe(true);
    end();
    expect(existsSync(made)).toBe(false);
    expect(process.env.TMPDIR).toBe(base);
  });

  it("clears up after a killed run, and leaves a live one and anything else alone", () => {
    const gone = spawnSync(process.execPath, ["-e", ""]).pid;
    const dead = join(base, `tt-${gone}-aaaaaa`);
    const live = join(base, `tt-${process.pid}-bbbbbb`);
    const other = join(base, "tract-import-cccccc");
    for (const d of [dead, live, other]) mkdirSync(d);
    runTemp(base)();
    expect([dead, live, other].map((d) => existsSync(d))).toEqual([false, true, true]);
  });
});
