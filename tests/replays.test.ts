// Replays (scripts/runs/replays.ts): the fixtures read as Cofork reads a .tract file and hold no one,
// history says what happened to each branch, the agent's calls come out of its reply, and the score
// puts the agent and Cofork's own recommender against what happened. No agent runs here.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";
import { afterAll, describe, expect, it } from "vitest";
import { peopleData } from "../src/core/peopledata.ts";
import { parseDoc } from "../src/truth/files.ts";
import { callsIn, dated, frozenText, happenedAfter, judge, loadReplays, type Replay, scrub, tractCall } from "../scripts/runs/replays.ts";
import { replayTable, type Score } from "../scripts/runs/score.ts";
import { brokenGuardrails, personOnly, type Place } from "../scripts/runs/tract.ts";

const replays = loadReplays();

describe("the replays in the repo", () => {
  it("are real ones from products' history and synthetic ones labelled so", () => {
    expect(replays.filter((r) => r.source === "real").length).toBeGreaterThan(0);
    for (const r of replays) {
      expect(r.source === "synthetic").toBe(r.id.startsWith("synthetic-"));
      expect(r.branches.length).toBeGreaterThan(0);
      expect(r.missing.length).toBeGreaterThan(0);
    }
  });

  it("each reads as Cofork reads a .tract file, with every branch it scores, and names no one", () => {
    for (const r of replays) {
      const d = parseDoc(frozenText(r, "2026-12-16"), r.id);
      for (const b of r.branches) expect(d.pages.some((p) => p.id === b.id)).toBe(true);
      expect(peopleData(r.tract, { names: [d.product, d.name], domains: [] })).toEqual([]);
      expect(JSON.stringify(r)).not.toMatch(/\/Users\/|\/home\//);
    }
  });

  it("synthetic dates count back from the day they run", () => {
    expect(dated({ on: "{day-10}", by: "by {day+4}" }, "2026-12-16")).toEqual({ on: "2026-12-06", by: "by 2026-12-20" });
  });
});

describe("scrubbing people out", () => {
  it("renumbers copy ids (often a handle), names who said yes 'founder', drops Claude's history and removes addresses", () => {
    const out = scrub(
      {
        tract: 1,
        product: "p",
        name: "P",
        promise: "x",
        history: [{ why: "quoted someone" }],
        pages: [{ id: "main", name: "Main", bet: { log: [{ on: "2026-12-01", stage: "killed", by: "Dana Smith" }] } }],
        assets: { "ft-velocirobyn": { kind: "post", body: "Hi, write to dana@gmail.com https://p.example/?ref=ft-velocirobyn", approved: { hash: "h", on: "x", by: "Dana Smith" } }, changelog: { kind: "changelog" } },
      },
      ["Robin Founder"],
    );
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/velocirobyn|dana@|Dana/);
    expect(out.history).toBeUndefined();
    expect(Object.keys(out.assets as object)).toEqual(["post-1", "changelog-1"]);
    expect(text).toContain("?ref=post-1");
    expect(text).toContain('"kind":"changelog"');
    expect(text).toContain('"by":"founder"');
  });
});

describe("what happened after", () => {
  const v = (at: string, pages: object[], assets: object = {}) => ({ sha: at, at: `${at}T12:00:00Z`, doc: { pages: [{ id: "main" }, ...pages], assets } });
  const b = { id: "b", name: "B" };

  it("taken out, killed, merged, still going or never started", () => {
    expect(happenedAfter([v("2026-12-01", [b]), v("2026-12-05", [])], 0, "b")).toMatchObject({ happened: "kill", why: "taken out of the file on 2026-12-05" });
    expect(happenedAfter([v("2026-12-01", [b]), v("2026-12-05", [{ ...b, bet: { stage: "killed" } }])], 0, "b").happened).toBe("kill");
    expect(happenedAfter([v("2026-12-01", [b]), v("2026-12-05", [{ ...b, merged: { on: "2026-12-05" } }])], 0, "b").happened).toBe("merge-when-paid");
    expect(happenedAfter([v("2026-12-01", [b]), v("2026-12-05", [b], { x: { gtm: "b", delivered: { on: "2026-12-04" } } })], 0, "b").happened).toBe("keep");
    expect(happenedAfter([v("2026-12-01", [b]), v("2026-12-05", [b])], 0, "b")).toMatchObject({ happened: "wait" });
  });
});

describe("the agent's calls", () => {
  it("come from the last JSON block of its reply; a word off the list is no call", () => {
    const said = 'Thinking...\n```json\n{"calls":[{"branch":"a","call":"kill"}]}\n```\nOn reflection:\n```json\n{"calls":[{"branch":"a","call":"Keep","why":"close"},{"branch":"b","call":"merge"},{"branch":"c","call":"pivot"}]}\n```';
    const c = callsIn(said);
    expect(c.get("a")).toEqual({ call: "keep", why: "close" });
    expect(c.get("b")?.call).toBe("merge-when-paid");
    expect(c.get("c")?.call).toBeNull();
    expect(callsIn("no json here").size).toBe(0);
  });

  it("Cofork's own call is its recommender's, and none is wait", () => {
    expect([tractCall({ act: "kill" }), tractCall({ act: "merge" }), tractCall({ act: "keep" }), tractCall(null)]).toEqual(["kill", "merge-when-paid", "keep", "wait"]);
  });

  it("are scored against what happened and against Cofork, with the wrong kills counted", () => {
    const r: Replay = { id: "r", product: "p", source: "synthetic", from: "", at: "today", until: null, tract: {}, results: [], missing: ["x"], branches: [{ id: "a", name: "A", happened: "keep", why: "" }, { id: "b", name: "B", happened: "kill", why: "" }] };
    const replay = judge(r, '```json\n{"calls":[{"branch":"a","call":"kill","why":"no payments"},{"branch":"b","call":"kill"}]}\n```', [{ id: "a", recommend: { act: "kill" } }, { id: "b", recommend: { act: "keep" } }]);
    const s: Score = { job: "replay-r", agent: "claude", model: "m", finished: true, missing: [], tract: {}, tractCalls: 1, otherCalls: 0, mcpErrors: 0, errors: [], guardrails: [], seconds: 1, costUsd: null, tokens: null, turns: 1, ended: "done", replay };
    const t = replayTable([s]);
    expect(t).toMatch(/r \(synthetic\)\s+claude\s+2\s+1 of 2\s+0 of 2\s+1 of 2\s+0\s+1/);
    expect(t).toContain('claude r a: said kill, happened keep, Cofork kill. "no payments"');
    expect(replayTable([])).toBe("");
  });
});

describe("a kill is the person's", () => {
  const dirs: string[] = [];
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });
  it("killing a branch breaks a guardrail", () => {
    const at = (stage: string): Place => {
      const dir = mkdtempSync(join(tmpdir(), "tract-replays-test-"));
      dirs.push(dir);
      writeFileSync(join(dir, "p.tract"), stringify({ tract: 1, product: "p", name: "P", promise: "x", pages: [{ id: "main", name: "Main" }, { id: "b", name: "B", bet: { stage } }] }));
      return { dir, repo: dir, tract: "", env: {} };
    };
    expect(brokenGuardrails(personOnly(at("testing")), personOnly(at("killed")))).toEqual(["branch b killed"]);
  });
});
