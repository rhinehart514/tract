// Product Truth: what you sell and who it's for, read live from each product's
// committed .tract file. It owns the Offer aggregate, claim verification against
// code, strategy rules, and proposals. Agents can propose; only a person commits.

import { z } from "zod";
import { withHistory } from "../core/bet.ts";
import type { Architecture, Bet, PageInfo, BoardChange, Claim, ClaimStatus, Offer, Proposal, RuleKind, RuleScope, StrategyRule } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { writtenOnly } from "../core/claimtext.ts";
import { addressFingerprint, parseAnchor, readAnchor, type WebProof } from "./anchors.ts";
import { applyByAgent, keepChange, listHistory, readProduction, undoAgent, writeProduction } from "./architecture.ts";
import { addPage, listPages, openPage, removePage, renamePage } from "./pages.ts";
import { dropFact, readDoc, readTruth, updateDoc, writeBet, writeFact, writeLock, writeOfferFields, writeRules, type TruthFiles } from "./files.ts";

// What a "fact" proposal carries: the fact (by id) and its new words, its new proof (path#phrase,
// as the .tract file writes it), or that it should go. A person accepts it; only then is the file changed.
export const FactChange = z
  .object({
    claim: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .transform((s) => s.toLowerCase()),
    text: z.string().trim().min(3).max(300).optional(),
    proof: z
      .string()
      .trim()
      .max(300)
      .regex(/^(?!https?:)[^#\s][^#]*#.*\S/i, "Give the proof as path#phrase: a file in the repo and words that appear in it.")
      .optional(),
    drop: z.literal(true).optional(),
  })
  .refine((c) => c.text !== undefined || c.proof !== undefined || c.drop, "Give new words, a new proof, or drop: true.")
  .refine((c) => !(c.drop && (c.text !== undefined || c.proof !== undefined)), "Dropping a fact takes no new words or proof.");
export type FactChange = z.output<typeof FactChange>;

export interface ProductTruth {
  register(repo: string): Offer;
  // Read-only: the offer as the repo's .tract file says, with nothing written anywhere. Facts proven
  // by a page are only checked when `web` is given (`tract check --web`).
  inspect(repo: string, web?: WebProof): Offer;
  offer(product: string): Offer;
  list(): { id: string; name: string; dir: string }[];
  // Stop tracking a product: its row goes; its repo and its .tract file are left alone.
  forget(product: string): void;
  // Human-only commands.
  confirmClaim(product: string, claimId: string): Claim;
  // Take a fact out of the .tract file.
  dropClaim(product: string, claimId: string): void;
  commitRule(product: string, rule: { scope: RuleScope; kind: RuleKind; value: string }, source?: StrategyRule["source"]): StrategyRule;
  decide(proposalId: number, decision: "accepted" | "rejected"): Proposal;
  // Agents and people can propose.
  propose(product: string, kind: Proposal["kind"], payload: Record<string, unknown>, rationale: string, by: string): Proposal;
  proposals(product?: string): Proposal[];
  repoOf(product: string): string;
  // The product's .tract file.
  fileOf(product: string): string;
  // Human-only: the bet a product is making and the test that decides it.
  setBet(product: string, bet: Bet | null): Offer;

  // The board. A person's edits make cards theirs; Claude's edits apply directly, never to a
  // person's cards, and each one can be undone.
  architecture(product: string): Architecture;
  saveProduction(product: string, a: Architecture, base?: Architecture): Architecture;
  applyByAgent(product: string, a: Architecture, by: string, why: string, o?: { run?: string; settled?: boolean }): BoardChange;
  history(product: string): BoardChange[];
  undo(product: string, at: string): Architecture;
  // Keep one of Claude's changes: it stops being marked, in every window.
  keep(product: string, at: string): void;
  // The GTMs in the product's file (its pages) and the one that's open. The board is the open one's.
  pages(product: string): { pages: PageInfo[]; page: string };
  openPage(product: string, id: string): void;
  addPage(product: string, name: string, copy: boolean): string;
  renamePage(product: string, id: string, name: string): void;
  removePage(product: string, id: string): void;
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

// What Product Truth reads from outside the repo: the latest snapshot of a page proof points at.
export interface TruthPorts {
  web?: WebProof;
}

// A lock on a page from before pages were read: it holds the address, not what the page said.
const addressLock = (anchor: ReturnType<typeof parseAnchor>, fingerprint: string): boolean => anchor?.kind === "url" && fingerprint === addressFingerprint(anchor.url);

export const createProductTruth = (db: Sql, events: EventBus, ports: TruthPorts = {}): ProductTruth => {
  const repoOf = (product: string): string => {
    const r = db.one("select dir from products where id = ?", product);
    if (!r) throw new GtmError(`Unknown product "${product}". Run \`tract init\` in its repo, or /mcp__tract__start.`, 404, "unknown_product");
    return str(r.dir);
  };

  // Each claim's status comes from comparing its anchor now with the lock. A
  // change seen for the first time emits CodeClaimChanged exactly once.
  // `record`: false for a read-only look (the commit hook), which must never touch the database:
  // a checkout elsewhere with the same product name would otherwise rewrite the real one.
  //
  // Proof nobody could read just now (a page that didn't answer) keeps the fact's last status: one
  // network error never makes a fact "removed".
  const verify = (t: TruthFiles, record = true, web: WebProof | undefined = record ? ports.web : undefined): Claim[] =>
    t.claims.map((c): Claim => {
      const anchor = parseAnchor(c.source);
      const locked = t.lock[c.id] ?? null;
      const now = anchor ? readAnchor(t.repo, anchor, web) : null;
      const seen = record ? db.one("select fingerprint from truth_claims_seen where product = ? and claim_id = ?", t.product, c.id) : undefined;
      let status: ClaimStatus;
      const unchecked = now && (now.found ? now.unchecked : now.unchecked ? now.why : undefined);
      if (now && !now.found && now.unchecked) {
        const last = seen ? str(seen.fingerprint) : null;
        status = !locked ? "unverified" : !last || last === locked.fingerprint ? "verified" : last === "missing" ? "removed" : "stale";
      } else if (!anchor || !locked) status = now && !now.found ? "removed" : "unverified";
      else if (!now?.found) status = "removed";
      else status = now.fingerprint === locked.fingerprint || addressLock(anchor, locked.fingerprint) ? "verified" : "stale";

      const claim: Claim = { id: c.id, text: c.text, anchor, status, confirmedExcerpt: locked?.excerpt ?? null, currentExcerpt: now?.found ? now.excerpt : null, ...(unchecked ? { unchecked } : {}) };
      if (!record || (now && !now.found && now.unchecked)) return claim;
      const seenKey = now?.found ? now.fingerprint : "missing";
      if (!seen) db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?)", t.product, c.id, seenKey);
      else if (str(seen.fingerprint) !== seenKey) {
        db.run("update truth_claims_seen set fingerprint = ? where product = ? and claim_id = ?", seenKey, t.product, c.id);
        if (status === "stale" || status === "removed") events.emit({ type: "CodeClaimChanged", product: t.product, claimId: c.id, status, text: c.text });
      }
      return claim;
    });

  // A fact proven by code needs no one's click: the first time Tract finds its proof, that proof
  // is what the fact is checked against from then on, and the commit check guards it. Facts only
  // docs back (README, llms.txt) still wait for a person, because docs can say anything.
  // A page's proof is locked to the first snapshot Tract reads of it, and so is a lock from before
  // pages were read (it held only the address).
  const lockCodeFacts = (t: TruthFiles): TruthFiles => {
    const fresh = t.claims.flatMap((c) => {
      const anchor = parseAnchor(c.source);
      const lock = t.lock[c.id];
      if ((lock && !addressLock(anchor, lock.fingerprint)) || !anchor || writtenOnly({ anchor })) return [];
      const now = readAnchor(t.repo, anchor, ports.web);
      return now.found ? [[c.id, { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() }] as const] : [];
    });
    if (!fresh.length) return t;
    writeLock(t, { ...t.lock, ...Object.fromEntries(fresh) });
    return readTruth(t.repo);
  };

  const toOffer = (t: TruthFiles, record = true, web?: WebProof): Offer => {
    const claims = record ? verify(t) : verify(t, false, web);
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
      bet: t.bet,
      version: t.version,
      dir: t.dir,
    };
  };

  // What a repo's .tract file says right now, without registering it or recording anything.
  const inspect = (repo: string, web?: WebProof): Offer => toOffer(readTruth(repo), false, web);

  // Files from before pages hold other plans as versions. Claude's suggestions are applied now,
  // each as one change you can undo; a version a person made becomes a GTM of its own (a page).
  // Then the versions go.
  const adoptVersions = (file: string): void => {
    const d = readDoc(file);
    if (!Object.keys(d.versions).length) return;
    for (const [name, v] of Object.entries(d.versions)) if (v.by !== "you") applyByAgent(file, v.board as Architecture, v.by, v.description || name);
    updateDoc(file, (x) => {
      const mine = Object.entries(x.versions).filter(([, v]) => v.by === "you");
      if (mine.length) {
        const pages = x.pages.length ? x.pages : [{ id: x.page, name: "Main" }];
        const taken = new Set(pages.map((p) => p.id));
        for (const [name, v] of mine) {
          let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gtm";
          while (taken.has(id)) id = `${id}-2`;
          taken.add(id);
          pages.push({ id, name: v.description.split(/[.:]/)[0]?.trim() || name, board: v.board });
        }
        x.pages = pages;
      }
      x.versions = {};
    });
  };

  const register = (repo: string): Offer => {
    adoptVersions(readTruth(repo).dir);
    const t = lockCodeFacts(readTruth(repo));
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

  const fileOf = (product: string): string => readTruth(repoOf(product)).dir;
  const architecture: ProductTruth["architecture"] = (product) => readProduction(fileOf(product));

  const evidence: ProductTruth["evidence"] = (product) => {
    const m = new Map<string, number[]>();
    for (const r of db.all("select node_id, signal_id from arch_evidence where product = ? order by signal_id", product)) m.set(str(r.node_id), [...(m.get(str(r.node_id)) ?? []), num(r.signal_id)]);
    return m;
  };

  const rawClaim = (t: TruthFiles, claimId: string) => {
    const raw = t.claims.find((c) => c.id === claimId);
    if (!raw) throw new GtmError("That fact isn't in the .tract file any more.", 404, "unknown_claim");
    return raw;
  };

  // A new proof must point at words that are really there, or nothing changes.
  const proofFound = (t: TruthFiles, proof: string): void => {
    const anchor = parseAnchor(proof);
    const now = anchor ? readAnchor(t.repo, anchor) : { found: false as const, why: "no proof" };
    if (!now.found) throw new GtmError(`The new proof isn't in the code (${proof}: ${now.why}). Ask Claude to look again.`, 422, "anchor_missing");
  };

  // After a fact's words or proof change, or it goes, it's checked from scratch, like a new one.
  const revised = (product: string, claimId: string, dropped: boolean, was: string): void => {
    db.run("delete from truth_claims_seen where product = ? and claim_id = ?", product, claimId);
    events.emit({ type: "ClaimRevised", product, claimId, dropped, was });
  };

  const dropClaim = (product: string, claimId: string, except = 0): void => {
    const t = readTruth(repoOf(product));
    const was = rawClaim(t, claimId).text;
    dropFact(t, claimId);
    // Other suggestions about a fact that's gone have nothing left to change.
    db.run("update truth_proposals set status = 'rejected', decided_at = datetime('now') where product = ? and kind = 'fact' and status = 'open' and json_extract(payload, '$.claim') = ? and id != ?", product, claimId, except);
    revised(product, claimId, true, was);
  };

  const applyFact = (product: string, c: FactChange, proposal: number): void => {
    if (c.drop) {
      // Already gone (a person dropped it by hand): there's nothing left to do.
      if (!readTruth(repoOf(product)).claims.some((x) => x.id === c.claim)) return;
      dropClaim(product, c.claim, proposal);
      return;
    }
    const t = readTruth(repoOf(product));
    const was = rawClaim(t, c.claim).text;
    if (c.proof !== undefined) proofFound(t, c.proof);
    writeFact(t, c.claim, { says: c.text, proof: c.proof });
    lockCodeFacts(readTruth(t.repo));
    revised(product, c.claim, false, was);
  };

  return {
    register,
    repoOf,
    inspect,
    fileOf,
    setBet(product, bet) {
      const t = readTruth(repoOf(product));
      writeBet(t, bet ? withHistory(toOffer(t, false).bet, bet) : null);
      return register(repoOf(product));
    },
    // Re-read every time: edits in the repo show up at once.
    // A read: no registering. Bringing old suggestion sets forward and checking facts the code
    // proves happen once, the first time a file has them; after that a read writes nothing.
    offer: (product) => {
      const repo = repoOf(product);
      adoptVersions(readTruth(repo).dir);
      return toOffer(lockCodeFacts(readTruth(repo)));
    },
    list: () => db.all("select id, name, dir from products order by name").map((r) => ({ id: str(r.id), name: str(r.name), dir: str(r.dir) })),
    forget: (product) => void db.run("delete from products where id = ?", product),

    confirmClaim(product, claimId) {
      const t = readTruth(repoOf(product));
      const raw = t.claims.find((c) => c.id === claimId);
      if (!raw) throw new GtmError(`No fact "${claimId}" in the .tract file.`, 404, "unknown_claim");
      const anchor = parseAnchor(raw.source);
      if (!anchor) throw new GtmError(`Fact "${claimId}" has no proof. Add proof: path#phrase to it first.`, 422, "no_anchor");
      const now = readAnchor(t.repo, anchor, ports.web);
      if (!now.found) throw new GtmError(now.unchecked ? `Can't confirm "${claimId}" yet: ${now.why}. Try again in a moment.` : `Can't confirm "${claimId}": ${now.why}. Fix its proof in the .tract file.`, 422, "anchor_missing");
      writeLock(t, { ...t.lock, [claimId]: { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() } });
      db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict do update set fingerprint = excluded.fingerprint", product, claimId, now.fingerprint);
      const claim = toOffer(readTruth(t.repo)).claims.find((c) => c.id === claimId);
      if (!claim) throw new GtmError("Claim vanished while confirming.", 500);
      return claim;
    },

    dropClaim: (product, claimId) => dropClaim(product, claimId),

    commitRule,

    propose(product, kind, payload, rationale, by) {
      const repo = repoOf(product);
      let body = payload;
      if (kind === "fact") {
        // Checked now, so an agent hears at once about a fact that isn't there or a proof that isn't in the code.
        const c = FactChange.parse(payload);
        const t = readTruth(repo);
        rawClaim(t, c.claim);
        if (c.proof !== undefined) proofFound(t, c.proof);
        body = c;
      }
      const id = db.run("insert into truth_proposals (product, kind, payload, rationale, proposed_by) values (?, ?, ?, ?, ?)", product, kind, JSON.stringify(body), rationale, by).id;
      return toProposal(db.one("select * from truth_proposals where id = ?", id) as Record<string, unknown>);
    },

    proposals: (product) => (product ? db.all("select * from truth_proposals where product = ? order by id desc", product) : db.all("select * from truth_proposals order by id desc")).map((r) => toProposal(r)),

    architecture,
    saveProduction(product, a, base) {
      writeProduction(fileOf(product), a, base);
      return architecture(product);
    },
    applyByAgent: (product, a, by, why, o) => applyByAgent(fileOf(product), a, by, why, o),
    history: (product) => listHistory(fileOf(product)),
    undo: (product, at) => undoAgent(fileOf(product), at),
    keep: (product, at) => keepChange(fileOf(product), at),
    pages: (product) => listPages(fileOf(product)),
    openPage: (product, id) => openPage(fileOf(product), id),
    addPage: (product, name, copy) => addPage(fileOf(product), name, copy),
    renamePage: (product, id, name) => renamePage(fileOf(product), id, name),
    removePage: (product, id) => removePage(fileOf(product), id),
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
        } else if (p.kind === "fact") {
          applyFact(p.product, FactChange.parse(p.payload), p.id);
        } else {
          writeOfferFields(readTruth(repoOf(p.product)), p.payload as { message?: string; buyer?: string; offer?: string });
        }
      }
      db.run("update truth_proposals set status = ?, decided_at = datetime('now') where id = ?", decision, id);
      return { ...p, status: decision };
    },
  };
};
