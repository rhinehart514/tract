// Product truth: what you sell and who it's for, read live from each product's committed
// .tract file, with each fact checked against the code that proves it. Agents can propose;
// only a person commits. Everything else in the file (board, pages, briefs) is keyed here by
// product, so callers never handle paths.

import { z } from "zod";
import { withHistory } from "../core/bet.ts";
import { assetName, claimsUsed, quoted, writtenOnly } from "../core/claimtext.ts";
import { RULE_KINDS, type Anchor, type Architecture, type Bet, type Claim, type ClaimStatus, type Offer, type Proposal, type ProposalChange, type RuleKind, type RuleScope, type StrategyRule } from "../core/types.ts";
import { claimAlertKey, raiseAlert, resolveAlert } from "../canvas/alerts.ts";
import { GtmError, json, num, str, type Row, type Sql } from "../shared/sql.ts";
import { parseAnchor, readAnchor, type Read } from "./anchors.ts";
import { adoptBrief, applyByAgent, keepChange, listBriefs, listHistory, readProduction, undoAgent, writeBrief, writeProduction } from "./architecture.ts";
import { listAssets } from "./assets.ts";
import { findTract, readDoc, readTruth, updateDoc, type Tract, type TruthFile } from "./files.ts";
import { addPage, listPages, openPage, removePage, renamePage } from "./pages.ts";

// What a "fact" proposal carries: the fact (by id) and its new words, its new proof (path#phrase,
// as the .tract file writes it), or that it should go. A person accepts it; only then is the file changed.
const PROOF = /^(?!https?:)[^#\s][^#]*#.*\S/i;
export const FactChange = z
  .object({
    claim: z.string().trim().min(1).max(80).transform((s) => s.toLowerCase()),
    text: z.string().trim().min(3).max(300).optional(),
    proof: z.string().trim().max(300).regex(PROOF, "Give the proof as path#phrase: a file in the repo and words that appear in it.").optional(),
    drop: z.literal(true).optional(),
  })
  .refine((c) => c.text !== undefined || c.proof !== undefined || c.drop, "Give new words, a new proof, or drop: true.")
  .refine((c) => !(c.drop && (c.text !== undefined || c.proof !== undefined)), "Dropping a fact takes no new words or proof.");
export type FactChange = z.output<typeof FactChange>;

const RuleChange = z.object({ scope: z.string().min(1), kind: z.enum(RULE_KINDS), value: z.string().min(1) });

const toProposal = (r: Row): Proposal => {
  const change = { kind: str(r.kind), payload: json<unknown>(r.payload, {}) };
  // The payload was checked when it was proposed, and is checked again when accepted.
  return { ...(change as ProposalChange), id: num(r.id), product: str(r.product), rationale: str(r.rationale), proposedBy: str(r.proposed_by), status: str(r.status) as Proposal["status"], createdAt: str(r.created_at) };
};

const now = () => new Date().toISOString();
const lockOf = (r: Read & { found: true }) => ({ print: r.fingerprint, excerpt: r.excerpt, on: now() });
const anchorOf = (f: Tract["facts"][number]): Anchor | null => parseAnchor(f.proof ?? null);

// A claim's status: its proof now against the proof a person (or the first check) locked.
const statusOf = (anchor: Anchor | null, locked: string | undefined, read: Read | null): ClaimStatus => {
  if (!anchor || !locked) return read && !read.found ? "removed" : "unverified";
  if (!read?.found) return "removed";
  return read.fingerprint === locked ? "verified" : "stale";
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

// Each claim's status, from its anchor now against the lock. A change seen for the first time
// raises an alert exactly once. `record`: false for a read-only look (the commit hook), which
// must never touch the database: a checkout elsewhere with the same product name would
// otherwise rewrite the real one.
const verify = (db: Sql, t: TruthFile, record: boolean): Claim[] =>
  t.doc.facts.map((f): Claim => {
    const id = f.id.toLowerCase();
    const anchor = anchorOf(f);
    const read = anchor ? readAnchor(t.repo, anchor) : null;
    const status = statusOf(anchor, f.confirmed?.print, read);
    if (record) noticeChange(db, t.doc.product, { id, text: f.says, status }, read?.found ? read.fingerprint : "missing");
    return { id, text: f.says, anchor, status, confirmedExcerpt: f.confirmed?.excerpt ?? null, currentExcerpt: read?.found ? read.excerpt : null };
  });

// A fact proven by code needs no one's click: the first time Tract finds its proof, that proof
// is what the fact is checked against from then on, and the commit check guards it. Facts only
// docs back (README, llms.txt) still wait for a person, because docs can say anything.
const lockCodeFacts = (t: TruthFile): TruthFile => {
  const fresh = new Map(
    t.doc.facts.flatMap((f) => {
      const anchor = anchorOf(f);
      if (f.confirmed || !anchor || writtenOnly({ anchor })) return [];
      const read = readAnchor(t.repo, anchor);
      return read.found ? [[f.id, lockOf(read)] as const] : [];
    }),
  );
  if (!fresh.size) return t;
  updateDoc(t.file, (d) => {
    d.facts = d.facts.map((f) => {
      const confirmed = fresh.get(f.id);
      return confirmed ? { ...f, confirmed } : f;
    });
  });
  return readTruth(t.repo);
};

const betOf = (b: Tract["bet"]): Bet | null =>
  b ? { stage: b.stage, says: b.says, test: b.test ?? null, primary: b.primary, count: b.count ?? null, ...(b.tally?.length ? { tally: b.tally } : {}), log: b.log } : null;

const toOffer = (db: Sql, t: TruthFile, record = true): Offer => {
  const d = t.doc;
  const claims = verify(db, t, record);
  return {
    product: d.product,
    name: d.name,
    primaryPromise: d.promise,
    pillars: d.pillars,
    audiences: [{ id: "default", who: d.buyer }, ...d.audiences.filter((a) => a.id !== "default")],
    offer: d.offer,
    disqualifiers: d.disqualifiers,
    claims,
    pricingTiers: claims.filter((c) => c.id.startsWith("price.")),
    rules: d.rules as StrategyRule[],
    bet: betOf(d.bet),
    version: t.version,
    dir: t.file,
  };
};

// Files from before pages hold other plans as versions. Claude's suggestions are applied now,
// each as one change you can undo; a version a person made becomes a GTM of its own (a page).
// Then the versions go.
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

const rawFact = (t: TruthFile, claimId: string) => {
  const f = t.doc.facts.find((x) => x.id.toLowerCase() === claimId);
  if (!f) throw new GtmError("That fact isn't in the .tract file any more.", 404, "unknown_claim");
  return f;
};

// A new proof must point at words that are really there, or nothing changes.
const proofFound = (t: TruthFile, proof: string): void => {
  const anchor = parseAnchor(proof);
  const read = anchor ? readAnchor(t.repo, anchor) : { found: false as const, why: "no proof" };
  if (!read.found) throw new GtmError(`The new proof isn't in the code (${proof}: ${read.why}). Ask Claude to look again.`, 422, "anchor_missing");
};

// After a fact's words or proof change, or it goes, it's checked from scratch like a new one and
// its alert is resolved. Copy already out that still says the old words now says something the
// product doesn't back: it stays flagged until that copy goes out again with new words.
const revised = (db: Sql, repo: string, claimId: string, was: string): void => {
  const t = readTruth(repo);
  const product = t.doc.product;
  db.run("delete from truth_claims_seen where product = ? and claim_id = ?", product, claimId);
  resolveAlert(db, claimAlertKey(product, claimId));
  if (t.doc.facts.some((f) => f.id.toLowerCase() === claimId && f.says === was)) return;
  const old: Claim = { id: claimId, text: was, anchor: null, status: "removed", confirmedExcerpt: null, currentExcerpt: null };
  for (const a of listAssets(t.file)) {
    const out = a.published?.hash ?? a.delivered?.hash;
    if (!out || claimsUsed(`${a.title}\n${a.body}`, [old]).length === 0) continue;
    const message = `${assetName(a, "The")} is out and still says ${quoted(was)}, which is no longer true. Update it and put it out again.`;
    raiseAlert(db, { product, kind: "promise_vs_product", key: `outdated:${product}:${a.id}:${claimId}:${out}`, severity: "block", message, refs: [`asset:${a.id}`, `claim:${claimId}`, `out:${out}`] });
  }
};

// Take a fact out of the file. Other suggestions about it have nothing left to change.
const dropFact = (db: Sql, repo: string, claimId: string, except = 0): void => {
  const t = readTruth(repo);
  const was = rawFact(t, claimId).says;
  updateDoc(t.file, (d) => {
    d.facts = d.facts.filter((f) => f.id.toLowerCase() !== claimId);
  });
  db.run("update truth_proposals set status = 'rejected', decided_at = datetime('now') where product = ? and kind = 'fact' and status = 'open' and json_extract(payload, '$.claim') = ? and id != ?", t.doc.product, claimId, except);
  revised(db, repo, claimId, was);
};

// A fact's new words or proof. Either one changing takes its check back: it's checked again like
// a new fact (a proof found in the code is confirmed; one only docs back waits for a person).
const applyFact = (db: Sql, repo: string, c: FactChange, proposal: number): void => {
  const t = readTruth(repo);
  // Dropping one a person already dropped by hand: there's nothing left to do.
  if (c.drop) {
    if (t.doc.facts.some((f) => f.id.toLowerCase() === c.claim)) dropFact(db, repo, c.claim, proposal);
    return;
  }
  const was = rawFact(t, c.claim).says;
  if (c.proof !== undefined) proofFound(t, c.proof);
  updateDoc(t.file, (d) => {
    d.facts = d.facts.map((f) => {
      if (f.id.toLowerCase() !== c.claim) return f;
      const proof = c.proof?.trim() || f.proof;
      return { id: f.id, says: c.text?.trim() || f.says, ...(proof ? { proof } : {}) };
    });
  });
  lockCodeFacts(readTruth(repo));
  revised(db, repo, c.claim, was);
};

const commitRule = (repo: string, rule: { scope: RuleScope; kind: RuleKind; value: string }, source: StrategyRule["source"] = "human"): StrategyRule => {
  const t = readTruth(repo);
  const rules = t.doc.rules as StrategyRule[];
  const same = rules.find((r) => r.scope === rule.scope && r.kind === rule.kind && r.value.toLowerCase() === rule.value.toLowerCase());
  if (same) return same;
  const n = Math.max(0, ...rules.map((r) => Number(/^r(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1;
  const next: StrategyRule = { id: `r${n}`, scope: rule.scope, kind: rule.kind, value: rule.value.trim(), source, version: 1 };
  updateDoc(t.file, (d) => {
    d.rules = [...rules, next];
  });
  return next;
};

// Accepting a proposal changes the file; rejecting only closes it.
const accept = (db: Sql, repo: string, p: Proposal): void => {
  switch (p.kind) {
    case "rule": {
      const r = RuleChange.safeParse(p.payload);
      if (!r.success) throw new GtmError("This rule proposal is incomplete.", 422);
      commitRule(repo, { ...r.data, scope: r.data.scope as RuleScope }, "signal");
      return;
    }
    case "fact":
      applyFact(db, repo, FactChange.parse(p.payload), p.id);
      return;
    case "offer":
      updateDoc(findTract(repo), (d) => {
        d.promise = p.payload.message?.trim() || d.promise;
        d.buyer = p.payload.buyer?.trim() || d.buyer;
        d.offer = p.payload.offer?.trim() || d.offer;
      });
  }
};

export const createTruth = (db: Sql) => {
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
  const register = (repo: string): Offer => {
    adoptVersions(findTract(repo));
    const t = lockCodeFacts(readTruth(repo));
    db.run("insert into products (id, name, dir, truth_version) values (?, ?, ?, ?) on conflict(id) do update set name = excluded.name, dir = excluded.dir, truth_version = excluded.truth_version", t.doc.product, t.doc.name, repo, t.version);
    return toOffer(db, t);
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
    // Read-only: what a repo's file says, with nothing registered or recorded anywhere.
    inspect: (repo: string): Offer => toOffer(db, readTruth(repo), false),
    // Re-read every time: edits in the repo show up at once. Bringing old suggestion sets forward
    // and locking facts the code proves happen once, the first time a file has them.
    offer: (product: string): Offer => {
      adoptVersions(fileOf(product));
      return toOffer(db, lockCodeFacts(readTruth(repoOf(product))));
    },
    list: () => db.all("select id, name, dir from products order by name").map((r) => ({ id: str(r.id), name: str(r.name), dir: str(r.dir) })),
    // Stop tracking a product: its row goes; its repo and its .tract file are left alone.
    forget: (product: string) => void db.run("delete from products where id = ?", product),
    // A person vouches for a fact's proof as it is now.
    confirmClaim(product: string, claimId: string): Claim {
      const t = readTruth(repoOf(product));
      const f = t.doc.facts.find((x) => x.id.toLowerCase() === claimId);
      if (!f) throw new GtmError(`No fact "${claimId}" in the .tract file.`, 404, "unknown_claim");
      const anchor = anchorOf(f);
      if (!anchor) throw new GtmError(`Fact "${claimId}" has no proof. Add proof: path#phrase to it first.`, 422, "no_anchor");
      const read = readAnchor(t.repo, anchor);
      if (!read.found) throw new GtmError(`Can't confirm "${claimId}": ${read.why}. Fix its proof in the .tract file.`, 422, "anchor_missing");
      updateDoc(t.file, (d) => {
        d.facts = d.facts.map((x) => (x.id.toLowerCase() === claimId ? { ...x, confirmed: lockOf(read) } : x));
      });
      db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict do update set fingerprint = excluded.fingerprint", product, claimId, read.fingerprint);
      resolveAlert(db, claimAlertKey(product, claimId));
      const claim = toOffer(db, readTruth(t.repo)).claims.find((c) => c.id === claimId);
      if (!claim) throw new GtmError("Claim vanished while confirming.", 500);
      return claim;
    },
    dropClaim: (product: string, claimId: string) => dropFact(db, repoOf(product), claimId),
    commitRule: (product: string, rule: { scope: RuleScope; kind: RuleKind; value: string }) => commitRule(repoOf(product), rule),
    // Agents and people propose; a fact change is checked now, so an agent hears at once about a
    // fact that isn't there or a proof that isn't in the code.
    propose(product: string, change: ProposalChange, rationale: string, by: string): Proposal {
      const repo = repoOf(product);
      let payload = change.payload;
      if (change.kind === "fact") {
        const c = FactChange.parse(change.payload);
        const t = readTruth(repo);
        rawFact(t, c.claim);
        if (c.proof !== undefined) proofFound(t, c.proof);
        payload = c;
      }
      return proposal(db.run("insert into truth_proposals (product, kind, payload, rationale, proposed_by) values (?, ?, ?, ?, ?)", product, change.kind, JSON.stringify(payload), rationale, by).id);
    },
    proposals: (product?: string) => (product ? db.all("select * from truth_proposals where product = ? order by id desc", product) : db.all("select * from truth_proposals order by id desc")).map(toProposal),
    decide(id: number, decision: "accepted" | "rejected"): Proposal {
      const p = proposal(id);
      if (p.status !== "open") throw new GtmError("Already decided.", 409, "decided");
      if (decision === "accepted") accept(db, repoOf(p.product), p);
      db.run("update truth_proposals set status = ?, decided_at = datetime('now') where id = ?", decision, id);
      return { ...p, status: decision };
    },
    // Human-only: the bet a product is making and the test that decides it.
    setBet(product: string, bet: Bet | null): Offer {
      const t = readTruth(repoOf(product));
      const next = bet ? withHistory(betOf(t.doc.bet), bet) : null;
      updateDoc(t.file, (d) => {
        d.bet = next ? { stage: next.stage, says: next.says, primary: next.primary, log: next.log, ...(next.test ? { test: next.test } : {}), ...(next.count ? { count: next.count } : {}), ...(next.tally?.length ? { tally: next.tally } : {}) } : undefined;
      });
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
