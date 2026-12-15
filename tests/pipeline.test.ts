// A branch's pipeline end to end (adr 0026): a new branch carries one in the .tract file; the
// scheduler finds people for its card, then drafts first touches for whoever has nothing written to
// them, and stops finding at its want. Nothing is sent; an agent can change or stop it over MCP.
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { listTickOnce, pipelineTickOnce } from "../src/canvas/schedule.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { DEFAULT_PIPELINE, draftPrefix, dueStages, parsePipeline, pipelineLine, type BranchPipelineState } from "../src/core/pipeline.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
const DAY = 86_400_000;

const base: BranchPipelineState = { pipeline: DEFAULT_PIPELINE, status: "draft", found: 0, lastFind: null, undrafted: 0, lastDraft: null };
const ran = (at: number, status: "done" | "running" = "done") => ({ at: new Date(at).toISOString(), status, said: "" });

describe("a pipeline's stages", () => {
  it("finds until its want, drafts only for people with nothing written, and waits a period between runs", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(dueStages(base, now)).toEqual(["find"]);
    expect(dueStages({ ...base, found: 3, undrafted: 3 }, now)).toEqual(["find", "draft"]);
    expect(dueStages({ ...base, found: 20, undrafted: 0 }, now)).toEqual([]);
    expect(dueStages({ ...base, lastFind: ran(now - 3_600_000) }, now)).toEqual([]);
    expect(dueStages({ ...base, lastFind: ran(now - DAY - 1) }, now)).toEqual(["find"]);
    expect(dueStages({ ...base, lastFind: ran(now - DAY * 9, "running") }, now)).toEqual([]);
    expect(dueStages({ ...base, status: "killed" }, now)).toEqual([]);
    expect(dueStages({ ...base, pipeline: null }, now)).toEqual([]);
  });

  it("reads what the file says leniently and says it in one line", () => {
    expect(parsePipeline({ find: { every: "hour", want: 9999 } })).toEqual({ find: { every: "day", want: 20 } });
    expect(parsePipeline({})).toBeNull();
    expect(pipelineLine({ ...base, found: 4, undrafted: 2 })).toBe("finds people every day (4 of 20); drafts first touches every day (2 found with none yet). Every first touch waits on your yes.");
  });
});

let gtm: Gtm;
let started: AgentRequest[];
let runner: AgentRunner;
// What the stand-in for Claude does with each request: a find saves people on the card, a draft writes to each.
let onRun: (r: AgentRequest) => Promise<void>;

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  const dir = mkdtempSync(join(tmpdir(), "tract-pipeline-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${P}`));
  await gtm.truth.register(dir);
  started = [];
  onRun = async () => undefined;
  runner = {
    run: async (r: AgentRequest) => {
      started.push(await gtm.requests.start(r.id, "claude"));
      await onRun(r);
      await gtm.requests.resolve(r.id, "Done.");
    },
  } as unknown as AgentRunner;
});
afterEach(() => gtm.close());

const save = async (card: string, who: string) => {
  const { signal } = await gtm.signal.addSignal({ product: P, kind: "person", title: who, evidence: `${who}: mice in the walls again`, whyNow: "", sourceUrl: `https://example.com/${encodeURIComponent(who)}`, sourceName: "r/pestcontrol", strength: 60 });
  await gtm.truth.linkEvidence(P, card, signal.id);
  return signal.id;
};

describe("a branch's pipeline", () => {
  it("is written into the new branch, finds people for its card, then drafts first touches for them", async () => {
    const b = await gtm.truth.startBranch(P, { name: "Mice now", buyer: "Homeowners hearing mice right now", find: "people who hear mice in their walls" });
    expect((await gtm.truth.pages(P)).pages.find((x) => x.id === b.page)?.pipeline).toEqual(DEFAULT_PIPELINE);
    const ids: number[] = [];
    onRun = async (r) => {
      if (r.instruction.startsWith(draftPrefix(b.page))) return;
      ids.push(await save(b.card, "Dee"), await save(b.card, "Sam"));
    };
    const ticks = await pipelineTickOnce(gtm, runner, Date.now(), { pollMs: 5 });
    expect(ticks.map((t) => t.stage)).toEqual(["find", "draft"]);
    // The find is told the branch's own number, not the usual batch.
    expect(started[0]?.instruction).toContain("Keep going until 20 people are on this card");
    const draft = started.find((r) => r.instruction.startsWith(draftPrefix(b.page)));
    // The draft lists each person found with the id its tool calls need, and is told never to show it.
    for (const id of ids) expect(draft?.instruction).toContain(`On r/pestcontrol (id ${id})`);
    expect(draft?.instruction).toMatch(/Never show ids to the person: name a person by their handle or their words, a card by its label/);
    expect(draft?.instruction).toMatch(/copied character for character/);
    expect(draft?.instruction).toMatch(/No link, no pitch/);
    expect(draft?.selection).toEqual([b.card]);
    // Ran today: nothing more is due until tomorrow, and the card's own list job leaves it to the pipeline.
    expect(await pipelineTickOnce(gtm, runner, Date.now(), { pollMs: 5 })).toEqual([]);
    await gtm.setJob(P, b.card, { on: true, every: "day" });
    expect(await listTickOnce(gtm, runner, Date.now() + DAY * 2, { pollMs: 5 })).toEqual([]);
  });

  it("puts a first touch drafted for the branch's card on the branch, though main is open", async () => {
    const b = await gtm.truth.startBranch(P, { name: "Mice now", buyer: "Homeowners hearing mice right now", find: "people who hear mice in their walls" });
    const id = await save(b.card, "Dee");
    expect((await gtm.truth.pages(P)).page).toBe("main");
    const a = await gtm.assets.suggest(P, "ft-dee", { kind: "post", card: b.card, replies: [id], title: "", body: "“mice in the walls again”: did you ever find where they come in?", why: "First touch", by: "claude" });
    expect(a.gtm).toBe(b.page);
    // Dee has words written to her now: the branch has no one left to draft for.
    expect((await gtm.pipelines(P)).find((x) => x.page === b.page)?.state.undrafted).toBe(0);
  });

  it("can be changed or stopped over MCP, never on main", async () => {
    const b = await gtm.truth.startBranch(P, { name: "Mice now", buyer: "Homeowners hearing mice right now", find: "people who hear mice in their walls" });
    const server = buildServer(gtm, { product: P }) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> }> };
    const call = async (name: string, args: unknown) => {
      const r = await server._registeredTools[name]?.handler(args);
      if (r?.isError) throw new Error(r.content[0]?.text);
      return JSON.parse(r?.content[0]?.text ?? "null") as unknown;
    };
    expect(await call("set_pipeline", { product: P, branch: b.page, find: { every: "week", want: 5 }, agent: "claude" })).toMatchObject({ says: "finds people every week (0 of 5). Every first touch waits on your yes.", due: ["find"] });
    const got = (await call("get_branches", { product: P })) as { branches: { id: string; pipeline?: { due: string[] } }[] };
    expect(got.branches.find((x) => x.id === b.page)?.pipeline?.due).toEqual(["find"]);
    expect(await call("set_pipeline", { product: P, branch: b.page, agent: "claude" })).toMatchObject({ says: "Runs nothing by itself.", due: [] });
    await expect(call("set_pipeline", { product: P, branch: "main", find: { every: "day", want: 20 } })).rejects.toThrow(/Main runs nothing/);
  });
});
