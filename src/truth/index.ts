// Product Truth: what you sell and who it's for, read live from each product's
// committed .tract file. It owns the Offer aggregate, claim verification against
// code, strategy rules, and proposals. Agents can propose; only a person commits.

import { z } from "zod";
import { withHistory } from "../core/bet.ts";
import { createHash } from "node:crypto";
import { CLAIM_KINDS, CONFIDENCES, RULE_KINDS, type Architecture, type Bet, type PageInfo, type BoardChange, type Claim, type ClaimStatus, type ClaimVersion, type Confidence, type Offer, type Proposal, type RuleKind, type RuleScope, type StrategyRule } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { writtenOnly } from "../core/claimtext.ts";
import { addressFingerprint, parseAnchor, readAnchor, type WebProof } from "./anchors.ts";
import { applyByAgent, keepChange, listHistory, readProduction, undoAgent, writeProduction } from "./architecture.ts";
import { addPage, listPages, openPage, removePage, renamePage } from "./pages.ts";
import { addSubjects, claimHistory, dropClaimVersion, mergeSubjectsIn, readDoc, readSubjects, readTruth, supersedeClaim, updateDoc, writeBet, writeLock, writeOfferFields, writeRules, type RawClaim, type TruthFiles } from "./files.ts";
import { findSubject } from "../core/subjects.ts";
import { aSubjectKind, type Subject } from "../core/types.ts";

// One change to a claim, of any kind: new words, new proof, new evidence, a new number, a new
// confidence, dropping it, or a new claim (an id not in the file, with its kind). An agent proposes
// it; a person accepts it, and only then the file changes, superseding the old version.
// A fact's proof is path#phrase, as the .tract file writes it; a belief's is evidence ids from the
// evidence store (get_evidence); an assumption is a number and its unit; a decision is its words.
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
    proof: z
      .string()
      .trim()
      .max(300)
      .regex(/^(?!https?:)[^#\s][^#]*#.*\S/i, "Give the proof as path#phrase: a file in the repo and words that appear in it.")
      .optional(),
    evidence: z.array(z.number().int().positive()).min(1).max(20).optional(),
    value: z.number().finite().optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    confidence: z.enum(CONFIDENCES).optional(),
    // The subject it's about (get_subjects), by id.
    subject: z.string().trim().min(1).max(40).optional(),
    drop: z.literal(true).optional(),
  })
  .refine((c) => c.drop || [c.text, c.proof, c.evidence, c.value, c.unit, c.confidence, c.subject].some((v) => v !== undefined), "Give new words, a new proof, evidence, a value, a confidence, a subject, or drop: true.")
  .refine((c) => !(c.drop && [c.text, c.proof, c.evidence, c.value, c.unit, c.confidence, c.kind, c.subject].some((v) => v !== undefined)), "Dropping a claim takes nothing else.");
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
  .refine((o) => o.message || o.buyer || o.offer, "Give a new promise, buyer or offer line.");

// Two subjects that are one thing: accepting folds `from` into `into` (references move, history kept).
export const SubjectMerge = z.object({ from: z.string().trim().min(1).max(40), into: z.string().trim().min(1).max(40) }).refine((m) => m.from !== m.into, "Name two different subjects.");

const RuleChange = z.object({ scope: z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/), kind: z.enum(RULE_KINDS), value: z.string().trim().min(1).max(1000) });

// The belief a brief on a card is kept as ("" is the whole product). Card ids are slugs, so it's a valid claim id.
export const briefClaimId = (nodeId: string): string => (nodeId ? `brief.${nodeId}` : "brief");

// The words a person locked a decision on.
const wordsPrint = (text: string): string => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);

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
  // Take a fact out of the .tract file: its current version ends; its history stays.
  dropClaim(product: string, claimId: string, by?: string): void;
  // Every version a claim has had, oldest first (the current one last, with until null).
  claimHistory(product: string, claimId: string): ClaimVersion[];
  // An agent's own read, kept as a belief by that agent (Claude's brief on a card). A new one
  // supersedes the last; the same words again change nothing.
  recordBelief(product: string, claimId: string, text: string, by: string, confidence?: Confidence): void;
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
  // The real things this product's GTM is about (audiences, rivals, partners, channels, markets).
  subjects(product: string): Subject[];
  // A person's call: fold one subject into another. Every reference moves; the history is kept.
  mergeSubjects(product: string, from: string, into: string): Subject;
  // New subjects by hand (a channel, a market); ids already taken are left alone. Returns the ids added.
  addSubjects(product: string, subjects: Subject[]): string[];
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
  // Whether an evidence id is in the evidence store (a belief's proof).
  evidence?: (id: number) => boolean;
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
  const timeOf = (c: RawClaim) => ({
    kind: c.kind,
    since: c.since,
    by: c.by,
    ...(c.confidence ? { confidence: c.confidence } : {}),
    ...(c.evidence ? { evidence: c.evidence } : {}),
    ...(c.value !== undefined ? { value: c.value } : {}),
    ...(c.unit ? { unit: c.unit } : {}),
    ...(c.subject ? { subject: c.subject } : {}),
    versions: c.versions,
  });

  // Beliefs and assumptions aren't checked against anything; a decision is verified while the
  // words a person locked are the words it says.
  const held = (t: TruthFiles): Claim[] =>
    t.claims
      .filter((c) => c.kind !== "fact")
      .map((c): Claim => {
        const lock = t.lock[c.id];
        const status: ClaimStatus = c.kind === "decision" && lock ? (lock.fingerprint === wordsPrint(c.text) ? "verified" : "stale") : "unverified";
        return { id: c.id, text: c.text, anchor: null, status, confirmedExcerpt: lock?.excerpt ?? null, currentExcerpt: null, ...timeOf(c) };
      });

  const verify = (t: TruthFiles, record = true, web: WebProof | undefined = record ? ports.web : undefined): Claim[] =>
    t.claims.filter((c) => c.kind === "fact").map((c): Claim => {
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

      const claim: Claim = { id: c.id, text: c.text, anchor, status, confirmedExcerpt: locked?.excerpt ?? null, currentExcerpt: now?.found ? now.excerpt : null, ...(unchecked ? { unchecked } : {}), ...timeOf(c) };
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
      if (c.kind !== "fact") return [];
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
      held: held(t),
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

  // A change is checked when it's proposed and again when it's accepted (the file may have moved
  // on): the claim is there (or it's new, with what its kind needs), and its proof is real.
  const checkChange = (t: TruthFiles, c: ClaimChange): void => {
    const was = t.claims.find((x) => x.id === c.claim);
    const kind = c.kind ?? was?.kind;
    if (!was) {
      // With no kind, an id that isn't there is a fact that went.
      if (!c.kind || c.drop) rawClaim(t, c.claim);
      if (!c.text) throw new GtmError(`A new ${c.kind} needs its words (text).`, 422, "claim_incomplete");
    } else if (c.kind && c.kind !== was.kind) throw new GtmError(`"${c.claim}" is a ${was.kind}. To make it a ${c.kind}, drop it and propose a new one.`, 422, "claim_kind");
    if (c.drop) return;
    const need = (ok: boolean, why: string) => {
      if (!ok) throw new GtmError(why, 422, "claim_incomplete");
    };
    need(c.proof === undefined || kind === "fact", "Only a fact has a proof in the code. A belief's proof is evidence ids.");
    need(c.evidence === undefined || kind === "belief", "Only a belief is backed by evidence ids.");
    need((c.value === undefined && c.unit === undefined) || kind === "assumption", "Only an assumption has a value and unit.");
    if (!was) {
      need(kind !== "fact" || c.proof !== undefined, "A new fact needs its proof: path#phrase from the code.");
      need(kind !== "belief" || !!c.evidence?.length, "A new belief needs evidence ids from get_evidence.");
      need(kind !== "assumption" || (c.value !== undefined && c.unit !== undefined), "A new assumption needs a value and a unit.");
    }
    if (c.proof !== undefined) proofFound(t, c.proof);
    if (c.subject !== undefined) {
      const subjects = readSubjects(t.dir);
      need(!!findSubject(subjects, c.subject), `No subject "${c.subject}". Subjects: ${subjects.map((x) => x.id).join(", ") || "none yet"} (get_subjects).`);
    }
    const missing = ports.evidence ? (c.evidence ?? []).filter((id) => !ports.evidence?.(id)) : [];
    need(!missing.length, `No evidence ${missing.join(", ")}. Use ids from get_evidence or get_signals.`);
  };

  // After a fact's words or proof change, or it goes, it's checked from scratch, like a new one.
  const revised = (product: string, claimId: string, dropped: boolean, was: string): void => {
    db.run("delete from truth_claims_seen where product = ? and claim_id = ?", product, claimId);
    events.emit({ type: "ClaimRevised", product, claimId, dropped, was });
  };

  const dropClaim = (product: string, claimId: string, except = 0, by = "you"): void => {
    const t = readTruth(repoOf(product));
    const was = rawClaim(t, claimId).text;
    dropClaimVersion(t, claimId, by);
    // Other suggestions about a claim that's gone have nothing left to change.
    db.run("update truth_proposals set status = 'rejected', decided_at = datetime('now') where product = ? and kind in ('fact', 'claim') and status = 'open' and json_extract(payload, '$.claim') = ? and id != ?", product, claimId, except);
    revised(product, claimId, true, was);
  };

  // Lock a decision on its words: only a person does (accepting one is that person's yes).
  const lockDecision = (t: TruthFiles, claimId: string): void => {
    const raw = rawClaim(t, claimId);
    writeLock(t, { ...t.lock, [claimId]: { fingerprint: wordsPrint(raw.text), excerpt: raw.text, confirmedAt: new Date().toISOString() } });
  };

  const applyClaim = (product: string, c: ClaimChange, proposal: number, by: string): void => {
    const repo = repoOf(product);
    if (c.drop) {
      // Already gone (a person dropped it by hand): there's nothing left to do.
      if (!readTruth(repo).claims.some((x) => x.id === c.claim)) return;
      dropClaim(product, c.claim, proposal, by);
      return;
    }
    const t = readTruth(repo);
    checkChange(t, c);
    const before = t.claims.find((x) => x.id === c.claim);
    const subject = c.subject ? (findSubject(readSubjects(t.dir), c.subject)?.id ?? c.subject) : undefined;
    supersedeClaim(t, c.claim, { says: c.text, proof: c.proof, kind: c.kind, evidence: c.evidence, value: c.value, unit: c.unit, confidence: c.confidence, subject, by });
    const after = readTruth(repo);
    if ((c.kind ?? before?.kind) === "decision") lockDecision(after, c.claim);
    else lockCodeFacts(after);
    if (before) revised(product, c.claim, false, before.text);
  };

  // Both are subjects, of the same kind. Checked when proposed and again when accepted.
  const checkMerge = (product: string, m: z.output<typeof SubjectMerge>): { from: Subject; into: Subject } => {
    const subjects = readSubjects(fileOf(product));
    const from = findSubject(subjects, m.from);
    const into = findSubject(subjects, m.into);
    const ids = subjects.map((x) => x.id).join(", ") || "none yet";
    if (!from) throw new GtmError(`No subject "${m.from}". Subjects: ${ids}.`, 404, "unknown_subject");
    if (!into) throw new GtmError(`No subject "${m.into}". Subjects: ${ids}.`, 404, "unknown_subject");
    if (from.id === into.id) throw new GtmError(`"${m.from}" was already folded into "${into.id}".`, 409, "same_subject");
    if (from.kind !== into.kind) throw new GtmError(`"${from.name}" is ${aSubjectKind(from.kind)} and "${into.name}" is ${aSubjectKind(into.kind)}: only two of the same kind can be one.`, 422, "subject_kind");
    return { from, into };
  };

  const mergeSubjects = (product: string, a: string, b: string, except = 0): Subject => {
    const { from, into } = checkMerge(product, SubjectMerge.parse({ from: a, into: b }));
    const left = mergeSubjectsIn(fileOf(product), from.id, into.id);
    // Other suggestions to fold the subject that's gone have nothing left to do.
    db.run("update truth_proposals set status = 'rejected', decided_at = datetime('now') where product = ? and kind = 'subject' and status = 'open' and (json_extract(payload, '$.from') = ? or json_extract(payload, '$.into') = ?) and id != ?", product, from.id, from.id, except);
    return left;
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
      if (raw.kind === "decision") {
        lockDecision(t, claimId);
        const d = toOffer(readTruth(t.repo)).held.find((c) => c.id === claimId);
        if (!d) throw new GtmError("Claim vanished while locking.", 500);
        return d;
      }
      if (raw.kind !== "fact") throw new GtmError(`"${claimId}" is a ${raw.kind}: only facts are confirmed and decisions locked.`, 422, "not_a_fact");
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

    dropClaim: (product, claimId, by) => dropClaim(product, claimId, 0, by),
    claimHistory: (product, claimId) => claimHistory(fileOf(product), claimId),
    recordBelief(product, claimId, text, by, confidence) {
      const t = readTruth(repoOf(product));
      const was = t.claims.find((c) => c.id === claimId);
      if (was && was.kind !== "belief") throw new GtmError(`"${claimId}" is a ${was.kind}, not a belief.`, 409, "claim_kind");
      if (!text.trim() || (was && was.text === text.trim() && was.by === by && (!confidence || was.confidence === confidence))) return;
      supersedeClaim(t, claimId, { says: text, kind: "belief", by, ...(confidence ? { confidence } : {}) });
    },

    commitRule,

    propose(product, kind, payload, rationale, by) {
      const repo = repoOf(product);
      // Checked now, so an agent hears at once about a claim that isn't there, a proof that isn't in
      // the code, or a proposal missing what it needs. A fact change is a claim change.
      const claimChange = kind === "fact" || kind === "claim" ? ClaimChange.parse(payload) : null;
      if (claimChange) checkChange(readTruth(repo), claimChange);
      const merge = kind === "subject" ? SubjectMerge.parse(payload) : null;
      if (merge) {
        const { from, into } = checkMerge(product, merge);
        merge.from = from.id;
        merge.into = into.id;
      }
      const body = claimChange ?? merge ?? (kind === "offer" ? OfferChange.parse(payload) : RuleChange.parse(payload));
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
    subjects: (product) => readSubjects(fileOf(product)),
    mergeSubjects: (product, a, b) => mergeSubjects(product, a, b),
    addSubjects: (product, add) => addSubjects(fileOf(product), add),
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
        } else if (p.kind === "fact" || p.kind === "claim") {
          applyClaim(p.product, ClaimChange.parse(p.payload), p.id, p.proposedBy || "you");
        } else if (p.kind === "subject") {
          const m = SubjectMerge.parse(p.payload);
          mergeSubjects(p.product, m.from, m.into, p.id);
        } else {
          writeOfferFields(readTruth(repoOf(p.product)), OfferChange.parse(p.payload));
        }
      }
      db.run("update truth_proposals set status = ?, decided_at = datetime('now') where id = ?", decision, id);
      return { ...p, status: decision };
    },
  };
};
