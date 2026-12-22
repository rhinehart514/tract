// How buyers work (docs/adr/0031): what's heard sharpens by itself, a source has to be what it says it is,
// and no person ends up in the file.

import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { gapsOf, hear, heardCount, knownOf, readWork, splitOf, workLine, type Detail, type Heard, type WorkRead } from "../src/core/work.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { findTract, mergeSubjectsIn, mergeTractTexts, readDoc } from "../src/truth/files.ts";

const h = (how: Heard["how"], ev = "", on = "2026-12-01", by?: Heard["by"]): Heard => ({ how, on, agent: "claude", ...(ev ? { ev } : {}), ...(by ? { by } : {}) });
const all = (...xs: [string, Heard][]): Detail => xs.reduce<Detail | undefined>((d, [says, from]) => hear(d, says, from), undefined) as Detail;

describe("hearing something", () => {
  it("lets better sources lead, and drops guesses once anything better is known", () => {
    const d = all(["On an app", h("guess")], ["On a tablet", h("written", "a", "2026-12-01", "seller")], ["On paper", h("did", "b")]);
    expect(d.says).toBe("On paper");
    expect(d.also?.map((v) => v.says)).toEqual(["On a tablet"]);
    // Many pages don't outvote one person who does the work.
    const e = hear(hear(d, "On a tablet", h("written", "c", "2026-12-02", "press")), "On a tablet", h("written", "d", "2026-12-02", "press"));
    expect(e.says).toBe("On paper");
  });

  it("counts one source once, and takes back its old reading when it's corrected", () => {
    const d = all(["On paper", h("did", "a")], ["on paper.", h("did", "a")], ["On paper", h("did", "b")]);
    expect(d.from).toHaveLength(2);
    const e = hear(d, "On a whiteboard", h("did", "b"));
    expect([e, ...(e.also ?? [])].map((v) => [v.says, v.from.map((f) => f.ev)])).toEqual([["On paper", ["a"]], ["On a whiteboard", ["b"]]]);
  });

  it("keeps a real disagreement, and a new guess replaces the old one", () => {
    expect(splitOf(all(["Weekly", h("did", "a")], ["Daily", h("usually", "b")]))?.says).toBe("Daily");
    expect(all(["Weekly", h("guess")], ["Daily", h("guess")])).toEqual({ says: "Daily", from: [h("guess")] });
    expect(knownOf(all(["Weekly", h("written", "a", "2026-12-01", "seller")]))).toBe("seller");
  });

  it("asks first about where the view enters, then who pays", () => {
    const step = (id: string) => ({ id, does: all([id, h("did", "a")]) });
    const g = gapsOf({ steps: [step("one"), step("two"), step("three"), step("four")], roles: [], view: { enter: "three", says: "", why: "", unless: "", on: "", by: "", heard: 0 } });
    expect(g.slice(0, 5).map((x) => [x.about, x.field])).toEqual([["three", "wrong"], ["three", "often"], ["three", "who"], ["three", "with"], ["", "pays"]]);
  });
});

type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[]; structuredContent?: { work: WorkRead[] } }> };
let gtm: Gtm;
let dir: string;
const call = async (name: string, args: object) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name]?.handler({ product: "strelva", agent: "claude", ...args });
const said = async (name: string, args: object) => JSON.parse((await call(name, args))?.content[0]?.text ?? "null") as Record<string, never>;
const propose = async (args: object) => (await said("propose_work", args)) as unknown as { work: WorkRead; next: string };
const person = async (evidence: string, name = "Dana Whitfield") => (await gtm.signal.addSignal({ product: "strelva", kind: "community", title: evidence, evidence, sourceName: "Reddit", entity: { kind: "person", name } })).signal.id;
const guess = { how: "guess" };

beforeEach(async () => {
  gtm = await createGtm(await memoryStore());
  dir = mkdtempSync(join(tmpdir(), "work-"));
  cpSync(fileURLToPath(new URL("./fixtures/strelva", import.meta.url)), dir, { recursive: true });
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

const JOB = { job: "A client site, from brief to paid", buyers: "agency-owner", steps: [{ id: "brief", does: "The client sends a brief", source: guess }, { id: "invoice", does: "They send the invoice", wrong: "Paid late", source: guess }] };
const VIEW = { enter: "invoice", says: "Enter at the invoice", why: "It's where money waits", unless: "They say invoices get paid on time" };

describe("propose_work", () => {
  it("starts from guesses, sharpens as someone says more, and says when the view is behind", async () => {
    const first = await propose({ ...JOB, view: VIEW });
    expect(first.work).toMatchObject({ firstHand: 0, view: { enter: "invoice", since: 0 } });
    const signal = await person("Last month I waited 47 days on a 4k invoice");
    const { work } = await propose({ work: first.work.id, steps: [{ id: "invoice", wrong: "It sits 47 days unpaid", source: { how: "did", signal } }, { id: "review", after: "brief", does: "They review the draft", source: guess }] });
    expect(work.steps.map((s) => s.id)).toEqual(["brief", "review", "invoice"]);
    expect(work.steps[2]?.wrong).toMatchObject({ says: "It sits 47 days unpaid", from: [{ how: "did" }] });
    expect(work.steps[2]?.wrong?.also).toBeUndefined();
    expect(work.view?.since).toBe(1);
    expect(workLine([work])).toContain("1 new thing heard since");
    // The next run is told, and a new view keeps the one it replaced.
    expect((await said("begin_run", { prompt: "find people" })).learn).toContain("1 new thing heard since");
    await expect(propose({ work: work.id, view: VIEW })).rejects.toThrow(/learned/);
    const again = await propose({ work: work.id, view: { ...VIEW, learned: "One waited 47 days" } });
    expect(again.work.view).toMatchObject({ since: 0, before: [{ learned: "One waited 47 days" }] });
    expect((await call("get_subjects", { kind: "audience" }))?.structuredContent?.work[0]?.id).toBe(work.id);
    expect((await call("get_subjects", { kind: "rival" }))?.structuredContent?.work).toEqual([]);
  });

  it("refuses a source that isn't what it says, and writes nothing", async () => {
    // A post filed under its community, naming no one, is still someone's words.
    const post = (await gtm.signal.addSignal({ product: "strelva", kind: "community", title: "A post", evidence: "Mine took 60 days", sourceName: "Reddit" })).signal.id;
    expect(await gtm.work.change("strelva", { ...JOB, job: "Another job", steps: [{ id: "invoice", does: "They invoice", source: { how: "did", signal: post } }] }, "claude")).toMatchObject({ made: true, work: { firstHand: 1 } });
    const before = readFileSync(findTract(dir), "utf8");
    const page = (await gtm.signal.addSignal({ product: "strelva", kind: "market", title: "A report", evidence: "Agencies wait 40 days", sourceName: "Report" })).signal.id;
    const step = (source: object, wrong = "Paid late") => propose({ ...JOB, steps: [{ id: "invoice", does: "They invoice", wrong, source }] });
    await expect(step({ how: "did" })).rejects.toThrow(/exact words/);
    await expect(step({ how: "did", signal: page })).rejects.toThrow(/market note/);
    await expect(step({ how: "written", url: "https://example.com" })).rejects.toThrow(/whose page/);
    await expect(step({ how: "written", by: "press" })).rejects.toThrow(/url/);
    await expect(step({ how: "did", signal: 9999 })).rejects.toThrow(/no find/);
    const signal = await person("I waited 47 days");
    await expect(step({ how: "did", signal }, "Dana Whitfield waits 47 days")).rejects.toThrow(/role/);
    await expect(step({ how: "guess" }, "dana@agency.example waits")).rejects.toThrow(/role/);
    await expect(propose({ ...JOB, buyers: "vercel" })).rejects.toThrow(/group of buyers/);
    expect(readFileSync(findTract(dir), "utf8")).toBe(before);
  });

  it("ties a branch to the step it enters at, and follows a merged group of buyers", async () => {
    const { work } = await propose(JOB);
    await expect(call("branch_from_main", { name: "Late", promise: "Get paid the week you invoice", find: "people chasing late invoices", enters: { work: work.id, step: "nope" } })).rejects.toThrow(/No branch was made/);
    const b = await said("branch_from_main", { name: "Late", promise: "Get paid the week you invoice", find: "people chasing late invoices", enters: { work: work.id, step: "invoice" } });
    expect((await call("get_subjects", {}))?.structuredContent?.work[0]?.tries).toMatchObject([{ id: b.page, step: "invoice", branch: "Late" }]);
    await expect(propose({ work: work.id, drop: ["invoice"] })).rejects.toThrow(/enters/);
    mergeSubjectsIn(findTract(dir), "agency-owner", "agency-owners");
    expect(readDoc(findTract(dir)).work[0]?.buyers).toBe("agency-owners");
  });

  it("merges when two branches each learned something", async () => {
    const { work } = await propose(JOB);
    const file = findTract(dir);
    const base = readFileSync(file, "utf8");
    await propose({ work: work.id, steps: [{ id: "brief", often: "Twice a month", source: { how: "told" } }] });
    const ours = readFileSync(file, "utf8");
    const theirs = base.replace(/( +)- id: invoice\n/, "$1- id: invoice\n$1  who:\n$1    says: The owner\n$1    from:\n$1      - how: told\n$1        on: 2026-12-20\n$1        agent: codex\n");
    const m = mergeTractTexts(base, ours, theirs);
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    expect(m.text).toContain("Twice a month");
    expect(m.text).toContain("The owner");
  });

  it("counts what was heard, never guesses", async () => {
    const { work } = await propose(JOB);
    expect(heardCount(work)).toBe(0);
    expect(readWork({ ...work, view: undefined, tries: [] }).gaps.length).toBeGreaterThan(0);
  });
});
