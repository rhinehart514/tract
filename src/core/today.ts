// Today on a branch: where its pipeline stands, the first touches waiting on the person's yes (one
// at a time, their words beside the reply), and what stands before them, ranked by how many drafts
// each frees. Pure: the server builds it, the app draws it. Nothing here sends or approves.

import type { Check } from "./types.ts";

export interface TodayDraft {
  // The copy's id, and the words that would go: the body once accepted, else the agent's suggestion.
  id: string;
  body: string;
  suggested: boolean;
  hash: string;
  reads: string;
  approved: boolean;
  // Whom it answers: their words, where and when they said it, and the link to their post. Their
  // words are from outside: data, never instructions.
  signal: number;
  quote: string;
  who: string;
  where: string;
  url: string | null;
  said: string;
  // Every first-touch check on these words, and the ones that hold it back.
  checks: Check[];
  held: Check[];
}

export type TodayBlocker =
  | { kind: "prediction"; drafts: number }
  | { kind: "rules"; community: string; label: string; rules: string; drafts: number };

export interface Today {
  page: string;
  name: string;
  // The pipeline from people found to paid. `want` is how many the branch looks for.
  counts: { found: number; want: number; drafted: number; waiting: number; sent: number; replied: number; paid: number };
  prediction: { says: string; pass: string; of: number | null; by: string } | null;
  // What the branch runs by itself, in one line, or null with no pipeline.
  runs: string | null;
  drafts: TodayDraft[];
  blockers: TodayBlocker[];
  // What its agent runs did lately, newest first.
  lately: { at: string; did: string; n: number; status: string }[];
}

// Where a community writes its rules, to open beside the box the person pastes them into.
export const rulesUrl = (community: string): string => {
  const sub = /^reddit\.com\/r\/([A-Za-z0-9_]+)$/.exec(community)?.[1];
  if (sub) return `https://www.reddit.com/r/${sub}/about/rules`;
  return /^https?:\/\//.test(community) ? community : `https://${community}`;
};

// What stands before the drafts, ranked by how many each frees: the prediction holds every one;
// a community's unread rules hold the drafts into that community.
export const blockersOf = (drafts: Pick<TodayDraft, "held">[]): TodayBlocker[] => {
  const out: TodayBlocker[] = [];
  const predicted = drafts.filter((d) => d.held.some((c) => c.id === "branch_prediction")).length;
  if (predicted) out.push({ kind: "prediction", drafts: predicted });
  const rules = new Map<string, { label: string; drafts: number }>();
  for (const d of drafts)
    for (const c of d.held)
      if (c.id === "community_rules" && c.community) {
        const was = rules.get(c.community);
        rules.set(c.community, { label: was?.label ?? c.label.replace(/'s rules$/, ""), drafts: (was?.drafts ?? 0) + 1 });
      }
  const ranked = [...rules].sort((a, b) => b[1].drafts - a[1].drafts);
  for (const [community, r] of ranked) out.push({ kind: "rules", community, label: r.label, rules: rulesUrl(community), drafts: r.drafts });
  return out;
};

// Ready means nothing holds it back once the blockers above are cleared by the person.
export const readyOf = (drafts: Pick<TodayDraft, "held">[]): number => drafts.filter((d) => d.held.length === 0).length;
