// Every check copy must pass, in one place: the channel's hard limits, the
// claims it uses, the strategy rules that apply, then soft craft advice.
// Pure, so the canvas shows the same verdict while you type that the server
// enforces at staging.

import { CHANNEL_DEFS, type CopyText } from "./channels.ts";
import { claimsUsed, mayContradict, renderCitations, sharesWords, writtenOnly, unbackedFigures, unfilled, unknownNames } from "./claimtext.ts";
import { channelNames } from "./distribution.ts";
import { GUARDRAILS } from "./firsttouch.ts";
import { ruleChecks } from "./rulecheck.ts";
import type { NamedValue } from "./offers.ts";
import type { Check, Claim, ChannelId, ClaimUse, Offer, StrategyRule } from "./types.ts";

export interface CheckContext {
  channel: ChannelId;
  // The group the copy is for, by subject id; a GTM with groups of its own may name several.
  audience: string | string[];
  claims: Claim[];
  // Named values copy may refer to besides the facts: {price}, {promise}, {offer}, {price.<gtm>}, and a
  // template item's {item.name}. Rendered into the words before they're checked.
  values?: NamedValue[];
  rules: StrategyRule[];
  // What the signals said: figures quoted from a buyer are facts about them, not claims.
  evidence: string[];
  firstTouch: boolean;
  // Everything the product already says about itself: its name, promise, offer. Names
  // outside this, the claims and the evidence get flagged for a person to check.
  known?: string[];
  // What buyers said, word for word (quotes pinned to cards). Copy that uses none of it is guessing.
  buyerWords?: string[];
  // The places the copy is meant for (X, Bluesky), from what it's called: their limits block approval.
  meant?: string[];
}

// What the product already says about itself, so its names and numbers count as known.
export const knownOf = (o: Pick<Offer, "name" | "primaryPromise" | "offer" | "pillars" | "audiences" | "bet"> & { price?: string }): string[] => [o.name, o.primaryPromise, o.offer, o.price ?? "", ...o.pillars, ...o.audiences.map((a) => a.who), o.bet?.says ?? "", o.bet?.test?.pass ?? ""];

// Checks no reason gets past: a fact the code doesn't back, and a first touch's guardrails (a paused
// community, the day's cap, unread rules, your own repo). Every other hard check can be approved past with one.
export const fixFirst = (id: string): boolean => id.startsWith("claims_") || GUARDRAILS.has(id);

export interface Verdict {
  checks: Check[];
  claims: ClaimUse[];
  // Hard checks that fail: staging is blocked until fixed or overridden.
  blocking: Check[];
}

export const checkCopy = (t: CopyText, ctx: CheckContext): Verdict => {
  const ch = CHANNEL_DEFS[ctx.channel];
  // Lengths and craft are judged on the words people will read.
  // Facts first, so a fact keeps its id when a value shares it.
  const named = [...ctx.claims, ...(ctx.values ?? [])];
  const shown: CopyText = { ...t, subject: renderCitations(t.subject, named), title: renderCitations(t.title, named), body: renderCitations(t.body, named) };
  const text = [t.title, t.subject, t.body].filter(Boolean).join("\n");
  const rendered = [shown.title, shown.subject, shown.body].filter(Boolean).join("\n");
  const uses = claimsUsed(text, ctx.claims);
  const said = (id: string) => `“${ctx.claims.find((c) => c.id === id)?.text ?? id}”`;
  const unverified = uses.filter((u) => u.status !== "verified");
  const reworded = uses.filter((u) => u.how === "paraphrased" && u.status === "verified");
  // The product's own promise and offer (knownOf's second and third), said again, are what you sell:
  // never a contradiction of a fact.
  const against = mayContradict(rendered, ctx.claims, ctx.known?.slice(0, 1) ?? [], ctx.known?.slice(1, 3) ?? []);
  // A fact only your README or docs state is a promise, not something the code shows.
  const onPaper = uses.filter((u) => {
    const c = ctx.claims.find((x) => x.id === u.claimId);
    return c ? writtenOnly(c) : false;
  });
  // Your own offer and bet (the price you charge) back a number as well as a fact does.
  const unbacked = unbackedFigures(rendered, [...ctx.claims.map((c) => c.text), ...ctx.evidence, ...(ctx.known ?? [])]);
  // Any {name} still in the words once every value is filled in: a fact id that doesn't exist, a value with
  // nothing in it, an {item.*} no item fills. Never overridable: it would go out with braces in it.
  const left = unfilled(rendered);
  // Where it's posted (HN, Bluesky, a Facebook group) is a place, not a name you're vouching for.
  const names = unknownNames(rendered, [...ctx.claims.map((c) => c.text), ...ctx.evidence, ...(ctx.known ?? []), t.to ?? "", ...channelNames()]);

  const theirs = (ctx.buyerWords ?? []).filter((q) => q.trim());
  const usesTheirs = theirs.length === 0 || sharesWords(rendered, theirs);
  const claimChecks: Check[] = ch.id === "note" ? [] : [
    ...(theirs.length
      ? [
          {
            id: "buyer_words",
            label: "In your buyers' words",
            value: usesTheirs ? "yes" : "none of them",
            ok: usesTheirs,
            hint: `Your buyers said things like “${theirs[0]?.slice(0, 120)}”.`,
            hard: false,
          },
        ]
      : []),
    {
      id: "claims_verified",
      label: "Facts confirmed",
      value: unverified.length ? `${unverified.length} not confirmed` : uses.length ? `${uses.length} confirmed` : "none used",
      ok: unverified.length === 0,
      hint: unverified.length ? `Confirm or cut: ${unverified.map((u) => said(u.claimId)).join(", ")}.` : "",
      hard: true,
    },
    {
      id: "claims_reworded",
      label: "Facts in other words",
      value: reworded.length ? String(reworded.length) : "none",
      ok: reworded.length === 0,
      hint: `Make sure it still says only what's true. The fact says ${reworded.map((u) => said(u.claimId)).join(" and ")}.`,
      hard: false,
    },
    {
      id: "facts_on_paper",
      label: "Facts only your docs state",
      value: onPaper.length ? String(onPaper.length) : "none",
      ok: onPaper.length === 0,
      hint: `No code shows ${onPaper.map((u) => said(u.claimId)).join(" or ")}. Saying it before people can use it costs you their trust.`,
      hard: false,
    },
    {
      id: "claims_contradict",
      label: "Might contradict a fact",
      value: against.length ? String(against.length) : "none",
      ok: against.length === 0,
      hint: against.map((x) => `“${x.sentence}” but your fact says “${x.claim.text}”`).join(" Also ") + ". Words can't tell for sure: read it, or check it with Claude.",
      hard: false,
    },
    {
      id: "names_known",
      label: "Names you can stand behind",
      value: names.join(", ") || "all",
      ok: names.length === 0,
      hint: "These names appear in no fact of yours. Make sure each is true, or add it as a fact first.",
      hard: false,
    },
    {
      id: "claims_backed",
      label: "Numbers backed",
      value: unbacked.join(", ") || "all",
      ok: unbacked.length === 0,
      hint: "Every number needs a fact or your offer behind it. Add it as a fact first, or cut it.",
      hard: true,
    },
    {
      id: "claims_filled",
      label: "Every name filled in",
      value: left.join(", ") || "yes",
      ok: left.length === 0,
      hint: "These names don't match a fact, an offer line or what fills in each item, so the words would go out with braces in them. Fix the name or write the words out.",
      hard: true,
    },
  ];
  const checks = [...ch.limits(shown, ctx.meant), ...claimChecks, ...ruleChecks(ctx.rules, ctx.channel, ctx.audience, rendered), ...ch.craft(shown, ctx.firstTouch)];
  return { checks, claims: uses, blocking: checks.filter((c) => c.hard && !c.ok) };
};

// Facts a piece of copy uses that wait only on a person's yes (docs/done.md step 2): not confirmed yet,
// or confirmed before the proof moved, with proof still there to read. Code-backed facts lock
// themselves; one only the docs back can be confirmed right from the copy that uses it. A fact whose
// proof is gone, or that has none, needs new proof first, so it isn't one of these.
export const factsToConfirm = (uses: ClaimUse[], claims: Claim[]): Claim[] => {
  const ids = new Set(uses.filter((u) => u.status !== "verified").map((u) => u.claimId));
  return claims.filter((c) => ids.has(c.id) && c.anchor && (c.status === "unverified" || c.status === "stale") && !c.unchecked);
};

// Whether a person confirming those facts is all that stands between this copy and a green check:
// the only hard check it fails is "Facts confirmed", and every fact behind it can be confirmed.
export const onlyUnconfirmed = (v: Pick<Verdict, "blocking" | "claims">, claims: Claim[]): Claim[] | null => {
  if (!v.blocking.length || v.blocking.some((c) => c.id !== "claims_verified")) return null;
  const facts = factsToConfirm(v.claims, claims);
  const waiting = new Set(v.claims.filter((u) => u.status !== "verified").map((u) => u.claimId));
  return facts.length === waiting.size ? facts : null;
};

// The command a person runs to confirm them from a terminal. Agents can't: it asks the person (y/N).
export const confirmCommand = (ids: string[]): string => `cofork facts confirm ${ids.join(" ")}`;
