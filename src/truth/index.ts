// Product Truth: what you sell and who it's for, read live from each product's
// committed gtm/ folder. It owns the Offer aggregate, claim verification against
// code, strategy rules, and proposals. Agents can propose; only a person commits.

import { anchorTo, baseOf, diffArchitectures, metrics, rebase } from "../core/architecture.ts";
import type { ArchDiff, ArchMetrics, Architecture, Branch, Claim, ClaimStatus, Offer, Proposal, RuleKind, RuleScope, StrategyRule } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { parseAnchor, readAnchor } from "./anchors.ts";
import { deleteBranch, listBranches, PRODUCTION, readProduction, writeBranch, writeProduction } from "./architecture.ts";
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

  // Distribution architecture. Production is what exists; branches are possible futures.
  architecture(product: string, branch?: string): Architecture;
  branches(product: string): Branch[];
  saveBranch(product: string, branch: Branch): Branch;
  dropBranch(product: string, name: string): void;
  // Human-only: makes a branch (or an edit) the production architecture.
  merge(product: string, branch: string, by: string): Architecture;
  saveProduction(product: string, a: Architecture): Architecture;
  compare(product: string, a: string, b: string): { diff: ArchDiff; metrics: [ArchMetrics, ArchMetrics] };
  linkEvidence(product: string, nodeId: string, signalId: number): void;
  unlinkEvidence(product: string, nodeId: string, signalId: number): void;
  evidence(product: string): Map<string, number[]>;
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

  const architecture: ProductTruth["architecture"] = (product, branch = PRODUCTION) => {
    const dir = readTruth(repoOf(product)).dir;
    if (branch === PRODUCTION) return readProduction(dir);
    const b = listBranches(dir).find((x) => x.name === branch);
    if (!b) throw new GtmError(`No branch "${branch}".`, 404, "unknown_branch");
    return b.architecture;
  };

  const evidence: ProductTruth["evidence"] = (product) => {
    const m = new Map<string, number[]>();
    for (const r of db.all("select node_id, signal_id from arch_evidence where product = ? order by signal_id", product)) m.set(str(r.node_id), [...(m.get(str(r.node_id)) ?? []), num(r.signal_id)]);
    return m;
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

    architecture,
    branches: (product) => listBranches(readTruth(repoOf(product)).dir),
    saveBranch(product, branch) {
      const dir = readTruth(repoOf(product)).dir;
      const prod = readProduction(dir);
      // A branch remembers the production it started from; editing it later keeps that.
      const since = branch.since ?? listBranches(dir).find((b) => b.name === branch.name)?.since ?? baseOf(prod);
      const placed = { ...branch, since, architecture: anchorTo(prod, branch.architecture) };
      writeBranch(dir, placed);
      return placed;
    },
    dropBranch: (product, name) => deleteBranch(readTruth(repoOf(product)).dir, name),
    merge(product, branch, by) {
      const dir = readTruth(repoOf(product)).dir;
      const b = listBranches(dir).find((x) => x.name === branch);
      if (!b) throw new GtmError(`No branch "${branch}".`, 404, "unknown_branch");
      writeProduction(dir, rebase(readProduction(dir), b.architecture, b.since));
      deleteBranch(dir, branch);
      events.emit({ type: "ArchitectureMerged", product, branch, by });
      return readProduction(dir);
    },
    saveProduction(product, a) {
      const dir = readTruth(repoOf(product)).dir;
      writeProduction(dir, a);
      return readProduction(dir);
    },
    compare(product, a, b) {
      const ev = new Set(evidence(product).keys());
      const A = architecture(product, a);
      const B = architecture(product, b);
      const since = a === PRODUCTION ? listBranches(readTruth(repoOf(product)).dir).find((x) => x.name === b)?.since : undefined;
      return { diff: diffArchitectures(A, B, since), metrics: [metrics(A, ev), metrics(B, ev)] };
    },
    linkEvidence: (product, nodeId, signalId) => void db.run("insert or ignore into arch_evidence (product, node_id, signal_id) values (?, ?, ?)", product, nodeId, signalId),
    unlinkEvidence: (product, nodeId, signalId) => void db.run("delete from arch_evidence where product = ? and node_id = ? and signal_id = ?", product, nodeId, signalId),
    evidence,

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
