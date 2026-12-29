// What `cofork check` reports: anything in the .tract file that is no longer true,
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

// What to say while a product has no facts: nothing is checked yet, and here's how to start.
export const ADD_FACT = `cofork facts add "<what's true>" <file>#<words in that file that prove it>`;
export const NO_FACTS = `No facts yet: add one with ${ADD_FACT}`;

// `moved`: where a gone proof's file was renamed to, with its words still there (movedTo).
// Every fail names the command that settles it from the terminal.
export const checkOffer = (o: Offer, today = localDay(), moved: (c: Claim) => string | null = () => null): Finding[] => {
  const out: Finding[] = [];
  for (const c of o.claims) {
    const fact = quoted(c.text);
    if (c.status === "stale") out.push({ level: "fail", what: `${fact}: ${factState(c)} (${c.anchor?.raw ?? "no proof"}). Was: ${c.confirmedExcerpt ?? "?"}. Now: ${c.currentExcerpt ?? "?"}. Still true: cofork facts confirm ${c.id}. Not any more: cofork facts drop ${c.id}.` });
    else if (c.status === "removed") {
      const to = moved(c);
      const from = c.anchor && c.anchor.kind !== "url" ? c.anchor.path : null;
      out.push({
        level: "fail",
        what: to && from ? `${fact}: ${from} was renamed to ${to}, and the proof is still there. Point the fact at it: cofork facts move ${c.id} ${to}` : `${fact}: ${factState(c)}. ${c.anchor?.raw ?? "Its proof"} isn't in the code any more. Point it at where it's true now: cofork facts move ${c.id} <file>#<words>. Not true any more: cofork facts drop ${c.id}.`,
      });
    } else if (c.status === "unverified") out.push({ level: "warn", what: c.anchor ? `${fact}: ${factState(c)}.` : `${fact}: nothing in the code proves it.` });
  }
  if (!o.primaryPromise.trim()) out.push({ level: "warn", what: "No promise written yet: the one thing every buyer should remember." });
  const b = o.bet;
  if (b?.test?.by && b.stage === "testing" && b.test.by < today) out.push({ level: "warn", what: `The test ended on ${b.test.by} (pass: ${b.test.pass}). Decide: keep, kill or scale.` });
  if (b && b.stage !== "killed" && !b.says) out.push({ level: "warn", what: "No bet written: what has to be true for this product to work?" });
  return out;
};
