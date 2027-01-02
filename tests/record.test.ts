// The record (src/record, src/core/record.ts): what's kept, and that the judge says "can't tell"
// whenever it can't. The numbers here are made by hand so the right answer is known.

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays } from "../src/core/dates.ts";
import { overheard, pathOf, siteOf } from "../src/core/overhear.ts";
import { effectOf, happenedText, pagesOf, shiftsIn, together, whereIn, type Judged, type Reading } from "../src/core/record.ts";
import { isShared, routeOf, routesOf } from "../src/core/routes.ts";
import { createRecord, NOTHING_SAID, type RecordStore } from "../src/record/index.ts";
import { heardBefore, heardFromHook, heardIn } from "../src/record/past.ts";
import type { WorkspaceStore } from "../src/core/store.ts";
import { memoryStore } from "../src/shared/store.ts";

const D0 = "2026-10-01";
const day = (n: number) => addDays(D0, n);
// A steady wobble, the same every run: no test depends on chance.
const wobble = (n: number) => 1 + 0.08 * Math.sin(n * 2.4);
const series = (about: string, days: number, at: (n: number) => number, over: Partial<Reading> = {}): Reading[] =>
  Array.from({ length: days }, (_, n) => ({ site: "example.com", source: "Google search", metric: "views", about, day: day(n), value: Math.round(at(n) * wobble(n)) }) satisfies Reading).map((r) => ({ ...r, ...over }));

describe("which pages a file makes", () => {
  it("reads Next.js, plain PHP and shared files", () => {
    expect(routeOf("apps/web/app/(utilities)/events/[eventId]/page.tsx")).toBe("/events/*");
    expect(routeOf("apps/web/app/page.tsx")).toBe("/");
    expect(routeOf("app/events/list.tsx")).toBe("/events");
    expect(routeOf("how-many-mice/3-mice.php")).toBe("/how-many-mice/3-mice.php");
    expect(routeOf("public/pricing/index.html")).toBe("/pricing");
    // Shared by many pages, or no page at all.
    for (const f of ["apps/web/app/layout.tsx", "packages/ui/button.tsx", "includes/header.php", "README.md", "tests/a.php", "app/api/x/route.ts", ".github/x.md"]) expect(routeOf(f), f).toBeNull();
  });
  it("doesn't take notes about the code for pages", () => {
    for (const f of ["SECURITY.md", "CONTRIBUTING.md", "Contributing.md", "CODE_OF_CONDUCT.md", "apps/web/SETUP.md", "self-hosting.md", "packages/ui/installation.md", "deployment-guide.md", ".github/SECURITY.md", "guides/HOW_TO_RELEASE.md"]) expect(routeOf(f), f).toBeNull();
    // A site's own words still are.
    expect(routeOf("about.md")).toBe("/about.md");
    expect(routeOf("blog/security.md")).toBe("/blog/security.md");
    expect(routeOf("public/setup.html")).toBe("/setup.html");
  });
  it("knows code many pages may share", () => {
    expect(["includes/notes_data.php", "packages/ui/button.tsx", "app/layout.tsx"].every(isShared)).toBe(true);
    expect(["a.php", "tests/a.test.ts", "README.md", "scripts/x.ts"].some(isShared)).toBe(false);
  });
  it("reads many pages in one folder as the folder", () => {
    expect(routesOf(Array.from({ length: 12 }, (_, i) => `rats/city-${i}.php`))).toEqual(["/rats/*"]);
    expect(routesOf(["rats/a.php", "rats/b.php"])).toEqual(["/rats/a.php", "/rats/b.php"]);
  });
});

describe("judging a change", () => {
  const rest = series("/rest", 60, () => 200);
  const c = { day: day(30), about: ["/a"] };
  it("says up when its pages rose and the rest didn't", () => {
    const e = effectOf(c, pagesOf([...rest, ...series("/a", 60, (n) => (n < 30 ? 50 : 120))]), "views");
    expect(e.verdict).toBe("up");
    expect(e.times).toBeGreaterThan(2);
  });
  it("doesn't credit a change for a rise the whole site had", () => {
    const e = effectOf(c, pagesOf([...series("/rest", 60, (n) => (n < 30 ? 200 : 300)), ...series("/a", 60, (n) => (n < 30 ? 50 : 75))]), "views");
    expect(e.verdict).toBe("no-clear-change");
  });
  it("doesn't call falling less than the rest a win", () => {
    const e = effectOf(c, pagesOf([...series("/rest", 60, (n) => (n < 30 ? 200 : 60)), ...series("/a", 60, (n) => (n < 30 ? 50 : 45))]), "views");
    expect(e.verdict).toBe("no-clear-change");
  });
  it("says it's too few, too early or nothing to compare with, and when to ask again", () => {
    expect(effectOf(c, pagesOf([...rest, ...series("/a", 60, () => 0.6)]), "views").verdict).toBe("too-few");
    const early = effectOf(c, pagesOf([...series("/rest", 36, () => 200), ...series("/a", 36, () => 50)]), "views");
    expect([early.verdict, early.ask]).toEqual(["too-early", day(39)]);
    expect(effectOf(c, pagesOf(series("/a", 60, (n) => (n < 30 ? 50 : 200))), "views").verdict).toBe("cant-tell");
    expect(effectOf({ ...c, about: [] }, pagesOf(rest), "views").verdict).toBe("unread");
  });
  it("counts a page that had nothing before by what it brought in", () => {
    expect(effectOf(c, pagesOf([...rest, ...series("/a", 60, (n) => (n < 32 ? 0 : 9))]), "views").verdict).toBe("new-pages");
  });
  it("never judges across a day the whole site broke", () => {
    const p = pagesOf([...series("/rest", 60, (n) => (n < 36 ? 200 : 20)), ...series("/a", 60, (n) => (n < 36 ? 50 : 40))]);
    const e = effectOf(c, p, "views", [day(36)]);
    expect(e.verdict).toBe("cant-tell");
    expect(e.says).toContain(day(36));
  });
  it("judges a repair against the days since the break, not the days before it", () => {
    const made = (after: number) => pagesOf([...series("/rest", 60, () => 200), ...series("/a", 60, (n) => (n < 26 ? 500 : n < 30 ? 40 : after))]);
    expect(effectOf(c, made(40), "views", [day(26)]).verdict).toBe("no-clear-change");
    expect(effectOf(c, made(400), "views", [day(26)]).verdict).toBe("up");
  });
  it("finds nothing in pages nobody touched, day after day", () => {
    const p = pagesOf([...series("/rest", 90, () => 300), ...series("/a", 90, (n) => 60 * (1 + 0.15 * Math.sin(n * 1.7)))]);
    const called = Array.from({ length: 50 }, (_, k) => effectOf({ day: day(20 + k), about: ["/a"] }, p, "views").verdict).filter((v) => v === "up" || v === "down");
    expect(called).toEqual([]);
  });
  it("gives changes to the same pages one shared answer", () => {
    const j = (id: string, d: number, about: string[]): Judged => ({ id, day: day(d), says: id, about, source: "git", effects: [], with: [] });
    const out = together([j("a", 1, ["/x"]), j("b", 5, ["/*"]), j("c", 40, ["/x"])]);
    expect(out.map((x) => [x.id, x.with.map((w) => w.id)])).toEqual([["a", ["b"]], ["c", []]]);
  });
});

describe("a day the site broke", () => {
  it("names the day, the size and the part of the site", () => {
    const pages = [...series("/events/a", 40, (n) => (n < 30 ? 100 : 5)), ...series("/events/b", 40, (n) => (n < 30 ? 60 : 3)), ...series("/about", 40, () => 40)];
    const whole = series("", 40, (n) => (n < 30 ? 200 : 48));
    const [s, ...more] = shiftsIn(whole);
    expect(more).toEqual([]);
    expect(s?.day).toBe(day(30));
    if (s) expect(whereIn(s, pagesOf(pages))[0]?.about).toBe("/events/*");
  });
  it("stays quiet for one odd day, a weekend and small numbers", () => {
    expect(shiftsIn(series("", 40, (n) => (n === 20 ? 20 : 200)))).toEqual([]);
    expect(shiftsIn(series("", 60, (n) => (n % 7 > 4 ? 120 : 200)))).toEqual([]);
    expect(shiftsIn(series("", 40, (n) => (n < 20 ? 2 : 9)))).toEqual([]);
  });
});

const gsc = (input: object, rows: object[], on = "2026-12-20", tool = "mcp__gsc__query") => overheard({ tool, input: { siteUrl: "sc-domain:example.com", ...input }, reply: JSON.stringify({ rows }), on });

describe("overhearing", () => {
  const row = { keys: ["2026-12-01", "https://www.example.com/a?x=1#y"], clicks: 2, impressions: 30 };
  it("keeps days, pages and counts from a Search Console read, whichever way the cut was asked", () => {
    expect(gsc({ dimensions: ["DATE", "PAGE"] }, [row])).toEqual([
      { site: "example.com", source: "Google search", metric: "clicks", about: "/a", day: "2026-12-01", value: 2 },
      { site: "example.com", source: "Google search", metric: "views", about: "/a", day: "2026-12-01", value: 30 },
    ]);
    expect(gsc({ dimensions: ["page", "date"] }, [{ ...row, keys: [...row.keys].reverse() }])).toHaveLength(2);
    expect(gsc({ dimensions: ["DATE"], scope: "GENERATIVE_AI" }, [{ ...row, keys: ["2026-12-01"] }])[0]?.source).toBe("Google AI answers");
    // Two addresses of one page are one page.
    expect(gsc({ dimensions: ["DATE", "PAGE"] }, [row, { ...row, keys: ["2026-12-01", "http://example.com/a"] }]).map((r) => r.value)).toEqual([4, 60]);
  });
  it("leaves out what isn't the whole picture", () => {
    expect(gsc({ dimensions: ["DATE", "QUERY"] }, [row])).toEqual([]);
    expect(gsc({ dimensions: ["PAGE"] }, [row])).toEqual([]);
    expect(gsc({ dimensions: ["DATE", "PAGE"], dimensionFilterGroups: [{ filters: [] }] }, [row])).toEqual([]);
    expect(gsc({ dimensions: ["DATE", "PAGE"], type: "IMAGE" }, [row])).toEqual([]);
    expect(gsc({ dimensions: ["DATE", "PAGE"], rowLimit: 1 }, [row])).toEqual([]);
    expect(gsc({ dimensions: ["DATE", "PAGE"], dataState: "ALL" }, [row], "2026-12-02")).toEqual([]);
    expect(gsc({ dimensions: ["DATE", "PAGE"] }, [row], "2026-12-20", "mcp__other__query")).toEqual([]);
    expect(overheard({ tool: "mcp__gsc__query", input: { siteUrl: "example.com", dimensions: ["DATE"] }, reply: "Error: not allowed", on: "2026-12-20" })).toEqual([]);
  });
  it("knows a site and a page however they're written", () => {
    for (const s of ["sc-domain:example.com", "https://www.example.com/", "Example.com", "http://example.com:80/x"]) expect(siteOf(s)).toBe("example.com");
    expect(siteOf("localhost")).toBeNull();
    expect([pathOf("https://example.com"), pathOf("/a/"), pathOf("https://example.com/a/index.php?b")]).toEqual(["/", "/a", "/a"]);
  });
  it("reads a hook's reply, and a session file with its long replies kept beside it", async () => {
    const root = mkdtempSync(join(tmpdir(), "tract-heard-"));
    const reply = JSON.stringify({ rows: [row] });
    const input = { siteUrl: "sc-domain:example.com", dimensions: ["DATE", "PAGE"] };
    for (const tool_response of [reply, [{ type: "text", text: reply }], { content: [{ type: "text", text: reply }] }]) {
      const h = await heardFromHook(JSON.stringify({ tool_name: "mcp__gsc__query", tool_input: input, tool_response }), root);
      expect(h && overheard({ ...h, on: "2026-12-20" })).toHaveLength(2);
    }
    expect(await heardFromHook(JSON.stringify({ tool_name: "Bash", tool_input: {}, tool_response: "x" }), root)).toBeNull();
    mkdirSync(join(root, "s", "tool-results"), { recursive: true });
    writeFileSync(join(root, "s", "tool-results", "r.txt"), reply);
    const outside = join(mkdtempSync(join(tmpdir(), "tract-out-")), "tool-results");
    mkdirSync(outside);
    writeFileSync(join(outside, "r.txt"), reply);
    const line = (type: string, block: object) => JSON.stringify({ type, timestamp: "2026-12-20T15:00:00Z", message: { content: [block] } });
    const session = join(root, "s.jsonl");
    writeFileSync(
      session,
      [
        line("assistant", { type: "tool_use", id: "t1", name: "mcp__gsc__query", input }),
        line("user", { type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: `Too long. Saved to ${join(root, "s", "tool-results", "r.txt")}.` }] }),
        "not json",
        line("assistant", { type: "tool_use", id: "t2", name: "mcp__gsc__query", input }),
        // Only files beside the sessions are read, whatever a reply says.
        line("user", { type: "tool_result", tool_use_id: "t2", content: `Saved to ${join(outside, "r.txt")}.` }),
      ].join("\n"),
    );
    expect((await heardIn(session, root)).map((h) => overheard(h).length)).toEqual([2, 0]);
  });

  it("puts what sessions read on one day in the order it was read, whichever file comes first", async () => {
    const root = mkdtempSync(join(tmpdir(), "tract-order-"));
    const say = (file: string, at: string, reply: string) =>
      writeFileSync(join(root, file), [{ type: "tool_use", id: file, name: "mcp__gsc__query", input: {} }, { type: "tool_result", tool_use_id: file, content: reply }].map((b) => JSON.stringify({ timestamp: at, message: { content: [b] } })).join("\n"));
    say("a.jsonl", "2026-12-20T18:00:00Z", "third");
    say("b.jsonl", "2026-12-20T15:00:00Z", "first");
    say("c.jsonl", "2026-12-20T16:00:00Z", "second");
    expect((await heardBefore(root, 365)).heard.map((h) => h.reply)).toEqual(["first", "second", "third"]);
  });
});

describe("the record", () => {
  let db: WorkspaceStore;
  let rec: RecordStore;
  const repo = mkdtempSync(join(tmpdir(), "tract-rec-"));
  const git = (args: string[], on = day(0)) => execFileSync("git", ["-C", repo, ...args], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_DATE: `${on}T12:00:00`, GIT_COMMITTER_DATE: `${on}T12:00:00` } });
  const commit = (file: string, says: string, on: string) => {
    writeFileSync(join(repo, file), says);
    git(["add", "."]);
    git(["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-m", says], on);
  };
  beforeAll(async () => {
    git(["init"]);
    commit("a.php", "Say the price first", day(30));
    commit("b.php", "docs: words", day(31));
    db = await memoryStore();
    rec = createRecord(db, { repoOf: async () => repo, sitesOf: async (p) => (p === "nosite" ? [] : ["example.com"]), said: async () => NOTHING_SAID, today: () => day(60) });
  });
  afterAll(() => db.close());

  it("keeps a number once, and a changed one beside the old", async () => {
    const r: Reading = { site: "keep.com", source: "Google search", metric: "views", about: "", day: D0, value: 5 };
    expect(await rec.read([r, r])).toBe(1);
    expect(await rec.read([r])).toBe(0);
    expect(await rec.read([{ ...r, value: 6 }])).toBe(1);
    expect((await db.all("select value from record_readings where site = 'keep.com' order by id")).map((x) => x.value)).toEqual([5, 6]);
    await expect(rec.read([{ ...r, day: "yesterday" }])).rejects.toThrow(/YYYY-MM-DD/);
  });

  it("says what isn't being read before anything is, then what each change did", async () => {
    expect((await rec.happened({ product: "x" })).blind[0]).toMatch(/Nobody has read any numbers for example.com/);
    expect((await rec.happened({ product: "nosite" })).blind[0]).toMatch(/doesn't know its website/);
    await rec.read([...series("/rest", 60, () => 200), ...series("/a.php", 60, (n) => (n < 30 ? 50 : 130))]);
    await rec.did("x", { day: day(35), says: "Raised the price", source: "you" });
    await rec.did("x", { day: day(35), says: "Raised the price", source: "you" });
    const h = await rec.happened({ product: "x" });
    // Shown more, and nobody has read whether anyone came.
    expect([h.worked.length, h.seen.map((w) => w.says)]).toEqual([0, ["Say the price first"]]);
    // The docs commit isn't something anyone outside could see; the price is, with no page to judge it by.
    expect([h.changes, h.judged, h.hurt.length]).toEqual([2, 1, 0]);
    expect(happenedText(h)).toContain("Say the price first");
    expect((await rec.happened({ product: "x", pages: ["/rest"] })).seen).toEqual([]);
    // Looking at only its pages, their own rise shows as a break and the answer stays the same.
    const near = await rec.happened({ product: "x", pages: ["/a.php"] });
    expect([near.shifts.length, near.seen.map((w) => w.says)]).toEqual([1, ["Say the price first"]]);
    await rec.read([...series("/rest", 60, () => 60, { metric: "clicks" }), ...series("/a.php", 60, (n) => (n < 30 ? 10 : 40), { metric: "clicks" })]);
    expect((await rec.happened({ product: "x" })).worked.map((w) => w.says)).toEqual(["Say the price first"]);
    expect((await rec.happened({ product: "x", pages: ["/a.php"] })).weeks[0]?.weeks.length).toBeGreaterThan(5);
  });
});
