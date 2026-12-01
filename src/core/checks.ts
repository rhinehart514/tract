// Every check a frame must pass, in one place: the channel's hard limits, the
// claims it uses, the strategy rules that apply, then soft craft advice.
// Pure, so the canvas shows the same verdict while you type that the server
// enforces at staging.

import { CHANNEL_DEFS, type FrameText } from "./channels.ts";
import { claimsUsed, renderCitations, unbackedFigures, unknownCitations } from "./claimtext.ts";
import { ruleChecks } from "./rulecheck.ts";
import type { Check, Claim, ChannelId, ClaimUse, StrategyRule } from "./types.ts";

export interface CheckContext {
  channel: ChannelId;
  audience: string;
  claims: Claim[];
  rules: StrategyRule[];
  // What the signals said: figures quoted from a buyer are facts about them, not claims.
  evidence: string[];
  firstTouch: boolean;
}

export interface Verdict {
  checks: Check[];
  claims: ClaimUse[];
  // Hard checks that fail: staging is blocked until fixed or overridden.
  blocking: Check[];
}

export const checkFrame = (t: FrameText, ctx: CheckContext): Verdict => {
  const ch = CHANNEL_DEFS[ctx.channel];
  const text = [t.title, t.subject, t.body].filter(Boolean).join("\n");
  const rendered = renderCitations(text, ctx.claims);
  const uses = claimsUsed(text, ctx.claims);
  const unverified = uses.filter((u) => u.status !== "verified");
  const unbacked = unbackedFigures(rendered, [...ctx.claims.map((c) => c.text), ...ctx.evidence]);
  const unknown = unknownCitations(text, ctx.claims);

  const claimChecks: Check[] = ch.id === "note" ? [] : [
    {
      id: "claims_verified",
      label: "Claims current",
      value: unverified.length ? unverified.map((u) => `${u.claimId} (${u.status})`).join(", ") : uses.length ? `${uses.length} ok` : "none",
      ok: unverified.length === 0,
      hint: "A claim this uses changed or was never confirmed.",
      hard: true,
    },
    {
      id: "claims_backed",
      label: "Figures backed",
      value: [...unbacked, ...unknown.map((u) => `{${u}}`)].join(", ") || "all",
      ok: unbacked.length === 0 && unknown.length === 0,
      hint: "Every number needs a claim.",
      hard: true,
    },
  ];
  const checks = [...ch.limits(t), ...claimChecks, ...ruleChecks(ctx.rules, ctx.channel, ctx.audience, rendered), ...ch.craft(t, ctx.firstTouch)];
  return { checks, claims: uses, blocking: checks.filter((c) => c.hard && !c.ok) };
};
