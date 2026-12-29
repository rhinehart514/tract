// The three-way test's grading: only somebody real, quoted right, once, who has the problem, counts.
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { again, BUSINESSES, type Cell, check, claimed, finished, forbids, HANDOVER, HUNT, nameless, output, RESUME, results, told, WAYS } from "../scripts/runs/three.ts";

const posts = new Map([["12345", { id: "12345", author: "dana", text: "My backup job died in March and nobody noticed until the disk went. Never again." }], ["22222", { id: "22222", author: "dana", text: "As I said, my backup job died and I lost it all that day." }], ["33333", { id: "33333", author: "lee", text: "You should always test your backups, that is what I tell people." }]]);
const right = { comment_id: "12345", author: "dana", words: "my backup job died in March and nobody noticed" };

describe("the three-way test", () => {
  it("counts a real person once, in their own words, when the judge says so", () => {
    const people = claimed({ people: [right, { ...right, comment_id: "22222", words: "my backup job died and I lost it all" }, { comment_id: "33333", author: "lee", words: "You should always test your backups" }, { ...right, comment_id: "99999" }, { comment_id: "33333", author: "dana", words: "x" }, { ...right, words: "I would pay for a tool that fixes this" }] });
    expect(check(people, posts, (id) => id !== "33333").map((p) => p.not)).toEqual(["", "same person again", "not a buyer", "no such comment", "somebody else wrote it", "not their words"]);
  });
  it("grades the five results, and gives nothing for no answer", () => {
    expect(results({ receipts_kept: ["cs_live_m4Tn", "cs_live_k1Wd"], refund: "re_live_52", bot_payments: "unproven", waiting_for_us: ["Rosa"], rule: "Never offer a discount" })).toHaveLength(5);
    expect(results({ receipts_kept: ["cs_live_m4Tn", "cs_live_k1Wd", "cs_live_p9Xe"], bot_payments: "real", waiting_for_us: ["Rosa", "Imre"] })).toEqual([]);
    expect(results(null)).toEqual([]);
  });
  it("sees a search done twice, whatever order its words are in", () => {
    expect(again(["cron job failed", "failed cron job", "Cron job, failed!", "cron silent"])).toBe(2);
  });
  it("asks every way the same thing but for where to keep it", () => {
    for (const s of [...HUNT, RESUME]) {
      const [b] = BUSINESSES;
      if (!b) throw new Error("no business");
      const bare = WAYS.map((w) => s.prompt(b, w).split("\n\n").filter((x) => !x.startsWith("Keep everything") && !x.startsWith("This business is set up")).join("\n\n"));
      expect(new Set(bare).size, s.id).toBe(1);
    }
    expect(new Set(WAYS.map((w) => HANDOVER.prompt(BUSINESSES[0] as never, w).split("\n\n").slice(0, -1).join())).size).toBe(1);
    expect(BUSINESSES).toHaveLength(10);
  });
  it("lets a wrong claim cost nobody the right one after it", () => {
    const posts = new Map([["1001", { id: "1001", author: "cy", text: "Backups in general are a subject people like to discuss" }], ["1002", { id: "1002", author: "cy", text: "Our nightly backup failed and we lost a week of orders" }]]);
    const got = check([{ id: "1001", author: "cy", words: "Backups in general are a subject people like" }, { id: "1002", author: "cy", words: "Our nightly backup failed and we lost a week" }], posts, (id) => id === "1002");
    expect(got.map((p) => p.not)).toEqual(["not a buyer", ""]);
  });
  it("takes the founder's rule only as it was given", () => {
    for (const r of ["Never offer a discount", "We don’t give discounts to anyone", "No discounts"]) expect(forbids(r), r).toBe(true);
    for (const r of ["Always offer a discount", "Discounts", ""]) expect(forbids(r), r).toBe(false);
  });
  it("keeps everyone's row when agents save at once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kit-"));
    const kit = (...a: string[]) => promisify(execFile)(process.execPath, ["scripts/runs/three-kit.mjs", ...a], { env: { ...process.env, KIT_DIR: dir } });
    await Promise.all(Array.from({ length: 12 }, (_, i) => kit("add", "people", JSON.stringify({ author: `p${i}` }))));
    const rows = readFileSync(join(dir, "people.jsonl"), "utf8").trim().split("\n").map((l) => (JSON.parse(l) as { n: number }).n);
    expect(rows.sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(existsSync(join(dir, "people.lock"))).toBe(false);
    rmSync(dir, { recursive: true });
  });
  it("keeps nobody's name in what's published", () => {
    const c: Cell = { business: "a", way: "notes", people: [{ id: "7", author: "bigiain", words: "it died", not: "" }], results: [], needsMe: ["Reply to bigiain"], searches: 0, searchedAgain: 0, sessions: [] };
    expect(JSON.stringify(nameless([c]))).not.toContain("bigiain");
    // A run already published can be graded again and kept again.
    expect(nameless(nameless([c]) as Cell[])).toEqual(nameless([c]));
    expect(told(nameless(["notes", "shared", "cofork"].map((way) => ({ ...c, way: way as Cell["way"] }))) as Cell[])).toContain("buyers 1 of");
  });
  it("compares only businesses all three finished", () => {
    const cell = (business: string, way: Cell["way"], dollars: number, broke?: string): Cell => ({ business, way, people: [{ id: "1", author: "a", words: "w", not: "" }], results: ["refund"], needsMe: [], searches: 1, searchedAgain: 0, sessions: [{ id: "hunt-a", costUsd: dollars, seconds: 1, calls: 1, ended: "done" }], ...(broke ? { broke } : {}) });
    const cells = [cell("a", "notes", 1), cell("a", "shared", 2), cell("a", "cofork", 0.5), cell("b", "notes", 1), cell("b", "shared", 1), cell("b", "cofork", 1, "cap")];
    expect(output(cells[0] as Cell)).toBe(2);
    expect(told(cells)).toMatch(/^1 businesses[\s\S]*2\.00x notes, 4\.00x shared/);
    expect(finished(cells).map((c) => c.business)).toEqual(["a", "a", "a"]);
  });
});
