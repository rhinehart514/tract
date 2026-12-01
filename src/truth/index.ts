// Product Truth: what you sell and who it's for, read live from each product's
// committed gtm/ folder. It owns the Offer aggregate, claim verification against
// code, strategy rules, and proposals. Agents can propose; only a person commits.

import type { Claim, ClaimStatus, Offer, Proposal, RuleKind, RuleScope, StrategyRule } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { parseAnchor, readAnchor } from "./anchors.ts";
import { readTruth, writeLock, writeOfferFields, writeRules, type TruthFiles } from "./files.ts";

export interface ProductTruth {
  register(repo: string): Offer;
  offer(product: string): Offer;
  list(): { id: string; name: string; dir: string }[];
  // Human-only commands.
  confirmClaim(product: string, claimId: string): Claim;
  commitRule(product: string, rule: { scope: RuleScope; kind: RuleKind; value: string }, source?: StrategyRule["source"]): StrategyRule;
  decide(proposalId: number, decision: "accepted" | "rejected"): Proposal;
  // Agents and people can propose.
  propose(product: string, kind: Proposal["kind"], payload: Record<string, unknown>, rationale: string, by: string): Proposal;
  proposals(product?: string): Proposal[];
  repoOf(product: string): string;
}

const toProposal = (r: Record<string, unknown>): Proposal => ({
  id: num(r.id as number),
  product: str(r.product as string),
  kind: str(r.kind as string) as Proposal["kind"],
  payload: json(r.payload as string, {}),
  rationale: str(r.rationale as string),
  proposedBy: str(r.proposed_by as string),
  status: str(r.status as string) as Proposal["status"],
  createdAt: str(r.created_at as string),
});

export const createProductTruth = (db: Sql, events: EventBus): ProductTruth => {
  const repoOf = (product: string): string => {
    const r = db.one("select dir from products where id = ?", product);
    if (!r) throw new GtmError(`Unknown product "${product}". Run \`gtm init\` in its repo.`, 404, "unknown_product");
    return str(r.dir);
  };

  // Each claim's status comes from comparing its anchor now with the lock. A
  // change seen for the first time emits CodeClaimChanged exactly once.
  const verify = (t: TruthFiles): Claim[] =>
    t.claims.map((c): Claim => {
      const anchor = parseAnchor(c.source);
      const locked = t.lock[c.id] ?? null;
      const now = anchor ? readAnchor(t.repo, anchor) : null;
      let status: ClaimStatus;
      if (!anchor || !locked) status = now && !now.found ? "removed" : "unverified";
      else if (!now?.found) status = "removed";
      else status = now.fingerprint === locked.fingerprint ? "verified" : "stale";

      const seenKey = now?.found ? now.fingerprint : "missing";
      const seen = db.one("select fingerprint from truth_claims_seen where product = ? and claim_id = ?", t.product, c.id);
      if (!seen) db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?)", t.product, c.id, seenKey);
      else if (str(seen.fingerprint) !== seenKey) {
        db.run("update truth_claims_seen set fingerprint = ? where product = ? and claim_id = ?", seenKey, t.product, c.id);
        if (status === "stale" || status === "removed") events.emit({ type: "CodeClaimChanged", product: t.product, claimId: c.id, status });
      }
      return { id: c.id, text: c.text, anchor, status, confirmedExcerpt: locked?.excerpt ?? null, currentExcerpt: now?.found ? now.excerpt : null };
    });

  const toOffer = (t: TruthFiles): Offer => {
    const claims = verify(t);
    return {
      product: t.product,
      name: t.name,
      primaryPromise: t.message,
      pillars: t.pillars,
      audiences: t.audiences,
      offer: t.offer,
      disqualifiers: t.disqualifiers,
      claims,
      pricingTiers: claims.filter((c) => c.id.startsWith("price.")),
      rules: t.rules,
      plays: t.plays,
      safety: t.safety,
      market: t.market,
      kill: t.kill,
      version: t.version,
      dir: t.dir,
    };
  };

  const register = (repo: string): Offer => {
    const t = readTruth(repo);
    db.run(
      `insert into products (id, name, dir, truth_version) values (?, ?, ?, ?)
       on conflict(id) do update set name = excluded.name, dir = excluded.dir, truth_version = excluded.truth_version`,
      t.product,
      t.name,
      repo,
      t.version,
    );
    return toOffer(t);
  };

  const commitRule: ProductTruth["commitRule"] = (product, rule, source = "human") => {
    const t = readTruth(repoOf(product));
    const same = t.rules.find((r) => r.scope === rule.scope && r.kind === rule.kind && r.value.toLowerCase() === rule.value.toLowerCase());
    if (same) return same;
    const n = Math.max(0, ...t.rules.map((r) => Number(/^r(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1;
    const next: StrategyRule = { id: `r${n}`, scope: rule.scope, kind: rule.kind, value: rule.value.trim(), source, version: 1 };
    writeRules(t, [...t.rules, next]);
    events.emit({ type: "HumanRuleUpdated", product, ruleId: next.id, version: next.version });
    return next;
  };

  return {
    register,
    repoOf,
    // Re-read every time: edits in the repo show up at once.
    offer: (product) => register(repoOf(product)),
    list: () => db.all("select id, name, dir from products order by name").map((r) => ({ id: str(r.id), name: str(r.name), dir: str(r.dir) })),

    confirmClaim(product, claimId) {
      const t = readTruth(repoOf(product));
      const raw = t.claims.find((c) => c.id === claimId);
      if (!raw) throw new GtmError(`No claim "${claimId}" in gtm/claims.md.`, 404, "unknown_claim");
      const anchor = parseAnchor(raw.source);
      if (!anchor) throw new GtmError(`Claim "${claimId}" has no source. Add (source: path#phrase) in claims.md first.`, 422, "no_anchor");
      const now = readAnchor(t.repo, anchor);
      if (!now.found) throw new GtmError(`Can't confirm "${claimId}": ${now.why}. Fix its source in claims.md.`, 422, "anchor_missing");
      writeLock(t, { ...t.lock, [claimId]: { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() } });
      db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict do update set fingerprint = excluded.fingerprint", product, claimId, now.fingerprint);
      const claim = toOffer(readTruth(t.repo)).claims.find((c) => c.id === claimId);
      if (!claim) throw new GtmError("Claim vanished while confirming.", 500);
      return claim;
    },

    commitRule,

    propose(product, kind, payload, rationale, by) {
      repoOf(product);
      const id = db.run("insert into truth_proposals (product, kind, payload, rationale, proposed_by) values (?, ?, ?, ?, ?)", product, kind, JSON.stringify(payload), rationale, by).id;
      return toProposal(db.one("select * from truth_proposals where id = ?", id) as Record<string, unknown>);
    },

    proposals: (product) =>
      (product ? db.all("select * from truth_proposals where product = ? order by id desc", product) : db.all("select * from truth_proposals order by id desc")).map((r) => toProposal(r)),

    decide(id, decision) {
      const r = db.one("select * from truth_proposals where id = ?", id);
      if (!r) throw new GtmError(`No proposal ${id}.`, 404);
      const p = toProposal(r);
      if (p.status !== "open") throw new GtmError("Already decided.", 409, "decided");
      if (decision === "accepted") {
        if (p.kind === "rule") {
          const { scope, kind, value } = p.payload as { scope?: RuleScope; kind?: RuleKind; value?: string };
          if (!scope || !kind || !value) throw new GtmError("This rule proposal is incomplete.", 422);
          commitRule(p.product, { scope, kind, value }, "signal");
        } else {
          writeOfferFields(readTruth(repoOf(p.product)), p.payload as { message?: string; buyer?: string; offer?: string });
        }
      }
      db.run("update truth_proposals set status = ?, decided_at = datetime('now') where id = ?", decision, id);
      return { ...p, status: decision };
    },
  };
};
