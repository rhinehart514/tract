// What's known about each piece of the picture (./picture.ts), and the one state it's drawn in. A state is
// only ever what a source said: git for what's changed and merged, GitHub for checks and what was put live,
// whoever files the numbers for visits and errors. With no source it's "can't tell", and a piece is never
// called fine because nobody looked. Pure.

import { isOurs, type Piece } from "./picture.ts";

export interface Counted {
  value: number;
  // "visits", "errors", as the source calls them.
  what: string;
  from: string;
  // The last day it was read through, and how many days it adds up.
  through: string;
  days: number;
}
export interface Facts {
  // Changed and not merged: its own files, by the copy they're changed on.
  here?: { files: string[]; on: { branch: string; main: boolean; files: number; at: number }[]; at: number };
  merged?: { at: string; says: string; sha: string };
  // Whether what was last merged is on what was last put live. Null when that can't be told.
  live: boolean | null;
  visits?: Counted;
  errors?: Counted;
  // Anything else counted for it, as it's called: clicks from Google search.
  counts?: Counted[];
}
export type StateId = "failing" | "changing" | "out" | "live" | "unknown";
// Failing first: what somebody using it can run into outranks what's being done about it.
export const stateOf = (f: Facts | undefined): StateId =>
  !f ? "unknown" : (f.errors?.value ?? 0) > 0 ? "failing" : f.here ? "changing" : f.live === false ? "out" : f.live ? "live" : "unknown";
export const STATE_WORDS: Record<StateId, { one: string; many: string }> = {
  failing: { one: "Errors seen", many: "with errors" },
  changing: { one: "Changed, not merged", many: "changed, not merged" },
  out: { one: "Merged, not live yet", many: "merged, not live yet" },
  live: { one: "Live", many: "live" },
  unknown: { one: "Can’t tell if it’s live", many: "can’t tell" },
};
export const STATES: StateId[] = ["failing", "changing", "out", "live", "unknown"];

export interface Whole {
  checks: { is: "passed" | "failed" | "running" | "none" | "unknown"; failed: string[]; url: string; at: string };
  live: { at: string; url: string } | null;
  github: "ok" | "no-remote" | "cant-ask" | "asking";
  // Files changed in code several parts share, which belongs to none of them.
  shared: string[];
  // Which of these somebody reads for this product.
  visits: boolean;
  errors: boolean;
  // Work its AI did, when something counted it: "jobs finished", "jobs failed". Empty: no jobs seen.
  jobs: Counted[];
  paid: { count: number; totals: [string, number][]; last: string } | null;
  // Payments somebody read in a tool and nobody has confirmed: never added to what was paid.
  told?: { count: number; totals: [string, number][]; from: string } | null;
  // Changes are still being read: the first look at a big project.
  reading: boolean;
}
const list = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : xs.length > 3 ? `${xs.slice(0, 2).join(", ")} and ${xs.length - 2} more` : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) ?? ""}`);

// The state of everything in a sentence or two. It says what was seen, and never why.
export const sentenceOf = (name: string, pieces: readonly Piece[], facts: Readonly<Record<string, Facts>>, w: Whole): string => {
  const by = (s: StateId) => pieces.filter((p) => isOurs(p) && stateOf(facts[p.key]) === s).map((p) => p.name);
  const [failing, changing, out] = [by("failing"), by("changing"), by("out")];
  const first = w.live ? `${name} is live.` : w.github === "asking" ? `Asking GitHub if ${name} is live.` : `Can’t tell if ${name} is live.`;
  const then =
    failing.length ? `${list(failing)} ${failing.length === 1 ? "has" : "have"} errors.`
    : w.checks.is === "failed" ? "Checks failed on the last merge."
    : changing.length ? `${list(changing)} ${changing.length === 1 ? "is" : "are"} changed, not merged.`
    : out.length ? `${list(out)} ${out.length === 1 ? "is" : "are"} merged, not live yet.`
    : w.reading ? "Still reading what’s changed."
    : w.shared.length ? "Only shared code is changed." : "Nothing’s waiting to be merged.";
  return `${first} ${then}`;
};
