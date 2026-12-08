// A product's .tract file: its whole go-to-market in one plain YAML file at the root
// of its repo. The promise, who it's for, the facts it may say (each tied to the code
// that proves it), the bet it's making, the board and Claude's last changes to it, and Claude's
// brief on each card. People and agents change it through the
// app and MCP; coding agents leave it alone (setup adds *.tract to .ignore).

import { localDay } from "../core/dates.ts";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document, isMap, isSeq, parse } from "yaml";
import { z } from "zod";
import { AREAS, ASSET_KINDS, CHANNELS, CLAIM_KINDS, CONFIDENCES, type ClaimKind, type ClaimVersion, type Confidence, NODE_KINDS, RULE_KINDS, STAGES, SUBJECT_KINDS, type Audience, type Bet, type StrategyRule, type Subject, type SubjectKind } from "../core/types.ts";
import { domainOf, findSubject, freeSubjectId, mergeSubjects, subjectFromCard } from "../core/subjects.ts";
import { ownFields, resolveGtm, type BaseOffer, type GtmOffer, type OfferOverride } from "../core/offers.ts";
import { TruthError } from "../shared/errors.ts";
import { OUTCOME_KINDS } from "../core/outcomes.ts";
import { ARMS, NAMED_VALUE, type NamedValueId } from "../core/cards.ts";
import { FRAMES } from "../core/distribution.ts";
import { layoutOf, withLayout, type BoardLayout } from "../core/boardops.ts";
import { layout as placeUnplaced, problems } from "../core/architecture.ts";
import { foldBoard, LEGACY_KINDS, type LegacyBoard } from "../core/fold.ts";
import type { ArchNode, Architecture } from "../core/types.ts";

const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase-with-dashes");
const Point = z.tuple([z.number(), z.number()]);
export const NumberSourceSchema = z.union([
  z.object({ from: z.literal("results"), asset: Slug, kind: z.enum(OUTCOME_KINDS).optional() }),
  z.object({ from: z.literal("reading"), card: Slug, label: z.string().min(1).max(120).optional() }),
  z.object({ from: z.literal("bet") }),
]);

// A card as the file holds it (docs/adr/0023): one of the five kinds and its pointer, or a comment's words
// and what it's on.
const CardShape = z.object({
  id: Slug,
  kind: z.enum(NODE_KINDS),
  // A comment's words. Empty on every other kind: their words come from what they point at.
  label: z.string().default(""),
  at: Point.optional(),
  // Who wrote the card. Claude never changes a card a person wrote or edited.
  by: z.enum(["you", "claude"]).optional(),
  // A comment: the card or frame it's about, and the one thing Claude offers to do about it.
  on: Slug.optional(),
  act: z.string().max(40).optional(),
  // A lens card's pointer (core/cards.ts): only the pointer is stored, the words come from the object.
  value: z.string().regex(NAMED_VALUE, "value is promise, price, offer, fact:<id> or subject:<id>").transform((v) => v as NamedValueId).optional(),
  copy: Slug.optional(),
  frame: z.enum(FRAMES).optional(),
  claim: z.string().regex(/^[a-z0-9_.-]+$/i).optional(),
  source: NumberSourceSchema.optional(),
  race: z.object({ race: Slug, arm: z.enum(ARMS), of: Slug }).optional(),
  // In memory only: a person placed it. The file keeps it in the layout block (`you`).
  pinned: z.literal(true).optional(),
});
const hasPointer = (n: { kind: string; value?: unknown; copy?: unknown; claim?: unknown; source?: unknown }): boolean =>
  n.kind === "named" ? Boolean(n.value) : n.kind === "copy" ? Boolean(n.copy) : n.kind === "fact" ? Boolean(n.claim) : n.kind === "number" ? Boolean(n.source) : true;
const POINTER = { message: "a value card needs value, a copy card copy, a fact card claim, a number card source", path: ["kind"] };
// A card in today's shape, as a write sends it.
export const CardSchema = CardShape.refine(hasPointer, POINTER);
// A card as a file holds it: today's, or an older file's map card (its kind, subject, notes, address and
// the belief it aimed at). Older cards fold into the five on read (core/fold.ts); every other old key is dropped.
const NodeSchema = CardShape.extend({
  kind: z.enum([...NODE_KINDS, ...LEGACY_KINDS]),
  subject: Slug.optional(),
  notes: z.string().optional(),
  url: z.string().optional(),
  perception: z.string().optional(),
}).refine(hasPointer, POINTER);

// Named regions on the board. A card is in the frame that holds its corner. A frame can set its own
// values for the copy inside it (a fork's one change), and say which frame it was forked from.
export const FrameSchema = z.object({ id: Slug, label: z.string(), at: Point, size: Point, area: z.enum(AREAS).optional(), values: z.object({ promise: z.string().optional(), price: z.string().optional(), offer: z.string().optional() }).optional(), of: Slug.optional() });

// A board in today's shape, as a write sends it.
export const ArchitectureSchema = z.object({ nodes: z.array(CardSchema).default([]), frames: z.array(FrameSchema).optional() });

export const BoardSchema = z.object({
  nodes: z.array(NodeSchema).default([]),
  // Read only from older files: hand-drawn lines. Those with words become comments; the rest go.
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional(), says: z.string().optional() })).optional(),
  frames: z.array(FrameSchema).optional(),
});

// What counts toward the bet's number, how, and from where (src/core/binding.ts). Older files have none.
export const BindingSchema = z.object({
  what: z.union([z.object({ kinds: z.array(z.enum(OUTCOME_KINDS)).min(1).max(6) }), z.object({ event: z.string().regex(/^[A-Za-z0-9_.:$ -]{1,80}$/) }), z.object({ products: z.literal(true) })]),
  how: z.enum(["total", "people", "returning", "mrr", "revenue"]).default("total"),
  per: z.literal("week").optional(),
  judge: z.enum(["latest", "average"]).optional(),
  from: z.string().max(60).default(""),
  unit: z.string().max(120).default(""),
  on: z.string().optional(),
});

// Where each card sits, one flow-style line per card sorted by id: [x, y], or [x, y, you] when a person
// put it there (core/boardops.ts). Reading folds it into each card's `at`; writing moves `at` back out
// here, so a layout change and a wording change land in different hunks of a diff.
const LayoutSchema = z.record(z.string(), z.union([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number(), z.literal("you")])]));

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
  // What counts toward the number, how, and from where. Without one, the bet's words stand in.
  binding: BindingSchema.optional(),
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
      // Read only from older files: lines Claude drew in this change.
      lines: z.array(z.string()).optional(),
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
  subject: z.string().optional(),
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
  // The subject it's about (an audience, a rival), by id.
  subject: z.string().optional(),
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

// A real thing that isn't a person (docs/adr/0012): a group of buyers, a rival, a partner, a channel,
// a market. Cards, rule scopes and claims reference it by id.
const SubjectSchema = z.object({
  id: Slug,
  kind: z.enum(SUBJECT_KINDS),
  name: z.string().min(1),
  about: z.string().optional(),
  url: z.url().optional(),
  domain: z.string().optional(),
  channel: z.enum(CHANNELS).optional(),
  // Subjects folded into this one: their ids still resolve here.
  mergedFrom: z.array(z.object({ id: Slug, name: z.string(), on: z.string() })).optional(),
});

// The page that's open has no board here: it's the file's `board`.
export const MAIN_PAGE = "main";

// What a GTM sets of the offer for itself (docs/adr/0013); the rest comes from the product's.
const OfferOverrideSchema = z.object({
  promise: z.string().optional(),
  audiences: z.array(Slug).optional(),
  price: z.string().optional(),
  offer: z.string().optional(),
});

// Read only to bring old files forward: a template's item, who it went to and the words that filled it
// in. People live in Postgres now (src/truth/recipients.ts); the copy module moves them there.
const ItemSchema = z.object({
  key: Slug,
  to: z.string().optional(),
  with: z.record(z.string().regex(/^[a-z0-9_-]+$/i), z.string()).default({}),
  delivered: z.object({ via: z.enum(["gmail", "copied"]), on: z.string(), hash: z.string() }).optional(),
});

// The file's format: what shape its board and fields are in. 2 is the five-primitive board (docs/adr/0023);
// a file without it is older and folds on read. A reader refuses a file from a newer format instead of
// guessing at fields it doesn't know (and a merge never writes one down a format).
export const FORMAT = 2;

const DocSchema = z.object({
  tract: z.literal(1, { error: "tract: 1 is the only version so far" }),
  format: z.number().int().min(1).optional(),
  product: Slug,
  name: z.string().min(1),
  // The invariant: one primary promise per GTM. This is the product's; a GTM can set its own.
  promise: z.string({ error: "promise must be one sentence: each GTM has exactly one promise" }),
  buyer: z.string().default(""),
  offer: z.string().default(""),
  // What it costs, in words. Older files have none.
  price: z.string().default(""),
  // Read only to bring old files forward: the offer's audiences became subjects of kind audience, same ids.
  audiences: z.array(z.object({ id: Slug, who: z.string() })).default([]),
  subjects: z.array(SubjectSchema).default([]),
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
  board: BoardSchema.default({ nodes: [] }),
  layout: LayoutSchema.optional(),
  // Read only to bring old files forward: Claude's suggestion sets from before it edited the board directly.
  versions: z.record(z.string(), z.object({ description: z.string().default(""), by: z.string().default("you"), board: BoardSchema })).default({}),
  // Claude's last changes to the open page's board, each with the board as it was before, so it can be undone.
  history: HistorySchema,
  // The GTMs in this file, in order, and which one is open. Each closed page keeps its own board
  // and Claude's changes to it; the open one's are `board` and `history`.
  page: Slug.default(MAIN_PAGE),
  // A page's `offer` stays on its entry whether or not it's open.
  pages: z.array(z.object({ id: Slug, name: z.string().min(1), board: BoardSchema.optional(), layout: LayoutSchema.optional(), history: HistorySchema.optional(), bet: BetSchema.optional(), offer: OfferOverrideSchema.optional() })).default([]),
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
        // `values`: what each named value it uses said when it was approved; a change asks for a fresh look.
        // `template`: a template approved once after its sample, and how many items it covered and held
        // back. Which items, and who they go to, live in Postgres; `items` and `held` are read only to
        // bring old files forward.
        approved: z
          .object({
            hash: z.string(),
            on: z.string(),
            override: z.string().optional(),
            values: z.record(z.string(), z.string()).optional(),
            template: z.object({ sample: z.array(z.string()), touches: z.string(), count: z.object({ approved: z.number().int(), held: z.number().int() }).optional(), items: z.record(z.string(), z.string()).optional(), held: z.record(z.string(), z.array(z.string())).optional() }).optional(),
          })
          .optional(),
        // `print`: what the file held right after Tract wrote it, to tell your own edits there from ours.
        // `reads`: the words as they read, values filled in, when they went out.
        published: z.object({ hash: z.string(), reads: z.string().optional(), on: z.string(), file: z.string(), print: z.string().optional() }).optional(),
        suggested: z.object({ title: z.string().default(""), body: z.string(), why: z.string().default(""), by: z.string(), at: z.string(), base: z.string(), run: z.string().optional() }).optional(),
        // Read only to bring old files forward: an email's recipient, in Postgres now.
        to: z.string().optional(),
        // The finds (by id) this answers.
        replies: z.array(z.number().int()).optional(),
        // A post or email the person sent themselves, and the words they sent.
        delivered: z.object({ via: z.enum(["gmail", "copied"]), on: z.string(), hash: z.string() }).optional(),
        // The GTM it's for, by page id.
        gtm: Slug.optional(),
        // Read only to bring old files forward: a template's items, in Postgres now.
        items: z.array(ItemSchema).optional(),
        // The pull request Tract opened for it through the person's gh. Merging it is the yes.
        pr: z
          .object({
            url: z.string(),
            branch: z.string(),
            base: z.string(),
            file: z.string(),
            hash: z.string(),
            on: z.string(),
            // How it ended, once gh says so: merged (the words went out) or closed without merging.
            state: z.enum(["merged", "closed"]).optional(),
            ended: z.string().optional(),
          })
          .optional(),
      }),
    )
    .default({}),
  // Claude's read on a card ("" is the whole product), and the one next step it advises.
  briefs: z.record(z.string(), z.object({ text: z.string(), next: z.string().optional(), adopted: z.boolean().optional(), by: z.string(), at: z.string() })).default({}),
});

export type TractDoc = z.input<typeof DocSchema>;
// The file as parsed, before its boards fold into the five primitives.
type RawTract = z.output<typeof DocSchema>;
type RawPage = RawTract["pages"][number];
type RawHistory = RawTract["history"][number];
// The file in memory: every board (the open GTM's, each page's, every snapshot) in today's shape.
export type HistoryEntry = Omit<RawHistory, "board"> & { board: Architecture };
export type PageEntry = Omit<RawPage, "board" | "layout" | "history"> & { board?: Architecture; history?: HistoryEntry[] };
export type Tract = Omit<RawTract, "board" | "layout" | "pages" | "history" | "versions"> & {
  board: Architecture;
  pages: PageEntry[];
  history: HistoryEntry[];
  versions: Record<string, Omit<RawTract["versions"][string], "board"> & { board: Architecture }>;
};

// The one .tract file at a repo's root.
export const findTract = (repo: string): string => {
  const files = existsSync(repo) ? readdirSync(repo).filter((f) => f.endsWith(".tract")) : [];
  if (files.length === 1) return join(repo, files[0] ?? "");
  if (files.length > 1) throw new TruthError(`${repo} has ${files.length} .tract files. Keep one per repo.`);
  throw new TruthError(`No .tract file in ${repo}. Run \`tract init\` there, or /mcp__tract__start in Claude Code.`);
};

// A file from a newer Tract says so in one sentence, not as a list of fields this build doesn't know.
export const newerFormat = (path: string, raw: unknown): void => {
  const f = typeof raw === "object" && raw !== null && "format" in raw ? (raw as { format: unknown }).format : undefined;
  if (typeof f === "number" && f > FORMAT) throw new TruthError(`This file was written by a newer Tract (format ${f}; this one reads up to ${FORMAT}): ${path}. Update with \`npm install -g tract-gtm\`, or pull and rebuild your checkout of Tract.`, "newer_format");
};

export const readDoc = (path: string): Tract => {
  let raw: unknown;
  try {
    raw = parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new TruthError(`${path} isn't valid YAML: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  newerFormat(path, raw);
  const r = DocSchema.safeParse(raw ?? {});
  if (!r.success) throw new TruthError(`${path}: ${r.error.issues.map((i) => `${i.path.join(".") || "file"} ${i.message}`).join("; ")}`);
  return broughtForward(r.data);
};

// ------------------------------------------------------------------ bringing a file forward
// Every read brings the file to today's shape in memory: each board's layout block goes into its cards'
// positions, an older file's audiences and map cards get their subjects, and every board folds into the
// five primitives (core/fold.ts). The file itself changes only when it's next written. Running it on a
// file already in today's shape changes nothing.

type RawBoard = RawTract["board"];
type RawNode = RawBoard["nodes"][number];

// The kind of subject an older file's map card shows.
const SUBJECT_OF: Partial<Record<RawNode["kind"], SubjectKind>> = { audience: "audience", competitor: "rival", partner: "partner" };

// Each card takes its position (and pin) from the layout block; a card it doesn't name keeps its own.
const placed = (b: RawBoard, layout: BoardLayout | undefined): RawBoard => withLayout(b, layout);

// An older file's offer audiences become subjects of kind audience (same ids), and each audience, rival
// or partner card gets a subject: its own reference (or one merged since), else one with the card's id,
// else a new one made from the card's words.
const withSubjects = (d: RawTract): void => {
  const subjects = d.subjects as Subject[];
  const byId = (id: string) => subjects.find((s) => s.id === id);
  for (const a of d.audiences) if (!byId(a.id)) subjects.push({ id: a.id, kind: "audience", name: a.who.trim() || a.id });
  d.audiences = [];
  const boards = [d.board, ...d.pages.flatMap((p) => (p.board ? [p.board] : []))];
  for (const b of boards)
    for (const n of b.nodes) {
      const want = SUBJECT_OF[n.kind];
      if (!want) continue;
      const named = n.subject ? findSubject(subjects, n.subject) : null;
      const found = named ?? (!n.subject ? (byId(n.id) ?? subjects.find((s) => s.mergedFrom?.some((m) => m.id === n.id))) : undefined);
      if (found && found.kind === want) {
        if (!n.subject && n.label.trim()) {
          // A card from before subjects: it's what the person saw, so its words win; the offer's line stays as the about.
          if (found.name !== n.label.trim()) {
            if (!found.about && !n.notes?.trim()) found.about = found.name;
            found.name = n.label.trim();
          }
          if (n.notes?.trim()) found.about = n.notes.trim();
          if (n.url) Object.assign(found, { url: n.url, domain: domainOf(n.url) ?? undefined });
        }
        n.subject = found.id;
        continue;
      }
      const id = n.subject && !found && !byId(n.subject) ? n.subject : freeSubjectId(subjects, n.subject && !found ? n.subject : n.id);
      subjects.push(subjectFromCard({ label: n.label || n.subject || n.id, ...(n.notes ? { notes: n.notes } : {}), ...(n.url ? { url: n.url } : {}) }, id, want));
      n.subject = id;
    }
  for (const f of d.facts) {
    const s = f.subject ? findSubject(subjects, f.subject) : null;
    if (s) f.subject = s.id;
  }
};

// One board in today's shape. A comment on a card or frame that's gone counts as loose, so the fold
// hangs it on the frame it sits in or the nearest card instead of leaving it on nothing.
export const folded = (b: LegacyBoard): Architecture => {
  const ids = new Set([...b.nodes.map((n) => n.id), ...(b.frames ?? []).map((f) => f.id)]);
  const nodes = b.nodes.map((n) => (n.kind === "note" && n.on && !ids.has(n.on) ? { ...n, on: undefined } : n));
  return foldBoard({ ...b, nodes });
};

// `repair`: a comment on something that's gone is hung on its frame or nearest card (reading). A write
// leaves it as it is, so the check before writing refuses it instead.
const broughtForward = (r: RawTract, repair = true): Tract => {
  const fold = repair ? folded : foldBoard;
  r.board = placed(r.board, r.layout as BoardLayout | undefined);
  for (const p of r.pages) if (p.board) p.board = placed(p.board, p.layout as BoardLayout | undefined);
  withSubjects(r);
  const { layout: _layout, ...rest } = r;
  void _layout;
  return {
    ...rest,
    board: fold(r.board),
    pages: r.pages.map(({ layout: _l, ...p }) => {
      void _l;
      return { ...p, ...(p.board ? { board: fold(p.board) } : {}), ...(p.history ? { history: p.history.map((h) => ({ ...h, board: folded(h.board) })) } : {}) } as PageEntry;
    }),
    history: r.history.map((h) => ({ ...h, board: folded(h.board) })),
    versions: Object.fromEntries(Object.entries(r.versions).map(([k, v]) => [k, { ...v, board: folded(v.board) }])),
  };
};

// What's wrong with a board about to be written: a comment on nothing, a lens card without its pointer.
const boardProblems = (where: string, b: Architecture): string[] => problems(b).map((p) => `${where}: ${p}`);

const boardsOf = (d: Tract): Architecture[] => [d.board, ...d.pages.flatMap((p) => (p.board ? [p.board] : []))];

// A card as the file holds it: its kind, its pointer or its words, and who wrote it; where it sits goes
// to the layout block.
// Words are kept only where they're the card's own: a comment's, and a number's name.
const ownWords = (n: ArchNode): boolean => n.kind === "note" || (n.kind === "number" && Boolean(n.label));
const kept = (n: ArchNode, k: string, v: unknown): boolean => v !== undefined && k !== "pinned" && (k === "label" ? ownWords(n) : v !== "");
const stored = (n: ArchNode): Record<string, unknown> => Object.fromEntries(Object.entries(n).filter(([k, v]) => k !== "at" && kept(n, k, v)));
// Cards sorted by id, so a reorder in memory never shows as a diff; where they sit goes to the layout block.
// Frames come last, just above the layout block: a Tidy that moves cards and resizes frames is one hunk.
const storedBoard = (b: Architecture) => ({ nodes: [...b.nodes].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).map(stored), ...(b.frames?.length ? { frames: b.frames } : {}) });
// A board's layout block. A card that never had a place gets the one every reader gives it, so the
// order it's written in can't move it.
const storedLayout = (b: Architecture): BoardLayout => layoutOf(b.nodes.some((n) => !n.at) ? placeUnplaced(b) : b);
// A snapshot of a board (history, versions): the board itself, positions on its cards.
const storedSnapshot = (b: Architecture) => ({ nodes: b.nodes.map((n) => Object.fromEntries(Object.entries(n).filter(([k, v]) => kept(n, k, v)))), ...(b.frames?.length ? { frames: b.frames } : {}) });
// Only the fields a GTM really sets: blank ones fall back to the product's, so they aren't written.
const storedOverride = (o: OfferOverride): OfferOverride => Object.fromEntries(ownFields(o).map((f) => [f, f === "audiences" ? o.audiences : o[f]?.trim()]));
const storedSubject = (s: Subject) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)));

// Fold one subject into another everywhere in the file: value cards on every GTM and in Claude's
// history, rule scopes and claims. Returns the subject that's left.
export const mergeSubjectsIn = (path: string, from: string, into: string, on = today()): Subject => {
  let left: Subject | undefined;
  updateDoc(path, (d) => {
    const histories = [d.history, ...d.pages.map((p) => p.history ?? [])].flat().map((h) => h.board);
    const boards = [...boardsOf(d), ...histories];
    const w = mergeSubjects({ subjects: d.subjects as Subject[], boards, rules: d.rules, claims: d.facts }, from, into, on);
    d.subjects = w.subjects;
    boards.forEach((b, i) => (b.nodes = w.boards[i]?.nodes ?? b.nodes));
    d.rules = w.rules;
    d.facts = w.claims;
    // A GTM's own groups of buyers name the one that's left.
    for (const p of d.pages) if (p.offer?.audiences) p.offer.audiences = [...new Set(p.offer.audiences.map((a) => (a === from ? into : a)))];
    left = w.subjects.find((s) => s.id === into);
  });
  return left as Subject;
};

// Subjects a person or agent adds by hand (a channel, a market): new ids only; an id that's taken is left alone.
export const addSubjects = (path: string, add: Subject[]): string[] => {
  const added: string[] = [];
  updateDoc(path, (d) => {
    for (const s of add) {
      if (findSubject(d.subjects as Subject[], s.id)) continue;
      const domain = s.domain ?? domainOf(s.url) ?? undefined;
      d.subjects.push({ ...s, ...(domain ? { domain } : {}) });
      added.push(s.id);
    }
  });
  return added;
};

export const readSubjects = (path: string): Subject[] => readDoc(path).subjects as Subject[];

const HEADER = "# Go-to-market for this product, kept by Tract. Change it in the Tract app or through the tract MCP.\n";

// Written in a fixed order so diffs stay small and readable; empty sections are left out.
export const writeDoc = (path: string, doc: TractDoc | Tract): void => {
  const raw = DocSchema.parse(doc);
  // A comment written on nothing is refused, not folded: only an older file's loose notes fold.
  const bare = (where: string, b: RawBoard): string[] => b.nodes.filter((n) => n.kind === "note" && !n.on).map((n) => `${where}: Comment "${n.id}" isn't on anything: a comment needs \`on\`, a card or a frame.`);
  const d = broughtForward(raw, false);
  const bad = [...bare("board", raw.board), ...boardProblems("board", d.board), ...d.pages.flatMap((p) => (p.board && p.id !== d.page ? boardProblems(`pages.${p.id}.board`, p.board) : []))];
  if (bad.length) throw new TruthError(`Not written: ${bad.join(" ")}`);
  const out: Record<string, unknown> = { tract: 1, format: FORMAT, product: d.product, name: d.name, promise: d.promise, buyer: d.buyer, offer: d.offer, ...(d.price.trim() ? { price: d.price } : {}) };
  if (d.bet) out.bet = d.bet;
  if (d.subjects.length) out.subjects = (d.subjects as Subject[]).map(storedSubject);
  for (const k of ["pillars", "disqualifiers", "facts", "dropped", "rules"] as const) if (d[k].length) out[k] = d[k];
  if (d.pages.length) {
    out.page = d.page;
    const offer = (p: PageEntry) => (ownFields(p.offer).length ? { offer: storedOverride(p.offer ?? {}) } : {});
    const layoutOfPage = (b: Architecture) => {
      const l = storedLayout(b);
      return Object.keys(l).length ? { layout: l } : {};
    };
    out.pages = d.pages.map((p) => (p.id === d.page ? { id: p.id, name: p.name, ...offer(p) } : { id: p.id, name: p.name, ...offer(p), ...(p.board ? { board: storedBoard(p.board), ...layoutOfPage(p.board) } : {}), ...(p.history?.length ? { history: p.history.map(storedHistory) } : {}), ...(p.bet ? { bet: p.bet } : {}) }));
  }
  out.board = storedBoard(d.board);
  const layout = storedLayout(d.board);
  if (Object.keys(layout).length) out.layout = layout;
  if (Object.keys(d.versions).length) out.versions = Object.fromEntries(Object.entries(d.versions).map(([k, v]) => [k, { ...v, board: storedSnapshot(v.board) }]));
  if (Object.keys(d.assets).length) out.assets = d.assets;
  if (d.history.length) out.history = d.history.map(storedHistory);
  if (Object.keys(d.briefs).length) out.briefs = d.briefs;
  // Written beside it and moved into place, so a reader never sees half a file.
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, HEADER + yamlOf(out));
  renameSync(tmp, path);
};

const storedHistory = (h: HistoryEntry) => ({ ...h, board: storedSnapshot(h.board) });

// YAML as the file keeps it: every layout line in flow style ([x, y]), so one card is one line.
const yamlOf = (out: Record<string, unknown>): string => {
  const doc = new Document(out);
  const flow = (node: unknown): void => {
    if (!isMap(node)) return;
    for (const item of node.items) if (isSeq(item.value)) item.value.flow = true;
  };
  flow(doc.get("layout"));
  const pages = doc.get("pages");
  if (isSeq(pages)) for (const p of pages.items) if (isMap(p)) flow(p.get("layout"));
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
};

// For the merge driver (./merge.ts): a file as plain YAML, or null when it isn't a YAML map.
export const readRaw = (path: string): Record<string, unknown> | null => {
  try {
    const v: unknown = parse(readFileSync(path, "utf8"));
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

// A merged file, written the way every write writes it when it reads as a .tract file; otherwise as
// plain YAML, so a merge never leaves conflict markers or a file that won't parse.
export const writeMerged = (path: string, raw: Record<string, unknown>): void => {
  const r = DocSchema.safeParse(raw);
  if (r.success) {
    writeDoc(path, broughtForward(r.data));
    return;
  }
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, HEADER + yamlOf(raw));
  renameSync(tmp, path);
};

// The file's revision: the sha256 of its bytes, first 16 hex (core/boardops.ts). An op batch names the
// one it was made on; every read of the board says which one it read.
export const revOf = (path: string): string => createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);

// ------------------------------------------------------------------ one writer at a time
// The app, each `tract mcp`, the CLI and the commit hook all write the same file. A read-modify-write
// holds `<file>.lock` (made with O_EXCL, holding the writer's pid and when) across processes, so two
// writers can't each read the old file and the last one win. A lock whose writer is gone, or older
// than LOCK_STALE_MS, is taken over. Within one process the lock is re-entrant.
export const LOCK_STALE_MS = 10_000;
const LOCK_WAIT_MS = 5_000;
const held = new Map<string, number>();
const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

const stale = (lock: string): boolean => {
  try {
    const [pid, at] = readFileSync(lock, "utf8").split(" ").map(Number);
    return !pid || !at || !alive(pid) || Date.now() - at > LOCK_STALE_MS;
  } catch {
    return false; // gone between the try and the read: try again
  }
};

export const withFileLock = <T>(path: string, f: () => T): T => {
  const lock = `${path}.lock`;
  const depth = held.get(lock) ?? 0;
  if (depth) {
    held.set(lock, depth + 1);
    try {
      return f();
    } finally {
      held.set(lock, depth);
    }
  }
  const until = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const fd = openSync(lock, "wx");
      writeFileSync(fd, `${process.pid} ${Date.now()}`);
      closeSync(fd);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (stale(lock)) {
        try {
          unlinkSync(lock);
        } catch {
          // another process took it over first
        }
        continue;
      }
      if (Date.now() > until) throw new TruthError(`Another Tract process is writing ${path}. Try again in a moment.`, "file_busy");
      nap(15);
    }
  }
  held.set(lock, 1);
  try {
    return f();
  } finally {
    held.delete(lock);
    try {
      unlinkSync(lock);
    } catch {
      // already taken over as stale; nothing to release
    }
  }
};

// Read, change and write back in one step, holding the file's lock throughout.
export const updateDoc = (path: string, change: (d: Tract) => void): Tract =>
  withFileLock(path, () => {
    const d = readDoc(path);
    change(d);
    writeDoc(path, d);
    return readDoc(path);
  });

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
  subject?: string;
  versions: number;
}

const day = (iso: string): string => iso.slice(0, 10);
const today = (): string => localDay();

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
  ...(f.subject ? { subject: f.subject } : {}),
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
  price: string;
  // Each GTM's offer, with the product's filled in where it sets nothing.
  gtms: GtmOffer[];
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
  const audiences = d.subjects.filter((s) => s.kind === "audience" && s.id !== "default").map((s): Audience => ({ id: s.id, who: s.name }));
  const { gtms } = offerParts(d);
  const own = gtms.filter((g) => g.own.length);
  // A price or a GTM's own offer joins what's said only when there is one, so older files keep their version.
  const said = JSON.stringify([d.product, d.name, d.promise, d.buyer, d.offer, audiences, d.pillars, d.disqualifiers, d.facts.filter((f) => !f.kind || f.kind === "fact").map((f) => [f.id, f.says, f.proof]), d.rules, ...(d.price || own.length ? [d.price, own] : [])]);
  return {
    dir: path,
    repo,
    product: d.product,
    name: d.name,
    message: d.promise,
    pillars: d.pillars,
    audiences: [{ id: "default", who: d.buyer }, ...audiences],
    disqualifiers: d.disqualifiers,
    offer: d.offer,
    price: d.price,
    gtms,
    claims: d.facts.map((f) => toRaw(f, fileDay)),
    lock: Object.fromEntries(d.facts.flatMap((f) => (f.confirmed ? [[f.id.toLowerCase(), { fingerprint: f.confirmed.print, excerpt: f.confirmed.excerpt, confirmedAt: f.confirmed.on }]] : []))),
    rules: d.rules as StrategyRule[],
    bet: d.bet ? { stage: d.bet.stage, says: d.bet.says, test: d.bet.test ?? null, primary: d.bet.primary, count: d.bet.count ?? null, ...(d.bet.tally?.length ? { tally: d.bet.tally } : {}), log: d.bet.log, ...(d.bet.checkpoints?.length ? { checkpoints: d.bet.checkpoints } : {}), ...(d.bet.binding ? { binding: d.bet.binding } : {}) } : null,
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

// The product's offer and each GTM's, as the file says now. A file from before pages has one GTM.
export const offerParts = (d: Tract): { base: BaseOffer; gtms: GtmOffer[] } => {
  const groups = d.subjects.filter((s) => s.kind === "audience");
  const audiences = [{ id: "default", who: d.buyer }, ...groups.filter((s) => s.id !== "default").map((s): Audience => ({ id: s.id, who: s.name }))];
  const base: BaseOffer = { promise: d.promise, offer: d.offer, price: d.price, audiences };
  const pages = d.pages.length ? d.pages : [{ id: d.page || MAIN_PAGE, name: "Main" }];
  return { base, gtms: pages.map((p) => resolveGtm(base, p, groups)) };
};

// An accepted offer change rewrites only the named fields: the product's, or with `gtm`, that GTM's own.
// On a GTM, an empty value takes its own back, so it follows the product's again.
export interface OfferFields {
  message?: string;
  buyer?: string;
  offer?: string;
  price?: string;
  audiences?: string[];
  gtm?: string;
}
export const writeOfferFields = (t: TruthFiles, fields: OfferFields): void => void updateDoc(t.dir, (d) => applyOfferFields(d, fields));

export const applyOfferFields = (d: Tract, fields: OfferFields): void => {
  if (!fields.gtm) {
    if (fields.message?.trim()) d.promise = fields.message.trim();
    if (fields.buyer?.trim()) d.buyer = fields.buyer.trim();
    if (fields.offer?.trim()) d.offer = fields.offer.trim();
    if (fields.price !== undefined) d.price = fields.price.trim();
    return;
  }
  if (!d.pages.length) d.pages = [{ id: d.page || MAIN_PAGE, name: "Main" }];
  const p = d.pages.find((x) => x.id === fields.gtm);
  if (!p) throw new TruthError(`No GTM "${fields.gtm}" in this file.`);
  const groups = new Set(d.subjects.filter((s) => s.kind === "audience").map((s) => s.id));
  const unknown = (fields.audiences ?? []).filter((a) => !groups.has(a));
  if (unknown.length) throw new TruthError(`No group of buyers called ${unknown.map((a) => `"${a}"`).join(", ")}. Add it first (get_subjects lists them).`);
  const o: OfferOverride = { ...p.offer };
  if (fields.message !== undefined) o.promise = fields.message.trim() || undefined;
  if (fields.offer !== undefined) o.offer = fields.offer.trim() || undefined;
  if (fields.price !== undefined) o.price = fields.price.trim() || undefined;
  if (fields.audiences !== undefined) o.audiences = fields.audiences.length ? [...new Set(fields.audiences)] : undefined;
  p.offer = ownFields(o).length ? storedOverride(o) : undefined;
};

export const writeBet = (t: TruthFiles, bet: Bet | null): void =>
  void updateDoc(t.dir, (d) => {
    d.bet = bet ? { stage: bet.stage, says: bet.says, primary: bet.primary, log: bet.log, ...(bet.test ? { test: bet.test } : {}), ...(bet.count ? { count: bet.count } : {}), ...(bet.tally?.length ? { tally: bet.tally } : {}), ...(bet.checkpoints?.length ? { checkpoints: bet.checkpoints } : {}), ...(bet.binding ? { binding: bet.binding } : {}) } : undefined;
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
  subject?: string;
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
  ...(f.subject ? { subject: f.subject } : {}),
});

// Supersede, never overwrite: the claim's current version ends today and the new one starts,
// with the old one kept under it in `was`. A new id is a new claim. Changing the words or proof
// takes the check back: it's checked again like a new fact (a proof found in the code is
// confirmed; one only docs back waits for a person). Nothing changed: nothing is written.
export const supersedeClaim = (t: TruthFiles, id: string, draft: ClaimDraft): void =>
  void updateDoc(t.dir, (d) => {
    const fileDay = fileDayOf(t.dir);
    const on = today();
    const by = draft.by ?? "you";
    const at = d.facts.findIndex((f) => f.id.toLowerCase() === id);
    const f = d.facts[at];
    if (!f) {
      if (!draft.says?.trim()) throw new TruthError(`A new claim "${id}" needs its words.`);
      d.facts.push({
        id,
        says: draft.says.trim(),
        ...(draft.kind && draft.kind !== "fact" ? { kind: draft.kind } : {}),
        ...(draft.proof?.trim() ? { proof: draft.proof.trim() } : {}),
        ...(draft.evidence?.length ? { evidence: draft.evidence } : {}),
        ...(draft.value !== undefined ? { value: draft.value } : {}),
        ...(draft.unit?.trim() ? { unit: draft.unit.trim() } : {}),
        ...(draft.confidence ? { confidence: draft.confidence } : {}),
        ...(draft.subject ? { subject: draft.subject } : {}),
        since: on,
        by,
      });
      return;
    }
    const next: Fact = {
      id: f.id,
      says: draft.says?.trim() || f.says,
      ...(f.kind ? { kind: f.kind } : {}),
      ...((draft.proof?.trim() || f.proof) ? { proof: draft.proof?.trim() || f.proof } : {}),
      ...((draft.evidence ?? f.evidence)?.length ? { evidence: draft.evidence ?? f.evidence } : {}),
      ...((draft.value ?? f.value) !== undefined ? { value: draft.value ?? f.value } : {}),
      ...((draft.unit?.trim() || f.unit) ? { unit: draft.unit?.trim() || f.unit } : {}),
      ...((draft.confidence ?? f.confidence) ? { confidence: draft.confidence ?? f.confidence } : {}),
      ...((draft.subject ?? f.subject) ? { subject: draft.subject ?? f.subject } : {}),
      since: on,
      by,
    };
    const same = (["says", "proof", "value", "unit", "confidence", "subject"] as const).every((k) => next[k] === f[k]) && JSON.stringify(next.evidence ?? []) === JSON.stringify(f.evidence ?? []);
    if (same) return;
    // Only the words a person checked stay checked: new words or proof are checked again. A belief's
    // or assumption's lock means nothing, so it simply goes with the old version.
    const keepLock = f.confirmed && next.says === f.says && next.proof === f.proof && (f.kind ?? "fact") === "fact";
    d.facts[at] = { ...next, ...(keepLock && f.confirmed ? { confirmed: f.confirmed } : {}), was: [...(f.was ?? []), pastOf(f, on, fileDay)] };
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
