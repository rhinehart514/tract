// What each kind of thing rests on (docs/adr/0056), in one place, so a guess, a model's answer or a plan
// is never read as something that happened. A kind that isn't any of them is here too, as null: whoever
// adds one has to say which. A pack's records say their own (./records.ts).

import type { Standing } from "../protocol/types.ts";
import type { Draft } from "./kinds.ts";

type Rule = Standing | null | ((d: Draft) => Standing | null);
const byState = (of: Record<string, Standing | null>, other: Standing | null): Rule => (d) => (d.state && Object.hasOwn(of, d.state.id) ? (of[d.state.id] ?? null) : other);

export const STANDS: Record<string, Rule> = {
  // Read somewhere, or done.
  signal: "observed", evidence: "observed", break: "observed", page: "observed", item: "observed", source: "observed", receipt: "observed", live: "observed", check: "observed",
  // A part rests on its numbers; one with none rests on nothing.
  part: byState({ dark: null, guess: "believed" }, "observed"),
  // Money in counts only once a receipt or a person confirms it; a limit isn't money at all.
  money: byState({ in: "verified", limit: null }, "observed"),
  // What came of it is worked out from the numbers, once they can say.
  change: byState({ worked: "verified", seen: "verified", hurt: "verified", none: "verified" }, "observed"),
  fact: byState({ verified: "verified" }, "believed"),
  copy: byState({ out: "observed" }, "proposed"),
  // Somebody's view.
  hypothesis: "believed", lesson: "believed", research: "believed", idea: "believed",
  // Each sign names the file it was read in; what they add up to is a guess (docs/adr/0062).
  found: "believed",
  // Who's on it is that agent's word. The part itself is read from the code (docs/adr/0066).
  "product-part": byState({ on: "believed" }, "observed"),
  // The whole is read from code, git and GitHub. Where a coding agent is, is its word or the person's.
  picture: "observed", coder: "believed",
  // Each line of the whole says what it rests on, and a captain's log is what it did.
  whole: null, captain: null,
  // Not real until someone says yes or does it.
  waiting: "proposed", next: "proposed", want: byState({ done: null, failed: null, no: null }, "proposed"),
  surface: (d) => (d.data?.shows === "model" ? "simulated" : null),
  // Each number in it says its own: counted, somebody's word, or what would be (docs/adr/0060).
  business: null, view: (d) => ((d.data?.view as { projected?: unknown } | undefined)?.projected ? "simulated" : null),
  // Set by a person, or a part of Tract itself.
  product: null, goal: null, share: null, approach: null, forks: null, version: null, offer: null, play: null, lineup: null, question: null, bet: null, around: null, worked: null,
  work: null, flow: null, step: null, wake: null, person: null, card: null, workspace: null, capability: null, authority: null, access: null, stands: null, said: null, kind: null,
};
export const standingOf = (d: Draft): Standing | null => {
  if (d.standing) return d.standing;
  const r = Object.hasOwn(STANDS, d.kind) ? STANDS[d.kind] : null;
  return typeof r === "function" ? r(d) : (r ?? null);
};
