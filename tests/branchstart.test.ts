// `tract start` drafts main and up to three branches, and each branch starts finding its people at
// once (docs/done.md steps 1 and 4). The pure parts first, then the .tract file, then a whole start
// with the agent stubbed: its MCP calls are the real tools, its finds land pinned to each branch's card.

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { branchesOf, suggestPrediction, unfilled, type BranchInput } from "../src/core/branches.ts";
import { fillPrefix } from "../src/core/lists.ts";
import { createAgentRunner, START_TOOLS, startStep, type QueryFn, type StartRun } from "../src/canvas/runner.ts";
import { fillBranches } from "../src/canvas/schedule.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readDoc } from "../src/truth/files.ts";

type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[] }> };
const tools = (gtm: Gtm) => (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
const call = async (gtm: Gtm, name: string, args: Record<string, unknown>) => JSON.parse((await tools(gtm)[name]?.handler(args))?.content[0]?.text ?? "{}") as Record<string, unknown>;

const until = async (ok: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 400 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 10));
  expect(await ok()).toBe(true);
};

const offer = (who: string, price: string) => ({ promise: "Every site checked nightly", price, offer: "Nightly checks", audiences: who ? [{ id: "g", who }] : [], own: [] as ("promise" | "price" | "offer" | "audiences")[] });

describe("a branch's prediction to start from", () => {
  const now = new Date(2026, 11, 8);
  it("predicts payments when the branch has a price, judged two weeks out", () => {
    expect(suggestPrediction(offer("Landlord with 2-10 units, who chase rent", "$19 a month"), now)).toEqual({ says: "Landlords pay $19 a month: 6 of 20 reply, 2 pay", test: { by: "2026-12-22", pass: "2 paying landlords" } });
  });
  it("predicts at the branch's own price, not the one main's offer line names", () => {
    expect(suggestPrediction({ ...offer("Landlords", "$5 a month"), offer: "Reminders for $12 a month" }, now)?.says).toBe("Landlords pay $5 a month: 6 of 20 reply, 2 pay");
  });
  it("predicts replies without a price, and nothing without a buyer", () => {
    expect(suggestPrediction(offer("Agency owners", "Free"), now)).toEqual({ says: "Agency owners say they need this: 6 of 20 reply", test: { by: "2026-12-22", pass: "6 replies from agency owners" } });
    expect(suggestPrediction(offer("", "$19 a month"), now)).toBeNull();
  });
});

describe("a branch's own people", () => {
  const input = (fills: BranchInput["fills"] = {}): BranchInput => ({
    pages: [
      { id: "main", name: "Main", cards: 1, bet: null, offer: offer("Agencies", "$49") },
      { id: "landlords", name: "Landlords", cards: 2, bet: null, offer: offer("Landlords", "$19") },
    ],
    open: "main",
    // The fork copied main's card: its finds stay main's. Its own card is the branch's.
    boards: { main: { nodes: [{ id: "agencies", find: "agency owners" }] }, landlords: { nodes: [{ id: "agencies", find: "agency owners" }, { id: "landlords-people", label: "Landlords", find: "landlords chasing rent" }] } },
    evidence: new Map([
      ["agencies", [1]],
      ["landlords-people", [2, 3, 4]],
    ]),
    finds: new Map([
      [1, { title: "Ana", quote: "Agency pain", url: "https://x.test/1", source: "Reddit", at: "2026-12-08T10:00:00Z", dropped: false }],
      [2, { title: "Bo", quote: "Chasing rent every month", url: "https://x.test/2", source: "r/landlord", at: "2026-12-08T10:01:00Z", dropped: false }],
      [3, { title: "Cy", quote: "Late rent again", url: "https://x.test/3", source: "Hacker News", at: "2026-12-08T10:02:00Z", dropped: false }],
      [4, { title: "Di", quote: "Not a landlord", url: "https://x.test/4", source: "Bluesky", at: "2026-12-08T10:03:00Z", dropped: true }],
    ]),
    fills,
    relationships: [],
    copy: [],
    outcomes: [],
    merged: {},
    today: "2026-12-08",
  });

  it("quotes the finds on its own cards, newest first, leaving out dropped ones and main's", () => {
    const b = branchesOf(input()).find((x) => x.id === "landlords");
    expect(b?.found).toBe(2);
    expect(b?.quotes.map((q) => [q.quote, q.url])).toEqual([
      ["Late rent again", "https://x.test/3"],
      ["Chasing rent every month", "https://x.test/2"],
    ]);
    expect(b?.finding).toEqual({ card: "landlords-people", label: "Landlords", last: null });
    expect(branchesOf(input()).find((x) => x.main)?.quotes.map((q) => q.title)).toEqual(["Ana"]);
  });

  it("waits for a first fill only on a branch's own card that no run has filled", () => {
    expect(unfilled(branchesOf(input()))).toEqual([{ page: "landlords", card: "landlords-people" }]);
    const ran = branchesOf(input({ "landlords-people": { at: "2026-12-08T10:00:00Z", status: "running", said: "" } }));
    expect(unfilled(ran)).toEqual([]);
    expect(ran.find((x) => x.id === "landlords")?.finding?.last?.status).toBe("running");
  });
});

describe("what a start says it's doing", () => {
  it("counts branches once main is drafted", () => {
    expect(startStep("mcp__tract__start_product", 0)).toBe("Writing the .tract file");
    expect(startStep("mcp__tract__propose_architecture", 0)).toBe("Drafting main");
    expect(startStep("mcp__tract__branch_from_main", 2)).toBe("Main drafted · 2 branches");
    // It may branch; nothing it holds approves, commits, confirms or sends.
    expect(START_TOOLS).toContain("branch_from_main");
    expect(START_TOOLS.some((t) => /approve|confirm|commit|send|merge|kill|bet/.test(t))).toBe(false);
  });
});

// A repo with nothing in it yet but a README and a price.
const bareRepo = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "tract-branchstart-"));
  writeFileSync(join(dir, "README.md"), "# Tidy\nTidy checks every client site every night and emails the owner a fix.\n");
  writeFileSync(join(dir, "pricing.ts"), "export const PRO = 49; // dollars a month per agency\n");
  return dir;
};
const DRAFT = {
  name: "Tidy",
  promise: "Every client site checked every night, with the fix in your inbox.",
  buyer: "Agency owners running 5-50 client sites",
  offer: "Nightly checks for $49 a month",
  audiences: [{ id: "agency-owners", who: "Agency owners running client sites" }],
  claims: [{ id: "price", text: "$49 a month per agency", source: "pricing.ts#PRO = 49" }],
  agent: "claude",
};
const BRANCHES = [
  { name: "Freelancers", buyer: "Freelance web developers with a few client sites", find: "freelancers asking how to monitor client sites for breakage" },
  { name: "Fix it for you", promise: "We fix what breaks on your client sites before they notice.", find: "agency owners complaining a client found a broken site first" },
  { name: "At $19", price: "$19 a month", find: "agency owners asking for a cheap uptime and broken link checker" },
];

let gtm: Gtm;
beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
});
afterEach(() => gtm.close());

describe("branching from main in the .tract file", () => {
  it("copies main's board, changes one thing, adds its own find card, and leaves main open with no bet on the branch", async () => {
    const dir = bareRepo();
    const { product } = (await call(gtm, "start_product", { dir, ...DRAFT })) as { product: string };
    const a = await gtm.truth.architecture(product);
    await call(gtm, "propose_architecture", { product, description: "First board", architecture: { ...a, nodes: [...a.nodes, { id: "agencies", kind: "audience", label: "Agency owners", status: "idea" }] }, agent: "claude" });
    const b = (await call(gtm, "branch_from_main", { product, ...BRANCHES[0], agent: "claude" })) as { page: string; card: string; changes: string };
    expect(b).toMatchObject({ page: "freelancers", card: "freelancers-people", changes: "buyer" });
    const { pages, page } = await gtm.truth.pages(product);
    expect(page).toBe("main");
    const branch = pages.find((p) => p.id === "freelancers");
    expect(branch?.bet).toBeNull();
    expect(branch?.offer.own).toEqual(["audiences"]);
    expect(branch?.offer.audiences.map((x) => x.who)).toEqual(["Freelance web developers with a few client sites"]);
    const boards = await gtm.truth.boards(product);
    expect(boards.freelancers?.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(["agencies", "freelancers-people"]));
    expect(boards.main?.nodes.map((n) => n.id)).not.toContain("freelancers-people");
    expect((boards.freelancers?.nodes.find((n) => n.id === "freelancers-people") as { find?: string }).find).toBe(BRANCHES[0]?.find);
    // Main's own offer is untouched.
    expect((await gtm.truth.offer(product)).primaryPromise).toBe(DRAFT.promise);
    // Main and any other GTM keep selling to who they did: the branch's buyer is the branch's alone.
    const mainBuyers = (await gtm.truth.pages(product)).pages.find((p) => p.id === "main")?.offer.audiences.map((x) => x.who) ?? [];
    expect(mainBuyers).not.toContain("Freelance web developers with a few client sites");
    expect(mainBuyers).toContain("Agency owners running client sites");
    // The branch's card fills every day from now on, though main is open: a branch made over MCP gets its
    // people, and a day whose budget is spent tries again the next.
    expect((await gtm.lists(product))["freelancers-people"]).toMatchObject({ job: { on: true, every: "day" }, last: null });
    await expect(call(gtm, "branch_from_main", { product, name: "Two at once", buyer: "Landlords who rent", price: "$9", find: "landlords chasing rent each month" })).rejects.toThrow(/one thing/);
  });

  // Found by the first scored run (runs/2026-12-16-63dadc0.json): agents couldn't find a branch's card,
  // copy on it was refused, and an accented name made an id like "caf-s".
  it("names each branch's card to agents, takes copy on it while main is open, and folds accents in its id", async () => {
    const dir = bareRepo();
    const { product } = (await call(gtm, "start_product", { dir, ...DRAFT })) as { product: string };
    await call(gtm, "branch_from_main", { product, ...BRANCHES[0], agent: "claude" });
    const listed = (await call(gtm, "get_branches", { product })) as { branches: { id: string; card: string | null }[] };
    expect(listed.branches.find((b) => b.id === "freelancers")?.card).toBe("freelancers-people");
    const s = (await call(gtm, "suggest_asset", { product, asset_id: "freelancer-hello", kind: "post", card: "freelancers-people", title: "", replies: [], items: [], body: "Do your client sites break after updates?", why: "a first touch for the branch", agent: "claude" })) as { asset?: { id: string } };
    expect(JSON.stringify(s)).toContain("freelancer-hello");
    const c = (await call(gtm, "branch_from_main", { product, ...BRANCHES[0], name: "Cafés", agent: "claude" })) as { page: string };
    expect(c.page).toBe("cafes");
  });

  // Found by the scored run before the tools pass (runs/2026-12-16-ac0bb04.json): Claude passed the
  // branch's id as card, five times in three jobs.
  it("reads a branch's id where a card goes as that branch's own card", async () => {
    const dir = bareRepo();
    const { product } = (await call(gtm, "start_product", { dir, ...DRAFT })) as { product: string };
    await call(gtm, "branch_from_main", { product, ...BRANCHES[0], agent: "claude" });
    const s = await call(gtm, "add_signal", { product, kind: "person", title: "Breaks after updates", evidence: "My client sites break after every plugin update.", source_name: "Reddit", strength: 50, themes: [], card: "freelancers", agent: "claude" });
    expect(s.pinned).toBe("freelancers-people");
    const a = (await call(gtm, "suggest_asset", { product, asset_id: "freelancer-hi", kind: "post", card: "Freelancers", title: "", body: "Which plugin broke it last?", why: "a first touch", agent: "claude" })) as { suggested: { card: string } };
    expect(a.suggested.card).toBe("freelancers-people");
    await expect(call(gtm, "add_signal", { product, kind: "person", title: "x", evidence: "y", source_name: "Reddit", strength: 50, themes: [], card: "nowhere", agent: "claude" })).rejects.toThrow(/get_branches/);
  });

  it("lets the person write a branch's prediction without opening it", async () => {
    const dir = bareRepo();
    const { product } = (await call(gtm, "start_product", { dir, ...DRAFT })) as { product: string };
    await call(gtm, "branch_from_main", { product, ...BRANCHES[2] });
    await gtm.truth.writePrediction(product, "at-19", { says: "Agencies pay $19 a month: 6 of 20 reply, 2 pay", test: { by: "2026-12-22", pass: "2 paying agencies" } });
    const { pages, page } = await gtm.truth.pages(product);
    expect(page).toBe("main");
    expect(pages.find((p) => p.id === "at-19")?.bet).toMatchObject({ says: "Agencies pay $19 a month: 6 of 20 reply, 2 pay", pass: "2 paying agencies", by: "2026-12-22", stage: "testing" });
    expect(pages.find((p) => p.id === "main")?.bet).toBeNull();
    expect(readDoc(join(dir, "tidy.tract")).pages.find((p) => p.id === "at-19")?.bet?.test).toEqual({ by: "2026-12-22", pass: "2 paying agencies" });
  });

  it("reserves each fill's share of the day before it starts, so three fills never spend past it", async () => {
    const dir = bareRepo();
    const { product } = (await call(gtm, "start_product", { dir, ...DRAFT })) as { product: string };
    for (const b of BRANCHES) await call(gtm, "branch_from_main", { product, ...b });
    await gtm.budget.setDaily(1.5);
    // Runs that never finish on their own: every fill holds its cap while the next one asks.
    const caps: number[] = [];
    let release = (): void => undefined;
    const ended = new Promise<void>((r) => (release = r));
    const query: QueryFn = ({ options = {} }) => {
      caps.push(options.maxBudgetUsd ?? -1);
      return (async function* (): AsyncGenerator<SDKMessage> {
        await ended;
        yield* [];
      })();
    };
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query, budget: gtm.budget });
    if (!runner) throw new Error("no runner");
    const fills = await fillBranches(gtm, runner, product);
    expect(fills.map((f) => f.did)).toEqual(["filling", "filling", "over_budget"]);
    await until(() => caps.length === 2);
    expect(caps).toEqual([1, 0.5]);
    expect((await gtm.budget.today()).left).toBe(0);
    release();
  });
});

describe("a start with the agent stubbed", () => {
  it("drafts main and three branches with their own offers and find cards, then fills each branch's card with people pinned to it", async () => {
    const dir = bareRepo();
    const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s", parent_tool_use_id: null };
    const used = (name: string) => ({ ...base, type: "assistant", message: { content: [{ type: "tool_use", id: name, name: `mcp__tract__${name}`, input: {} }] } }) as unknown as SDKMessage;
    const done = (answer: string) => ({ ...base, type: "result", subtype: "success", is_error: false, duration_ms: 1000, duration_api_ms: 900, num_turns: 3, result: "", total_cost_usd: 0.01, usage: {}, modelUsage: {}, permission_denials: [], stop_reason: null, structured_output: { answer, changed: [] } }) as unknown as SDKMessage;
    const prompts: string[] = [];
    // The agent: a start writes the file, the board and three branches through the real tools; a fill
    // run saves two people on the card its request names, the way the find tool hands them back.
    const query: QueryFn = ({ prompt }) => {
      const said = String(prompt);
      prompts.push(said);
      return (async function* () {
        if (said.includes("Set up Tract for the repo")) {
          yield used("start_product");
          const { product } = (await call(gtm, "start_product", { dir, ...DRAFT })) as { product: string };
          yield used("propose_architecture");
          const a = await gtm.truth.architecture(product);
          await call(gtm, "propose_architecture", { product, description: "First board", architecture: { ...a, nodes: [...a.nodes, { id: "agencies", kind: "audience", label: "Agency owners", status: "idea" }] }, agent: "claude" });
          for (const b of BRANCHES) {
            yield used("branch_from_main");
            await call(gtm, "branch_from_main", { product, ...b, agent: "claude" });
          }
          yield done("Drafted main and three branches.");
          return;
        }
        const card = /Request: Fill the list on card ([a-z0-9-]+):/.exec(said)?.[1] ?? "";
        for (const who of ["Ana", "Bo"])
          await call(gtm, "add_signal", { product: "tidy", kind: "person", title: `${who} on ${card}`, evidence: `${who} (${card}): our client found the broken page before we did`, source_url: `https://news.ycombinator.com/item?id=${card}-${who}`, source_name: "Hacker News", card, entity: { name: who }, agent: "claude" });
        yield done("Added 2 from Hacker News.");
      })();
    };
    const runner = createAgentRunner(gtm.requests, gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query });
    if (!runner) throw new Error("no runner");
    let ended: StartRun | null = null;
    const s = runner.start(dir, async (x) => {
      ended = { ...x };
      await fillBranches(gtm, runner, "tidy");
    });
    expect(s.branches).toBe(0);
    await until(() => ended !== null);
    expect(ended).toMatchObject({ status: "done", branches: 3, step: "Drafted main and three branches." });
    expect(prompts[0]).toContain("branch_from_main");

    // Main stays the product's offer and stays open; each branch has its own offer and its own card.
    const { pages, page } = await gtm.truth.pages("tidy");
    expect(page).toBe("main");
    expect(pages.map((p) => p.id)).toEqual(["main", "freelancers", "fix-it-for-you", "at-19"]);
    expect(pages.find((p) => p.id === "freelancers")?.offer.own).toEqual(["audiences"]);
    expect(pages.find((p) => p.id === "fix-it-for-you")?.offer).toMatchObject({ own: expect.arrayContaining(["promise"]), promise: BRANCHES[1]?.promise });
    expect(pages.find((p) => p.id === "at-19")?.offer).toMatchObject({ own: expect.arrayContaining(["price"]), price: "$19 a month" });
    // One thing changes per branch: the promise and price branches sell to main's buyers, not the buyer branch's.
    const whoOf = (id: string) => pages.find((p) => p.id === id)?.offer.audiences.map((a) => a.who).sort();
    expect(whoOf("fix-it-for-you")).toEqual(whoOf("main"));
    expect(whoOf("at-19")).toEqual(whoOf("main"));
    expect(pages.every((p) => p.bet === null)).toBe(true);

    // Each branch's card was filled once, right away, and the people landed on that branch.
    const fills = (await gtm.requests.list("tidy")).filter((r) => r.instruction.startsWith("Fill the list on card"));
    expect(fills.map((r) => r.instruction.split(" \"")[0]).sort()).toEqual(["at-19-people", "fix-it-for-you-people", "freelancers-people"].map(fillPrefix));
    await until(async () => (await gtm.requests.list("tidy")).filter((r) => r.instruction.startsWith("Fill the list on card") && r.status === "done").length === 3);
    const branches = await gtm.branches("tidy");
    for (const id of ["freelancers", "fix-it-for-you", "at-19"]) {
      const b = branches.find((x) => x.id === id);
      expect(b?.found).toBe(2);
      expect(b?.people).toBe(2);
      expect(b?.quotes[0]).toMatchObject({ quote: expect.stringContaining("broken page"), url: expect.stringContaining(`${id}-people`), source: "Hacker News" });
      expect(b?.finding?.last?.status).toBe("done");
      expect(b?.prediction).toBeNull();
    }
    expect(branches.find((b) => b.main)?.found).toBe(0);
    // Run again: nothing new is filed for cards already filled.
    expect(await fillBranches(gtm, runner, "tidy")).toEqual([]);
  });
});
