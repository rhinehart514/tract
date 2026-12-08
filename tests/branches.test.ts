// Branches: git for your market (docs/adr/0023). Main and each GTM page as a branch, its people and
// its prediction against what came back, derived on read; merging is a person's call after a payment.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { branchesOf, branchLine, type BranchInput } from "../src/core/branches.ts";
import { localDay } from "../src/core/dates.ts";
import type { Relationship } from "../src/core/relationships.ts";
import type { PageInfo } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const offer: PageInfo["offer"] = { promise: "Ship it", price: "$29", offer: "", audiences: [], own: [] };
const pg = (id: string, bet: Partial<NonNullable<PageInfo["bet"]>> | null = null): PageInfo => ({ id, name: id === "main" ? "Main" : id, cards: 1, offer, bet: bet ? { says: "", stage: "testing", n: null, of: null, by: "", pass: "", tally: [], start: null, ...bet } : null });
type Rel = BranchInput["relationships"][number];
const person = (id: number, stage: Relationship["stage"], steps: Rel["steps"]): Rel => ({ entity: { id, kind: "person", name: `P${id}`, email: null, org: null, url: null }, stage, steps });

const base = (o: Partial<BranchInput> = {}): BranchInput => ({
  pages: [pg("main"), pg("landlords", { pass: "3 payments", by: "2027-01-10", says: "Landlords pay $295" })],
  open: "main",
  boards: { main: { nodes: [{ id: "who" }] }, landlords: { nodes: [{ id: "landlord-list" }] } },
  evidence: new Map([["landlord-list", [10, 11]]]),
  relationships: [],
  copy: [{ id: "ask-ana", gtm: "landlords", delivered: { on: "2026-12-01" }, items: [] }],
  outcomes: [],
  merged: {},
  today: "2026-12-03",
  ...o,
});

describe("branches, derived", () => {
  it("puts people on the branch whose cards hold their finds or whose copy reached them, and counts stages once each", () => {
    const relationships = [
      person(1, "told", [{ stage: "asked", on: "2026-11-30", what: "", ref: { signal: 10 } }, { stage: "told", on: "2026-12-01", what: "", ref: { asset: "ask-ana" } }]),
      person(2, "asked", [{ stage: "asked", on: "2026-11-30", what: "", ref: { signal: 11 } }]),
      person(3, "asked", [{ stage: "asked", on: "2026-11-30", what: "", ref: { signal: 99 } }]),
    ];
    const [main, land] = branchesOf(base({ relationships }));
    expect(main).toMatchObject({ main: true, people: 0, status: "draft", recommend: null });
    expect(land).toMatchObject({ main: false, people: 2, status: "live", since: "2026-12-01", days: 2, stages: { asked: 2, told: 1, tried: 0, paid: 0 } });
    expect(land?.prediction).toMatchObject({ of: 3, counts: "payment", by: "2027-01-10" });
    expect(land?.verdict).toMatchObject({ tone: "early", directional: true });
    expect(land?.verdict.says).toMatch(/Too early to call/);
    expect(branchLine(land as never)).toBe("landlords · 2 people · 0 of 3 · live 2 days");
  });

  it("counts someone found by two branches' own fills on both", () => {
    const pages = [pg("main"), pg("landlords"), pg("at-5")];
    const boards = { main: { nodes: [{ id: "who" }] }, landlords: { nodes: [{ id: "landlord-list" }] }, "at-5": { nodes: [{ id: "at-5-people" }] } };
    const relationships = [person(1, "asked", [{ stage: "asked", on: "2026-11-30", what: "", ref: { signal: 10 } }])];
    const [main, land, cheap] = branchesOf(base({ pages, boards, evidence: new Map([["landlord-list", [10]], ["at-5-people", [10]]]), relationships, copy: [] }));
    expect([main?.people, land?.people, cheap?.people]).toEqual([0, 1, 1]);
  });

  it("keeps finds on a card a fork copied with main, and a payment through main's copy off the branch", () => {
    const boards = { main: { nodes: [{ id: "who" }] }, landlords: { nodes: [{ id: "who" }, { id: "landlord-list" }] } };
    const relationships = [
      person(1, "paid", [
        { stage: "asked", on: "2026-11-30", what: "", ref: { signal: 20 } },
        { stage: "told", on: "2026-12-01", what: "", ref: { asset: "launch" } },
        { stage: "paid", on: "2026-12-02", what: "", ref: { outcome: 9 } },
      ]),
    ];
    const copy = [{ id: "launch", gtm: null, delivered: { on: "2026-12-01" }, items: [] }];
    const [main, land] = branchesOf(base({ boards, evidence: new Map([["who", [20]]]), relationships, copy, outcomes: [{ id: 9, kind: "payment", asset: "launch", observedAt: "2026-12-02", value: 49, currency: "USD" }] }));
    expect(main).toMatchObject({ people: 1, stages: { paid: 1 } });
    expect(land).toMatchObject({ people: 0, mergeable: false, status: "draft" });
  });

  it("counts what a result says, not rows: one row of 20 sign-ups is 20", () => {
    const pages = [pg("main"), pg("landlords", { pass: "15 signups", by: "2027-01-10" })];
    const b = branchesOf(base({ pages, today: "2026-12-12", outcomes: [{ id: 3, kind: "signup", asset: "ask-ana", observedAt: "2026-12-05", value: 20, currency: null }] }))[1];
    expect(b).toMatchObject({ n: 20, results: { signup: 20 }, verdict: { tone: "ahead" } });
  });

  it("takes a person's stage on a branch from that branch's evidence only", () => {
    // Asked on the branch, paid through main's copy: on the branch they only asked.
    const relationships = [
      person(1, "paid", [
        { stage: "asked", on: "2026-11-30", what: "", ref: { signal: 10 } },
        { stage: "told", on: "2026-12-01", what: "", ref: { asset: "launch" } },
        { stage: "paid", on: "2026-12-02", what: "", ref: { outcome: 9 } },
      ]),
    ];
    const copy = [{ id: "launch", gtm: null, delivered: { on: "2026-12-01" }, items: [] }];
    const [main, land] = branchesOf(base({ relationships, copy, outcomes: [{ id: 9, kind: "payment", asset: "launch", observedAt: "2026-12-02", value: 49, currency: "USD" }] }));
    expect(land).toMatchObject({ people: 1, stages: { asked: 1, told: 0, tried: 0, paid: 0 }, mergeable: false });
    expect(main).toMatchObject({ people: 1, stages: { asked: 1, told: 1, paid: 1 } });
  });

  it("is draft with no prediction until one is written, and says so", () => {
    const [, b] = branchesOf(base({ pages: [pg("main"), pg("pta")], copy: [] }));
    expect(b).toMatchObject({ status: "draft", prediction: null, verdict: { tone: "none" } });
  });

  it("is mergeable once someone on it paid, by ref or by stage, and recommends merge", () => {
    const paid = branchesOf(base({ outcomes: [{ id: 5, kind: "payment", asset: "ask-ana", observedAt: "2026-12-02", value: 49, currency: "USD" }] }))[1];
    expect(paid).toMatchObject({ mergeable: true, n: 1, results: { payment: 1 }, recommend: { act: "merge" } });
    // Main is never mergeable, even with payments.
    const main = branchesOf(base({ copy: [{ id: "launch", gtm: null, delivered: { on: "2026-12-01" }, items: [] }], outcomes: [{ id: 6, kind: "payment", asset: "launch", observedAt: "2026-12-02", value: 49, currency: "USD" }] }))[0];
    expect(main).toMatchObject({ main: true, mergeable: false, results: { payment: 1 } });
  });

  it("recommends kill only on a big gap after the judging window, and keep on a small one; never acts itself", () => {
    const late = base({ today: "2026-12-12" });
    expect(branchesOf(late)[1]).toMatchObject({ verdict: { tone: "behind" }, recommend: { act: "kill" } });
    const close = base({ today: "2026-12-12", outcomes: [{ id: 7, kind: "payment", asset: "ask-ana", observedAt: "2026-12-05", value: 49, currency: "USD" }], pages: [pg("main"), pg("landlords", { pass: "2 replies", by: "2027-01-10" })] });
    // One reply's worth short of two, after a week: close enough to keep.
    const b = branchesOf({ ...close, outcomes: [{ id: 8, kind: "reply", asset: "ask-ana", observedAt: "2026-12-05", value: 1, currency: null }] })[1];
    expect(b).toMatchObject({ n: 1, verdict: { tone: "behind" }, recommend: { act: "keep" } });
  });

  it("reads killed and merged branches as done", () => {
    const [, killed] = branchesOf(base({ pages: [pg("main"), pg("landlords", { stage: "killed", pass: "3 payments" })] }));
    expect(killed).toMatchObject({ status: "killed", recommend: null, verdict: { says: "Killed" } });
    const [, merged] = branchesOf(base({ merged: { landlords: { on: "2026-12-02", why: "Ana paid" } } }));
    expect(merged).toMatchObject({ status: "merged", mergeable: false, merged: { on: "2026-12-02" } });
  });
});

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
let gtm: Gtm;
let dir: string;
const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };
const tool = (name: string) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools[name] as Tool;

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  dir = mkdtempSync(join(tmpdir(), "tract-branches-"));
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

describe("a branch, end to end", () => {
  it("forks, reaches someone, merges only after they pay, and folds its offer into main", async () => {
    // Main sets its own price first: a merge must still reach it.
    const mainId = (await gtm.truth.pages(P)).page;
    await gtm.truth.setGtmOffer(P, mainId, { price: "$10" });
    const id = await gtm.truth.addPage(P, "Landlords", false);
    await gtm.truth.setGtmOffer(P, id, { message: "Landlords keep every lease in one place", price: "$295" });
    // Dee said she has the problem: a find, pinned to a card on the branch.
    // A card the branch made (a fork's copied cards still belong to main).
    const arch = await gtm.truth.architecture(P);
    await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, { id: "landlord-list", kind: "audience", label: "Landlords who lose leases", status: "idea", find: "landlords who say their leases get lost" }] });
    const card = "landlord-list";
    const { signal } = await gtm.signal.addSignal({ product: P, kind: "person", title: "Loses leases", evidence: "Our leases live in five inboxes", sourceName: "Reddit", sourceUrl: "https://reddit.example/r/landlord/1", themes: ["leases"], observedAt: localDay(), entity: { kind: "person", name: "Dee", email: "dee@shop.test" } });
    await gtm.truth.linkEvidence(P, card, signal.id);
    expect((await gtm.branches(P)).find((x) => x.id === id)).toMatchObject({ status: "draft", people: 1, stages: { asked: 1 } });
    const a = await gtm.assets.save(P, "ask-dee", { kind: "email", title: "Your lease question", body: "You said leases get lost. How do you keep them today?", to: "dee@shop.test" });
    await gtm.assets.approve(P, "ask-dee", a.hash, "", a.reads);
    await gtm.assets.deliver(P, "ask-dee", "copied");

    let b = (await gtm.branches(P)).find((x) => x.id === id);
    expect(b).toMatchObject({ status: "live", people: 1, stages: { told: 1 }, mergeable: false });
    await expect(gtm.mergeBranch(P, id, "")).rejects.toThrow(/Nobody has paid/);

    await gtm.recordOutcome({ product: P, ref: "ask-dee", kind: "payment", value: 295, currency: "USD", observedAt: localDay(), source: "you", sourceRef: null, createdBy: "you" }, { name: "Dee", email: "dee@shop.test" });
    b = (await gtm.branches(P)).find((x) => x.id === id);
    expect(b).toMatchObject({ mergeable: true, stages: { paid: 1 }, recommend: { act: "merge" } });

    // Read-only over MCP, and it says only the person merges.
    const seen = JSON.parse((await tool("get_branches").handler({ product: P })).content[0]?.text ?? "{}") as { branches: { id: string; mergeable: boolean }[] };
    expect(seen.branches.find((x) => x.id === id)?.mergeable).toBe(true);

    const after = await gtm.mergeBranch(P, id, "Dee paid");
    expect(after.find((x) => x.id === id)).toMatchObject({ status: "merged", merged: { why: "Dee paid" } });
    const offer = await gtm.truth.offer(P);
    expect(offer.primaryPromise).toBe("Landlords keep every lease in one place");
    expect(offer.price).toBe("$295");
    // Main reads the merged offer, even if it had set its own before.
    expect((await gtm.truth.pages(P)).pages.find((x) => x.id === mainId)?.offer).toMatchObject({ promise: "Landlords keep every lease in one place", price: "$295" });
    // The file keeps that it merged, across opening another page.
    await gtm.truth.openPage(P, (await gtm.truth.pages(P)).pages[0]?.id as string);
    expect(Object.keys(await gtm.truth.merged(P))).toEqual([id]);
    await expect(gtm.mergeBranch(P, id, "")).rejects.toThrow(/already merged/);
  });
});
