// CoherenceCheck: does the copy still agree with the product? Pure and deterministic:
// the same offer and copy always give the same findings, worked out when read.

import { claimsUsed, quoted } from "../core/claimtext.ts";
import { ASSET_KIND_LABEL, type AlertKind, type Asset, type Claim, type Offer } from "../core/types.ts";

export interface Finding {
  kind: AlertKind;
  key: string;
  severity: "info" | "warn" | "block";
  message: string;
  refs: string[];
}

// Copy as a person knows it: its title, else what kind it is. Never its id.
const label = (a: Asset): string => (a.title.trim() ? `“${a.title.trim()}”` : `The ${ASSET_KIND_LABEL[a.kind].toLowerCase()}`);

export const coherence = (offer: Offer, assets: Asset[]): Finding[] => {
  const broken = new Map<string, Claim>(offer.claims.filter((c) => c.status === "stale" || c.status === "removed").map((c) => [c.id, c]));
  const out: Finding[] = [];
  // A fact whose proof changed or went, read now: the same proof check get_checks and `cofork check` use,
  // so it's open even when nothing has watched the code since.
  for (const c of broken.values())
    out.push({
      kind: "claim_changed",
      key: `claim:${offer.product}:${c.id}`,
      severity: "block",
      message: `${quoted(c.text)}: ${c.status === "removed" ? "its proof is gone from the code" : "its proof changed in the code"}. Check it still holds and confirm it, or fix its proof.`,
      refs: [`claim:${c.id}`],
    });
  // Promise vs product: copy states a fact the code no longer backs. Copy already out is worse.
  for (const a of assets) {
    for (const use of claimsUsed(`${a.title}\n${a.body}`, offer.claims)) {
      const c = broken.get(use.claimId);
      if (!c) continue;
      const out_ = Boolean(a.published || a.delivered);
      out.push({
        kind: "promise_vs_product",
        key: `pvp:${offer.product}:${a.id}:${c.id}`,
        severity: out_ ? "block" : "warn",
        message: `${label(a)} says ${quoted(c.text)}, but its proof ${c.status === "removed" ? "is gone" : "changed"}${out_ ? ", and it's already out" : ""}.`,
        refs: [`asset:${a.id}`, `claim:${c.id}`],
      });
    }
  }
  return out;
};
