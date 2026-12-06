// A product's .tract file: its whole go-to-market in one plain YAML file at the root
// of its repo. The promise, who it's for, the facts it may say (each tied to the code
// that proves it), the bet it's making, the board and Claude's last changes to it, and Claude's
// brief on each card. People and agents change it through the
// app and MCP; coding agents leave it alone (setup adds *.tract to .ignore).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { AREAS, ASSET_KINDS, CLAIM_KINDS, CONFIDENCES, type ClaimKind, type ClaimVersion, type Confidence, NODE_KINDS, SHAPES, NODE_STATUSES, RULE_KINDS, STAGES, SURFACE_TYPES, type Audience, type Bet, type StrategyRule, type You } from "../core/types.ts";
import { truthError } from "../shared/sql.ts";

const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase-with-dashes");
const Point = z.tuple([z.number(), z.number()]);

export const BoardSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: Slug,
        kind: z.enum(NODE_KINDS),
        label: z.string().min(1),
        status: z.enum(NODE_STATUSES).default("idea"),
        surface: z.enum(SURFACE_TYPES).optional(),
        url: z.url().optional(),
        audience: z.string().optional(),
        perception: z.string().optional(),
        agentReadable: z.boolean().optional(),
        notes: z.string().optional(),
        at: Point.optional(),
        // Who wrote the card. Claude never changes a card a person wrote or edited.
        by: z.enum(["you", "claude"]).optional(),
        // How it looks and which part of the go-to-market it's in; unset, its kind decides.
        shape: z.enum(SHAPES).optional(),
        area: z.enum(AREAS).optional(),
        image: z.string().optional(),
      }),
    )
    .default([]),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })).default([]),
  // Named regions you draw on the board. A card is in the frame that holds its corner.
  frames: z.array(z.object({ id: Slug, label: z.string(), at: Point, size: Point, area: z.enum(AREAS).optional() })).optional(),
});

// What a GTM is betting on, the test that decides it, and the one number to watch.
const BetSchema = z.object({
  stage: z.enum(STAGES).default("testing"),
  says: z.string().default(""),
  // Either half can be written first; each saves on its own.
  test: z.object({ by: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "test.by is a date like 2027-01-05"), z.literal("")]).default(""), pass: z.string().default("") }).optional(),
  primary: z.string().default(""),
  // How far the test has got, as you last counted it, and when.
  count: z.object({ n: z.number().int().min(0), on: z.string() }).optional(),
  // Every count it's had, one per day, oldest first: what the pace and the timeline read.
  tally: z.array(z.object({ on: z.string(), n: z.number().int().min(0) })).optional(),
  // Each call, with the count it was made at.
  log: z.array(z.object({ on: z.string(), stage: z.enum(STAGES), why: z.string().default(""), n: z.number().int().min(0).optional() })).default([]),
  // Earlier checks on the way: "at least 3 by 2027-01-15, or stop". Older files have none.
  checkpoints: z.array(z.object({ by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a checkpoint's by is a date like 2027-01-15"), atLeast: z.number().int().min(0) })).optional(),
});

// One of Claude's changes, with the board as it was before, so it can be undone.
const HistorySchema = z
  .array(
    z.object({
      at: z.string(),
      by: z.string(),
      why: z.string().default(""),
      added: z.array(z.string()).default([]),
      changed: z.array(z.string()).default([]),
      removed: z.array(z.string()).default([]),
      kept: z.array(z.string()).default([]),
      // A person kept this change, so no window marks its cards any more.
      settled: z.literal(true).optional(),
      // The agent run (one prompt's worth of work) this change belongs to.
      run: z.string().max(40).optional(),
      board: BoardSchema,
    }),
  )
  .default([]);

// A claim's earlier versions, oldest first: what it said, its proof, and when and by whom.
const PastSchema = z.object({
  says: z.string(),
  proof: z.string().optional(),
  since: z.string(),
  until: z.string(),
  by: z.string(),
  confidence: z.enum(CONFIDENCES).optional(),
  evidence: z.array(z.number().int()).optional(),
  value: z.number().optional(),
  unit: z.string().optional(),
});

const FactSchema = z.object({
  id: z.string().regex(/^[a-z0-9_.-]+$/i),
  says: z.string().min(1),
  // Unset: a fact. Written only for the other kinds, so older files and older Tract read the same.
  kind: z.enum(CLAIM_KINDS).optional(),
  proof: z.string().optional(),
  // A belief's evidence ids (the evidence store); an assumption's number and its unit.
  evidence: z.array(z.number().int()).optional(),
  value: z.number().optional(),
  unit: z.string().optional(),
  confidence: z.enum(CONFIDENCES).optional(),
  // When this version started and who made it. Unset in older files: the day it was confirmed (else
  // the file's date), by you.
  since: z.string().optional(),
  by: z.string().optional(),
  // What the proof said when a person confirmed it (or, for a decision, the words a person locked).
  // A change since then makes the fact stale.
  confirmed: z.object({ print: z.string(), excerpt: z.string(), on: z.string() }).optional(),
  was: z.array(PastSchema).optional(),
});
type Fact = z.output<typeof FactSchema>;

// The page that's open has no board here: it's the file's `board`.
export const MAIN_PAGE = "main";

const DocSchema = z.object({
  tract: z.literal(1, { error: "tract: 1 is the only version so far" }),
  product: Slug,
  name: z.string().min(1),
  // The invariant: one primary promise.
  promise: z.string({ error: "promise must be one sentence: a product has exactly one promise" }),
  buyer: z.string().default(""),
  offer: z.string().default(""),
  audiences: z.array(z.object({ id: Slug, who: z.string() })).default([]),
  pillars: z.array(z.string()).max(3).default([]),
  disqualifiers: z.array(z.string()).default([]),
  // What the open GTM is betting on, the test that decides it, and the one number to watch.
  bet: BetSchema.optional(),
  // Every claim: facts, and beliefs, assumptions and decisions (`kind`; unset is a fact).
  facts: z.array(FactSchema).default([]),
  // Claims that were dropped, with every version they had. Nothing reads them as current.
  dropped: z.array(FactSchema.extend({ until: z.string(), droppedBy: z.string().optional() })).default([]),
  rules: z
    .array(
      z.object({
        id: z.string(),
        scope: z.string().regex(/^(global|audience:[a-z0-9-]+|channel:[a-z]+)$/),
        kind: z.enum(RULE_KINDS),
        value: z.union([z.string(), z.number()]).transform(String),
        source: z.enum(["human", "signal"]).default("human"),
        version: z.number().int().positive().default(1),
      }),
    )
    .default([]),
  board: BoardSchema.default({ nodes: [], edges: [] }),
  // Read only to bring old files forward: Claude's suggestion sets from before it edited the board directly.
  versions: z.record(z.string(), z.object({ description: z.string().default(""), by: z.string().default("you"), board: BoardSchema })).default({}),
  // Claude's last changes to the open page's board, each with the board as it was before, so it can be undone.
  history: HistorySchema,
  // The GTMs in this file, in order, and which one is open. Each closed page keeps its own board
  // and Claude's changes to it; the open one's are `board` and `history`.
  page: Slug.default(MAIN_PAGE),
  pages: z.array(z.object({ id: Slug, name: z.string().min(1), board: BoardSchema.optional(), history: HistorySchema.optional(), bet: BetSchema.optional() })).default([]),
  // Public copy, so every change to it is a diff in git. Agents only ever write `suggested`.
  assets: z
    .record(
      Slug,
      z.object({
        kind: z.enum(ASSET_KINDS),
        card: z.string().optional(),
        title: z.string().default(""),
        body: z.string().default(""),
        file: z.string().optional(),
        approved: z.object({ hash: z.string(), on: z.string(), override: z.string().optional() }).optional(),
        // `print`: what the file held right after Tract wrote it, to tell your own edits there from ours.
        published: z.object({ hash: z.string(), on: z.string(), file: z.string(), print: z.string().optional() }).optional(),
        suggested: z.object({ title: z.string().default(""), body: z.string(), why: z.string().default(""), by: z.string(), at: z.string(), base: z.string() }).optional(),
        // An email's recipient.
        to: z.string().optional(),
        // The finds (by id) this answers.
        replies: z.array(z.number().int()).optional(),
        // A post or email the person sent themselves, and the words they sent.
        delivered: z.object({ via: z.enum(["gmail", "copied"]), on: z.string(), hash: z.string() }).optional(),
      }),
    )
    .default({}),
  // Claude's read on a card ("" is the whole product), and the one next step it advises.
  briefs: z.record(z.string(), z.object({ text: z.string(), next: z.string().optional(), adopted: z.boolean().optional(), by: z.string(), at: z.string() })).default({}),
});

export type TractDoc = z.input<typeof DocSchema>;
export type Tract = z.output<typeof DocSchema>;

// The one .tract file at a repo's root.
export const findTract = (repo: string): string => {
  const files = existsSync(repo) ? readdirSync(repo).filter((f) => f.endsWith(".tract")) : [];
  if (files.length === 1) return join(repo, files[0] ?? "");
  if (files.length > 1) throw truthError(`${repo} has ${files.length} .tract files. Keep one per repo.`);
  throw truthError(`No .tract file in ${repo}. Run \`tract init\` there, or /mcp__tract__start in Claude Code.`);
};

export const readDoc = (path: string): Tract => {
  let raw: unknown;
  try {
    raw = parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw truthError(`${path} isn't valid YAML: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  const r = DocSchema.safeParse(raw ?? {});
  if (!r.success) throw truthError(`${path}: ${r.error.issues.map((i) => `${i.path.join(".") || "file"} ${i.message}`).join("; ")}`);
  return r.data;
};

const HEADER = "# Go-to-market for this product, kept by Tract. Change it in the Tract app or through the tract MCP.\n";

// A card without its unset and empty fields, as the file writes it.
export const filled = <T extends object>(n: T): T => Object.fromEntries(Object.entries(n).filter(([, v]: [string, unknown]) => v !== undefined && v !== "")) as T;

// Written in a fixed order so diffs stay small and readable; empty sections are left out.
export const writeDoc = (path: string, doc: TractDoc): void => {
  const d = DocSchema.parse(doc);
  const out: Record<string, unknown> = { tract: 1, product: d.product, name: d.name, promise: d.promise, buyer: d.buyer, offer: d.offer };
  if (d.bet) out.bet = d.bet;
  for (const k of ["audiences", "pillars", "disqualifiers", "facts", "dropped", "rules"] as const) if (d[k].length) out[k] = d[k];
  if (d.pages.length) {
    out.page = d.page;
    out.pages = d.pages.map((p) => (p.id === d.page ? { id: p.id, name: p.name } : { id: p.id, name: p.name, ...(p.board ? { board: p.board } : {}), ...(p.history?.length ? { history: p.history } : {}), ...(p.bet ? { bet: p.bet } : {}) }));
  }
  out.board = { ...(d.board.frames?.length ? { frames: d.board.frames } : {}), nodes: d.board.nodes.map(filled), edges: d.board.edges };
  if (Object.keys(d.versions).length) out.versions = d.versions;
  if (Object.keys(d.assets).length) out.assets = d.assets;
  if (d.history.length) out.history = d.history;
  if (Object.keys(d.briefs).length) out.briefs = d.briefs;
  // Written beside it and moved into place, so a reader never sees half a file.
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, HEADER + stringify(out, { lineWidth: 0 }));
  renameSync(tmp, path);
};

// Read, change and write back in one step.
export const updateDoc = (path: string, change: (d: Tract) => void): Tract => {
  const d = readDoc(path);
  change(d);
  writeDoc(path, d);
  return readDoc(path);
};

export interface RawClaim {
  id: string;
  text: string;
  source: string | null;
  kind: ClaimKind;
  since: string;
  by: string;
  confidence?: Confidence;
  evidence?: number[];
  value?: number;
  unit?: string;
  versions: number;
}

const day = (iso: string): string => iso.slice(0, 10);
const today = (): string => day(new Date().toISOString());

// When a claim from an older file started: the day a person confirmed it, else the file's date.
const sinceOf = (f: Fact, fileDay: string): string => f.since ?? (f.confirmed ? day(f.confirmed.on) : fileDay);
const fileDayOf = (path: string): string => (existsSync(path) ? day(statSync(path).mtime.toISOString()) : today());

const toRaw = (f: Fact, fileDay: string): RawClaim => ({
  id: f.id.toLowerCase(),
  text: f.says,
  source: f.proof ?? null,
  kind: f.kind ?? "fact",
  since: sinceOf(f, fileDay),
  by: f.by ?? "you",
  ...(f.confidence ? { confidence: f.confidence } : {}),
  ...(f.evidence?.length ? { evidence: f.evidence } : {}),
  ...(f.value !== undefined ? { value: f.value } : {}),
  ...(f.unit ? { unit: f.unit } : {}),
  versions: f.was?.length ?? 0,
});

export interface LockEntry {
  fingerprint: string;
  excerpt: string;
  confirmedAt: string;
}

export interface TruthFiles {
  // The .tract file's path.
  dir: string;
  repo: string;
  product: string;
  name: string;
  message: string;
  pillars: string[];
  audiences: Audience[];
  disqualifiers: string[];
  offer: string;
  claims: RawClaim[];
  lock: Record<string, LockEntry>;
  rules: StrategyRule[];
  bet: Bet | null;
  version: string;
}

export const readTruth = (repo: string): TruthFiles => {
  const path = findTract(repo);
  const d = readDoc(path);
  const fileDay = fileDayOf(path);
  // The version covers what a person says to the market, not confirmations or the
  // board: confirming a fact must not make every open find look old.
  const said = JSON.stringify([d.product, d.name, d.promise, d.buyer, d.offer, d.audiences, d.pillars, d.disqualifiers, d.facts.filter((f) => !f.kind || f.kind === "fact").map((f) => [f.id, f.says, f.proof]), d.rules]);
  return {
    dir: path,
    repo,
    product: d.product,
    name: d.name,
    message: d.promise,
    pillars: d.pillars,
    audiences: [{ id: "default", who: d.buyer }, ...d.audiences.filter((a) => a.id !== "default")],
    disqualifiers: d.disqualifiers,
    offer: d.offer,
    claims: d.facts.map((f) => toRaw(f, fileDay)),
    lock: Object.fromEntries(d.facts.flatMap((f) => (f.confirmed ? [[f.id.toLowerCase(), { fingerprint: f.confirmed.print, excerpt: f.confirmed.excerpt, confirmedAt: f.confirmed.on }]] : []))),
    rules: d.rules as StrategyRule[],
    bet: d.bet ? { stage: d.bet.stage, says: d.bet.says, test: d.bet.test ?? null, primary: d.bet.primary, count: d.bet.count ?? null, ...(d.bet.tally?.length ? { tally: d.bet.tally } : {}), log: d.bet.log, ...(d.bet.checkpoints?.length ? { checkpoints: d.bet.checkpoints } : {}) } : null,
    version: createHash("sha256").update(said).digest("hex").slice(0, 8),
  };
};

export const writeLock = (t: TruthFiles, lock: Record<string, LockEntry>): void =>
  void updateDoc(t.dir, (d) => {
    d.facts = d.facts.map((f) => {
      const l = lock[f.id.toLowerCase()];
      return l ? { ...f, confirmed: { print: l.fingerprint, excerpt: l.excerpt, on: l.confirmedAt } } : f;
    });
  });

export const writeRules = (t: TruthFiles, rules: StrategyRule[]): void =>
  void updateDoc(t.dir, (d) => {
    d.rules = rules.map((r) => ({ ...r }));
  });

// An accepted offer change rewrites only the named fields.
export const writeOfferFields = (t: TruthFiles, fields: Partial<{ message: string; buyer: string; offer: string }>): void =>
  void updateDoc(t.dir, (d) => {
    if (fields.message?.trim()) d.promise = fields.message.trim();
    if (fields.buyer?.trim()) d.buyer = fields.buyer.trim();
    if (fields.offer?.trim()) d.offer = fields.offer.trim();
  });

export const writeBet = (t: TruthFiles, bet: Bet | null): void =>
  void updateDoc(t.dir, (d) => {
    d.bet = bet ? { stage: bet.stage, says: bet.says, primary: bet.primary, log: bet.log, ...(bet.test ? { test: bet.test } : {}), ...(bet.count ? { count: bet.count } : {}), ...(bet.tally?.length ? { tally: bet.tally } : {}), ...(bet.checkpoints?.length ? { checkpoints: bet.checkpoints } : {}) } : undefined;
  });

// What a new version of a claim carries. Unset fields keep the current version's.
export interface ClaimDraft {
  says?: string;
  proof?: string;
  kind?: ClaimKind;
  evidence?: number[];
  value?: number;
  unit?: string;
  confidence?: Confidence;
  by?: string;
}

// The version a claim is ending, kept in its history.
const pastOf = (f: Fact, until: string, fileDay: string): z.output<typeof PastSchema> => ({
  says: f.says,
  ...(f.proof ? { proof: f.proof } : {}),
  since: sinceOf(f, fileDay),
  until,
  by: f.by ?? "you",
  ...(f.confidence ? { confidence: f.confidence } : {}),
  ...(f.evidence?.length ? { evidence: f.evidence } : {}),
  ...(f.value !== undefined ? { value: f.value } : {}),
  ...(f.unit ? { unit: f.unit } : {}),
});

// A claim without its unset, empty and empty-list fields, as the file writes it.
const compact = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]: [string, unknown]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))) as T;

const newClaim = (id: string, draft: ClaimDraft, on: string): Fact => {
  const says = draft.says?.trim();
  if (!says) throw truthError(`A new claim "${id}" needs its words.`);
  return compact({ id, says, kind: draft.kind === "fact" ? undefined : draft.kind, proof: draft.proof?.trim(), evidence: draft.evidence, value: draft.value, unit: draft.unit?.trim(), confidence: draft.confidence, since: on, by: draft.by ?? "you" });
};

// The next version: what the draft sets, else what the current version says.
const nextVersion = (f: Fact, draft: ClaimDraft, on: string): Fact =>
  compact({ id: f.id, says: draft.says?.trim() || f.says, kind: f.kind, proof: draft.proof?.trim() || f.proof, evidence: draft.evidence ?? f.evidence, value: draft.value ?? f.value, unit: draft.unit?.trim() || f.unit, confidence: draft.confidence ?? f.confidence, since: on, by: draft.by ?? "you" });

// Supersede, never overwrite: the claim's current version ends today and the new one starts,
// with the old one kept under it in `was`. A new id is a new claim. Changing the words or proof
// takes the check back: it's checked again like a new fact (a proof found in the code is
// confirmed; one only docs back waits for a person). Nothing changed: nothing is written.
export const supersedeClaim = (t: TruthFiles, id: string, draft: ClaimDraft): void =>
  void updateDoc(t.dir, (d) => {
    const on = today();
    const at = d.facts.findIndex((f) => f.id.toLowerCase() === id);
    const f = d.facts[at];
    if (!f) {
      d.facts.push(newClaim(id, draft, on));
      return;
    }
    const next = nextVersion(f, draft, on);
    const same = (["says", "proof", "value", "unit", "confidence"] as const).every((k) => next[k] === f[k]) && JSON.stringify(next.evidence ?? []) === JSON.stringify(f.evidence ?? []);
    if (same) return;
    // Only the words a person checked stay checked: new words or proof are checked again. A belief's
    // or assumption's lock means nothing, so it simply goes with the old version.
    const keepLock = next.says === f.says && next.proof === f.proof && (f.kind ?? "fact") === "fact";
    d.facts[at] = { ...next, ...(keepLock && f.confirmed ? { confirmed: f.confirmed } : {}), was: [...(f.was ?? []), pastOf(f, on, fileDayOf(t.dir))] };
  });

// Dropping a claim ends its current version with nothing after it. It and its history move to `dropped`.
export const dropClaimVersion = (t: TruthFiles, id: string, by = "you"): void =>
  void updateDoc(t.dir, (d) => {
    const fileDay = fileDayOf(t.dir);
    const f = d.facts.find((x) => x.id.toLowerCase() === id);
    if (!f) return;
    d.facts = d.facts.filter((x) => x !== f);
    const rest = { ...f };
    delete rest.confirmed;
    d.dropped.push({ ...rest, since: sinceOf(f, fileDay), by: f.by ?? "you", until: today(), ...(by !== (f.by ?? "you") ? { droppedBy: by } : {}) });
  });

// Every version a claim has had, oldest first, with the current one (if any) last. A dropped
// claim's last version ends on the day it went. A claim dropped and made again has both lives.
export const claimHistory = (path: string, id: string): ClaimVersion[] => {
  const d = readDoc(path);
  const fileDay = fileDayOf(path);
  const key = id.toLowerCase();
  const versions = (f: Fact, until: string | null, dropped: boolean): ClaimVersion[] => [
    ...(f.was ?? []).map((p): ClaimVersion => ({
      text: p.says,
      proof: p.proof ?? null,
      since: p.since,
      until: p.until,
      by: p.by,
      ...(p.confidence ? { confidence: p.confidence } : {}),
      ...(p.evidence?.length ? { evidence: p.evidence } : {}),
      ...(p.value !== undefined ? { value: p.value } : {}),
      ...(p.unit ? { unit: p.unit } : {}),
    })),
    {
      text: f.says,
      proof: f.proof ?? null,
      since: sinceOf(f, fileDay),
      until,
      by: f.by ?? "you",
      ...(f.confidence ? { confidence: f.confidence } : {}),
      ...(f.evidence?.length ? { evidence: f.evidence } : {}),
      ...(f.value !== undefined ? { value: f.value } : {}),
      ...(f.unit ? { unit: f.unit } : {}),
      ...(dropped ? { dropped: true as const } : {}),
    },
  ];
  return [
    ...d.dropped.filter((f) => f.id.toLowerCase() === key).flatMap((f) => versions(f, f.until, true)),
    ...d.facts.filter((f) => f.id.toLowerCase() === key).flatMap((f) => versions(f, null, false)),
  ];
};

// You across every product: the one buyer they share, where you post, and your voice, in
// ~/.tract/you.tract. Each product's file says what it bets on; this is what the bets share.
const YouSchema = z.object({
  tract: z.literal(1).default(1),
  name: z.string().default(""),
  buyer: z.string().default(""),
  channels: z.array(z.string()).default([]),
  communities: z.array(z.string()).default([]),
  voice: z.array(z.string()).default([]),
});

export const youPath = (): string => process.env.TRACT_YOU ?? join(homedir(), ".tract", "you.tract");

export const readYou = (path = youPath()): You => {
  if (!existsSync(path)) return { name: "", buyer: "", channels: [], communities: [], voice: [] };
  const r = YouSchema.safeParse(parse(readFileSync(path, "utf8")) ?? {});
  if (!r.success) throw truthError(`${path}: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  const { name, buyer, channels, communities, voice } = r.data;
  return { name, buyer, channels, communities, voice };
};

export const writeYou = (you: You, path = youPath()): You => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `# You, across every product: the buyer they share, where you post, your voice. Kept by Tract.\n${stringify(YouSchema.parse({ tract: 1, ...you }), { lineWidth: 0 })}`);
  return readYou(path);
};
