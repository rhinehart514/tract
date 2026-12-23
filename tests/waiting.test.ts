// "Waiting on you" is one honest list: an agent's run waits as one item until it's kept or undone, a
// branch with no prediction waits whichever branch is open, setup is never counted, and the product
// menu, the home and the Inbox say the same number.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { agentWork, branchItems, isDecision } from "../src/core/decide.ts";
import { localDay } from "../src/core/dates.ts";
import type { GateItem, PageInfo } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const P = "strelva";
const TODAY = "2026-12-06";
type Tool = { handler: (args: unknown) => Promise<unknown> };

let gtm: Gtm;
beforeEach(async () => {
  const dir = mkdtempSync(join(tmpdir(), "tract-waiting-"));
  cpSync(fileURLToPath(new URL("./fixtures/strelva", import.meta.url)), dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(() => gtm.close());

const decisions = async (): Promise<GateItem[]> => (await gtm.waiting(P, TODAY)).filter(isDecision);
// What the product menu and the home say, against what the Inbox lists.
const sameEverywhere = async (n: number) => {
  expect(await decisions()).toHaveLength(n);
  expect((await gtm.portfolio(TODAY)).find((r) => r.product === P)?.waiting).toBe(n);
  expect((await gtm.portfolioRow(P, TODAY)).source?.items.filter(isDecision)).toHaveLength(n);
};

describe("what waits on you", () => {
  it("holds an agent's run as one item until it's kept, on every count", async () => {
    const before = (await decisions()).length;
    await sameEverywhere(before);
    // Setup shows in the list and in no count.
    expect((await gtm.waiting(P, TODAY)).filter((t) => t.kind === "setup")).toHaveLength(1);

    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    const call = (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler({ product: P, agent: "Codex", ...args });
    await call("begin_run", { prompt: "make agents the front door" });
    for (const id of ["door-one", "door-two"]) {
      const a = await gtm.truth.architecture(P);
      await call("propose_architecture", { description: id, architecture: { ...a, nodes: [...a.nodes, { id, kind: "surface", surface: "machine", label: id, status: "idea", at: [700, 900] }] } });
    }
    const item = (await decisions()).find((t) => agentWork(t));
    expect(item).toMatchObject({ kind: "proposal", title: "Keep what Codex did? 2 cards added", sub: "“make agents the front door”" });
    await sameEverywhere(before + 1);

    const work = item && agentWork(item);
    if (!work || !("run" in work)) throw new Error("the run has no id");
    await gtm.keepRun(P, work.run);
    await sameEverywhere(before);
  });

  it("asks for a new branch's prediction whichever branch is open", async () => {
    await gtm.truth.setBet(P, { stage: "testing", says: "Agencies pay", test: { by: "2027-01-31", pass: "10 paying" }, primary: "", log: [], count: { n: 0, on: TODAY } });
    const before = (await decisions()).length;
    const { page } = await gtm.truth.startBranch(P, { name: "Solo founders", buyer: "Solo founders", find: "founders asking about sign-off" });
    expect((await decisions()).find((t) => t.id === `bet-${page}`)?.title).toBe("Write the prediction for Solo founders");
    await sameEverywhere(before + 1);
    await gtm.truth.openPage(P, page);
    expect((await decisions()).find((t) => t.id === "bet")?.title).toBe("Write the prediction for Solo founders");
    await sameEverywhere(before + 1);
    await gtm.truth.writePrediction(P, page, { says: "Founders reply", test: { by: "2027-01-31", pass: "6 replies" } });
    // Nothing has gone out on it, so there's nothing to count and nothing to decide.
    await sameEverywhere(before);
  });

  it("clears the call for good once the person keeps the branch or tests it longer", async () => {
    // One post out on Landlords and nothing back, read three weeks later, a week past its date.
    const later = localDay(Date.now() + 21 * 86_400_000);
    const ended = localDay(Date.now() + 14 * 86_400_000);
    await gtm.truth.setBet(P, { stage: "testing", says: "Agencies pay", test: { by: "2099-01-31", pass: "10 paying" }, primary: "", log: [], count: { n: 0, on: TODAY } });
    const { page } = await gtm.truth.startBranch(P, { name: "Landlords", buyer: "Landlords", find: "landlords chasing rent" });
    await gtm.truth.openPage(P, page);
    const post = await gtm.assets.save(P, "landlord-post", { kind: "email", title: "Your rent question", body: "You said rent comes late. How do you chase it today?", to: "dee@shop.test" });
    await gtm.assets.approve(P, "landlord-post", post.hash, "", post.reads);
    await gtm.assets.deliver(P, "landlord-post", "copied");
    const bet = { stage: "testing" as const, says: "They pay", test: { by: ended, pass: "2 paying landlords" }, primary: "", log: [] };
    await gtm.truth.setBet(P, bet);
    const calls = async (today: string) => (await gtm.waiting(P, today)).filter((t) => t.kind === "call").map((t) => t.title);
    const row = async () => (await gtm.portfolio(later)).find((r) => r.product === P)?.waiting;

    // Before its date a big gap is advice on the branch, not a decision.
    const early = localDay(Date.now() + 10 * 86_400_000);
    expect((await gtm.branches(P, early)).find((b) => b.id === page)?.recommend?.act).toBe("kill");
    expect(await calls(early)).toEqual([]);

    expect(await calls(later)).toEqual(["Keep or kill Landlords?"]);
    const asked = (await row()) ?? 0;
    for (const answer of [{ stage: "scaling" as const }, { stage: "holding" as const }, { test: { by: localDay(Date.now() + 35 * 86_400_000), pass: bet.test.pass }, count: { n: 0, on: later } }]) {
      await gtm.truth.setBet(P, { ...bet, ...answer });
      expect(await calls(later)).toEqual([]);
      expect(await row()).toBe(asked - 1);
      if ("stage" in answer) expect((await gtm.branches(P, later)).find((b) => b.id === page)?.recommend).toBeNull();
    }
  });

  it("asks once for the tool that counts, for every branch it would count, and never as a decision", async () => {
    const mainId = (await gtm.truth.pages(P)).page;
    const { page } = await gtm.truth.startBranch(P, { name: "Landlords", buyer: "Landlords", find: "landlords chasing rent" });
    const testing = { stage: "testing" as const, says: "They pay", test: { by: "2099-01-31", pass: "3 paying customers" }, primary: "Paying customers", log: [] };
    await gtm.truth.setBet(P, testing);
    await gtm.truth.openPage(P, page);
    const post = await gtm.assets.save(P, "landlord-post", { kind: "email", title: "Your rent question", body: "You said rent comes late. How do you chase it today?", to: "dee@shop.test" });
    await gtm.assets.approve(P, "landlord-post", post.hash, "", post.reads);
    await gtm.assets.deliver(P, "landlord-post", "copied");
    await gtm.truth.setBet(P, testing);
    const counts = async () => (await gtm.waiting(P, TODAY)).filter((t) => t.kind === "count");
    const names = Object.fromEntries((await gtm.truth.pages(P)).pages.map((p) => [p.id, p.name]));

    const before = (await decisions()).length;
    expect(await counts()).toMatchObject([{ id: "count" }]);
    const title = (await counts())[0]?.title ?? "";
    for (const id of [mainId, page]) expect(title).toContain(names[id]);
    await gtm.truth.openPage(P, mainId);
    expect(await counts()).toMatchObject([{ id: "count", title }]);
    await sameEverywhere(before);

    // A change that would count it takes that item's place, whichever branch is open.
    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    await (tools["propose_code_change"] as Tool).handler({ product: P, agent: "Codex", title: "Count paying customers without a tool", change: "Log each paid checkout to a file the build reads.", why: "Nothing counts paying customers yet." });
    for (const id of [page, mainId]) {
      await gtm.truth.openPage(P, id);
      expect((await decisions()).filter((t) => t.kind === "count")).toMatchObject([{ id: "count", ref: { change: 1 } }]);
    }
    await sameEverywhere(before + 1);

    // Counting main's settles main's alone.
    await gtm.truth.setBet(P, { ...testing, count: { n: 0, on: TODAY } });
    expect(await counts()).toMatchObject([{ id: `count-${page}` }]);
    await sameEverywhere(before + 1);
  });

  it("never counts main's sale toward a branch nothing went out on", async () => {
    const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    const call = (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler({ product: P, agent: "Codex", ...args });
    const paying = { stage: "testing" as const, says: "They pay", test: { by: "2027-01-31", pass: "3 paying customers" }, primary: "", log: [] };
    await gtm.truth.setBet(P, paying);
    await call("suggest_asset", { asset_id: "main-post", kind: "post", title: "Approvals", body: "Every change, approved by its owner.", why: "First post" });
    await call("record_outcome", { ref: "main-post", kind: "payment", value: 49, currency: "USD", observed_at: TODAY, source: "Stripe", source_ref: "cs_1" });
    expect((await gtm.workspace(P)).betCount?.n).toBe(1);
    const { page } = await gtm.truth.startBranch(P, { name: "Landlords", buyer: "Landlords", find: "landlords chasing rent" });
    await gtm.truth.openPage(P, page);
    await gtm.truth.setBet(P, paying);
    expect((await gtm.workspace(P)).betCount?.n ?? 0).toBe(0);
  });
});

describe("what each branch waits on", () => {
  const page = (id: string, bet: PageInfo["bet"]): PageInfo => ({ id, name: id, cards: 0, bet, offer: { promise: "", price: "", offer: "", audiences: [], own: [] } });
  const bet = (by: string): NonNullable<PageInfo["bet"]> => ({ says: "They pay", stage: "testing", n: 0, of: 2, by, pass: "2 paying", tally: [], start: null });
  const verdict = { says: "0 of 2", tone: "behind" as const, directional: true };

  it("asks one thing of a branch: the merge before the call, the call once its test ends", () => {
    const pages = [page("main", bet("2027-01-31")), page("paid", bet("2026-12-01")), page("ended", bet("2026-12-01")), page("running", bet("2027-01-31"))];
    const items = branchItems(pages, "ended", [{ id: "paid", verdict, recommend: { act: "merge", why: "1 paid through it." } }], TODAY);
    expect(items.map((t) => [t.id, t.title])).toEqual([
      ["merge-paid", "Merge paid into main?"],
      ["call", "Keep or kill ended?"],
    ]);
  });

  it("asks main for a prediction only when nothing else is running", () => {
    expect(branchItems([page("main", null)], "main", [], TODAY).map((t) => t.id)).toEqual(["bet"]);
    expect(branchItems([page("main", null), page("new", null)], "main", [], TODAY).map((t) => t.id)).toEqual(["bet-new"]);
  });
});
