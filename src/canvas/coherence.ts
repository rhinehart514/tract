// CoherenceCheck: does everything you're saying still agree with the product,
// with itself, and stand apart from the market? Deterministic: the same inputs
// always raise the same alerts.

import { similarity } from "../core/similarity.ts";
import type { AlertKind, Claim, Frame, MarketSnapshot, Offer } from "../core/types.ts";
import { claimsUsed } from "../core/claimtext.ts";

export interface Finding {
  kind: AlertKind;
  key: string;
  severity: "info" | "warn" | "block";
  message: string;
  refs: string[];
}

const ACTIVE = new Set(["draft", "staged", "live"]);
const label = (f: Frame): string => f.title || f.subject || `${f.channel} ${f.ref}`;

export const coherence = (offer: Offer, frames: Frame[], snapshots: MarketSnapshot[]): Finding[] => {
  const out: Finding[] = [];
  const active = frames.filter((f) => f.product === offer.product && ACTIVE.has(f.status));
  const broken = new Map<string, Claim>(offer.claims.filter((c) => c.status === "stale" || c.status === "removed").map((c) => [c.id, c]));

  // 1. Promise vs product: a frame states a claim the code no longer backs.
  for (const f of active) {
    for (const use of claimsUsed([f.title, f.subject, f.body].join("\n"), offer.claims)) {
      const c = broken.get(use.claimId);
      if (!c) continue;
      out.push({
        kind: "promise_vs_product",
        key: `pvp:${f.id}:${c.id}`,
        severity: f.status === "live" ? "block" : "warn",
        message: `"${label(f)}" says ${c.id}, but its source ${c.status === "removed" ? "is gone" : "changed"}.`,
        refs: [`frame:${f.id}`, `claim:${c.id}`],
      });
    }
  }

  // 2. Cross-channel drift: frames that are out (staged or live) speak to different audiences.
  const out30 = active.filter((f) => f.status !== "draft");
  const audiences = [...new Set(out30.map((f) => f.audience))];
  if (audiences.length > 1) {
    const by = audiences.map((a) => `${out30.filter((f) => f.audience === a).map((f) => f.channel).join(", ")} → ${offer.audiences.find((x) => x.id === a)?.who ?? a}`);
    out.push({ kind: "cross_channel_drift", key: `drift:${offer.product}:${audiences.sort().join(",")}`, severity: "warn", message: `Channels speak to different people: ${by.join("; ")}.`, refs: out30.map((f) => `frame:${f.id}`) });
  }
  for (const f of active) {
    if (!offer.audiences.some((a) => a.id === f.audience)) out.push({ kind: "cross_channel_drift", key: `aud:${f.id}`, severity: "warn", message: `"${label(f)}" targets "${f.audience}", which isn't an audience in gtm.md.`, refs: [`frame:${f.id}`] });
  }

  // 3. Category overlap: your promise or hero reads like a competitor's.
  const yours = [{ text: offer.primaryPromise, ref: `offer:${offer.product}` }, ...active.filter((f) => f.channel === "hero").map((f) => ({ text: `${f.title} ${f.body}`, ref: `frame:${f.id}` }))];
  for (const snap of snapshots.filter((s) => s.product === offer.product)) {
    for (const theirs of [snap.headline, ...snap.claims].filter(Boolean)) {
      for (const y of yours) {
        const sim = similarity(y.text, theirs);
        if (sim >= 0.8) {
          out.push({ kind: "category_overlap", key: `overlap:${y.ref}:${snap.url}`, severity: "warn", message: `${Math.round(sim * 100)}% the same as ${new URL(snap.url).host}: "${theirs}".`, refs: [y.ref, `snapshot:${snap.id}`] });
          break;
        }
      }
    }
  }
  return out;
};
