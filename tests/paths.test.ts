// Desire paths: the weekly read of the traces names one thing agents did that no tool supports, with
// its evidence, a paving proposal and the check that proves it, and changes nothing.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import { desirePaths, LEAN, pathsLine, type PathRun } from "../src/core/paths.ts";
import type { TraceStep } from "../src/core/traces.ts";
import { digestSummary, weeklyPaths } from "../src/digest.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

let clock = Date.parse("2026-12-14T09:00:00.000Z");
const s = (tool: string, error: string | null = null, args: string[] = []): TraceStep => ({ tool, at: new Date((clock += 1000)).toISOString(), ms: 20, error, args });
let id = 0;
const run = (steps: TraceStep[], o: Partial<PathRun> = {}): PathRun => ({
  run: `r${++id}`,
  product: "strelva",
  job: "",
  harness: "Claude Code",
  thread: "",
  branch: "",
  startedAt: steps[0]?.at ?? "",
  lastAt: steps.at(-1)?.at ?? "",
  ms: 0,
  steps,
  ...o,
});
const TOOLS = [
  { name: "begin_run", args: ["agent", "branch", "product", "prompt"] },
  { name: "end_run", args: ["product"] },
  { name: "get_offer", args: ["product"] },
  { name: "get_assets", args: ["product"] },
  { name: "get_checks", args: ["product"] },
  { name: "get_channel", args: ["id"] },
  { name: "suggest_asset", args: ["asset_id", "body", "kind", "product", "title"] },
  { name: "open_board", args: ["block", "product"] },
  { name: "get_architecture", args: ["product"] },
  { name: "draw_line", args: ["from", "kind", "product", "to"] },
];

describe("the read", () => {
  beforeEach(() => {
    id = 0;
  });
  it("finds the same tools walked one after another in several runs, and proposes one call", () => {
    const walk = () => [s("begin_run"), s("get_offer"), s("get_assets"), s("get_checks"), s("suggest_asset"), s("end_run")];
    const runs = [run(walk()), run(walk()), run(walk()), run([s("get_offer"), s("draw_line")])];
    const r = desirePaths(runs, TOOLS);
    const long = r.candidates.find((c) => c.kind === "long_way");
    // The longest stretch, not every part of it; begin_run and end_run are the paved road.
    // get_checks after a batch of changes is the road too.
    expect(long).toMatchObject({ tools: ["get_offer", "get_assets", "suggest_asset"], runs: 3 });
    expect(r.candidates.filter((c) => c.kind === "long_way")).toHaveLength(1);
    expect(long?.seenIn).toEqual(["r1", "r2", "r3"]);
    expect(long?.paths[0]).toBe("begin_run → get_offer → get_assets → get_checks → suggest_asset → end_run");
    expect(long?.pave).toMatch(/merged step: let suggest_asset look up what get_offer and get_assets give it/);
    expect(long?.check).toMatch(/^pnpm runs --compare runs\/<the latest>\.json: Tract calls per job fall by about 2/);
    expect(r.pick).toBe(long);
  });

  it("a stretch of changes is paved as one call or an answer that says the next step, never a lookup", () => {
    const walk = () => [s("record_community_rule"), s("suggest_asset"), s("get_checks"), s("open_board")];
    const long = desirePaths([run(walk()), run(walk())], TOOLS).candidates.find((c) => c.kind === "long_way");
    expect(long?.tools).toEqual(["record_community_rule", "suggest_asset", "open_board"]);
    expect(long?.pave).toBe("A merged step: one call that does record_community_rule, suggest_asset and open_board for this job, or record_community_rule's answer says the next step, so agents don't walk 3 tools for it.");
  });

  it("names a tool agents keep calling with arguments it doesn't take, and the names they guessed", () => {
    const runs = [
      run([s("open_board", "invalid_args", ["card", "product"]), s("open_board", null, ["block", "product"])]),
      run([s("open_board", "invalid_args", ["card", "product"]), s("get_architecture")]),
      run([s("get_offer")]),
    ];
    const r = desirePaths(runs, TOOLS);
    const misfit = r.candidates.find((c) => c.kind === "misfit");
    expect(misfit).toMatchObject({ tools: ["open_board"], n: 2, runs: 2 });
    expect(misfit?.doing).toBe("Agents called open_board with arguments it doesn't take 2 times in 2 runs, passing `card`.");
    expect(misfit?.pave).toMatch(/new argument or a description fix: open_board takes `card` as another name/);
    expect(misfit?.check).toMatch(/MCP errors on open_board fall to 0/);
  });

  it("guesses the arguments from successful calls when the schema isn't known", () => {
    const runs = [run([s("get_channel", "invalid_args", ["name"]), s("get_channel", null, ["id"])]), run([s("get_channel", "invalid_args", ["name"])])];
    expect(desirePaths(runs, []).candidates.find((c) => c.kind === "misfit")?.doing).toMatch(/passing `name`/);
  });

  it("sees the tool agents turn to when another fails", () => {
    const runs = [run([s("open_board", "not_found"), s("get_architecture")]), run([s("open_board", "not_found"), s("get_architecture"), s("draw_line")])];
    const r = desirePaths(runs, TOOLS);
    expect(r.candidates.find((c) => c.kind === "workaround")).toMatchObject({ tools: ["open_board", "get_architecture"], runs: 2, doing: "When open_board failed, agents turned to get_architecture instead, in 2 runs." });
    expect(r.candidates.find((c) => c.kind === "misfit")?.pave).toMatch(/says where its ids come from/);
  });

  it("reads a tool's own error codes for something missing as a misfit too", () => {
    const runs = [run([s("add_signal", "no_card", ["card", "product"]), s("get_architecture")]), run([s("add_signal", "no_card", ["card", "product"])])];
    const m = desirePaths(runs, TOOLS).candidates.find((c) => c.kind === "misfit");
    expect(m?.doing).toBe("Agents called add_signal for something that isn't there (no_card) 2 times in 2 runs.");
    expect(m?.pave).toMatch(/add_signal says where its ids come from/);
  });

  it("sees a tool leaned on, one at a time, and proposes a list", () => {
    const many = () => Array.from({ length: LEAN + 1 }, () => s("get_channel", null, ["id"]));
    const runs = [run([...many(), s("suggest_asset")]), run(many())];
    const lean = desirePaths(runs, TOOLS).candidates.find((c) => c.kind === "leaned_on");
    expect(lean).toMatchObject({ tools: ["get_channel"], runs: 2, n: 10 });
    expect(lean?.pave).toMatch(/get_channel takes a list/);
  });

  it("sees scored jobs that stopped after the same tool, and the check reruns just those jobs", () => {
    const runs = [
      run([s("get_offer"), s("suggest_asset")], { scoredJob: "claude fix-red", finished: false }),
      run([s("get_offer"), s("suggest_asset")], { scoredJob: "codex fix-red", finished: false }),
      run([s("get_offer"), s("suggest_asset")], { scoredJob: "claude first-touch", finished: true }),
    ];
    const stop = desirePaths(runs, TOOLS, { compare: "runs/2026-12-16-abc.json" }).candidates.find((c) => c.kind === "unfinished");
    expect(stop).toMatchObject({ tools: ["suggest_asset"], runs: 2 });
    expect(stop?.seenIn).toEqual(["r1 (claude fix-red)", "r2 (codex fix-red)"]);
    expect(stop?.check).toBe("pnpm runs --job fix-red --compare runs/2026-12-16-abc.json: those jobs finish, and every job still finishes.");
  });

  it("proposes nothing from one run, and leaves out runs older than the window", () => {
    const one = desirePaths([run([s("open_board", "invalid_args", ["card"]), s("open_board", "invalid_args", ["card"])])], TOOLS);
    expect(one.candidates).toHaveLength(1);
    expect(one.pick).toBeNull();
    expect(pathsLine(one)).toBeNull();
    const walk = () => [s("get_offer"), s("get_assets"), s("get_architecture")];
    const old = [run(walk()), run(walk())];
    expect(desirePaths(old, TOOLS, { since: "2026-12-20T00:00:00.000Z" })).toMatchObject({ runs: 0, pick: null, candidates: [] });
  });

  it("ranks errors over a long way seen as often, and lists tools nobody used once there are enough runs", () => {
    const runs = [
      run([s("get_offer"), s("get_assets"), s("get_architecture")]),
      run([s("get_offer"), s("get_assets"), s("get_architecture")]),
      run([s("open_board", "invalid_args", ["card"]), s("open_board", "invalid_args", ["card"])]),
      run([s("open_board", "invalid_args", ["card"])]),
      run([s("get_offer")]),
    ];
    const r = desirePaths(runs, TOOLS);
    expect(r.candidates.map((c) => c.kind)).toEqual(["misfit", "long_way"]);
    expect(r.unused).toEqual(["draw_line", "get_channel", "get_checks", "suggest_asset"]);
    expect(pathsLine(r)).toBe("Desire path this week: Agents called open_board with arguments it doesn't take 3 times in 2 runs, passing `card`. tract paths proposes how to pave it.");
  });
});

describe("the digest", () => {
  const walk = () => [s("get_offer"), s("get_assets"), s("get_architecture")];
  const read = desirePaths([run(walk()), run(walk())], TOOLS);

  it("carries the week's desire path on Mondays only", () => {
    expect(weeklyPaths(read, new Date(2026, 11, 14, 8, 30))).toMatch(/^Desire path this week: In 2 of 2 runs agents called get_offer → get_assets → get_architecture/);
    expect(weeklyPaths(read, new Date(2026, 11, 15, 8, 30))).toBeNull();
    const d = digestSummary([], null, weeklyPaths(read, new Date(2026, 11, 14, 8, 30)));
    expect(d?.message.split("\n")).toEqual(["Nothing waits on you.", expect.stringMatching(/^Desire path this week/)]);
    expect(digestSummary([], null, null)).toBeNull();
  });
});

describe("get_desire_paths", () => {
  it("is read-only, takes the argument names from each tool's schema, and reads the traces", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-paths-"));
    cpSync(fileURLToPath(new URL("./fixtures/strelva", import.meta.url)), dir, { recursive: true });
    const gtm = await createGtm(await memoryStore());
    try {
      await gtm.truth.register(dir);
      type Tool = { handler: (a: unknown) => Promise<{ structuredContent: { runs: number; candidates: { kind: string; doing: string }[] } }>; annotations?: { readOnlyHint?: boolean } };
      const tools = (buildServer(gtm, { thread: "claude:x" }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
      const t = tools.get_desire_paths;
      expect(t?.annotations?.readOnlyHint).toBe(true);
      for (let i = 0; i < 2; i++) await tools.open_board?.handler({ product: "strelva", block: "no-such-card" }).catch(() => undefined);
      await gtm.traces.flush();
      const v = (await t?.handler({ product: "strelva", days: 7 }))?.structuredContent;
      expect(v?.runs).toBe(1);
      expect(v?.candidates[0]).toMatchObject({ kind: "misfit", doing: "Agents called open_board for something that isn't there 2 times in 1 run." });
    } finally {
      await gtm.close();
    }
  });
});
