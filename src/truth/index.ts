// Product Truth: what you sell and who it's for, read live from each product's
// committed .tract file. It owns the Offer aggregate, claim verification against
// code, strategy rules, and proposals. Agents can propose; only a person commits.

import { z } from "zod";
import { withHistory } from "../core/bet.ts";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { CLAIM_KINDS, CONFIDENCES, RULE_KINDS, type Architecture, type Bet, type PageInfo, type BoardChange, type Claim, type ClaimStatus, type ClaimVersion, type Confidence, type Offer, type Proposal, type RuleKind, type RuleScope, type StrategyRule } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { writtenOnly } from "../core/claimtext.ts";
import { addressFingerprint, parseAnchor, readAnchor, type StripeProof, type StripeRead, type WebProof, type WebRead } from "./anchors.ts";
import { adoptHistory, applyByAgent, applyOpsBy, keepChange, listHistory, readProduction, undoAgent, writeProduction } from "./architecture.ts";
import { createBoardHistory } from "./history.ts";
import type { OpBatch, OpResult, Rev } from "../core/boardops.ts";
import { addPage, listPages, openPage, removePage, renamePage } from "./pages.ts";
import { sweepRaces } from "./races.ts";
import { addSubjects, claimHistory, dropClaimVersion, findTract, mergeSubjectsIn, readDoc, readSubjects, readTruth, revOf, supersedeClaim, updateDoc, writeBet, writeLock, writeOfferFields, applyOfferFields, writeRules, type RawClaim, type TruthFiles } from "./files.ts";
import { findSubject, moveSubject } from "../core/subjects.ts";
import { createYeses, fileYeses, unexplained, type FileYes, type PersonBy, type Yeses, type YesBy } from "./yeses.ts";
import type { LockEntry } from "./files.ts";
import { aSubjectKind, type Subject } from "../core/types.ts";

// One change to a claim, of any kind: new words, new proof, new evidence, a new number, a new
// confidence, dropping it, or a new claim (an id not in the file, with its kind). An agent proposes
// it; a person accepts it, and only then the file changes, superseding the old version.
// A fact's proof is path#phrase, route:/path or stripe:price_…, as the .tract file writes it; a belief's is evidence ids from the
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
      .regex(/^(?:route:\/\S*|stripe:price_[A-Za-z0-9]+|event:[A-Za-z0-9_.:$-]+|(?!https?:)[^#\s][^#]*#.*\S)$/i, "Give the proof as path#phrase (a file in the repo and words that appear in it), route:/path (a page of the app), stripe:price_… (a Stripe price), or event:name (an event the product's code sends).")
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

// What an offer proposal carries: a new promise, buyer, offer line, price or groups of buyers; with
// `gtm`, for that GTM alone (docs/adr/0013).
export const OfferChange = z
  .object({
    message: z.string().trim().min(1).max(600).optional(),
    buyer: z.string().trim().min(1).max(600).optional(),
    offer: z.string().trim().min(1).max(600).optional(),
    price: z.string().trim().min(1).max(200).optional(),
    audiences: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/)).min(1).max(12).optional(),
    gtm: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
  })
  .refine((o) => o.message || o.buyer || o.offer || o.price || o.audiences, "Give a new promise, buyer, offer line, price or groups of buyers.")
  .refine((o) => !(o.gtm && o.buyer), "The buyer is the product's. A GTM picks its own groups of buyers (audiences) instead.")
  .refine((o) => o.gtm || !o.audiences, "Groups of buyers are set per GTM: name the gtm.");

// A person setting a GTM's own offer: an empty value takes that field back to the product's.
export const GtmOfferEdit = z.object({
  message: z.string().trim().max(600).optional(),
  offer: z.string().trim().max(600).optional(),
  price: z.string().trim().max(200).optional(),
  audiences: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/)).max(12).optional(),
});

// Two subjects that are one thing: accepting folds `from` into `into` (references move, history kept).
export const SubjectMerge = z.object({ from: z.string().trim().min(1).max(40), into: z.string().trim().min(1).max(40) }).refine((m) => m.from !== m.into, "Name two different subjects.");

const RuleChange = z.object({ scope: z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/), kind: z.enum(RULE_KINDS), value: z.string().trim().min(1).max(1000) });

// The belief a brief on a card is kept as ("" is the whole product). Card ids are slugs, so it's a valid claim id.
export const briefClaimId = (nodeId: string): string => (nodeId ? `brief.${nodeId}` : "brief");

// The words a person locked a decision on.
const wordsPrint = (text: string): string => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);

export interface ProductTruth {
  register(repo: string): Promise<Offer>;
  // Read-only: the offer as the repo's .tract file says, with nothing written anywhere. Facts proven
  // by a page are only checked when `web` is given (`tract check --web`), and facts proven by a Stripe
  // price when `stripe` is (what the person's Stripe last returned, from the store).
  inspect(repo: string, web?: WebProof, stripe?: StripeProof): Promise<Offer>;
  offer(product: string): Promise<Offer>;
  list(): Promise<{ id: string; name: string; dir: string }[]>;
  // Stop tracking a product: its row goes; its repo and its .tract file are left alone.
  forget(product: string): Promise<void>;
  // Human-only commands. `by`: where the person said yes (the app, or a terminal at the keyboard).
  confirmClaim(product: string, claimId: string, by?: PersonBy): Promise<Claim>;
  // Take a fact out of the .tract file: its current version ends; its history stays.
  dropClaim(product: string, claimId: string, by?: string): Promise<void>;
  // A person's new words for a fact, typed on its value card: the same supersede an accepted claim
  // change makes, by "you", checked again from scratch. Human-only, like confirmClaim.
  rewordClaim(product: string, claimId: string, text: string, by?: PersonBy): Promise<void>;
  // Every version a claim has had, oldest first (the current one last, with until null).
  claimHistory(product: string, claimId: string): Promise<ClaimVersion[]>;
  // An agent's own read, kept as a belief by that agent (Claude's brief on a card). A new one
  // supersedes the last; the same words again change nothing.
  recordBelief(product: string, claimId: string, text: string, by: string, confidence?: Confidence): Promise<void>;
  commitRule(product: string, rule: { scope: RuleScope; kind: RuleKind; value: string }, source?: StrategyRule["source"]): Promise<StrategyRule>;
  decide(proposalId: number, decision: "accepted" | "rejected", by?: PersonBy): Promise<Proposal>;
  // Agents and people can propose.
  // `run`: the agent run it came from.
  propose(product: string, kind: Proposal["kind"], payload: Record<string, unknown>, rationale: string, by: string, o?: { run?: string }): Promise<Proposal>;
  proposals(product?: string): Promise<Proposal[]>;
  repoOf(product: string): Promise<string>;
  // The product's .tract file.
  fileOf(product: string): Promise<string>;
  // Human-only: the bet a product is making and the test that decides it.
  setBet(product: string, bet: Bet | null): Promise<Offer>;

  // The board. A person's edits make cards theirs; Claude's edits apply directly, never to a
  // person's cards, and each one can be undone.
  architecture(product: string): Promise<Architecture>;
  saveProduction(product: string, a: Architecture, base?: Architecture): Promise<Architecture>;
  applyByAgent(product: string, a: Architecture, by: string, why: string, o?: { run?: string; settled?: boolean }): Promise<BoardChange>;
  history(product: string): Promise<BoardChange[]>;
  undo(product: string, at: string): Promise<Architecture>;
  // Keep one of Claude's changes: it stops being marked, in every window.
  keep(product: string, at: string, by?: PersonBy): Promise<void>;
  // Every yes and where it was said (./yeses.ts).
  yeses: Yeses;
  // Each approval or fact lock in a repo's file that no recorded yes explains; null when this store
  // hasn't seen the product (CI, another computer), so there's nothing to hold it against.
  unexplained(repo: string): Promise<{ yes: FileYes; says: string }[] | null>;
  // A person at the keyboard says those were theirs (tract check --adopt).
  adopt(repo: string, by: PersonBy): Promise<FileYes[]>;
  // The GTMs in the product's file (its pages) and the one that's open. The board is the open one's.
  pages(product: string): Promise<{ pages: PageInfo[]; page: string }>;
  openPage(product: string, id: string): Promise<void>;
  addPage(product: string, name: string, copy: boolean): Promise<string>;
  renamePage(product: string, id: string, name: string): Promise<void>;
  removePage(product: string, id: string): Promise<void>;
  // Human-only: a GTM's own promise, price, offer line or groups of buyers. Empty takes one back.
  setGtmOffer(product: string, gtm: string, fields: z.output<typeof GtmOfferEdit>): Promise<void>;
  // Every GTM's board by page id: copy on a GTM finds its card there.
  boards(product: string): Promise<Record<string, Architecture>>;
  // The real things this product's GTM is about (audiences, rivals, partners, channels, markets).
  subjects(product: string): Promise<Subject[]>;
  // A person's call: fold one subject into another. Every reference moves; the history is kept.
  mergeSubjects(product: string, from: string, into: string): Promise<Subject>;
  // New subjects by hand (a channel, a market); ids already taken are left alone. Returns the ids added.
  addSubjects(product: string, subjects: Subject[]): Promise<string[]>;
  linkEvidence(product: string, nodeId: string, signalId: number): Promise<void>;
  unlinkEvidence(product: string, nodeId: string, signalId: number): Promise<void>;
  evidence(product: string): Promise<Map<string, number[]>>;
  // The board's file revision (core/boardops.ts): what an op batch names as its base.
  rev(product: string): Promise<Rev>;
  // A batch of ops on the open GTM's board, by a person ("you") or an agent (core/boardops.ts).
  applyOps(product: string, batch: OpBatch, o?: { settled?: boolean }): Promise<OpResult>;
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
  run: r.run ? str(r.run as string) : null,
});

// What Product Truth reads from outside the repo: the latest snapshot of a page proof points at.
export interface TruthPorts {
  web?: (url: string) => Promise<WebRead>;
  // What the person's own Stripe last returned for a price (src/signal/prices.ts), by product.
  stripe?: (product: string, price: string) => Promise<StripeRead>;
  // Whether an evidence id is in the evidence store (a belief's proof).
  evidence?: (id: number) => Promise<boolean>;
}

// A file is just as it was when it's the same file (atomic writes make a new one), size and time.
const fileSig = (path: string): string => {
  const s = statSync(path);
  return `${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`;
};

// Every page the file's facts rest on, read from the store up front. What reads and writes the
// .tract file then runs start to end with nothing awaited in between, so two writers in one
// process can't interleave inside one read-modify-write.
const pagesOf = (t: TruthFiles): string[] => [...new Set(t.claims.flatMap((c) => (c.kind === "fact" ? [parseAnchor(c.source)] : [])).flatMap((a) => (a?.kind === "url" ? [a.url] : [])))];
const readPages = async (urls: string[], web?: (url: string) => Promise<WebRead>): Promise<WebProof | undefined> => {
  if (!web) return undefined;
  const read = new Map(await Promise.all(urls.map(async (u) => [u, await web(u)] as const)));
  return (url) => read.get(url) ?? { found: false, why: "the page hasn't been read yet" };
};

// Every Stripe price the file's facts rest on, read from the store up front, the same way.
const pricesOf = (t: TruthFiles): string[] => [...new Set(t.claims.flatMap((c) => (c.kind === "fact" ? [parseAnchor(c.source)] : [])).flatMap((a) => (a?.kind === "stripe" ? [a.price] : [])))];
const readPrices = async (product: string, prices: string[], stripe?: (product: string, price: string) => Promise<StripeRead>): Promise<StripeProof | undefined> => {
  if (!stripe) return undefined;
  const read = new Map(await Promise.all(prices.map(async (p) => [p, await stripe(product, p)] as const)));
  return (price) => read.get(price) ?? { found: false, why: "Stripe hasn't been read for it yet" };
};
// What lies outside the repo, as Tract knows it now: pages and Stripe prices.
type Outside = { web?: WebProof; stripe?: StripeProof };

// A lock on a page from before pages were read: it holds the address, not what the page said.
const addressLock = (anchor: ReturnType<typeof parseAnchor>, fingerprint: string): boolean => anchor?.kind === "url" && fingerprint === addressFingerprint(anchor.url);

export const createProductTruth = (db: Sql, events: EventBus, ports: TruthPorts = {}): ProductTruth => {
  const boardHistory = createBoardHistory(db);
  const yeses = createYeses(db);
  // The first time a product is seen, what its file already says yes to is kept as "before".
  const baselined = new Set<string>();
  const baseline = async (t: TruthFiles): Promise<void> => {
    if (baselined.has(t.product)) return;
    if (!(await yeses.seen(t.product))) {
      for (const y of fileYeses(readDoc(t.dir))) await yeses.record(t.product, y.kind, y.subject, y.print, "before");
      await yeses.record(t.product, "baseline", "", "", "before");
    }
    baselined.add(t.product);
  };
  // Each lock that's new or moved between two reads of the file, recorded as said by `by`.
  const noteLocks = async (product: string, before: Record<string, LockEntry>, after: Record<string, LockEntry>, by: YesBy): Promise<void> => {
    for (const [id, l] of Object.entries(after)) if (before[id]?.fingerprint !== l.fingerprint) await yeses.record(product, "lock", id, l.fingerprint, by);
  };
  // A file whose undo history has been moved to Postgres, as it was then (the same file, size and
  // time): it isn't read again for history until it changes.
  const adopted = new Map<string, string>();
  const boardFile = async (file: string): Promise<string> => {
    const sig = fileSig(file);
    if (adopted.get(file) === sig) return file;
    await adoptHistory(file, boardHistory);
    adopted.set(file, fileSig(file));
    return file;
  };
  const repoOf = async (product: string): Promise<string> => {
    const r = await db.one("select dir from products where id = ?", product);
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
        return { id: c.id, text: c.text, anchor: null, status, confirmedExcerpt: lock?.excerpt ?? null, currentExcerpt: null, ...(lock?.confirmedAt ? { confirmedOn: lock.confirmedAt } : {}), ...timeOf(c) };
      });

  const verify = async (t: TruthFiles, record: boolean, web: Outside): Promise<Claim[]> => {
    const out: Claim[] = [];
    for (const c of t.claims.filter((x) => x.kind === "fact")) out.push(await verifyOne(t, c, record, web));
    return out;
  };
  const verifyOne = async (t: TruthFiles, c: RawClaim, record: boolean, web: Outside): Promise<Claim> => {
      const anchor = parseAnchor(c.source, t.repo);
      const locked = t.lock[c.id] ?? null;
      const now = anchor ? readAnchor(t.repo, anchor, web.web, web.stripe) : null;
      const seen = record ? await db.one("select fingerprint from truth_claims_seen where product = ? and claim_id = ?", t.product, c.id) : undefined;
      let status: ClaimStatus;
      const unchecked = now && (now.found ? now.unchecked : now.unchecked ? now.why : undefined);
      if (now && !now.found && now.unchecked) {
        const last = seen ? str(seen.fingerprint) : null;
        status = !locked ? "unverified" : !last || last === locked.fingerprint ? "verified" : last === "missing" ? "removed" : "stale";
      } else if (!anchor || !locked) status = now && !now.found ? "removed" : "unverified";
      else if (!now?.found) status = "removed";
      else status = now.fingerprint === locked.fingerprint || addressLock(anchor, locked.fingerprint) ? "verified" : "stale";

      const claim: Claim = { id: c.id, text: c.text, anchor, status, confirmedExcerpt: locked?.excerpt ?? null, currentExcerpt: now?.found ? now.excerpt : null, ...(locked?.confirmedAt ? { confirmedOn: locked.confirmedAt } : {}), ...(unchecked ? { unchecked } : {}), ...timeOf(c) };
      if (!record || (now && !now.found && now.unchecked)) return claim;
      const seenKey = now?.found ? now.fingerprint : "missing";
      // Two readers at once see the first sighting once: the insert keeps the first and the second
      // changes nothing, as when reads ran one after another.
      if (!seen) await db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict (product, claim_id) do nothing", t.product, c.id, seenKey);
      else if (str(seen.fingerprint) !== seenKey) {
        // Only the reader that moves the fingerprint raises the change, so it's raised exactly once.
        const moved = await db.run("update truth_claims_seen set fingerprint = ? where product = ? and claim_id = ? and fingerprint = ?", seenKey, t.product, c.id, str(seen.fingerprint));
        if (moved.changes && (status === "stale" || status === "removed")) await events.emit({ type: "CodeClaimChanged", product: t.product, claimId: c.id, status, text: c.text });
      }
      return claim;
  };

  // A fact proven by code needs no one's click: the first time Tract finds its proof, that proof
  // is what the fact is checked against from then on, and the commit check guards it. Facts only
  // docs back (README, llms.txt) still wait for a person, because docs can say anything.
  // A page's proof is locked to the first snapshot Tract reads of it, and so is a lock from before
  // pages were read (it held only the address).
  const lockCodeFacts = (t: TruthFiles, web: Outside): TruthFiles => {
    const fresh = t.claims.flatMap((c) => {
      if (c.kind !== "fact") return [];
      const anchor = parseAnchor(c.source);
      const lock = t.lock[c.id];
      if ((lock && !addressLock(anchor, lock.fingerprint)) || !anchor || writtenOnly({ anchor })) return [];
      const now = readAnchor(t.repo, anchor, web.web, web.stripe);
      // A price whose read is old or failed isn't locked to: the first lock is a price Stripe just said.
      if (anchor.kind === "stripe" && now.found && now.unchecked) return [];
      return now.found ? [[c.id, { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() }] as const] : [];
    });
    if (!fresh.length) return t;
    writeLock(t, { ...t.lock, ...Object.fromEntries(fresh) });
    return readTruth(t.repo);
  };

  const toOffer = async (t: TruthFiles, record: boolean, web: Outside): Promise<Offer> => {
    const claims = await verify(t, record, web);
    return {
      product: t.product,
      name: t.name,
      primaryPromise: t.message,
      pillars: t.pillars,
      audiences: t.audiences,
      offer: t.offer,
      price: t.price,
      gtms: t.gtms,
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
  // Stripe prices come from the store (only read, never written) unless given.
  const inspect = async (repo: string, web?: WebProof, stripe?: StripeProof): Promise<Offer> => {
    const t = readTruth(repo);
    return toOffer(t, false, { web, stripe: stripe ?? (await readPrices(t.product, pricesOf(t), ports.stripe)) });
  };
  // The pages and prices a repo's facts rest on, as the store knows them now.
  const outsideOf = async (t: TruthFiles): Promise<Outside> => ({ web: await readPages(pagesOf(t), ports.web), stripe: await readPrices(t.product, pricesOf(t), ports.stripe) });
  const pagesNow = (repo: string): Promise<Outside> => outsideOf(readTruth(repo));

  // The file read once with the pages its facts rest on, then brought forward (old suggestion sets,
  // code facts locked) with nothing awaited in between. The first read is used again when the file
  // is just as it was (the same file, size and time), so a read parses it as few times as before.
  const current = async (repo: string): Promise<{ t: TruthFiles; web: Outside }> => {
    await boardFile(findTract(repo));
    const before = fileSig(findTract(repo));
    const first = readTruth(repo);
    const web = await outsideOf(first);
    await adoptVersions(first.dir);
    const t = fileSig(first.dir) === before ? first : readTruth(repo);
    await baseline(t);
    const locked = lockCodeFacts(t, web);
    if (locked !== t) await noteLocks(t.product, t.lock, locked.lock, "tract");
    return { t: locked, web };
  };

  // Files from before pages hold other plans as versions. Claude's suggestions are applied now,
  // each as one change you can undo; a version a person made becomes a GTM of its own (a page).
  // Then the versions go.
  const adoptVersions = async (file: string): Promise<void> => {
    const d = readDoc(file);
    if (!Object.keys(d.versions).length) return;
    for (const [name, v] of Object.entries(d.versions)) if (v.by !== "you") await applyByAgent(file, boardHistory, v.board as Architecture, v.by, v.description || name);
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

  const register = async (repo: string): Promise<Offer> => {
    const { t, web } = await current(repo);
    await db.run(
      `insert into products (id, name, dir, truth_version) values (?, ?, ?, ?)
       on conflict(id) do update set name = excluded.name, dir = excluded.dir, truth_version = excluded.truth_version`,
      t.product,
      t.name,
      repo,
      t.version,
    );
    return toOffer(t, true, web);
  };

  const commitRule: ProductTruth["commitRule"] = async (product, rule, source = "human") => {
    const t = readTruth(await repoOf(product));
    const same = t.rules.find((r) => r.scope === rule.scope && r.kind === rule.kind && r.value.toLowerCase() === rule.value.toLowerCase());
    if (same) return same;
    const n = Math.max(0, ...t.rules.map((r) => Number(/^r(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1;
    const next: StrategyRule = { id: `r${n}`, scope: rule.scope, kind: rule.kind, value: rule.value.trim(), source, version: 1 };
    writeRules(t, [...t.rules, next]);
    await events.emit({ type: "HumanRuleUpdated", product, ruleId: next.id, version: next.version });
    return next;
  };

  // Where the file is; what it says is read by whoever reads it next.
  const fileOf = async (product: string): Promise<string> => findTract(await repoOf(product));
  // The file, its old undo history moved to Postgres first: every board read and write starts here.
  const boardOf = async (product: string): Promise<string> => boardFile(await fileOf(product));
  const architecture: ProductTruth["architecture"] = async (product) => readProduction(await boardOf(product));

  const evidence: ProductTruth["evidence"] = async (product) => {
    const m = new Map<string, number[]>();
    for (const r of await db.all("select node_id, signal_id from arch_evidence where product = ? order by signal_id, node_id", product)) m.set(str(r.node_id), [...(m.get(str(r.node_id)) ?? []), num(r.signal_id)]);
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
    // A Stripe price can't be read from here: it's checked the next time the person's Stripe is read.
    if (!now.found && !(anchor?.kind === "stripe" && now.unchecked)) throw new GtmError(`The new proof isn't in the code (${proof}: ${now.why}). Ask Claude to look again.`, 422, "anchor_missing");
  };

  // A change is checked when it's proposed and again when it's accepted (the file may have moved
  // on): the claim is there (or it's new, with what its kind needs), and its proof is real.
  // `missing`: evidence ids the store doesn't have (missingEvidence, looked up before the file is read).
  const checkChange = (t: TruthFiles, c: ClaimChange, missing: number[]): void => {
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
    need(!missing.length, `No evidence ${missing.join(", ")}. Use ids from get_evidence or get_signals.`);
  };
  const missingEvidence = async (c: ClaimChange): Promise<number[]> => {
    const has = ports.evidence;
    if (!has || c.drop) return [];
    const ids = c.evidence ?? [];
    const found = await Promise.all(ids.map((id) => has(id)));
    return ids.filter((_, i) => !found[i]);
  };

  // After a fact's words or proof change, or it goes, it's checked from scratch, like a new one.
  const revised = async (product: string, claimId: string, dropped: boolean, was: string): Promise<void> => {
    await db.run("delete from truth_claims_seen where product = ? and claim_id = ?", product, claimId);
    await events.emit({ type: "ClaimRevised", product, claimId, dropped, was });
  };

  const dropClaim = async (product: string, claimId: string, except = 0, by = "you"): Promise<void> => {
    const t = readTruth(await repoOf(product));
    const was = rawClaim(t, claimId).text;
    dropClaimVersion(t, claimId, by);
    // Other suggestions about a claim that's gone have nothing left to change.
    await db.run("update truth_proposals set status = 'rejected', decided_at = tract_now() where product = ? and kind in ('fact', 'claim') and status = 'open' and payload::jsonb ->> 'claim' = ? and id != ?", product, claimId, except);
    await revised(product, claimId, true, was);
  };

  // Lock a decision on its words: only a person does (accepting one is that person's yes).
  const lockDecision = (t: TruthFiles, claimId: string): void => {
    const raw = rawClaim(t, claimId);
    writeLock(t, { ...t.lock, [claimId]: { fingerprint: wordsPrint(raw.text), excerpt: raw.text, confirmedAt: new Date().toISOString() } });
  };

  const applyClaim = async (product: string, c: ClaimChange, proposal: number, by: string): Promise<void> => {
    const repo = await repoOf(product);
    if (c.drop) {
      // Already gone (a person dropped it by hand): there's nothing left to do.
      if (!readTruth(repo).claims.some((x) => x.id === c.claim)) return;
      await dropClaim(product, c.claim, proposal, by);
      return;
    }
    const missing = await missingEvidence(c);
    const web = await pagesNow(repo);
    const t = readTruth(repo);
    checkChange(t, c, missing);
    const before = t.claims.find((x) => x.id === c.claim);
    const subject = c.subject ? (findSubject(readSubjects(t.dir), c.subject)?.id ?? c.subject) : undefined;
    supersedeClaim(t, c.claim, { says: c.text, proof: c.proof, kind: c.kind, evidence: c.evidence, value: c.value, unit: c.unit, confidence: c.confidence, subject, by });
    const after = readTruth(repo);
    if ((c.kind ?? before?.kind) === "decision") lockDecision(after, c.claim);
    else lockCodeFacts(after, web);
    if (before) await revised(product, c.claim, false, before.text);
  };

  // Both are subjects, of the same kind. Checked when proposed and again when accepted.
  const checkMerge = async (product: string, m: z.output<typeof SubjectMerge>): Promise<{ from: Subject; into: Subject; file: string }> => {
    const file = await fileOf(product);
    const subjects = readSubjects(file);
    const from = findSubject(subjects, m.from);
    const into = findSubject(subjects, m.into);
    const ids = subjects.map((x) => x.id).join(", ") || "none yet";
    if (!from) throw new GtmError(`No subject "${m.from}". Subjects: ${ids}.`, 404, "unknown_subject");
    if (!into) throw new GtmError(`No subject "${m.into}". Subjects: ${ids}.`, 404, "unknown_subject");
    if (from.id === into.id) throw new GtmError(`"${m.from}" was already folded into "${into.id}".`, 409, "same_subject");
    if (from.kind !== into.kind) throw new GtmError(`"${from.name}" is ${aSubjectKind(from.kind)} and "${into.name}" is ${aSubjectKind(into.kind)}: only two of the same kind can be one.`, 422, "subject_kind");
    return { from, into, file };
  };

  const mergeSubjects = async (product: string, a: string, b: string, except = 0): Promise<Subject> => {
    const { from, into, file } = await checkMerge(product, SubjectMerge.parse({ from: a, into: b }));
    const left = mergeSubjectsIn(file, from.id, into.id);
    // The boards undo would bring back point at the subject that's left too.
    await boardHistory.rewrite(product, (b) => ({ ...b, nodes: moveSubject(b.nodes, from.id, into.id) }));
    // Other suggestions to fold the subject that's gone have nothing left to do.
    await db.run("update truth_proposals set status = 'rejected', decided_at = tract_now() where product = ? and kind = 'subject' and status = 'open' and (payload::jsonb ->> 'from' = ? or payload::jsonb ->> 'into' = ?) and id != ?", product, from.id, from.id, except);
    return left;
  };

  // Re-read every time: edits in the repo show up at once.
  // A read: no registering. Bringing old suggestion sets forward and checking facts the code
  // proves happen once, the first time a file has them; after that a read writes nothing.
  const offer: ProductTruth["offer"] = async (product) => {
    const { t, web } = await current(await repoOf(product));
    return toOffer(t, true, web);
  };

  return {
    register,
    repoOf,
    inspect,
    fileOf,
    async setBet(product, bet) {
      const repo = await repoOf(product);
      const t = readTruth(repo);
      writeBet(t, bet ? withHistory((await toOffer(t, false, {})).bet, bet) : null);
      return register(repo);
    },
    offer,
    list: async () => (await db.all("select id, name, dir from products order by name, id")).map((r) => ({ id: str(r.id), name: str(r.name), dir: str(r.dir) })),
    async forget(product) {
      await db.run("delete from products where id = ?", product);
    },

    rewordClaim: async (product, claimId, text, by = "app") => {
      const repo = await repoOf(product);
      const before = readTruth(repo).lock;
      await applyClaim(product, ClaimChange.parse({ claim: claimId, text }), 0, "you");
      await noteLocks(product, before, readTruth(repo).lock, by);
    },

    async confirmClaim(product, claimId, by = "app") {
      const repo = await repoOf(product);
      const web = await pagesNow(repo);
      const t = readTruth(repo);
      const raw = t.claims.find((c) => c.id === claimId);
      if (!raw) throw new GtmError(`No fact "${claimId}" in the .tract file.`, 404, "unknown_claim");
      if (raw.kind === "decision") {
        lockDecision(t, claimId);
        await noteLocks(product, t.lock, readTruth(t.repo).lock, by);
        const d = (await toOffer(readTruth(t.repo), true, web)).held.find((c) => c.id === claimId);
        if (!d) throw new GtmError("Claim vanished while locking.", 500);
        return d;
      }
      if (raw.kind !== "fact") throw new GtmError(`"${claimId}" is a ${raw.kind}: only facts are confirmed and decisions locked.`, 422, "not_a_fact");
      const anchor = parseAnchor(raw.source, t.repo);
      if (!anchor) throw new GtmError(`Fact "${claimId}" has no proof. Add proof: path#phrase to it first.`, 422, "no_anchor");
      const now = readAnchor(t.repo, anchor, web.web, web.stripe);
      if (!now.found) throw new GtmError(now.unchecked ? `Can't confirm "${claimId}" yet: ${now.why}. Try again in a moment.` : `Can't confirm "${claimId}": ${now.why}. Fix its proof in the .tract file.`, 422, "anchor_missing");
      writeLock(t, { ...t.lock, [claimId]: { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() } });
      await yeses.record(product, "lock", claimId, now.fingerprint, by);
      await db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict (product, claim_id) do update set fingerprint = excluded.fingerprint", product, claimId, now.fingerprint);
      const claim = (await toOffer(readTruth(t.repo), true, web)).claims.find((c) => c.id === claimId);
      if (!claim) throw new GtmError("Claim vanished while confirming.", 500);
      return claim;
    },

    dropClaim: (product, claimId, by) => dropClaim(product, claimId, 0, by),
    claimHistory: async (product, claimId) => claimHistory(await fileOf(product), claimId),
    async recordBelief(product, claimId, text, by, confidence) {
      const t = readTruth(await repoOf(product));
      const was = t.claims.find((c) => c.id === claimId);
      if (was && was.kind !== "belief") throw new GtmError(`"${claimId}" is a ${was.kind}, not a belief.`, 409, "claim_kind");
      if (!text.trim() || (was && was.text === text.trim() && was.by === by && (!confidence || was.confidence === confidence))) return;
      supersedeClaim(t, claimId, { says: text, kind: "belief", by, ...(confidence ? { confidence } : {}) });
    },

    commitRule,

    async propose(product, kind, payload, rationale, by, o) {
      const repo = await repoOf(product);
      // Checked now, so an agent hears at once about a claim that isn't there, a proof that isn't in
      // the code, or a proposal missing what it needs. A fact change is a claim change.
      const claimChange = kind === "fact" || kind === "claim" ? ClaimChange.parse(payload) : null;
      if (claimChange) checkChange(readTruth(repo), claimChange, await missingEvidence(claimChange));
      const merge = kind === "subject" ? SubjectMerge.parse(payload) : null;
      if (merge) {
        const { from, into } = await checkMerge(product, merge);
        merge.from = from.id;
        merge.into = into.id;
      }
      const offerChange = kind === "offer" ? OfferChange.parse(payload) : null;
      // A GTM or group of buyers that isn't there is refused now, not when a person accepts it.
      if (offerChange?.gtm) applyOfferFields(structuredClone(readDoc(findTract(repo))), offerChange);
      const body = claimChange ?? merge ?? offerChange ?? RuleChange.parse(payload);
      const made = await db.one("insert into truth_proposals (product, kind, payload, rationale, proposed_by, run) values (?, ?, ?, ?, ?, ?) returning *", product, kind, JSON.stringify(body), rationale, by, o?.run ?? null);
      return toProposal(made as Record<string, unknown>);
    },

    proposals: async (product) => (product ? await db.all("select * from truth_proposals where product = ? order by id desc", product) : await db.all("select * from truth_proposals order by id desc")).map((r) => toProposal(r)),

    architecture,
    async saveProduction(product, a, base) {
      writeProduction(await boardOf(product), a, base);
      return architecture(product);
    },
    applyByAgent: async (product, a, by, why, o) => applyByAgent(await boardOf(product), boardHistory, a, by, why, o),
    history: async (product) => listHistory(await boardOf(product), boardHistory),
    async undo(product, at) {
      const file = await boardOf(product);
      await undoAgent(file, boardHistory, at);
      // A fork undone with its run takes the copy it made, and its race marks, with it.
      await sweepRaces({ db, product, file, history: boardHistory });
      return readProduction(file);
    },
    keep: async (product, at, by = "app") => {
      await keepChange(await boardOf(product), boardHistory, at);
      await yeses.record(product, "keep_change", at, "", by);
    },
    yeses,
    async unexplained(repo) {
      const d = readDoc(findTract(repo));
      // Any checkout of a product this store knows (a worktree too) is held to the same records.
      if (!(await yeses.seen(d.product))) return null;
      return unexplained(d, await yeses.list(d.product));
    },
    async adopt(repo, by) {
      const d = readDoc(findTract(repo));
      const open = unexplained(d, await yeses.list(d.product)).map((u) => u.yes);
      for (const y of open) await yeses.record(d.product, y.kind, y.subject, y.print, by);
      return open;
    },
    rev: async (product) => revOf(await fileOf(product)),
    applyOps: async (product, batch, o) => applyOpsBy(await boardOf(product), boardHistory, batch, o),
    pages: async (product) => listPages(await boardOf(product)),
    openPage: async (product, id) => openPage(await boardOf(product), id),
    addPage: async (product, name, copy) => addPage(await boardOf(product), name, copy),
    renamePage: async (product, id, name) => renamePage(await fileOf(product), id, name),
    async removePage(product, id) {
      const file = await boardOf(product);
      removePage(file, id);
      // A GTM that's gone takes its undo history with it, so a new one with its name starts clean.
      await boardHistory.drop(readDoc(file).product, id);
    },
    setGtmOffer: async (product, gtm, fields) => writeOfferFields(readTruth(await repoOf(product)), { ...fields, gtm }),
    async boards(product) {
      const d = readDoc(await fileOf(product));
      const out: Record<string, Architecture> = { [d.page]: d.board };
      for (const p of d.pages) if (p.id !== d.page) out[p.id] = p.board ?? { nodes: [] };
      return out;
    },
    subjects: async (product) => readSubjects(await fileOf(product)),
    mergeSubjects: (product, a, b) => mergeSubjects(product, a, b),
    addSubjects: async (product, add) => addSubjects(await fileOf(product), add),
    async linkEvidence(product, nodeId, signalId) {
      await db.run("insert into arch_evidence (product, node_id, signal_id) values (?, ?, ?) on conflict do nothing", product, nodeId, signalId);
    },
    async unlinkEvidence(product, nodeId, signalId) {
      await db.run("delete from arch_evidence where product = ? and node_id = ? and signal_id = ?", product, nodeId, signalId);
    },
    evidence,

    async decide(id, decision, by = "app") {
      const r = await db.one("select * from truth_proposals where id = ?", id);
      if (!r) throw new GtmError(`No proposal ${id}.`, 404);
      const p = toProposal(r);
      if (p.status !== "open") throw new GtmError("Already decided.", 409, "decided");
      const repo = await repoOf(p.product);
      const locks = readTruth(repo).lock;
      if (decision === "accepted") {
        if (p.kind === "rule") {
          const { scope, kind, value } = p.payload as { scope?: RuleScope; kind?: RuleKind; value?: string };
          if (!scope || !kind || !value) throw new GtmError("This rule proposal is incomplete.", 422);
          await commitRule(p.product, { scope, kind, value }, "signal");
        } else if (p.kind === "fact" || p.kind === "claim") {
          await applyClaim(p.product, ClaimChange.parse(p.payload), p.id, p.proposedBy || "you");
        } else if (p.kind === "subject") {
          const m = SubjectMerge.parse(p.payload);
          await mergeSubjects(p.product, m.from, m.into, p.id);
        } else {
          writeOfferFields(readTruth(await repoOf(p.product)), OfferChange.parse(p.payload));
        }
      }
      await db.run("update truth_proposals set status = ?, decided_at = tract_now() where id = ?", decision, id);
      if (decision === "accepted") {
        await noteLocks(p.product, locks, readTruth(repo).lock, by);
        await yeses.record(p.product, "accept", String(id), p.kind, by);
      }
      return { ...p, status: decision };
    },
  };
};
