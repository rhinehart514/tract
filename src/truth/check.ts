// What `tract check` reports: anything in the .tract file that is no longer true,
// or a decision that is due. Fails are for CI and the commit hook; warnings inform.
// Facts are named by their words and described the way the app says it.

import { localDay } from "../core/dates.ts";
import { quoted, writtenOnly } from "../core/claimtext.ts";
import type { Claim, Offer } from "../core/types.ts";

export interface Finding {
  level: "fail" | "warn";
  what: string;
}

// A fact's state in the app's words.
export const factState = (c: Pick<Claim, "status" | "anchor">): string =>
  c.status === "verified" ? (writtenOnly(c) ? "you said it's true" : "proven by code") : c.status === "stale" ? "changed since you checked" : c.status === "removed" ? "proof gone" : "waiting on you";

// What to do about a fact that stopped a commit.
export const FIX_IN_APP = "Open Tract: the fact waits there — ask Claude to fix it, or drop it.";

export const checkOffer = (o: Offer, today = localDay()): Finding[] => {
  const out: Finding[] = [];
  for (const c of o.claims) {
    const fact = quoted(c.text);
    if (c.status === "stale") out.push({ level: "fail", what: `${fact}: ${factState(c)} (${c.anchor?.raw ?? "no proof"}). Was: ${c.confirmedExcerpt ?? "?"}. Now: ${c.currentExcerpt ?? "?"}.` });
    else if (c.status === "removed") out.push({ level: "fail", what: `${fact}: ${factState(c)}. ${c.anchor?.raw ?? "Its proof"} isn't in the code any more.` });
    else if (c.status === "unverified") out.push({ level: "warn", what: c.anchor ? `${fact}: ${factState(c)}.` : `${fact}: nothing in the code proves it.` });
  }
  if (o.primaryPromise.startsWith("Replace with")) out.push({ level: "warn", what: "The promise is still the placeholder." });
  const b = o.bet;
  if (b?.test?.by && b.stage === "testing" && b.test.by < today) out.push({ level: "warn", what: `The test ended on ${b.test.by} (pass: ${b.test.pass}). Decide: keep, kill or scale.` });
  if (b && b.stage !== "killed" && !b.says) out.push({ level: "warn", what: "No bet written: what has to be true for this product to work?" });
  return out;
};
