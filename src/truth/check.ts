// What `tract check` reports: anything in the .tract file that is no longer true,
// or a decision that is due. Fails are for CI and the commit hook; warnings inform.
// Facts are named by their words and described the way the app says it.

import { testEnded } from "../core/bet.ts";
import { quoted, writtenOnly } from "../core/claimtext.ts";
import type { Claim, Offer } from "../core/types.ts";

export interface Finding {
  level: "fail" | "warn";
  what: string;
}

// A fact's state in the app's words.
export const factState = (c: Pick<Claim, "status" | "anchor">): string => {
  switch (c.status) {
    case "verified":
      return writtenOnly(c) ? "you said it's true" : "proven by code";
    case "stale":
      return "changed since you checked";
    case "removed":
      return "proof gone";
    case "unverified":
      return "waiting on you";
  }
};

// What to do about a fact that stopped a commit.
export const FIX_IN_APP = "Open Tract: the fact waits there — ask Claude to fix it, or drop it.";

const factFinding = (c: Claim): Finding | null => {
  const fact = quoted(c.text);
  switch (c.status) {
    case "verified":
      return null;
    case "stale":
      return { level: "fail", what: `${fact}: ${factState(c)} (${c.anchor?.raw ?? "no proof"}). Was: ${c.confirmedExcerpt ?? "?"}. Now: ${c.currentExcerpt ?? "?"}.` };
    case "removed":
      return { level: "fail", what: `${fact}: ${factState(c)}. ${c.anchor?.raw ?? "Its proof"} isn't in the code any more.` };
    case "unverified":
      return { level: "warn", what: c.anchor ? `${fact}: ${factState(c)}.` : `${fact}: nothing in the code proves it.` };
  }
};

export const checkOffer = (o: Offer, today = new Date().toISOString().slice(0, 10)): Finding[] => {
  const b = o.bet;
  return [
    ...o.claims.flatMap((c) => factFinding(c) ?? []),
    ...(o.primaryPromise.startsWith("Replace with") ? [{ level: "warn" as const, what: "The promise is still the placeholder." }] : []),
    ...(b && testEnded(b, today) ? [{ level: "warn" as const, what: `The test ended on ${b.test?.by ?? ""} (pass: ${b.test?.pass ?? ""}). Decide: keep, kill or scale.` }] : []),
    ...(b && b.stage !== "killed" && !b.says ? [{ level: "warn" as const, what: "No bet written: what has to be true for this product to work?" }] : []),
  ];
};
