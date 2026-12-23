// The branches view's read model: who is on each branch and what they said, the prediction's count
// over time, how your predictions did, and the scratch layer's JSON Canvas file that refuses a write
// built on an older read.

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { branchDecisions, branchesOf, calibrationOf, laneOrder, type Branch, type BranchInput } from "../src/core/branches.ts";
import { versionOf } from "../src/core/scratch.ts";
import type { PageInfo } from "../src/core/types.ts";
import { readScratch, scratchPath, writeScratch } from "../src/truth/scratch.ts";

const offer: PageInfo["offer"] = { promise: "Ship it", price: "$29", offer: "", audiences: [], own: [] };
const pg = (id: string, bet: Partial<NonNullable<PageInfo["bet"]>> | null = null): PageInfo => ({ id, name: id === "main" ? "Main" : id, cards: 1, offer, bet: bet ? { says: "", stage: "testing", n: null, of: null, by: "", pass: "", tally: [], start: null, ...bet } : null });

const input = (o: Partial<BranchInput> = {}): BranchInput => ({
  pages: [pg("main"), pg("landlords", { pass: "3 replies", by: "2027-01-10", says: "Landlords reply" })],
  open: "main",
  boards: { main: { nodes: [{ id: "who" }] }, landlords: { nodes: [{ id: "landlord-list" }] } },
  evidence: new Map([["landlord-list", [10, 11]]]),
  finds: new Map([
    [10, { title: "Mice again", quote: "Third time this winter", url: "https://reddit.com/x", source: "Reddit", at: "2026-11-30", dropped: false }],
    [11, { title: "Where do they get in", quote: "Sealed everything, still mice", url: null, source: "Bluesky", at: "2026-11-30", dropped: false }],
  ]),
  relationships: [
    { entity: { id: 1, kind: "person", name: "Ana", email: null, org: null, url: null }, stage: "told", steps: [{ stage: "asked", on: "2026-11-30", what: "", ref: { signal: 10 } }, { stage: "told", on: "2026-12-01", what: "", ref: { asset: "ask-ana" } }] },
    { entity: { id: 2, kind: "person", name: "Bo", email: null, org: null, url: null }, stage: "asked", steps: [{ stage: "asked", on: "2026-11-30", what: "", ref: { signal: 11 } }] },
  ],
  copy: [{ id: "ask-ana", gtm: "landlords", delivered: { on: "2026-12-01" }, items: [] }],
  outcomes: [
    { id: 1, kind: "reply", asset: "ask-ana", observedAt: "2026-12-02", value: 1, currency: null },
    { id: 2, kind: "reply", asset: "ask-ana", observedAt: "2026-12-04", value: 1, currency: null },
  ],
  merged: {},
  today: "2026-12-05",
  ...o,
});

describe("the branches view's read model", () => {
  it("lists each person at their furthest stage on the branch, furthest first, with their own words", () => {
    const land = branchesOf(input())[1];
    expect(land?.persons).toEqual([
      { id: "1", name: "Ana", stage: "told", on: "2026-12-01", said: "Third time this winter", url: "https://reddit.com/x", finds: [10] },
      { id: "2", name: "Bo", stage: "asked", on: "2026-11-30", said: "Sealed everything, still mice", url: null, finds: [11] },
    ]);
    expect(branchesOf(input())[0]?.persons).toEqual([]);
  });

  it("draws the prediction's count by day, ending at today's count", () => {
    const land = branchesOf(input())[1];
    expect(land?.n).toBe(2);
    expect(land?.series).toEqual([
      { on: "2026-12-02", n: 1 },
      { on: "2026-12-04", n: 2 },
      { on: "2026-12-05", n: 2 },
    ]);
  });

  it("scores predictions only once a branch is called, and says which way you lean", () => {
    const b = (id: string, of: number, n: number, status: Branch["status"], by = "2026-12-01"): Pick<Branch, "id" | "name" | "main" | "status" | "prediction" | "n"> => ({ id, name: id, main: false, status, n, prediction: { says: "", pass: "", of, counts: "reply", by } });
    expect(calibrationOf([b("a", 6, 1, "live", "2027-01-01")], "2026-12-05")).toMatchObject({ called: [], ratio: null, says: "No prediction has reached its date yet. Each is scored on its date." });
    const c = calibrationOf([b("a", 6, 1, "killed"), b("b", 4, 2, "live"), b("c", 3, 3, "merged")], "2026-12-05");
    expect(c).toMatchObject({ predicted: 13, got: 6, ratio: 46, lean: "hot" });
    expect(c.says).toBe("3 branches called: you predicted 13, 6 came back (46%). You run hot: predict lower. Directional until 5 are called.");
  });

  it("puts main in the middle and reads what each branch needs, the call Tract would make first", () => {
    const [main, land] = branchesOf(input());
    const empty = { ...(land as Branch), id: "empty", name: "Empty", prediction: null, since: null, recommend: null };
    const kill = { ...(land as Branch), id: "k", name: "Behind", recommend: { act: "kill" as const, why: "" } };
    const lanes = laneOrder([main as Branch, land as Branch, empty, kill]);
    expect(lanes.map((b) => b.id)).toEqual(["landlords", "empty", "main", "k"]);
    expect(branchDecisions(lanes, { landlords: { n: 2, why: "no rules read" } }, "main").map((d) => d.text)).toEqual(["Tract would kill Behind", "2 drafts on landlords can't go out", "Write what you expect from Empty", "landlords: 2 of 3 after 4 days. Too early to call: judge at day 7", "Behind: 2 of 3 after 4 days. Too early to call: judge at day 7"]);
  });
});

describe("the scratch layer's file", () => {
  it("sits beside the .tract file, reads empty when missing, and refuses a write built on an older read", () => {
    const dir = mkdtempSync(join(tmpdir(), "scratch-"));
    const tract = join(dir, "rr.tract");
    expect(scratchPath(tract)).toBe(join(dir, "rr.canvas"));
    expect(readScratch(tract)).toEqual({ canvas: { nodes: [], edges: [] }, version: "" });
    const note = { id: "a1", type: "text" as const, x: 0, y: 0, width: 220, height: 120, text: "Ask Rae" };
    const first = writeScratch(tract, { nodes: [note], edges: [{ id: "e", fromNode: "a1", toNode: "gone" }] }, "");
    // An edge to a note that isn't there goes; the file is JSON Canvas with tabs.
    expect(first.canvas.edges).toEqual([]);
    expect(readFileSync(scratchPath(tract), "utf8")).toContain('\t"nodes": [');
    expect(first.version).toBe(versionOf(readFileSync(scratchPath(tract), "utf8")));
    // Someone else (Obsidian, an agent) changes it: a write from the older read is refused, nothing lost.
    writeFileSync(scratchPath(tract), JSON.stringify({ nodes: [note, { ...note, id: "b2", text: "From Obsidian" }], edges: [] }));
    expect(() => writeScratch(tract, { nodes: [], edges: [] }, first.version)).toThrow(/changed since you opened it/);
    const now = readScratch(tract);
    expect(now.canvas.nodes.map((n) => n.text)).toEqual(["Ask Rae", "From Obsidian"]);
    // Obsidian's own fields ride along untouched.
    expect(writeScratch(tract, { ...now.canvas, nodes: [...now.canvas.nodes, { id: "g", type: "group", x: 0, y: 0, width: 400, height: 300, label: "Ideas", background: "x.png" }] }, now.version).canvas.nodes[2]).toMatchObject({ background: "x.png" });
  });
});
