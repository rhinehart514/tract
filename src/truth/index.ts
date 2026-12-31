// Product Truth: what you sell and who it's for, read live from each product's
// committed .tract file. It owns the Offer aggregate, claim verification against
// code, strategy rules, and proposals. Agents can propose; only a person commits.

import type { Part, Taking } from "../core/forks.ts";
import { z } from "zod";
import { withHistory } from "../core/bet.ts";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { CLAIM_KINDS, CONFIDENCES, RULE_KINDS, type Architecture, type Bet, type PageInfo, type BoardChange, type Claim, type ClaimStatus, type ClaimVersion, type Confidence, type Offer, type Proposal, type RuleKind, type RuleScope, type StrategyRule } from "../core/types.ts";
import { recordYes } from "./yeses.ts";
import { GtmError } from "../shared/errors.ts";
import type { EventBus } from "../shared/events.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { writtenOnly } from "../core/claimtext.ts";
import { addressFingerprint, parseAnchor, readAnchor, type WebProof, type WebRead } from "./anchors.ts";
import { applyByAgent, arrangeByAgent, keepChange, type Arrangement, listAllHistory, listHistory, readProduction, undoAgent, writeProduction } from "./architecture.ts";
import { teammateName } from "./team.ts";
import { checkLine, checkMission, LineIn, MissionIn, setLine, setMission, turnDownLine } from "./becoming.ts";
import { addPage, listPages, mergedPages, mergePage, openPage, removePage, renamePage, startBranch, takeWords, takingsIn, undoOnPage, writePrediction, type BranchDraft } from "./pages.ts";
import { logTouch, touchesOn, type TouchLine } from "./files.ts";
import { addSubjects, claimHistory, dropClaimVersion, findTract, mergeSubjectsIn, readDoc, readSubjects, readTruth, supersedeClaim, updateDoc, writeBet, writeLock, writeOfferFields, applyOfferFields, writeRules, type RawClaim, type TruthFiles } from "./files.ts";
import { findSubject } from "../core/subjects.ts";
import { foldAccents, slugify } from "../core/text.ts";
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

// The words a person locked a decision on.
const wordsPrint = (text: string): string => createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);

// The board an agent sent, without what it named in `remove`. Sent with none of the cards already there,
// it only adds to them. Otherwise it's the whole board, and a card (not the person's, which stay anyway)
// or a frame that's missing and wasn't named stops it, with the ids, before the board is written.
const leavingOut = (now: Architecture, sent: Architecture, remove: string[]): Architecture => {
  const gone = new Set(remove);
  const cards = new Set(sent.nodes.map((n) => n.id));
  const held = sent.frames ?? now.frames ?? [];
  const lostCards = now.nodes.filter((n) => n.by === "claude" && !cards.has(n.id) && !gone.has(n.id));
  const lostFrames = (now.frames ?? []).filter((f) => !held.some((h) => h.id === f.id) && !gone.has(f.id));
  const missing = [...lostCards, ...lostFrames];
  const adds = !now.nodes.some((n) => cards.has(n.id));
  if (missing.length && !adds)
    throw new GtmError(`The board has ${missing.map((x) => `${x.id} (${x.label})`).join(", ")}, which you left out. Someone may have added ${missing.length === 1 ? "it" : "them"} since you read the board. The board is as it was. Read it again (look with kind "card") and send ${missing.length === 1 ? "it" : "them"} back too, or name what you mean to take away in remove.`, 409, "left_out");
  const frames = [...held, ...lostFrames].filter((f) => !gone.has(f.id));
  return { ...sent, nodes: [...sent.nodes, ...lostCards].filter((n) => !gone.has(n.id)), edges: sent.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)), ...(sent.frames || now.frames ? { frames } : {}) };
};

export interface ProductTruth {
  register(repo: string): Promise<Offer>;
  // Read-only: the offer as the repo's .tract file says, with nothing written anywhere. Facts proven
  // by a page are only checked when `web` is given (`tract check --web`).
  inspect(repo: string, web?: WebProof): Promise<Offer>;
  offer(product: string): Promise<Offer>;
  list(): Promise<{ id: string; name: string; dir: string }[]>;
  // Stop tracking a product: its row goes; its repo and its .tract file are left alone.
  forget(product: string): Promise<void>;
  // Human-only commands.
  confirmClaim(product: string, claimId: string): Promise<Claim>;
  // A person writes a fact themselves (`tract facts add`): its words and the place in the code that
  // proves it, which must be there now. Their writing it is their yes. Returns the new fact's id.
  addFact(product: string, text: string, proof: string): Promise<Claim>;
  // A person points a fact at a new place (`tract facts move`): a path alone keeps its words.
  moveProof(product: string, claimId: string, to: string): Promise<Claim>;
  // Take a fact out of the .tract file: its current version ends; its history stays.
  dropClaim(product: string, claimId: string, by?: string): Promise<void>;
  // Every version a claim has had, oldest first (the current one last, with until null).
  claimHistory(product: string, claimId: string): Promise<ClaimVersion[]>;
  // An agent's own read, kept as a belief by that agent (Claude's brief on a card). A new one
  // supersedes the last; the same words again change nothing.
  recordBelief(product: string, claimId: string, text: string, by: string, confidence?: Confidence): Promise<void>;
  commitRule(product: string, rule: { scope: RuleScope; kind: RuleKind; value: string }, source?: StrategyRule["source"]): Promise<StrategyRule>;
  decide(proposalId: number, decision: "accepted" | "rejected"): Promise<Proposal>;
  // Agents and people can propose.
  propose(product: string, kind: Proposal["kind"], payload: Record<string, unknown>, rationale: string, by: string): Promise<Proposal>;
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
  // `remove`: the ids it means to take away. Given, a card or frame it leaves out without naming is refused:
  // it may be one another agent added since this one read the board.
  applyByAgent(product: string, a: Architecture, by: string, why: string, o?: { run?: string; settled?: boolean; remove?: string[] }): Promise<BoardChange>;
  // Claude moving cards and frames because the person asked; any card, words untouched.
  arrangeByAgent(product: string, a: Arrangement, by: string, why: string, o?: { run?: string }): Promise<BoardChange>;
  history(product: string): Promise<BoardChange[]>;
  // Every GTM's changes, newest first, each with its page: what a run did across a fork.
  histories(product: string): Promise<BoardChange[]>;
  undo(product: string, at: string): Promise<Architecture>;
  // Undo a change on any GTM, open or not; the open one stays open.
  undoOn(product: string, page: string, at: string): Promise<void>;
  // Keep one of Claude's changes, on any GTM: it stops being marked, in every window.
  keep(product: string, at: string): Promise<void>;
  // The GTMs in the product's file (its pages) and the one that's open. The board is the open one's.
  pages(product: string): Promise<{ pages: PageInfo[]; page: string }>;
  openPage(product: string, id: string): Promise<void>;
  addPage(product: string, name: string, copy: boolean): Promise<string>;
  // A branch drafted from main with one change and one card of its own to find people for; main stays open.
  startBranch(product: string, draft: BranchDraft): Promise<{ page: string; card: string; changes: "buyer" | "promise" | "price" | "version" }>;
  // The person writes a branch's prediction, open or not.
  writePrediction(product: string, page: string, p: { says: string; test: { by: string; pass: string } }): Promise<void>;
  renamePage(product: string, id: string, name: string): Promise<void>;
  removePage(product: string, id: string): Promise<void>;
  // Branches merged into main, by page id. Merging is a person's call (adr 0023, 0053).
  merged(product: string): Promise<Record<string, { on: string; why: string }>>;
  mergePage(product: string, id: string, on: string, why: string, parts?: Part[]): Promise<void>;
  // What taking a branch in (or an approach's own words, with no branch) would change on main.
  takings(product: string, id: string | null, theirs?: Partial<Record<Part, string>>): Promise<Taking[]>;
  // The person's call: an approach that isn't a branch, taken into main.
  takeWords(product: string, values: Partial<Record<Part, string>>): Promise<void>;
  // First touches sent by the team, from the file's log: one line each, no recipient. `logTouch` adds
  // this person's; `touches` reads a day's, with who on this computer is "me".
  logTouch(product: string, on: string, community: string): Promise<void>;
  touches(product: string, on: string): Promise<{ lines: TouchLine[]; me: string }>;
  // Human-only: a GTM's own promise, price, offer line or groups of buyers. Empty takes one back.
  setGtmOffer(product: string, gtm: string, fields: z.output<typeof GtmOfferEdit>): Promise<void>;
  // Every GTM's board by page id: copy on a GTM finds its card there.
  boards(product: string): Promise<Record<string, Pick<Architecture, "nodes" | "edges">>>;
  // The real things this product's GTM is about (audiences, rivals, partners, channels, markets).
  subjects(product: string): Promise<Subject[]>;
  // A person's call: fold one subject into another. Every reference moves; the history is kept.
  mergeSubjects(product: string, from: string, into: string): Promise<Subject>;
  // New subjects by hand (a channel, a market); ids already taken are left alone. Returns the ids added.
  addSubjects(product: string, subjects: Subject[]): Promise<string[]>;
  linkEvidence(product: string, nodeId: string, signalId: number): Promise<void>;
  unlinkEvidence(product: string, nodeId: string, signalId: number): Promise<void>;
  evidence(product: string): Promise<Map<string, number[]>>;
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
  web?: (url: string) => Promise<WebRead>;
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

// A lock on a page from before pages were read: it holds the address, not what the page said.
const addressLock = (anchor: ReturnType<typeof parseAnchor>, fingerprint: string): boolean => anchor?.kind === "url" && fingerprint === addressFingerprint(anchor.url);

export const createProductTruth = (db: Sql, events: EventBus, ports: TruthPorts = {}): ProductTruth => {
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
    ...(c.reworded ? { reworded: true as const } : {}),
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

  const verify = async (t: TruthFiles, record: boolean, web: WebProof | undefined): Promise<Claim[]> => {
    const out: Claim[] = [];
    for (const c of t.claims.filter((x) => x.kind === "fact")) out.push(await verifyOne(t, c, record, web));
    return out;
  };
  const verifyOne = async (t: TruthFiles, c: RawClaim, record: boolean, web: WebProof | undefined): Promise<Claim> => {
      const anchor = parseAnchor(c.source);
      const locked = t.lock[c.id] ?? null;
      const now = anchor ? readAnchor(t.repo, anchor, web) : null;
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
  const lockCodeFacts = (t: TruthFiles, web: WebProof | undefined): TruthFiles => {
    const fresh = t.claims.flatMap((c) => {
      // New words on an old proof wait for a person: finding the proof says nothing about the words.
      if (c.kind !== "fact" || c.reworded) return [];
      const anchor = parseAnchor(c.source);
      const lock = t.lock[c.id];
      if ((lock && !addressLock(anchor, lock.fingerprint)) || !anchor || writtenOnly({ anchor })) return [];
      const now = readAnchor(t.repo, anchor, web);
      return now.found ? [[c.id, { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() }] as const] : [];
    });
    if (!fresh.length) return t;
    writeLock(t, { ...t.lock, ...Object.fromEntries(fresh) });
    return readTruth(t.repo);
  };

  const toOffer = async (t: TruthFiles, record: boolean, web: WebProof | undefined): Promise<Offer> => {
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
  const inspect = (repo: string, web?: WebProof): Promise<Offer> => toOffer(readTruth(repo), false, web);
  // The pages a repo's facts rest on, as the store knows them now.
  const pagesNow = (repo: string): Promise<WebProof | undefined> => readPages(pagesOf(readTruth(repo)), ports.web);

  // The file read once with the pages its facts rest on, then brought forward (old suggestion sets,
  // code facts locked) with nothing awaited in between. The first read is used again when the file
  // is just as it was (the same file, size and time), so a read parses it as few times as before.
  const current = async (repo: string): Promise<{ t: TruthFiles; web: WebProof | undefined }> => {
    const before = fileSig(findTract(repo));
    const first = readTruth(repo);
    const web = await readPages(pagesOf(first), ports.web);
    adoptVersions(first.dir);
    const t = fileSig(first.dir) === before ? first : readTruth(repo);
    return { t: lockCodeFacts(t, web), web };
  };

  // Files from before pages hold other plans as versions. Claude's suggestions are applied now,
  // each as one change you can undo; a version a person made becomes a GTM of its own (a page).
  // Then the versions go.
  const adoptVersions = (file: string): void => {
    const d = readDoc(file);
    if (!Object.keys(d.versions).length) return;
    for (const [name, v] of Object.entries(d.versions)) if (v.by !== "you") applyByAgent(file, v.board, v.by, v.description || name);
    updateDoc(file, (x) => {
      const mine = Object.entries(x.versions).filter(([, v]) => v.by === "you");
      if (mine.length) {
        const pages = x.pages.length ? x.pages : [{ id: x.page, name: "Main" }];
        const taken = new Set(pages.map((p) => p.id));
        for (const [name, v] of mine) {
          let id = slugify(foldAccents(name), Infinity) || "gtm";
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
  const architecture: ProductTruth["architecture"] = async (product) => readProduction(await fileOf(product));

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
  // The agent proposing hears what to do itself; the person accepting is told to ask the agent.
  const proofFound = (t: TruthFiles, proof: string, proposing: boolean): void => {
    const anchor = parseAnchor(proof);
    const now = anchor ? readAnchor(t.repo, anchor) : { found: false as const, why: "no proof" };
    if (!now.found) throw new GtmError(`The new proof isn't in the code (${proof}: ${now.why}). ${proposing ? "Give path#phrase with words that are in that file, read from the code." : "Ask Claude to look again."}`, 422, "anchor_missing");
  };

  // A person's own proof, said to them: what isn't where they pointed.
  const yoursFound = (t: TruthFiles, proof: string): void => {
    const a = parseAnchor(proof);
    if (!a || a.kind === "url") return;
    const now = readAnchor(t.repo, a);
    if (now.found) return;
    const why = a.kind === "phrase" && now.why === "phrase not found" ? `"${a.phrase}" isn't in ${a.path}. Use words that appear in that file, as they're written there.` : `${a.raw}: ${now.why}.`;
    throw new GtmError(why, 422, "anchor_missing");
  };

  // A change is checked when it's proposed and again when it's accepted (the file may have moved
  // on): the claim is there (or it's new, with what its kind needs), and its proof is real.
  // `missing`: evidence ids the store doesn't have (missingEvidence, looked up before the file is read).
  // `waiting`: when proposing, the open proposal that would add this claim, if one does.
  const checkChange = (t: TruthFiles, c: ClaimChange, missing: number[], o: { proposing: boolean; waiting?: number } = { proposing: false }): void => {
    const was = t.claims.find((x) => x.id === c.claim);
    const kind = c.kind ?? was?.kind;
    if (!was) {
      if (o.waiting !== undefined && (!c.kind || c.drop)) throw new GtmError(`“${c.claim}” isn't in the .tract file yet: it's waiting on the person (proposal #${o.waiting}). Change it after they decide.`, 409, "claim_waiting");
      if (!c.kind && !c.drop && o.proposing) throw new GtmError(`There's no claim “${c.claim}”. A new claim needs its kind (fact, belief, assumption or decision); to change one, use its id from get_offer.`, 422, "claim_incomplete");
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
    if (c.proof !== undefined) proofFound(t, c.proof, o.proposing);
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
    // Other suggestions to fold the subject that's gone have nothing left to do.
    await db.run("update truth_proposals set status = 'rejected', decided_at = tract_now() where product = ? and kind = 'subject' and status = 'open' and (payload::jsonb ->> 'from' = ? or payload::jsonb ->> 'into' = ?) and id != ?", product, from.id, from.id, except);
    return left;
  };

  const factNow = async (product: string, id: string): Promise<Claim> => {
    const c = (await offer(product)).claims.find((x) => x.id === id);
    if (!c) throw new GtmError("The fact vanished while it was written.", 500);
    return c;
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
      const prev = (await toOffer(t, false, undefined)).bet;
      // Each call carries who made it: a new one is this person's, an old one keeps its name.
      const named = bet ? { ...bet, log: bet.log.map((e, i) => (e.by ? e : i < (prev?.log.length ?? 0) ? { ...e, ...(prev?.log[i]?.by ? { by: prev.log[i].by } : {}) } : { ...e, by: teammateName(repo) })) } : null;
      writeBet(t, named ? withHistory(prev, named) : null);
      return register(repo);
    },
    offer,
    list: async () => (await db.all("select id, name, dir from products order by name, id")).map((r) => ({ id: str(r.id), name: str(r.name), dir: str(r.dir) })),
    async forget(product) {
      await db.run("delete from products where id = ?", product);
    },

    async confirmClaim(product, claimId) {
      const repo = await repoOf(product);
      const web = await pagesNow(repo);
      const t = readTruth(repo);
      const raw = t.claims.find((c) => c.id === claimId);
      if (!raw) throw new GtmError(`No fact "${claimId}" in the .tract file.`, 404, "unknown_claim");
      if (raw.kind === "decision") {
        lockDecision(t, claimId);
        await recordYes(db, product, "fact", claimId, wordsPrint(raw.text));
        const d = (await toOffer(readTruth(t.repo), true, web)).held.find((c) => c.id === claimId);
        if (!d) throw new GtmError("Claim vanished while locking.", 500);
        return d;
      }
      if (raw.kind !== "fact") throw new GtmError(`"${claimId}" is a ${raw.kind}: only facts are confirmed and decisions locked.`, 422, "not_a_fact");
      const anchor = parseAnchor(raw.source);
      if (!anchor) throw new GtmError(`Fact "${claimId}" has no proof. Add proof: path#phrase to it first.`, 422, "no_anchor");
      const now = readAnchor(t.repo, anchor, web);
      if (!now.found) throw new GtmError(now.unchecked ? `Can't confirm "${claimId}" yet: ${now.why}. Try again in a moment.` : `Can't confirm "${claimId}": ${now.why}. Fix its proof in the .tract file.`, 422, "anchor_missing");
      writeLock(t, { ...t.lock, [claimId]: { fingerprint: now.fingerprint, excerpt: now.excerpt, confirmedAt: new Date().toISOString() } });
      await db.run("insert into truth_claims_seen (product, claim_id, fingerprint) values (?, ?, ?) on conflict (product, claim_id) do update set fingerprint = excluded.fingerprint", product, claimId, now.fingerprint);
      // Where the yes came from, kept (not yet checked against the file: see src/truth/yeses.ts).
      await recordYes(db, product, "fact", claimId, now.fingerprint);
      const claim = (await toOffer(readTruth(t.repo), true, web)).claims.find((c) => c.id === claimId);
      if (!claim) throw new GtmError("Claim vanished while confirming.", 500);
      return claim;
    },

    async addFact(product, text, proof) {
      const t = readTruth(await repoOf(product));
      const base = slugify(text.split(/\s+/).slice(0, 5).join(" "), 40).replace(/-$/, "") || "fact";
      const taken = new Set(t.claims.map((c) => c.id));
      let id = base;
      for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
      const c = ClaimChange.safeParse({ claim: id, kind: "fact", text, proof });
      if (!c.success) throw new GtmError(c.error.issues.map((i) => i.message).join(" "), 422, "invalid");
      yoursFound(t, proof);
      await applyClaim(product, c.data, 0, "you");
      return factNow(product, id);
    },
    async moveProof(product, claimId, to) {
      const t = readTruth(await repoOf(product));
      const was = rawClaim(t, claimId.toLowerCase());
      if (was.kind !== "fact") throw new GtmError(`"${was.id}" is a ${was.kind}: only a fact has proof in the code.`, 422, "not_a_fact");
      const old = parseAnchor(was.source);
      const target = to.trim();
      // A path alone keeps what the proof pointed at in the old file.
      const proof = target.includes("#") || target.includes(":") || !old || old.kind === "url" || old.kind === "file" ? target : old.kind === "phrase" ? `${target}#${old.phrase}` : `${target}:${old.from}${old.to !== old.from ? `-${old.to}` : ""}`;
      if (/^https?:/i.test(proof)) throw new GtmError("Give the proof as a file in the repo: path#words.", 422, "invalid");
      yoursFound(t, proof);
      await applyClaim(product, { claim: was.id, proof }, 0, "you");
      return factNow(product, was.id);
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

    async propose(product, kind, payload, rationale, by) {
      const repo = await repoOf(product);
      // Checked now, so an agent hears at once about a claim that isn't there, a proof that isn't in
      // the code, or a proposal missing what it needs. A fact change is a claim change.
      const claimChange = kind === "fact" || kind === "claim" ? ClaimChange.parse(payload) : null;
      if (claimChange) {
        const waiting = await db.one("select id from truth_proposals where product = ? and kind in ('fact', 'claim') and status = 'open' and payload::jsonb ->> 'claim' = ? order by id limit 1", product, claimChange.claim);
        checkChange(readTruth(repo), claimChange, await missingEvidence(claimChange), { proposing: true, ...(waiting ? { waiting: num(waiting.id) } : {}) });
      }
      const merge = kind === "subject" ? SubjectMerge.parse(payload) : null;
      if (merge) {
        const { from, into } = await checkMerge(product, merge);
        merge.from = from.id;
        merge.into = into.id;
      }
      const offerChange = kind === "offer" ? OfferChange.parse(payload) : null;
      // A GTM or group of buyers that isn't there is refused now, not when a person accepts it.
      if (offerChange?.gtm) applyOfferFields(structuredClone(readDoc(findTract(repo))), offerChange);
      const line = kind === "line" ? LineIn.parse(payload) : null;
      if (line) checkLine(findTract(repo), line);
      const mission = kind === "mission" ? MissionIn.parse(payload) : null;
      if (mission) checkMission(findTract(repo), mission);
      const body = claimChange ?? merge ?? offerChange ?? line ?? mission ?? RuleChange.parse(payload);
      // The same proposal again (an agent's retry, a second pass) replaces the one still open: one
      // decision, with the newest reason, never two of the same.
      const same = await db.one("select id from truth_proposals where product = ? and kind = ? and status = 'open' and payload::jsonb = ?::jsonb order by id limit 1", product, kind, JSON.stringify(body));
      if (same) {
        const again = await db.one("update truth_proposals set rationale = ?, proposed_by = ? where id = ? returning *", rationale, by, Number(same.id));
        return toProposal(again as Record<string, unknown>);
      }
      // Only one line, and one mission, waits at a time: a better one takes the place of the last.
      if (line || mission) await db.run("delete from truth_proposals where product = ? and kind = ? and status = 'open'", product, kind);
      const made = toProposal((await db.one("insert into truth_proposals (product, kind, payload, rationale, proposed_by) values (?, ?, ?, ?, ?) returning *", product, kind, JSON.stringify(body), rationale, by)) as Record<string, unknown>);
      await events.emit({ type: "ProposalMade", product, proposal: made.id });
      return made;
    },

    proposals: async (product) => (product ? await db.all("select * from truth_proposals where product = ? order by id desc", product) : await db.all("select * from truth_proposals order by id desc")).map((r) => toProposal(r)),

    architecture,
    async saveProduction(product, a, base) {
      writeProduction(await fileOf(product), a, base);
      return architecture(product);
    },
    async applyByAgent(product, a, by, why, { remove, ...o } = {}) {
      const file = await fileOf(product);
      return applyByAgent(file, remove ? leavingOut(readProduction(file), a, remove) : a, by, why, o);
    },
    arrangeByAgent: async (product, a, by, why, o) => arrangeByAgent(await fileOf(product), a, by, why, o),
    history: async (product) => listHistory(await fileOf(product)),
    histories: async (product) => listAllHistory(await fileOf(product)),
    undoOn: async (product, page, at) => undoOnPage(await fileOf(product), page, at),
    undo: async (product, at) => undoAgent(await fileOf(product), at),
    keep: async (product, at) => keepChange(await fileOf(product), at),
    pages: async (product) => listPages(await fileOf(product)),
    openPage: async (product, id) => openPage(await fileOf(product), id),
    addPage: async (product, name, copy) => addPage(await fileOf(product), name, copy),
    startBranch: async (product, draft) => startBranch(await fileOf(product), draft),
    writePrediction: async (product, page, p) => writePrediction(await fileOf(product), page, p),
    merged: async (product) => mergedPages(await fileOf(product)),
    logTouch: async (product, on, community) => logTouch(await fileOf(product), { on, community, by: teammateName(await repoOf(product)) }),
    touches: async (product, on) => ({ lines: touchesOn(await fileOf(product), on), me: teammateName(await repoOf(product)) }),
    takings: async (product, id, theirs) => takingsIn(await fileOf(product), id, theirs),
    takeWords: async (product, values) => takeWords(await fileOf(product), values),
    async mergePage(product, id, on, why, parts) {
      mergePage(await fileOf(product), id, on, why, teammateName(await repoOf(product)), parts);
      await recordYes(db, product, "merge", id, on);
    },
    renamePage: async (product, id, name) => renamePage(await fileOf(product), id, name),
    removePage: async (product, id) => removePage(await fileOf(product), id),
    setGtmOffer: async (product, gtm, fields) => writeOfferFields(readTruth(await repoOf(product)), { ...fields, gtm }),
    async boards(product) {
      const d = readDoc(await fileOf(product));
      const out: Record<string, Pick<Architecture, "nodes" | "edges">> = { [d.page]: d.board };
      for (const p of d.pages) if (p.id !== d.page) out[p.id] = p.board ?? { nodes: [], edges: [] };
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

    async decide(id, decision) {
      const r = await db.one("select * from truth_proposals where id = ?", id);
      if (!r) throw new GtmError(`No proposal ${id}.`, 404);
      const p = toProposal(r);
      if (p.status !== "open") throw new GtmError("Already decided.", 409, "decided");
      // What the fact said before this decision, so Activity can say what changed.
      const claimId = p.kind === "fact" || p.kind === "claim" ? ((p.payload as { claim?: string }).claim ?? "") : "";
      const was = claimId ? readTruth(await repoOf(p.product)).claims.find((c) => c.id === claimId)?.text : undefined;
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
        } else if (p.kind === "mission") {
          const repo = await repoOf(p.product);
          const mission = MissionIn.parse(p.payload);
          checkMission(findTract(repo), mission);
          setMission(findTract(repo), mission, teammateName(repo));
        } else if (p.kind === "line") {
          const repo = await repoOf(p.product);
          const line = LineIn.parse(p.payload);
          checkLine(findTract(repo), line);
          setLine(findTract(repo), line, teammateName(repo));
        } else {
          writeOfferFields(readTruth(await repoOf(p.product)), OfferChange.parse(p.payload));
        }
      }
      if (decision === "rejected" && p.kind === "line") {
        const repo = await repoOf(p.product);
        turnDownLine(findTract(repo), LineIn.parse(p.payload), teammateName(repo));
      }
      await db.run("update truth_proposals set status = ?, decided_at = tract_now() where id = ?", decision, id);
      await events.emit({ type: "ProposalDecided", product: p.product, proposal: p.id, decision, ...(was !== undefined ? { was } : {}) });
      return { ...p, status: decision };
    },
  };
};
