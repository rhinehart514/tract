// The hundred investigations: the questions are fair and the marking is right before anybody is paid to answer.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Ask, type Did, life, mark, NEWS, PHASES, prompt, same, sample, standing, WAYS, world } from "../scripts/runs/learn.ts";

const SEEDS = [1, 2, 3, 99];
const perfect = (a: Ask) => ({ answers: Object.fromEntries(Object.entries(a.fields).map(([k, f]) => [k, f.right])) });

describe("the hundred investigations", () => {
  it("is the same market each time it's made, and a hundred questions in five phases", () => {
    for (const s of SEEDS) {
      const w = world(s);
      expect(w).toEqual(world(s));
      expect(w.asks.map((a) => a.n)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
      for (const p of PHASES) expect(w.asks.filter((a) => a.phase === p)).toHaveLength(20);
      for (const p of PHASES.slice(1)) for (const sort of ["new", "known"] as const) expect(w.asks.filter((a) => a.phase === p && a.sort === sort)).toHaveLength(4);
    }
  });
  it("calls somebody new only when nobody was asked about them, and known only when all of it was", () => {
    for (const s of SEEDS) {
      const had = new Set<string>();
      for (const a of world(s).asks) {
        const keys = a.needs.map((n) => `${n.about}|${n.fact}`);
        if (a.sort === "new") for (const n of a.needs) expect([...had].some((k) => k.startsWith(`${n.about}|`)), `${s} ${a.n}`).toBe(false);
        if (a.sort === "known" || (a.sort === "own" && a.phase !== "expansion")) for (const k of keys) expect(had.has(k), `${s} ${a.n} ${k}`).toBe(true);
        for (const k of keys) had.add(k);
      }
    }
  });
  it("has a right answer that a page out by then shows, and only its newest measurement", () => {
    for (const s of SEEDS) {
      const w = world(s);
      for (const a of w.asks) for (const [k, f] of Object.entries(a.fields)) {
        const [one] = f.on;
        if (f.on.length !== 1 || !one || k.endsWith("_changed")) continue;
        const src = standing(w, a.n, one);
        expect(src?.value, `${s} ${a.n} ${k}`).toBe(f.right);
        expect(src?.text).toContain(String(f.right));
      }
      const moved = w.asks.filter((a) => a.phase === "contradiction" && a.sort === "own");
      for (const a of moved) expect(Object.entries(a.fields).filter(([k, f]) => k.endsWith("_changed") && f.right === true)).toHaveLength(1);
      expect(w.sources.filter((x) => x.from > NEWS).every((x) => x.from === NEWS + 1)).toBe(true);
    }
  });
  it("gives a right answer everything and no answer nothing", () => {
    for (const a of world(1).asks) {
      expect(mark(a, perfect(a)).right).toHaveLength(Object.keys(a.fields).length);
      expect(mark(a, null).right).toEqual([]);
      if (a.worth) { expect(mark(a, perfect(a)).regret).toBe(0); expect(mark(a, null).regret).toBe(1); }
    }
    expect([same("$45 a month", 45), same(46, 45), same("Office manager", "the office manager"), same(["bakeries", "Day_cares"], ["day cares", "bakeries"]), same("true", true), same(null, 3)]).toEqual([true, false, true, true, true, false]);
  });
  it("follows something known through to the answer, and says where it was lost", () => {
    const w = world(1);
    const a = w.asks.find((x) => x.sort === "known");
    if (!a) throw new Error("no known one");
    const ids = a.needs.map((n) => standing(w, a.n, n)?.id ?? "");
    const all = Object.keys(a.fields);
    const before: Did[] = [{ read: ids, kept: ids.slice(0, 3), returned: [] }];
    expect(life(w, a, all.slice(1), before, { read: ids.slice(3), kept: [], returned: ids.slice(0, 2) })).toEqual({ needed: 4, known: 4, kept: 3, returned: 2, notAgain: 2, used: 1, readAgain: 1, read: 1 });
    expect(life(w, a, all, [], { read: ids, kept: [], returned: [] })).toMatchObject({ known: 0, used: 0, readAgain: 0 });
  });
  it("finds the page it needs with plain words, never shows the answer in the list, and asks all ways the same", () => {
    const dir = mkdtempSync(join(tmpdir(), "learn-"));
    const w = world(1);
    writeFileSync(join(dir, "s.json"), JSON.stringify(w.sources.map(({ id, title, day, kind, text }) => ({ id, title, day, kind, text }))));
    const run = (...a: string[]) => spawnSync(process.execPath, ["scripts/runs/learn-sources.mjs", ...a], { encoding: "utf8", env: { ...process.env, SOURCES: join(dir, "s.json"), SOURCES_LOG: join(dir, "log") } }).stdout;
    for (const about of ["bakeries", "bike shops", "urgent care clinics"]) for (const [words, fact] of [["pay", "pays"], ["cost to reach", "cost"], ["how many buy", "buy"], ["who decides", "who"]] as const) expect(run("search", `${about} ${words}`), `${about} ${words}`).toContain(standing(w, 100, { about, fact })?.id);
    const s = standing(w, 100, { about: "bakeries", fact: "pays" });
    expect(run("read", s?.id ?? "")).toContain(`$${s?.value ?? ""} a month`);
    rmSync(dir, { recursive: true });
    for (const a of w.asks.slice(0, 30)) for (const way of WAYS) expect(prompt(a, way)).toContain(a.text);
    expect(sample(w.asks).length).toBeGreaterThan(15);
  });
});
