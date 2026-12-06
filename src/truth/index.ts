// Product truth: what you sell and who it's for, read live from each product's committed .tract
// file. Facts are checked against the code (or the page) that proves them; beliefs, assumptions and
// decisions are held beside them. Claims are superseded, never overwritten. Agents propose; only
// a person commits. Everything else in the file (board, pages, briefs) is keyed here by product,
// so callers never handle paths.

import { createHash } from "node:crypto";
import { z } from "zod";
import { withHistory } from "../core/bet.ts";
import { assetName, claimsUsed, quoted, writtenOnly } from "../core/claimtext.ts";
import { CLAIM_KINDS, CONFIDENCES, RULE_KINDS, type Architecture, type Bet, type Claim, type ClaimStatus, type Confidence, type Offer, type Proposal, type ProposalChange, type RuleKind, type RuleScope, type StrategyRule } from "../core/types.ts";
import { claimAlertKey, raiseAlert, resolveAlert } from "../canvas/alerts.ts";
import { GtmError, json, num, str, type Row, type Sql } from "../shared/sql.ts";
import { addressFingerprint, parseAnchor, readAnchor, type Read, type WebProof } from "./anchors.ts";
import { adoptBrief, applyByAgent, keepChange, listBriefs, listHistory, readProduction, undoAgent, writeBrief, writeProduction } from "./architecture.ts";
import { listAssets } from "./assets.ts";
import { claimHistory, dropClaimVersion, findTract, readDoc, readTruth, supersedeClaim, updateDoc, writeBet, writeLock, writeOfferFields, writeRules, type RawClaim, type TruthFiles } from "./files.ts";
import { addPage, listPages, openPage, removePage, renamePage } from "./pages.ts";

// One change to a claim, of any kind: new words, new proof, new evidence, a new number, a new
// confidence, dropping it, or a new claim (an id not in the file, with its kind). An agent proposes
// it; a person accepts it, and only then the file changes, superseding the old version. A fact's
// proof is path#phrase; a belief's is evidence ids (get_evidence); an assumption is a number and its
// unit; a decision is its words.
const PROOF = /^(?!https?:)[^#\s][^#]*#.*\S/i;
const CHANGED = ["text", "proof", "evidence", "value", "unit", "confidence"] as const;
export const ClaimChange = z
  .object({
    claim: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9_.-]+$/i, "A claim id is letters, digits, dots, dashes or underscores.")
      .transform((s) => s.toLowerCase()),
    kind: z.enum(CLAIM_KINDS).optional(),
    text: z.string().trim().min(3).max(300).optional(),
    proof: z.string().trim().max(300).regex(PROOF, "Give the proof as path#phrase: a file in the repo and words that appear in it.").optional(),
    evidence: z.array(z.number().int().positive()).min(1).max(20).optional(),
    value: z.number().optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    confidence: z.enum(CONFIDENCES).optional(),
    drop: z.literal(true).optional(),
  })
  .refine((c) => c.drop || CHANGED.some((k) => c[k] !== undefined), "Give new words, a new proof, evidence, a value, a confidence, or drop: true.")
  .refine((c) => !(c.drop && [...CHANGED, "kind" as const].some((k) => c[k] !== undefined)), "Dropping a claim takes nothing else.");
export type ClaimChange = z.output<typeof ClaimChange>;
// The older, narrower form (propose_fact_change): a fact's new words, new proof, or dropping it.
// Every fact change is also a claim change.
export const FactChange = z
  .object({ claim: z.string().trim().min(1).max(80).transform((s) => s.toLowerCase()), text: z.string().trim().min(3).max(300).optional(), proof: z.string().trim().max(300).optional(), drop: z.literal(true).optional() })
  .refine((c) => c.text !== undefined || c.proof !== undefined || c.drop, "Give new words, a new proof, or drop: true.")
  .refine((c) => !(c.drop && (c.text !== undefined || c.proof !== undefined)), "Dropping a fact takes no new words or proof.")
  .pipe(ClaimChange);
export type FactChange = ClaimChange;

// What an offer proposal carries: a new promise, buyer or offer line.
export const OfferChange = z
  .object({ message: z.string().trim().min(1).max(600).optional(), buyer: z.string().trim().min(1).max(600).optional(), offer: z.string().trim().min(1).max(600).optional() })
  .refine((o) => o.message ?? o.buyer ?? o.offer, "Give a new promise, buyer or offer line.");
const RuleChange = z.object({ scope: z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/), kind: z.enum(RULE_KINDS), value: z.string().trim().min(1).max(1000) });

// The belief a brief on a card is kept as ("" is the whole product). Card ids are slugs, so it's a valid claim id.
export const briefClaimId = (nodeId: string): string => (nodeId ? `brief.${nodeId}` : "brief");

// The words a person locked a decision on.
const wordsPrint = (text: string): string => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);
// A lock on a page from before pages were read: it holds the address, not what the page said.
const addressLock = (anchor: ReturnType<typeof parseAnchor>, fingerprint: string): boolean => anchor?.kind === "url" && fingerprint === addressFingerprint(anchor.url);

const toProposal = (r: Row): Proposal => {
  const change = { kind: str(r.kind), payload: json<unknown>(r.payload, {}) };
  // The payload was checked when it was proposed, and is checked again when accepted.
  return { ...(change as ProposalChange), id: num(r.id), product: str(r.product), rationale: str(r.rationale), proposedBy: str(r.proposed_by), status: str(r.status) as Proposal["status"], createdAt: str(r.created_at) };
};

const now = () => new Date().toISOString();
const lockOf = (r: { fingerprint: string; excerpt: string }) => ({ fingerprint: r.fingerprint, excerpt: r.excerpt, confirmedAt: now() });

// When a claim's version started, who made it, and what backs it.
const timeOf = (c: RawClaim) => ({
  kind: c.kind,
  since: c.since,
  by: c.by,
  ...(c.confidence ? { confidence: c.confidence } : {}),
  ...(c.evidence ? { evidence: c.evidence } : {}),
  ...(c.value !== undefined ? { value: c.value } : {}),
  ...(c.unit ? { unit: c.unit } : {}),
  versions: c.versions,
});

// Beliefs and assumptions aren't checked against anything; a decision is verified while the words
// a person locked are the words it says.
const held = (t: TruthFiles): Claim[] =>
  t.claims
    .filter((c) => c.kind !== "fact")
    .map((c): Claim => {
      const lock = t.lock[c.id];
      const locked: ClaimStatus = lock?.fingerprint === wordsPrint(c.text) ? "verified" : "stale";
      return { id: c.id, text: c.text, anchor: null, status: c.kind === "decision" && lock ? locked : "unverified", confirmedExcerpt: lock?.excerpt ?? null, currentExcerpt: null, ...timeOf(c) };
    });

// A fact's status: its proof now against the proof a person (or the first check) locked. Proof
// nobody could read just now (a page that didn't answer) keeps the last status seen: one network
// error never makes a fact "removed".
const lastSeen = (locked: string | undefined, last: string | null): ClaimStatus => {
  if (!locked) return "unverified";
  if (!last || last === locked) return "verified";
  return last === "missing" ? "removed" : "stale";
};
const statusOf = (c: { anchor: ReturnType<typeof parseAnchor>; locked: string | undefined; read: Read | null; last: string | null }): ClaimStatus => {
  const { anchor, locked, read, last } = c;
  if (read && !read.found && read.unchecked) return lastSeen(locked, last);
  if (!anchor || !locked) return read && !read.found ? "removed" : "unverified";
  if (!read?.found) return "removed";
  return read.fingerprint === locked || addressLock(anchor, locked) ? "verified" : "stale";
};

// The proof each fact had when last seen. Seeing it change to stale or gone raises an alert, once.
const noticeChange = (db: Sql, product: string, c: Pick<Claim, "id" | "text" | "status">, seen: string): void => {
  const was = db.one("select fingerprint from truth_claims_seen where product = ? and claim_id = ?", product, c.id);
  if (was && str(was.fingerprint) === seen) return;
  db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict do update set fingerprint = excluded.fingerprint", product, c.id, seen);
  if (!was || (c.status !== "stale" && c.status !== "removed")) return;
  const gone = c.status === "removed" ? "its proof is gone from the code" : "its proof changed in the code";
  raiseAlert(db, { product, kind: "claim_changed", key: claimAlertKey(product, c.id), severity: "block", message: `${quoted(c.text)}: ${gone}. Check it still holds and confirm it, or fix its proof.`, refs: [`claim:${c.id}`] });
};

// Why proof couldn't be checked just now, when it couldn't.
const uncheckedOf = (read: Read | null): { unchecked?: string } => {
  if (!read?.unchecked) return {};
  return { unchecked: read.found ? read.unchecked : read.why };
};

// Each fact's status. `record`: false for a read-only look (the commit hook), which must never touch
// the database: a checkout elsewhere with the same product name would otherwise rewrite the real one.
const verify = (db: Sql, t: TruthFiles, o: { record: boolean; web?: WebProof }): Claim[] =>
  t.claims
    .filter((c) => c.kind === "fact")
    .map((c): Claim => {
      const anchor = parseAnchor(c.source);
      const read = anchor ? readAnchor(t.repo, anchor, o.web) : null;
      const seen = o.record ? db.one("select fingerprint from truth_claims_seen where product = ? and claim_id = ?", t.product, c.id) : undefined;
      const status = statusOf({ anchor, locked: t.lock[c.id]?.fingerprint, read, last: seen ? str(seen.fingerprint) : null });
      const claim: Claim = { id: c.id, text: c.text, anchor, status, confirmedExcerpt: t.lock[c.id]?.excerpt ?? null, currentExcerpt: read?.found ? read.excerpt : null, ...uncheckedOf(read), ...timeOf(c) };
      if (o.record && !(read && !read.found && read.unchecked)) noticeChange(db, t.product, claim, read?.found ? read.fingerprint : "missing");
      return claim;
    });

// A fact proven by code needs no one's click: the first time Tract finds its proof, that proof is
// what the fact is checked against from then on, and the commit check guards it. Facts only docs
// back (README, llms.txt) still wait for a person, because docs can say anything. A page's proof is
// locked to the first snapshot Tract reads of it, and so is a lock from before pages were read.
const lockCodeFacts = (t: TruthFiles, web?: WebProof): TruthFiles => {
  const fresh = t.claims.flatMap((c) => {
    const anchor = parseAnchor(c.source);
    const lock = t.lock[c.id];
    if (c.kind !== "fact" || (lock && !addressLock(anchor, lock.fingerprint)) || !anchor || writtenOnly({ anchor })) return [];
    const read = readAnchor(t.repo, anchor, web);
    return read.found ? [[c.id, lockOf(read)] as const] : [];
  });
  if (!fresh.length) return t;
  writeLock(t, { ...t.lock, ...Object.fromEntries(fresh) });
  return readTruth(t.repo);
};

const toOffer = (db: Sql, t: TruthFiles, o: { record: boolean; web?: WebProof }): Offer => {
  const claims = verify(db, t, o);
  const { product, name, pillars, audiences, offer, disqualifiers, rules, bet, version } = t;
  return { product, name, primaryPromise: t.message, pillars, audiences, offer, disqualifiers, claims, pricingTiers: claims.filter((c) => c.id.startsWith("price.")), held: held(t), rules, bet, version, dir: t.dir };
};

// Files from before pages hold other plans as versions. Claude's suggestions are applied now, each
// as one change you can undo; a version a person made becomes a GTM of its own (a page). Then the
// versions go.
const adoptVersions = (file: string): void => {
  const d = readDoc(file);
  if (!Object.keys(d.versions).length) return;
  for (const [name, v] of Object.entries(d.versions)) if (v.by !== "you") applyByAgent(file, v.board, { by: v.by, why: v.description || name });
  updateDoc(file, (x) => {
    const mine = Object.entries(x.versions).filter(([, v]) => v.by === "you");
    x.versions = {};
    if (!mine.length) return;
    const pages = x.pages.length ? x.pages : [{ id: x.page, name: "Main" }];
    const taken = new Set(pages.map((p) => p.id));
    for (const [name, v] of mine) {
      let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gtm";
      while (taken.has(id)) id = `${id}-2`;
      taken.add(id);
      pages.push({ id, name: v.description.split(/[.:]/)[0]?.trim() || name, board: v.board });
    }
    x.pages = pages;
  });
};

const rawClaim = (t: TruthFiles, claimId: string): RawClaim => {
  const raw = t.claims.find((c) => c.id === claimId);
  if (!raw) throw new GtmError("That fact isn't in the .tract file any more.", 404, "unknown_claim");
  return raw;
};

// A new proof must point at words that are really there, or nothing changes.
const proofFound = (t: TruthFiles, proof: string): void => {
  const anchor = parseAnchor(proof);
  const read = anchor ? readAnchor(t.repo, anchor) : { found: false as const, why: "no proof" };
  if (!read.found) throw new GtmError(`The new proof isn't in the code (${proof}: ${read.why}). Ask Claude to look again.`, 422, "anchor_missing");
};

const need = (ok: boolean, why: string): void => {
  if (!ok) throw new GtmError(why, 422, "claim_incomplete");
};

// What a claim of a kind may carry, and what a new one must.
const kindNeeds = (c: ClaimChange, kind: RawClaim["kind"] | undefined, isNew: boolean): void => {
  need(c.proof === undefined || kind === "fact", "Only a fact has a proof in the code. A belief's proof is evidence ids.");
  need(c.evidence === undefined || kind === "belief", "Only a belief is backed by evidence ids.");
  need((c.value === undefined && c.unit === undefined) || kind === "assumption", "Only an assumption has a value and unit.");
  if (!isNew) return;
  need(kind !== "fact" || c.proof !== undefined, "A new fact needs its proof: path#phrase from the code.");
  need(kind !== "belief" || Boolean(c.evidence?.length), "A new belief needs evidence ids from get_evidence.");
  need(kind !== "assumption" || (c.value !== undefined && c.unit !== undefined), "A new assumption needs a value and a unit.");
};

// A change is checked when it's proposed and again when it's accepted (the file may have moved on):
// the claim is there (or it's new, with what its kind needs), its proof is real, its evidence exists.
const checkChange = (t: TruthFiles, c: ClaimChange, hasEvidence?: (id: number) => boolean): void => {
  const was = t.claims.find((x) => x.id === c.claim);
  if (!was) {
    // With no kind, an id that isn't there is a fact that went.
    if (!c.kind || c.drop) rawClaim(t, c.claim);
    if (!c.text) throw new GtmError(`A new ${c.kind ?? "claim"} needs its words (text).`, 422, "claim_incomplete");
  } else if (c.kind && c.kind !== was.kind) throw new GtmError(`"${c.claim}" is a ${was.kind}. To make it a ${c.kind}, drop it and propose a new one.`, 422, "claim_kind");
  if (c.drop) return;
  kindNeeds(c, c.kind ?? was?.kind, !was);
  if (c.proof !== undefined) proofFound(t, c.proof);
  const missing = hasEvidence ? (c.evidence ?? []).filter((id) => !hasEvidence(id)) : [];
  need(!missing.length, `No evidence ${missing.join(", ")}. Use ids from get_evidence or get_signals.`);
};

// After a claim's words or proof change, or it goes, it's checked from scratch like a new one and
// its alert is resolved. Copy already out that still says the old words now says something the
// product doesn't back: it stays flagged until that copy goes out again with new words.
const revised = (db: Sql, repo: string, claimId: string, was: string): void => {
  const t = readTruth(repo);
  db.run("delete from truth_claims_seen where product = ? and claim_id = ?", t.product, claimId);
  resolveAlert(db, claimAlertKey(t.product, claimId));
  if (t.claims.some((c) => c.id === claimId && c.text === was)) return;
  const old: Claim = { id: claimId, text: was, anchor: null, status: "removed", confirmedExcerpt: null, currentExcerpt: null };
  for (const a of listAssets(t.dir)) {
    const out = a.published?.hash ?? a.delivered?.hash;
    if (!out || claimsUsed(`${a.title}\n${a.body}`, [old]).length === 0) continue;
    const message = `${assetName(a, "The")} is out and still says ${quoted(was)}, which is no longer true. Update it and put it out again.`;
    raiseAlert(db, { product: t.product, kind: "promise_vs_product", key: `outdated:${t.product}:${a.id}:${claimId}:${out}`, severity: "block", message, refs: [`asset:${a.id}`, `claim:${claimId}`, `out:${out}`] });
  }
};

// Take a claim out of the file: its current version ends; its history stays. Other suggestions
// about it have nothing left to change.
const dropClaim = (db: Sql, repo: string, claimId: string, o: { except?: number; by?: string } = {}): void => {
  const t = readTruth(repo);
  const was = rawClaim(t, claimId).text;
  dropClaimVersion(t, claimId, o.by ?? "you");
  db.run("update truth_proposals set status = 'rejected', decided_at = datetime('now') where product = ? and kind in ('fact', 'claim') and status = 'open' and json_extract(payload, '$.claim') = ? and id != ?", t.product, claimId, o.except ?? 0);
  revised(db, repo, claimId, was);
};

// Lock a decision on its words: only a person does (accepting one is that person's yes).
const lockDecision = (t: TruthFiles, claimId: string): void => {
  const raw = rawClaim(t, claimId);
  writeLock(t, { ...t.lock, [claimId]: lockOf({ fingerprint: wordsPrint(raw.text), excerpt: raw.text }) });
};

interface Accepting {
  db: Sql;
  repo: string;
  web?: WebProof;
  hasEvidence?: (id: number) => boolean;
}

const applyClaim = (a: Accepting, c: ClaimChange, p: Pick<Proposal, "id" | "proposedBy">): void => {
  const by = p.proposedBy || "you";
  const t = readTruth(a.repo);
  // Dropping one a person already dropped by hand: there's nothing left to do.
  if (c.drop) {
    if (t.claims.some((x) => x.id === c.claim)) dropClaim(a.db, a.repo, c.claim, { except: p.id, by });
    return;
  }
  checkChange(t, c, a.hasEvidence);
  const before = t.claims.find((x) => x.id === c.claim);
  supersedeClaim(t, c.claim, { says: c.text, proof: c.proof, kind: c.kind, evidence: c.evidence, value: c.value, unit: c.unit, confidence: c.confidence, by });
  const after = readTruth(a.repo);
  if ((c.kind ?? before?.kind) === "decision") lockDecision(after, c.claim);
  else lockCodeFacts(after, a.web);
  if (before) revised(a.db, a.repo, c.claim, before.text);
};

const commitRule = (repo: string, rule: { scope: RuleScope; kind: RuleKind; value: string }, source: StrategyRule["source"] = "human"): StrategyRule => {
  const t = readTruth(repo);
  const same = t.rules.find((r) => r.scope === rule.scope && r.kind === rule.kind && r.value.toLowerCase() === rule.value.toLowerCase());
  if (same) return same;
  const n = Math.max(0, ...t.rules.map((r) => Number(/^r(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1;
  const next: StrategyRule = { id: `r${n}`, scope: rule.scope, kind: rule.kind, value: rule.value.trim(), source, version: 1 };
  writeRules(t, [...t.rules, next]);
  return next;
};

// Accepting a proposal changes the file; rejecting only closes it.
const accept = (a: Accepting, p: Proposal): void => {
  switch (p.kind) {
    case "rule": {
      const r = RuleChange.safeParse(p.payload);
      if (!r.success) throw new GtmError("This rule proposal is incomplete.", 422);
      commitRule(a.repo, { ...r.data, scope: r.data.scope as RuleScope }, "signal");
      return;
    }
    case "fact":
    case "claim":
      applyClaim(a, ClaimChange.parse(p.payload), p);
      return;
    case "offer":
      writeOfferFields(readTruth(a.repo), OfferChange.parse(p.payload));
  }
};

// A person vouches for a fact's proof as it is now, or locks a decision on its words.
const confirm = (db: Sql, t: TruthFiles, claimId: string, web?: WebProof): Claim => {
  const raw = t.claims.find((c) => c.id === claimId);
  if (!raw) throw new GtmError(`No fact "${claimId}" in the .tract file.`, 404, "unknown_claim");
  if (raw.kind === "decision") {
    lockDecision(t, claimId);
    const d = toOffer(db, readTruth(t.repo), { record: true, web }).held.find((c) => c.id === claimId);
    if (!d) throw new GtmError("Claim vanished while locking.", 500);
    return d;
  }
  if (raw.kind !== "fact") throw new GtmError(`"${claimId}" is a ${raw.kind}: only facts are confirmed and decisions locked.`, 422, "not_a_fact");
  const anchor = parseAnchor(raw.source);
  if (!anchor) throw new GtmError(`Fact "${claimId}" has no proof. Add proof: path#phrase to it first.`, 422, "no_anchor");
  const read = readAnchor(t.repo, anchor, web);
  if (!read.found) throw new GtmError(read.unchecked ? `Can't confirm "${claimId}" yet: ${read.why}. Try again in a moment.` : `Can't confirm "${claimId}": ${read.why}. Fix its proof in the .tract file.`, 422, "anchor_missing");
  writeLock(t, { ...t.lock, [claimId]: lockOf(read) });
  db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict do update set fingerprint = excluded.fingerprint", t.product, claimId, read.fingerprint);
  resolveAlert(db, claimAlertKey(t.product, claimId));
  const claim = toOffer(db, readTruth(t.repo), { record: true, web }).claims.find((c) => c.id === claimId);
  if (!claim) throw new GtmError("Claim vanished while confirming.", 500);
  return claim;
};

// `web`: how a page proof reads its latest snapshot. `hasEvidence`: whether a belief's evidence id
// is in the evidence store. Without them pages are unchecked and evidence isn't looked up.
export const createTruth = (db: Sql, o: { web?: WebProof; hasEvidence?: (id: number) => boolean } = {}) => {
  const repoOf = (product: string): string => {
    const r = db.one("select dir from products where id = ?", product);
    if (!r) throw new GtmError(`Unknown product "${product}". Run \`tract init\` in its repo, or /mcp__tract__start.`, 404, "unknown_product");
    return str(r.dir);
  };
  const fileOf = (product: string): string => findTract(repoOf(product));
  // Whatever takes a product's .tract file, taking the product instead.
  const on =
    <A extends unknown[], R>(f: (file: string, ...a: A) => R) =>
    (product: string, ...a: A): R =>
      f(fileOf(product), ...a);
  const record = { record: true, web: o.web };
  const register = (repo: string): Offer => {
    adoptVersions(findTract(repo));
    const t = lockCodeFacts(readTruth(repo), o.web);
    db.run("insert into products (id, name, dir, truth_version) values (?, ?, ?, ?) on conflict(id) do update set name = excluded.name, dir = excluded.dir, truth_version = excluded.truth_version", t.product, t.name, repo, t.version);
    return toOffer(db, t, record);
  };
  const proposal = (id: number): Proposal => {
    const r = db.one("select * from truth_proposals where id = ?", id);
    if (!r) throw new GtmError(`No proposal ${id}.`, 404);
    return toProposal(r);
  };
  return {
    repoOf,
    fileOf,
    register,
    // Read-only: what a repo's file says, with nothing registered or recorded anywhere. Facts proven
    // by a page are only checked when `web` is given (`tract check --web`).
    inspect: (repo: string, web?: WebProof): Offer => toOffer(db, readTruth(repo), { record: false, web }),
    // Re-read every time: edits in the repo show up at once. Bringing old suggestion sets forward
    // and locking facts the code proves happen once, the first time a file has them.
    offer: (product: string): Offer => {
      adoptVersions(fileOf(product));
      return toOffer(db, lockCodeFacts(readTruth(repoOf(product)), o.web), record);
    },
    list: () => db.all("select id, name, dir from products order by name").map((r) => ({ id: str(r.id), name: str(r.name), dir: str(r.dir) })),
    // Stop tracking a product: its row goes; its repo and its .tract file are left alone.
    forget: (product: string) => void db.run("delete from products where id = ?", product),
    confirmClaim: (product: string, claimId: string): Claim => confirm(db, readTruth(repoOf(product)), claimId, o.web),
    dropClaim: (product: string, claimId: string, by?: string) => dropClaim(db, repoOf(product), claimId, { by }),
    // Every version a claim has had, oldest first (the current one last, with until null).
    claimHistory: on(claimHistory),
    // An agent's own read, kept as a belief by that agent (Claude's brief on a card). A new one
    // supersedes the last; the same words again change nothing.
    recordBelief(product: string, claimId: string, belief: { text: string; by: string; confidence?: Confidence }) {
      const t = readTruth(repoOf(product));
      const was = t.claims.find((c) => c.id === claimId);
      const { text, by, confidence } = belief;
      if (was && was.kind !== "belief") throw new GtmError(`"${claimId}" is a ${was.kind}, not a belief.`, 409, "claim_kind");
      if (!text.trim() || (was?.text === text.trim() && was.by === by && (!confidence || was.confidence === confidence))) return;
      supersedeClaim(t, claimId, { says: text, kind: "belief", by, ...(confidence ? { confidence } : {}) });
    },
    commitRule: (product: string, rule: { scope: RuleScope; kind: RuleKind; value: string }) => commitRule(repoOf(product), rule),
    // Agents and people propose. Checked now, so an agent hears at once about a claim that isn't
    // there, a proof that isn't in the code, or a proposal missing what it needs.
    propose(product: string, change: ProposalChange, rationale: string, by: string): Proposal {
      const repo = repoOf(product);
      let payload: ProposalChange["payload"];
      switch (change.kind) {
        case "fact":
        case "claim":
          payload = ClaimChange.parse(change.payload);
          checkChange(readTruth(repo), payload, o.hasEvidence);
          break;
        case "offer":
          payload = OfferChange.parse(change.payload);
          break;
        case "rule":
          payload = { ...RuleChange.parse(change.payload), scope: change.payload.scope };
      }
      return proposal(db.run("insert into truth_proposals (product, kind, payload, rationale, proposed_by) values (?, ?, ?, ?, ?)", product, change.kind, JSON.stringify(payload), rationale, by).id);
    },
    proposals: (product?: string) => (product ? db.all("select * from truth_proposals where product = ? order by id desc", product) : db.all("select * from truth_proposals order by id desc")).map(toProposal),
    decide(id: number, decision: "accepted" | "rejected"): Proposal {
      const p = proposal(id);
      if (p.status !== "open") throw new GtmError("Already decided.", 409, "decided");
      if (decision === "accepted") accept({ db, repo: repoOf(p.product), web: o.web, hasEvidence: o.hasEvidence }, p);
      db.run("update truth_proposals set status = ?, decided_at = datetime('now') where id = ?", decision, id);
      return { ...p, status: decision };
    },
    // Human-only: the bet a product is making and the test that decides it.
    setBet(product: string, bet: Bet | null): Offer {
      const t = readTruth(repoOf(product));
      writeBet(t, bet ? withHistory(t.bet, bet) : null);
      return register(t.repo);
    },
    // The board and what sits beside it, in the open GTM (page).
    architecture: on(readProduction),
    saveProduction(product: string, a: Architecture, base?: Architecture) {
      writeProduction(fileOf(product), a, base);
      return readProduction(fileOf(product));
    },
    applyByAgent: on(applyByAgent),
    history: on(listHistory),
    undo: on(undoAgent),
    keep: on(keepChange),
    pages: on(listPages),
    openPage: on(openPage),
    addPage: on(addPage),
    renamePage: on(renamePage),
    removePage: on(removePage),
    briefs: on(listBriefs),
    brief: on(writeBrief),
    adopt: on(adoptBrief),
    assets: on(listAssets),
    linkEvidence: (product: string, nodeId: string, signalId: number) => void db.run("insert or ignore into arch_evidence (product, node_id, signal_id) values (?, ?, ?)", product, nodeId, signalId),
    unlinkEvidence: (product: string, nodeId: string, signalId: number) => void db.run("delete from arch_evidence where product = ? and node_id = ? and signal_id = ?", product, nodeId, signalId),
    // Signal ids pinned to each card.
    evidence(product: string): Map<string, number[]> {
      const m = new Map<string, number[]>();
      for (const r of db.all("select node_id, signal_id from arch_evidence where product = ? order by signal_id", product)) m.set(str(r.node_id), [...(m.get(str(r.node_id)) ?? []), num(r.signal_id)]);
      return m;
    },
  };
};

export type Truth = ReturnType<typeof createTruth>;
