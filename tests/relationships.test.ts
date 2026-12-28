// Relationships: where each person or company stands with a product, derived from what happened and
// never typed (docs/adr/0014); the "you asked, we shipped" decision; and nothing about a person ever
// reaching a .tract file or a git-committed path (docs/adr/0002, 0011).

import { believe } from "./believe.ts";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { scoreOf } from "../src/core/decide.ts";
import { answeredAsks, answersTheme, askedAssetId, countsOf, maybeShippedId, maybeShippedTitle, peopleLine, QUIET_DAYS, relationshipsOf, stageOf, type RelationshipInput, type Shipped } from "../src/core/relationships.ts";
import type { GateItem } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const TODAY = "2026-12-06";
const ana = { id: 1, kind: "person" as const, name: "Ana Ruiz", email: "ana@agency.test", org: null, url: null };
const ben = { id: 2, kind: "person" as const, name: "Ben Ode", email: "Ben@Agency.test", org: "Ode Studio", url: null };
const page = { id: 3, kind: "surface" as const, name: "A pricing page", email: null, org: null, url: "https://x.test" };

type Sig = RelationshipInput["signals"][number];
const sig = (id: number, entityId: number | null, o: Partial<Sig> = {}): Sig => ({ id, entityId, kind: "person", title: "Asked", evidence: "Can it export CSV?", themes: ["csv export"], observedAt: "2026-12-01", status: "open", sourceName: "Gmail", ...o });
type Copy = RelationshipInput["copy"][number];
const copy = (id: string, o: Partial<Copy> = {}): Copy => ({ id, title: "Re: CSV", to: null, replies: [], delivered: null, items: [], ...o });
type Out = RelationshipInput["outcomes"][number];
const out = (id: number, entityId: number | null, kind: string, observedAt: string, o: Partial<Out> = {}): Out => ({ id, kind, value: kind === "payment" ? 29 : 1, currency: kind === "payment" ? "USD" : null, observedAt, entityId, ref: "launch-post", ...o });

const rels = (o: Partial<RelationshipInput>) => relationshipsOf({ product: "alpha", entities: [ana, ben, page], signals: [], copy: [], outcomes: [], today: TODAY, ...o });
const of = (o: Partial<RelationshipInput>, id = 1) => rels(o).find((r) => r.entity.id === id);

describe("the stage, from evidence", () => {
  it("is asked when all they did was say something, with the signal as its evidence", () => {
    const r = of({ signals: [sig(10, 1)] });
    expect(r).toMatchObject({ stage: "asked", since: "2026-12-01", quiet: false, asks: [{ signal: 10, themes: ["csv export"] }] });
    expect(r?.steps).toEqual([{ stage: "asked", on: "2026-12-01", what: "Asked: “Can it export CSV?”", ref: { signal: 10 } }]);
  });

  it("moves to told when a reply answering their signal goes out, or copy goes to their address in any case", () => {
    expect(of({ signals: [sig(10, 1)], copy: [copy("re", { replies: [10], delivered: { on: "2026-12-03" } })] })).toMatchObject({ stage: "told", since: "2026-12-03" });
    // Not yet sent: still asked.
    expect(of({ signals: [sig(10, 1)], copy: [copy("re", { replies: [10] })] })?.stage).toBe("asked");
    // A cold email to "Ben <ben@agency.test>" is told with no ask before it.
    const b = of({ copy: [copy("intro", { to: "Ben <ben@agency.test>", delivered: { on: "2026-12-02" } })] }, 2);
    expect(b).toMatchObject({ stage: "told", steps: [{ ref: { asset: "intro" } }] });
  });

  it("counts a template's item only once it was sent to them, and one step per piece of copy", () => {
    const items = [
      { key: "to-a", to: "ana@agency.test", delivered: { on: "2026-12-04" } },
      { key: "to-b", to: "ben@agency.test", delivered: null },
    ];
    const all = rels({ signals: [sig(10, 1), sig(11, 1, { evidence: "And JSON?" }), sig(12, 2)], copy: [copy("asked-csv-export", { replies: [10, 11, 12], items })] });
    expect(all.find((r) => r.entity.id === 1)).toMatchObject({ stage: "told", steps: [{ stage: "asked" }, { stage: "asked" }, { stage: "told", ref: { asset: "asked-csv-export", item: "to-a" } }] });
    expect(all.find((r) => r.entity.id === 2)?.stage).toBe("asked");
    // A reply that answers two of their asks is still one "told".
    const twice = of({ signals: [sig(10, 1), sig(11, 1)], copy: [copy("re", { replies: [10, 11], delivered: { on: "2026-12-03" } })] });
    expect(twice?.steps.filter((s) => s.stage === "told")).toHaveLength(1);
  });

  it("moves through tried, paid and left on results a tool tied to them", () => {
    const base = { signals: [sig(10, 1)] };
    expect(of({ ...base, outcomes: [out(1, 1, "signup", "2026-12-02")] })?.stage).toBe("tried");
    expect(of({ ...base, outcomes: [out(1, 1, "install", "2026-12-02")] })?.stage).toBe("tried");
    const paid = of({ ...base, outcomes: [out(1, 1, "signup", "2026-12-02"), out(2, 1, "payment", "2026-12-03")] });
    expect(paid).toMatchObject({ stage: "paid", since: "2026-12-03" });
    expect(paid?.steps.at(-1)?.what).toBe("Paid $29 (by ref launch-post)");
    expect(of({ ...base, outcomes: [out(2, 1, "payment", "2026-11-01"), out(3, 1, "cancel", "2026-12-01")] })).toMatchObject({ stage: "left", since: "2026-12-01", quiet: false });
  });

  it("brings someone who paid again after leaving back to paid, from the new payment", () => {
    const r = of({ outcomes: [out(1, 1, "payment", "2026-10-01"), out(2, 1, "cancel", "2026-11-01"), out(3, 1, "payment", "2026-12-02")] });
    expect(r).toMatchObject({ stage: "paid", since: "2026-12-02" });
  });

  it("settles the ambiguous cases one way, on purpose", () => {
    // A cancellation the same day as the last payment: they left.
    expect(stageOf([{ stage: "paid", on: "2026-12-01" }, { stage: "left", on: "2026-12-01T18:00:00Z" }])).toBe("left");
    // Ending a trial nobody paid for is leaving too.
    expect(of({ outcomes: [out(1, 1, "signup", "2026-12-01"), out(2, 1, "cancel", "2026-12-02")] })?.stage).toBe("left");
    // A payment with no sign-up and no ask is still paid.
    expect(of({ outcomes: [out(1, 1, "payment", "2026-12-01")] })?.stage).toBe("paid");
    // Visits and replies tied to someone don't move a stage; with nothing else there's no relationship.
    expect(of({ outcomes: [out(1, 1, "visit", "2026-12-01"), out(2, 1, "reply", "2026-12-01")] })).toBeUndefined();
    // A result no tool tied to anyone belongs to nobody.
    expect(rels({ outcomes: [out(1, null, "payment", "2026-12-01")] })).toEqual([]);
    // Set aside as not for us, Claude's own note, or a page: no ask.
    expect(rels({ signals: [sig(10, 1, { status: "dismissed" }), sig(11, 2, { sourceName: "claude" }), sig(12, 3)] })).toEqual([]);
    // A market note isn't someone asking.
    expect(rels({ signals: [sig(10, 1, { kind: "market" })] })).toEqual([]);
    expect(stageOf([])).toBeNull();
  });

  it("goes quiet after a month with nothing new, except for those who left", () => {
    const old = "2026-10-01";
    expect(of({ signals: [sig(10, 1, { observedAt: old })] })?.quiet).toBe(true);
    expect(of({ signals: [sig(10, 1, { observedAt: "2026-11-20" })] })?.quiet).toBe(false);
    expect(QUIET_DAYS).toBe(30);
    expect(of({ outcomes: [out(1, 1, "payment", "2026-09-01"), out(2, 1, "cancel", old)] })).toMatchObject({ stage: "left", quiet: false });
  });

  it("counts and says where people stand, with no names in it", () => {
    const all = rels({ signals: [sig(10, 1, { observedAt: "2026-10-01" }), sig(12, 2)], outcomes: [out(1, 2, "payment", "2026-12-02")] });
    expect(all.map((r) => r.stage)).toEqual(["paid", "asked"]);
    expect(peopleLine(countsOf(all))).toBe("1 asked · 1 paid · 1 quiet");
    expect(peopleLine(countsOf([]))).toBeNull();
  });
});

describe("you asked, we shipped", () => {
  const commit = (text: string, on = "2026-12-05"): Shipped => ({ kind: "commit", id: text.slice(0, 7), text, on });

  it("matches a theme in any form, and never on filler words alone", () => {
    expect(answersTheme("csv export", "Export to CSV")).toBe(true);
    expect(answersTheme("CSV exports", "feat: exporting csvs from reports")).toBe(true);
    expect(answersTheme("csv export", "CSV import")).toBe(false);
    expect(answersTheme("better", "Better everything")).toBe(false);
    expect(answersTheme("dark mode", "Add dark mode to the editor")).toBe(true);
  });

  it("groups everyone still at asked whose ask came before the change, most people first", () => {
    const all = rels({
      signals: [sig(10, 1), sig(11, 2, { observedAt: "2026-12-02" }), sig(12, 1, { themes: ["dark mode"], observedAt: "2026-12-02" })],
    });
    const groups = answeredAsks(all, [commit("Export to CSV"), commit("Add dark mode", "2026-12-04")]);
    expect(groups.map((g) => [g.theme, g.people.map((p) => p.entity)])).toEqual([
      ["csv export", [1, 2]],
      ["dark mode", [1]],
    ]);
    expect(groups[0]?.people[1]).toEqual({ entity: 2, name: "Ben Ode", email: "ben@agency.test", signals: [11] });
    expect(askedAssetId("CSV export!")).toBe("asked-csv-export");
  });

  it("leaves out asks after the change, people already told, and changes that don't name the theme", () => {
    const later = rels({ signals: [sig(10, 1, { observedAt: "2026-12-06" })] });
    expect(answeredAsks(later, [commit("Export to CSV", "2026-12-05")])).toEqual([]);
    const told = rels({ signals: [sig(10, 1)], copy: [copy("re", { replies: [10], delivered: { on: "2026-12-02" } })] });
    expect(answeredAsks(told, [commit("Export to CSV")])).toEqual([]);
    expect(answeredAsks(rels({ signals: [sig(10, 1)] }), [commit("Fix login")])).toEqual([]);
  });

  it("calls it shipped only through a link: a change built for the theme or copy answering those asks; words alone are a suggestion", () => {
    const all = rels({ signals: [sig(10, 1, { themes: ["slack alerts"], evidence: "Slack alerts?" }), sig(11, 2, { themes: ["slack alerts"], evidence: "Ping me in Slack" })] });
    // A commit that merely says "Slack alerts", before anything was built: a suggestion, never sure.
    const [words] = answeredAsks(all, [commit("Slack alerts")]);
    expect(words).toMatchObject({ theme: "slack alerts", sure: false, people: [{ entity: 1 }, { entity: 2 }] });
    // A change merged for the theme is sure, and carries everyone who asked before it merged.
    const built: Shipped = { kind: "change", id: "7", text: "Post alerts to a Slack channel", on: "2026-12-05", theme: "Slack alerts", answers: [10] };
    expect(answeredAsks(all, [built, commit("Slack alerts")])).toEqual([expect.objectContaining({ theme: "slack alerts", sure: true, shipped: built, people: [expect.objectContaining({ entity: 1 }), expect.objectContaining({ entity: 2 })] })]);
    // Copy that went out answering one ask is sure for that ask only; the other asker stays a suggestion
    // only if words name it, and a linked piece of copy never suggests anything by its words.
    const post: Shipped = { kind: "copy", id: "launch", text: "Slack alerts are here", on: "2026-12-05", answers: [11] };
    expect(answeredAsks(all, [post]).map((g) => [g.sure, g.people.map((p) => p.entity)])).toEqual([[true, [2]]]);
    expect(answeredAsks(all, [post, commit("Slack alerts")]).map((g) => [g.sure, g.people.map((p) => p.entity)])).toEqual([
      [true, [2]],
      [false, [1]],
    ]);
    expect(maybeShippedTitle("slack alerts")).toBe("Looks like slack alerts may have shipped: say so?");
    expect(maybeShippedId("Slack alerts")).toBe("maybe-shipped-slack-alerts");
  });

  it("ranks above a single find or telling everyone what shipped, and drafted replies above one piece of copy", () => {
    const it = (kind: GateItem["kind"], ref: GateItem["ref"] = null, sub = ""): GateItem => ({ id: kind, kind, title: "", sub, ref });
    expect(scoreOf(it("asked"), null)).toBeGreaterThan(scoreOf(it("find"), null));
    expect(scoreOf(it("asked"), null)).toBeGreaterThan(scoreOf(it("ship"), null));
    expect(scoreOf(it("asked", { asset: "asked-csv-export" }), null)).toBeGreaterThan(scoreOf(it("copy", { asset: "x" }, "Approved"), null));
  });
});

// ---- The whole flow, on a copy of the fixture with real git history ----

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
const PEOPLE = [
  { name: "Ana Ruiz", email: "ana@agency.test" },
  { name: "Ben Ode", email: "ben@agency.test" },
  { name: "Cyrus Vale", email: "cyrus.vale@studio.test" },
];
const daysAgo = (n: number) => localDay(Date.now() - n * 86_400_000);

type Tool = { handler: (args: unknown) => Promise<{ structuredContent: Record<string, unknown> }>; outputSchema?: unknown };
let gtm: Gtm;
let dir: string;
const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  dir = mkdtempSync(join(tmpdir(), "tract-people-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const f = join(dir, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${P}`));
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "First");
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

// Every file under the repo except git's own folder.
const files = (root: string): string[] =>
  readdirSync(root).flatMap((n) => {
    if (n === ".git") return [];
    const p = join(root, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });

describe("relationships, end to end", () => {
  it("asks become one decision when the change ships, the replies are drafted and approved, and they move to told; payments move them on; nothing about a person reaches a file", async () => {
    // Three people ask for the same thing; a fourth thing, a page, is about nobody.
    const asked: number[] = [];
    for (const [i, p] of PEOPLE.entries()) {
      const { signal } = await gtm.signal.addSignal({ product: P, kind: "inbound", title: `Asks for CSV export (${i})`, evidence: `Any way to export reports to CSV? (${i})`, sourceName: "Gmail", themes: ["CSV export"], observedAt: daysAgo(5 - i), entity: { kind: "person", ...p } });
      asked.push(signal.id);
    }
    expect((await gtm.relationships(P)).map((r) => r.stage)).toEqual(["asked", "asked", "asked"]);
    // Three asking about one thing are one decision, not three, even before anything ships.
    const finds = (await gtm.waiting(P)).filter((t) => t.kind === "find");
    expect(finds).toEqual([expect.objectContaining({ id: "finds-csv-export", title: "3 people asked about csv export", ref: { signals: [...asked].reverse(), theme: "csv export" } })]);

    // A commit whose words name it: only a suggestion, never "it shipped". Nothing is drafted.
    writeFileSync(join(dir, "export.ts"), "export const toCsv = () => '';\n");
    git("add", ".");
    git("commit", "-q", "-m", "Export reports to CSV");
    let items = await gtm.waiting(P);
    const decision = items.find((t) => t.kind === "asked");
    expect(decision).toMatchObject({ id: "maybe-shipped-csv-export", title: "Looks like csv export may have shipped: say so?", ref: { signals: asked, theme: "csv export" } });
    expect(decision?.sub).toBe("“Export reports to CSV” went out " + new Date(`${daysAgo(0)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ' and names it; 3 people asked for it. Say so and Tract drafts "it shipped" to each of them.');
    expect(items.some((t) => t.title.includes("It shipped"))).toBe(false);
    expect((await gtm.assets.list(P)).some((a) => a.id.startsWith("asked-"))).toBe(false);
    // One decision in place of three finds.
    expect(items.filter((t) => t.kind === "find")).toHaveLength(0);
    // It's on the portfolio's ranked list too, and the row counts people without naming them.
    const home = await gtm.home();
    expect(home.decisions.some((d) => d.product === P && d.kind === "asked")).toBe(true);
    expect(home.products.find((r) => r.product === P)?.people).toBe("3 asked");
    const rel = (await tool("get_relationships").handler({ product: P, stage: "asked" })).structuredContent as { line: string };
    expect(rel.line).toBe("3 asked");

    // The person says so: a merged change for the theme answering exactly those asks, and "it shipped"
    // drafted to each of them, the way a merged pull request drafts it. It sends nothing.
    const change = await gtm.settleShipped(P, "CSV export", true);
    expect(change).toMatchObject({ status: "merged", theme: "csv export", title: "Export reports to CSV", pr: null });
    expect([...(change?.answers ?? [])].sort()).toEqual([...asked].sort());
    const id = `asked-csv-export-${change?.id}`;
    expect(change?.replies).toEqual([id]);
    items = await gtm.waiting(P);
    expect(items.find((t) => t.kind === "asked")).toMatchObject({ title: "3 people asked for csv export. It shipped; the replies are drafted", sub: "“Export reports to CSV” merged. Read one, then say yes to all of them.", ref: { asset: id } });
    expect(items.some((t) => t.id.startsWith("maybe-shipped-"))).toBe(false);
    // The drafted copy is that decision, not a second one.
    expect(items.filter((t) => t.ref?.asset === id)).toHaveLength(1);

    // The person reads a sample, approves the template once, and sends each. They wrote first, so
    // none of them is a first touch.
    const a = (await gtm.assets.list(P)).find((x) => x.id === id);
    if (!a?.template) throw new Error("not a template");
    const ok = await gtm.assets.approveTemplate(P, id, { hash: a.hash, sample: a.template.sample, touches: a.template.touches });
    expect(ok.held).toEqual([]);
    expect((await gtm.waiting(P)).find((t) => t.kind === "asked")?.sub).toBe("Approved. Send each from your own account.");
    const [first, ...rest] = ok.asset.items;
    await gtm.assets.deliver(P, id, "copied", first?.key as string);
    // Two still waiting to hear; the one who got it is told.
    expect((await gtm.waiting(P)).find((t) => t.kind === "asked")?.title).toBe("2 people asked for csv export. It shipped; the replies are approved");
    for (const i of rest) await gtm.assets.deliver(P, id, "copied", i.key);
    expect((await gtm.waiting(P)).some((t) => t.kind === "asked")).toBe(false);
    expect((await gtm.relationships(P)).map((r) => r.stage)).toEqual(["told", "told", "told"]);

    // Stripe says Ana paid, by her email: tied to her here, never on the result itself.
    const rec = await tool("record_outcome").handler({ product: P, ref: id, kind: "payment", value: 29, currency: "USD", observed_at: daysAgo(0), source: "Stripe", source_ref: "cs_test_ana", who: { email: "ANA@agency.test" }, agent: "claude" });
    expect(rec.structuredContent).toMatchObject({ person: true, duplicate: false, outcome: null });
    // What waits is on record for good, so who it was is a number there, and never on the result either.
    expect(JSON.stringify(await gtm.statements.list(P))).not.toMatch(/agency\.test/i);
    await believe(gtm, P);
    expect(JSON.stringify((await gtm.results(P)).outcomes.find((o) => o.sourceRef === "cs_test_ana"))).not.toMatch(/@/);
    // Someone nobody heard from pays too: a new person, paid.
    await gtm.recordOutcome({ product: P, ref: id, kind: "payment", value: 29, currency: "USD", observedAt: daysAgo(0), source: "Stripe", sourceRef: "cs_test_dee", createdBy: "claude" }, { name: "Dee Park", email: "dee@shop.test" });
    // Ben signs up, then cancels.
    await gtm.recordOutcome({ product: P, ref: id, kind: "signup", observedAt: daysAgo(0), source: "PostHog", sourceRef: "ph_ben", createdBy: "claude" }, { name: "", email: "ben@agency.test" });
    await gtm.recordOutcome({ product: P, ref: id, kind: "cancel", observedAt: daysAgo(0), source: "Stripe", sourceRef: "sub_ben", createdBy: "claude" }, { name: "", email: "ben@agency.test" });

    const got = (await tool("get_relationships").handler({ product: P })).structuredContent as { line: string; relationships: { entity: { name: string }; stage: string; steps: { stage: string }[] }[] };
    expect(tool("get_relationships").outputSchema).toBeDefined();
    expect(got.line).toBe("1 told · 2 paid · 1 left");
    const by = Object.fromEntries(got.relationships.map((r) => [r.entity.name, r]));
    expect(by["Ana Ruiz"]?.steps.map((s) => s.stage)).toEqual(["asked", "told", "paid"]);
    expect(by["Dee Park"]?.stage).toBe("paid");
    expect(by["Ben Ode"]?.stage).toBe("left");
    expect(by["Cyrus Vale"]?.stage).toBe("told");
    expect((await gtm.portfolio()).find((r) => r.product === P)?.people).toBe("1 told · 2 paid · 1 left");

    // Commit everything the flow wrote, then look in every file outside .git: no address, no name.
    git("add", ".");
    git("commit", "-q", "-m", "After the flow");
    const written = files(dir);
    expect(written.some((f) => f.endsWith(".tract"))).toBe(true);
    const everyone = [...PEOPLE, { name: "Dee Park", email: "dee@shop.test" }];
    for (const f of written) {
      const text = readFileSync(f, "utf8").toLowerCase();
      for (const p of everyone) {
        expect(text, `${f} names ${p.name}`).not.toContain(p.email);
        expect(text, `${f} names ${p.name}`).not.toContain(p.name.toLowerCase());
        // A first name on its own, as a word ("Ana", not "analytics").
        expect(text, `${f} names ${p.name}`).not.toMatch(new RegExp(`\\b${p.name.split(" ")[0]?.toLowerCase()}\\b`));
      }
      expect(text, `${f} has an email address`).not.toMatch(/[a-z0-9._-]+@(agency|studio|shop)\.test/);
    }
  });
});
