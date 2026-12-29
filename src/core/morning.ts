// The morning digest's first line (docs/done.md step 13): what came back overnight on each branch,
// against its prediction, and a branch Cofork would merge or kill. What waits on the person follows it.
// "Overnight" is since the last digest: the digest keeps each branch's counts from its last run (a
// small file on this machine, src/digest.ts) and says what grew since. Counts only, never a name.
// Pure (docs/adr/0017).

import type { Branch } from "./branches.ts";
import { kindWords, OUTCOME_KINDS, type OutcomeKind } from "./outcomes.ts";

// One branch as the digest reads it, with the product it's in.
export interface BranchTally {
  product: string;
  // The product's name, said when the digest covers more than one product.
  productName: string;
  branch: Pick<Branch, "id" | "name" | "main" | "status" | "results" | "n" | "prediction" | "recommend">;
}

// Each branch's counts as of the last digest, by "product/branch".
export type Seen = Record<string, Partial<Record<OutcomeKind, number>>>;

const keyOf = (t: BranchTally): string => `${t.product}/${t.branch.id}`;

// What the digest keeps for next time: each branch's counts now.
export const seenOf = (tallies: BranchTally[]): Seen => Object.fromEntries(tallies.map((t) => [keyOf(t), { ...t.branch.results }]));

// Visits are noise overnight unless a prediction counts them.
const SAID: OutcomeKind[] = OUTCOME_KINDS.filter((k) => k !== "visit" && k !== "other");

export interface MorningCheck {
  // The line: "Overnight: Landlords got 1 payment (1 of 3). Cofork would merge Landlords."
  line: string;
  // The product the first branch named is in, so the notification opens its board.
  product: string | null;
}

// The first line, or null when no branch is out yet and none waits on a call. `seen` null: the first
// digest, which counts everything so far as new.
export const morningCheck = (tallies: BranchTally[], seen: Seen | null): MorningCheck | null => {
  const many = new Set(tallies.map((t) => t.product)).size > 1;
  // Only what's out can hear back: a branch with nothing sent yet has nothing to report.
  const live = tallies.filter((t) => t.branch.status === "live");
  if (!live.length) return null;
  const named = (t: BranchTally) => {
    const n = t.branch.main ? "main" : t.branch.name;
    return many ? `${t.productName} ${n}` : n;
  };
  const back: { t: BranchTally; said: string }[] = [];
  for (const t of live) {
    const was = seen?.[keyOf(t)] ?? {};
    const counts = t.branch.prediction?.counts ?? null;
    const parts = OUTCOME_KINDS.filter((k) => SAID.includes(k) || k === counts).flatMap((k) => {
      const grew = (t.branch.results[k] ?? 0) - (was[k] ?? 0);
      return grew > 0 ? [kindWords(k, grew)] : [];
    });
    if (!parts.length) continue;
    const of = t.branch.prediction?.of;
    const against = t.branch.prediction ? (of != null ? ` (${t.branch.n} of ${of} predicted)` : "") : " (no prediction yet)";
    back.push({ t, said: `${named(t)} got ${parts.join(", ")}${against}` });
  }
  // A call only the person makes: merge one someone paid on, kill one far behind its prediction.
  const calls = live.filter((t) => t.branch.recommend && t.branch.recommend.act !== "keep");
  const callWords = calls.map((t) => `Cofork would ${t.branch.recommend?.act} ${named(t)}`);
  const first = back[0]?.t ?? calls[0] ?? null;
  const said = back.length ? `Overnight: ${back.map((b) => b.said).join("; ")}.` : "Nothing came back overnight.";
  return { line: [said, ...callWords.map((c) => `${c}.`)].join(" "), product: first?.product ?? null };
};
