// A want and its forks, one shape at every depth (docs/specs/one-loop.md): a goal with the ways tried for
// it, a business with what it is now and what forked from it, or every business. Each fork carries the
// steps the world has taken it: found, made, out, heard back, paid. Worked out on read; nothing stored.
// A fork is what a person calls an approach: a way of doing something that can run beside others
// (docs/adr/0053). Its life is the table below; nothing keeps its state but what a person said.

import { shortDay } from "./dates.ts";

export const STEPS = [["found", "Found"], ["made", "Made"], ["out", "Out"], ["heard", "Heard back"], ["paid", "Paid"]] as const;
export type StepId = (typeof STEPS)[number][0];

export interface Step {
  id: StepId;
  label: string;
  reached: boolean;
  // How many, where counting means something.
  n: number | null;
  says: string;
  // What shows it, by address.
  shows: string[];
}

// What's true for one step: how many, the sentence, and what shows it.
export interface Seen {
  n: number;
  says: string;
  shows: string[];
}
export const stepsOf = (seen: Partial<Record<StepId, Seen>>): Step[] =>
  STEPS.map(([id, label]) => {
    const s = seen[id];
    const reached = (s?.n ?? 0) > 0;
    return { id, label, reached, n: s?.n ?? null, says: reached && s ? s.says : "", shows: reached && s ? [...new Set(s.shows)] : [] };
  });

export type Call = "keep" | "stop" | "wait";
export interface Verdict {
  call: Call;
  says: string;
  until: string | null;
}
// What can be judged of a version: a payment keeps it, a test far behind stops it, a test still running
// waits until its day. Past its day with neither, the person decides.
export const verdictOf = (b: { recommend: { act: "keep" | "kill" | "merge"; why: string } | null; prediction: { by: string } | null; verdict: { says: string }; main: boolean; status: string }, today: string): Verdict | null => {
  if (b.main || b.status === "merged" || b.status === "killed") return null;
  if (b.recommend?.act === "merge") return { call: "keep", says: b.recommend.why, until: null };
  if (b.recommend?.act === "kill") return { call: "stop", says: b.recommend.why, until: null };
  const by = b.prediction?.by ?? "";
  if (!by) return null;
  if (by >= today) return { call: "wait", says: `${b.verdict.says ? `${b.verdict.says} ` : ""}Wait until ${shortDay(by)}.`, until: by };
  return { call: "stop", says: `Its day was ${shortDay(by)} and it isn't there.`, until: null };
};

// ---- an approach's life

export type Standing = "going" | "paused" | "standing" | "stopped" | "taken";
export type Change = "pause" | "resume" | "stop" | "bring-back" | "keep-running" | "take-in" | "branch" | "combine" | "work" | "reuse";
const ALL: Change[] = ["pause", "resume", "stop", "bring-back", "keep-running", "take-in", "branch", "combine", "work", "reuse"];
// What can be done from each, and nothing else.
export const ALLOWED: Record<Standing, readonly Change[]> = {
  going: ["pause", "stop", "keep-running", "take-in", "branch", "combine", "work", "reuse"],
  standing: ["pause", "stop", "keep-running", "take-in", "branch", "combine", "work", "reuse"],
  paused: ["resume", "stop", "take-in", "branch", "combine", "reuse"],
  stopped: ["bring-back", "reuse"],
  taken: ["branch", "combine", "reuse"],
};
const WHY: Record<Standing, string> = {
  going: "It's going already.",
  standing: "It's kept running already.",
  paused: "It's paused. Resume it first.",
  stopped: "It's stopped. Bring it back first.",
  taken: "It's part of the business now.",
};
// Why not, or null when it can.
export const refused = (at: Standing, change: Change): string | null => (ALLOWED[at].includes(change) ? null : at === "going" && change === "resume" ? "It isn't paused." : (at === "going" || at === "standing") && change === "bring-back" ? "It isn't stopped." : WHY[at]);
export const CHANGES: readonly Change[] = ALL;

export interface Life {
  is: Standing;
  // Why it was stopped, and who by.
  why: string;
  by: string;
  // Who it's kept running for.
  for: string;
  // What a pause goes back to.
  was: "going" | "standing";
}
export const BORN: Life = { is: "going", why: "", by: "", for: "", was: "going" };
// One thing a person said that was carried out, in the order it was.
export interface Turned {
  act: "pause-fork" | "resume-fork" | "stop-fork" | "bring-back" | "keep-running" | "take-in";
  by: string;
  why?: string;
  for?: string;
  // Only some parts were taken, so it goes on.
  part?: boolean;
}
export const lifeOf = (turns: Turned[]): Life =>
  turns.reduce<Life>((l, t) => {
    if (t.act === "pause-fork") return { ...l, is: "paused", was: l.is === "standing" ? "standing" : "going" };
    if (t.act === "resume-fork") return l.is === "paused" ? { ...l, is: l.was } : l;
    if (t.act === "stop-fork") return { ...l, is: "stopped", why: t.why ?? "", by: t.by };
    if (t.act === "bring-back") return l.is === "stopped" ? { ...l, is: "going", why: "", by: "" } : l;
    if (t.act === "keep-running") return { ...l, is: "standing", for: t.for ?? "" };
    return t.part ? l : { ...l, is: "taken", why: t.why ?? "", by: t.by };
  }, BORN);

// The parts of an offer an approach can hand the business, one at a time or all.
export const PARTS = ["buyer", "promise", "price", "offer"] as const;
export type Part = (typeof PARTS)[number];
export const PART_WORDS: Record<Part, string> = { buyer: "who it's for", promise: "the promise", price: "the price", offer: "the offer line" };
export interface Taking {
  part: Part;
  // What the business says now, and what this approach says.
  now: string;
  theirs: string;
  // The business changed it too since this was branched off.
  conflict: boolean;
}
export const takingsOf = (now: Partial<Record<Part, string>>, theirs: Partial<Record<Part, string>>, base: Partial<Record<Part, string>> | null): Taking[] =>
  PARTS.flatMap((part) => {
    const t = theirs[part]?.trim() ?? "";
    const n = now[part]?.trim() ?? "";
    if (!t || t === n) return [];
    const b = base?.[part];
    return [{ part, now: n, theirs: t, conflict: b !== undefined && b.trim() !== n }];
  });
export const takingWords = (t: Taking): string => `${PART_WORDS[t.part]}: ${t.now ? `“${t.now}” becomes “${t.theirs}”` : `none is set for the business as a whole yet, and this makes it “${t.theirs}”`}${t.conflict ? " (the business changed this since it branched off)" : ""}`;

// What the world has shown about it, and what it hasn't.
export const proofOf = (steps: Step[]): { is: string[]; not: string[] } => {
  const at = new Map(steps.map((s) => [s.id, s]));
  return {
    is: steps.filter((s) => s.reached).map((s) => s.says),
    not: ([["out", "Nothing of it has gone out"], ["heard", "Nobody has answered it"], ["paid", "Nobody has paid for it"]] as const).filter(([id]) => !at.get(id)?.reached).map(([, says]) => says),
  };
};
export const proofWords = (p: { is: string[]; not: string[] }): string => `Proven: ${p.is.length ? p.is.join(", ") : "nothing yet"}.${p.not.length ? ` Not proven: ${p.not.join(". ")}.` : ""}`;

export type NodeKind = "business" | "want" | "fork";
export interface Node {
  // Its address.
  at: string;
  kind: NodeKind;
  name: string;
  says: string;
  // What it was forked from: another fork, the want, the business, or "" at the top.
  from: string;
  // The version it's being tried as, when it is.
  version: string | null;
  steps: Step[];
  // Who's on it now. `waiting`: asked for, and no agent has it yet.
  on: { by: string; at: string; says: string; waiting: boolean } | null;
  // What agents' work on it cost so far, in dollars.
  cost: number;
  made: { at: string; kind: string; name: string }[];
  ended: { how: "stopped" | "kept"; why: string; by: string } | null;
  // Where an approach is in its life, who it's kept running for, and what taking it in would change.
  is?: Standing;
  for?: string;
  proof?: { is: string[]; not: string[] };
  takes?: Taking[];
  // The other one it was combined from.
  also?: string | null;
  // Brought from another business: what was said then. And what became of it where it was used again.
  came?: { from: string; says: string } | null;
  uses?: Use[];
  verdict: Verdict | null;
  // Acts that fit what it's at now.
  can: string[];
}

export interface Use {
  business: string;
  at: string;
  is: Standing;
  // The furthest step it got to there, or "".
  reached: string;
}
export interface WantRead {
  level: "want" | "business" | "everything";
  // The address it's read at, or "" for everything.
  at: string;
  says: string;
  // Parents come before their forks.
  nodes: Node[];
}

// A want or a business reaches a step when any fork of it has.
export const together = (nodes: Node[]): Step[] =>
  STEPS.map(([id, label], i) => {
    const hit = nodes.flatMap((n) => (n.steps[i]?.reached ? [n.steps[i]] : []));
    const n = hit.reduce((t, s) => t + (s.n ?? 0), 0);
    return { id, label, reached: hit.length > 0, n: hit.length ? n : null, says: hit.length ? `${hit.length} ${hit.length === 1 ? "fork has" : "forks have"} got here` : "", shows: [...new Set(hit.flatMap((s) => s.shows))] };
  });

// Parents first, each followed by its forks, so a client can draw it in one pass.
export const inTree = (nodes: Node[]): Node[] => {
  const by = new Map<string, Node[]>();
  const known = new Set(nodes.map((n) => n.at));
  for (const n of nodes) by.set(known.has(n.from) ? n.from : "", [...(by.get(known.has(n.from) ? n.from : "") ?? []), n]);
  const out: Node[] = [];
  const seen = new Set<string>();
  const walk = (at: string) => {
    for (const n of by.get(at) ?? []) {
      if (seen.has(n.at)) continue;
      seen.add(n.at);
      out.push(n);
      walk(n.at);
    }
  };
  walk("");
  return out;
};
