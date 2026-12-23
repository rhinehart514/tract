// The market read model behind get_branches: what waits on the person, how predictions have done, and
// what each branch adds to core/branches.ts (blocked drafts, its people).

import { branchDecisions, calibrationOf, laneOrder, mainOf, type Branch, type BranchDecision, type BranchPerson, type Calibration } from "./branches.ts";
import type { GtmCheck } from "./types.ts";

export interface Blocked {
  n: number;
  why: string;
}

// Drafts that can't go out, by the branch their copy belongs to (main when it names none).
export const blockedOf = (checks: Pick<GtmCheck, "level" | "asset" | "detail">[], assets: { id: string; gtm: string | null }[], pages: { id: string }[]): Record<string, Blocked> => {
  const out: Record<string, Blocked> = {};
  const main = mainOf(pages);
  for (const c of checks) {
    if (c.level !== "fail" || !c.asset) continue;
    const a = assets.find((x) => x.id === c.asset);
    if (!a) continue;
    const page = a.gtm && pages.some((p) => p.id === a.gtm) ? a.gtm : main;
    const why = (c.detail.split(": ").slice(-1)[0] ?? c.detail).split(";")[0]?.trim() ?? "";
    const was = out[page];
    out[page] = { n: (was?.n ?? 0) + 1, why: was?.why || why };
  }
  return out;
};

// People listed per branch; the rest are counted.
export const LANE_PEOPLE = 8;

export interface MarketLane {
  id: string;
  blocked: Blocked | null;
  // Null when this connection may not read the product's people (src/mcp/scope.ts).
  persons: BranchPerson[] | null;
  morePeople: number;
}

export interface MarketReport {
  // One line: what waits on the person first, else where things stand.
  says: string;
  decisions: BranchDecision[];
  calibration: Calibration;
  lanes: MarketLane[];
}

export const marketReport = (branches: Branch[], blocked: Record<string, Blocked>, today: string, o: { people: boolean }): MarketReport => {
  const lanes = laneOrder(branches);
  const mainId = branches.find((b) => b.main)?.id ?? null;
  const decisions = branchDecisions(lanes, blocked, mainId);
  const calibration = calibrationOf(branches, today);
  const open = branches.filter((b) => !b.main && b.status !== "killed" && b.status !== "merged").length;
  // Only acts and warnings wait on the person; a branch too early to call just waits.
  const yours = decisions.filter((d) => d.tone !== "wait").length;
  const says = yours
    ? `${yours} thing${yours === 1 ? "" : "s"} wait${yours === 1 ? "s" : ""} on you.`
    : `Nothing waits on you. ${open} open branch${open === 1 ? "" : "es"} beside main.`;
  return {
    says,
    decisions,
    calibration,
    lanes: lanes.map((b) => ({
      id: b.id,
      blocked: blocked[b.id] ?? (b.main && mainId ? (blocked[mainId] ?? null) : null),
      persons: o.people ? b.persons.slice(0, LANE_PEOPLE) : null,
      morePeople: o.people ? Math.max(0, b.persons.length - LANE_PEOPLE) : 0,
    })),
  };
};
