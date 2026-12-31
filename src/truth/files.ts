// A product's .tract file: its whole go-to-market in one plain YAML file at the root
// of its repo. The promise, who it's for, the facts it may say (each tied to the code
// that proves it), the bet it's making, the board and Claude's last changes to it, and Claude's
// brief on each card. People and agents change it through the
// app and MCP; coding agents leave it alone (setup adds *.tract to .ignore).

import { localDay } from "../core/dates.ts";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { AREAS, ASSET_KINDS, CHANNELS, CLAIM_KINDS, CONFIDENCES, type ClaimKind, type ClaimVersion, type Confidence, NODE_KINDS, SHAPES, NODE_STATUSES, RULE_KINDS, STAGES, SUBJECT_KINDS, SURFACE_TYPES, type Audience, type Bet, type StrategyRule, type Subject } from "../core/types.ts";
import { cardText, domainOf, findSubject, freeSubjectId, mergeSubjects, SUBJECT_OF_CARD, subjectFromCard } from "../core/subjects.ts";
import { ownFields, resolveGtm, type BaseOffer, type GtmOffer, type OfferOverride } from "../core/offers.ts";
import { TruthError } from "../shared/errors.ts";
import { defaultSqlitePath } from "../shared/store.ts";
import { OUTCOME_KINDS } from "../core/outcomes.ts";
import { merge3, type MergeConflict } from "../core/merge3.ts";
import { peopleData, type PeopleFinding } from "../core/peopledata.ts";
import { FATES, IDEA_DOES, IDEA_IS } from "../core/becoming.ts";
import { HOW, PAGES, PARTS } from "../core/work.ts";

const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase-with-dashes");
// [x, y] in board units. A plain list of two numbers, not a tuple: some harnesses don't read a tuple's
// item types (prefixItems) and send strings, so a number written as a string ("120") reads as one.
const coord = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/, "a number").transform(Number)]);
export const point = (what = "[x, y] in board units, as two numbers") =>
  z
    .array(coord)
    .length(2)
    .transform(([x, y]) => [x, y] as [number, number])
    .describe(what);
const Point = point();

export const BoardSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: Slug,
        kind: z.enum(NODE_KINDS),
        // A card that shows a subject has no label of its own in the file: it's the subject's name.
        label: z.string().default(""),
        subject: Slug.optional(),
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
        find: z.string().max(300).optional(),
        on: Slug.optional(),
        act: z.string().max(40).optional(),
      })
      .refine((n) => n.label.trim() || n.subject, { message: "a card needs a label (or a subject to show)", path: ["label"] }),
    )
    .default([]),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional(), says: z.string().max(140).optional() })).default([]),
  // Named regions you draw on the board. A card is in the frame that holds its corner.
  frames: z.array(z.object({ id: Slug, label: z.string(), at: Point, size: Point, area: z.enum(AREAS).optional() })).optional(),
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
  // `by`: the person who made the call (git's user.name), so a team sees who killed or kept it.
  log: z.array(z.object({ on: z.string(), stage: z.enum(STAGES), why: z.string().default(""), n: z.number().int().min(0).optional(), by: z.string().max(80).optional() })).default([]),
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
      // Lines (from->to) Claude drew or rewrote in this change: undoing it takes them back.
      lines: z.array(z.string()).optional(),
      // Cards Claude moved when asked to arrange the board: undoing it puts them back, yours too.
      moved: z.array(z.string()).optional(),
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
  // New words on the same proof: nobody has read them against the proof yet, so the fact waits for
  // a person instead of being taken as proven the moment its proof is found.
  reworded: z.literal(true).optional(),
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

// `id` is random: two touches word for word the same (one person, one community, one day, on two
// branches) are still two when the branches merge.
export const TouchSchema = z.object({ on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), community: z.string().min(1).max(200), by: z.string().min(1).max(80), id: z.string().regex(/^[a-z0-9]{1,16}$/) });
export type TouchLine = z.output<typeof TouchSchema>;

// How buyers do a job, as agents have learned it (src/core/work.ts, docs/adr/0031). Under one key of its
// own: an older Tract keeps top-level keys it doesn't know and drops nested ones.
const FromSchema = z.array(z.object({ how: z.enum(HOW), by: z.enum(PAGES).optional(), ev: z.string().optional(), url: z.string().optional(), on: z.string(), agent: z.string() }));
const VersionSchema = z.object({ says: z.string(), from: FromSchema });
const DetailSchema = VersionSchema.extend({ also: z.array(VersionSchema).optional() }).optional();
const ViewSchema = z.object({ enter: z.string(), says: z.string(), why: z.string(), unless: z.string(), on: z.string(), by: z.string(), heard: z.number().int() });
const WorkSchema = z.object({
  id: Slug,
  buyers: Slug,
  job: z.string().min(1),
  steps: z.array(z.object({ id: Slug, does: DetailSchema, who: DetailSchema, with: DetailSchema, wrong: DetailSchema, often: DetailSchema })).default([]),
  roles: z.array(z.object({ id: Slug, name: z.string(), subject: Slug.optional(), parts: z.partialRecord(z.enum(PARTS), z.object({ from: FromSchema })).default({}) })).default([]),
  view: ViewSchema.optional(),
  views: z.array(ViewSchema.extend({ learned: z.string() })).optional(),
  tries: z.array(z.object({ id: Slug, step: Slug })).optional(),
});

// What the product is and could become (src/core/becoming.ts, docs/adr/0032). A top-level key, like `work`.
const LineSchema = z.object({ today: z.string(), becomes: z.string(), on: z.string(), by: z.string() });
const MissionSchema = z.object({ says: z.string(), on: z.string(), by: z.string() });
const BecomingSchema = z.object({
  mission: MissionSchema.optional(),
  missions: z.array(MissionSchema.extend({ learned: z.string() })).optional(),
  line: LineSchema.optional(),
  lines: z.array(LineSchema.extend({ learned: z.string() })).optional(),
  areas: z
    .array(
      z.object({
        id: Slug,
        name: z.string(),
        today: z.string(),
        becomes: z.string(),
        fate: z.enum(FATES),
        into: Slug.optional(),
        dive: z.object({ really: z.string(), fullest: z.string(), changes: z.string(), breaks: z.string(), ev: z.array(z.string()).optional(), on: z.string(), by: z.string() }).optional(),
      }),
    )
    .default([]),
  ideas: z.array(z.object({ id: Slug, says: z.string(), area: Slug.optional(), does: z.enum(IDEA_DOES), why: z.string(), reopen: z.string().optional(), is: z.enum(IDEA_IS), on: z.string(), by: z.string() })).default([]),
  versions: z.array(z.object({ id: Slug, is: z.string(), on: z.string(), by: z.string() })).default([]),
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
  delivered: z.object({ via: z.enum(["gmail", "copied", "seen"]), on: z.string(), hash: z.string() }).optional(),
});

// The hint text older `tract init` runs wrote as the promise, buyer and offer. It reads as empty, so
// no agent, brief or menu takes it for the product's words, and the next write clears it.
const INIT_HINTS = new Set(["Replace with the one thing you want every buyer to remember.", "Who pays, in one line: role, size, situation.", "What they get and what it costs."]);
const unhint = (s: string): string => (INIT_HINTS.has(s.trim()) ? "" : s);

const DocSchema = z.object({
  tract: z.literal(1, { error: "tract: 1 is the only version so far" }),
  product: Slug,
  name: z.string().min(1),
  // The invariant: one primary promise per GTM. This is the product's; a GTM can set its own.
  promise: z.string({ error: "promise must be one sentence: each GTM has exactly one promise" }).transform(unhint),
  buyer: z.string().default("").transform(unhint),
  offer: z.string().default("").transform(unhint),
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
  board: BoardSchema.default({ nodes: [], edges: [] }),
  // Read only to bring old files forward: Claude's suggestion sets from before it edited the board directly.
  versions: z.record(z.string(), z.object({ description: z.string().default(""), by: z.string().default("you"), board: BoardSchema })).default({}),
  // Claude's last changes to the open page's board, each with the board as it was before, so it can be undone.
  history: HistorySchema,
  // The GTMs in this file, in order, and which one is open. Each closed page keeps its own board
  // and Claude's changes to it; the open one's are `board` and `history`.
  page: Slug.default(MAIN_PAGE),
  // A page's `offer` stays on its entry whether or not it's open.
  // `merged`: a person folded this branch into the product's offer (main) (adr 0023, 0053).
  pages: z.array(z.object({ id: Slug, name: z.string().min(1), board: BoardSchema.optional(), history: HistorySchema.optional(), bet: BetSchema.optional(), offer: OfferOverrideSchema.optional(), merged: z.object({ on: z.string(), why: z.string().default(""), by: z.string().max(80).optional() }).optional(),
    // What main said when this left it (docs/adr/0053).
    base: z.object({ buyer: z.string(), promise: z.string(), price: z.string(), offer: z.string() }).partial().optional() })).default([]),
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
            // Who said yes, by name (git's user.name): a teammate, never a buyer.
            by: z.string().max(80).optional(),
            override: z.string().optional(),
            values: z.record(z.string(), z.string()).optional(),
            template: z.object({ sample: z.array(z.string()), touches: z.string(), count: z.object({ approved: z.number().int(), held: z.number().int() }).optional(), items: z.record(z.string(), z.string()).optional(), held: z.record(z.string(), z.array(z.string())).optional() }).optional(),
          })
          .optional(),
        // `print`: what the file held right after Tract wrote it, to tell your own edits there from ours.
        // `reads`: the words as they read, values filled in, when they went out.
        published: z.object({ hash: z.string(), reads: z.string().optional(), on: z.string(), file: z.string(), print: z.string().optional() }).optional(),
        suggested: z.object({ title: z.string().default(""), body: z.string(), why: z.string().default(""), by: z.string(), at: z.string(), base: z.string() }).optional(),
        // Read only to bring old files forward: an email's recipient, in Postgres now.
        to: z.string().optional(),
        // The finds (by id) this answers.
        replies: z.array(z.number().int()).optional(),
        // A post or email the person sent themselves, and the words they sent.
        delivered: z.object({ via: z.enum(["gmail", "copied", "seen"]), on: z.string(), hash: z.string() }).optional(),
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
  // First touches sent, one line each, so the daily cap per community counts the whole team's: the day,
  // the community and the teammate who sent it. Never who it went to (adr 0011). Oldest first, so two
  // branches append at the same end and the merge rule keeps both.
  touches: z.array(TouchSchema).default([]),
  work: z.array(WorkSchema).default([]),
  becoming: BecomingSchema.optional(),
});

export type TractDoc = z.input<typeof DocSchema>;
export type Tract = z.output<typeof DocSchema>;

// The one .tract file at a repo's root.
export const findTract = (repo: string): string => {
  const files = existsSync(repo) ? readdirSync(repo).filter((f) => f.endsWith(".tract")) : [];
  if (files.length === 1) return join(repo, files[0] ?? "");
  if (files.length > 1) throw new TruthError(`${repo} has ${files.length} .tract files. Keep one per repo.`);
  throw new TruthError(`No .tract file in ${repo}. Run \`tract init\` there, or /mcp__tract__start in Claude Code.`);
};

// Before a commit (`tract check --staged`), the .tract file is read as it is being committed, like
// the code: a confirmation left unstaged on disk isn't part of the commit, and CI won't see it.
// A file that isn't staged at all (never added) is read from disk.
const docText = (path: string): string => {
  if (process.env.TRACT_STAGED === "1") {
    const r = spawnSync("git", ["-C", dirname(path), "show", `:./${basename(path)}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (r.status === 0) return r.stdout;
  }
  return readFileSync(readPath(path), "utf8");
};

// ------------------------------------------------------------------ dev copies
// A dev build (TRACT_DEV=1: `pnpm dev`, or `TRACT_DEV=1 tract mcp`) is Tract's own code while it's
// being changed. It never overwrites a product's real .tract file: its first write copies the file
// beside the store, and from then on it reads and writes that copy. `tract promote` merges the copy
// into the real file (the merge rule git uses for .tract files, against the file as it was when the
// copy was made); `tract promote --drop` throws it away.

const devBuild = (): boolean => process.env.TRACT_DEV === "1";

export const devCopyOf = (path: string): { copy: string; base: string } => {
  const real = resolve(path);
  const name = `${createHash("sha256").update(real).digest("hex").slice(0, 12)}-${basename(real)}`;
  const dir = join(dirname(defaultSqlitePath()), "dev");
  return { copy: join(dir, name), base: join(dir, `${name}.base`) };
};

// The file this process reads for a product's .tract file: its dev copy, in a dev build that made one.
export const readPath = (path: string): string => (devBuild() && existsSync(devCopyOf(path).copy) ? devCopyOf(path).copy : path);

export type Promotion = { did: "nothing" | "promoted" | "dropped"; file: string } | { did: "conflict"; file: string; why: string };

// Put a dev copy's changes into the real file, or drop them. A person's act: the CLI's, never an agent's.
export const promoteDevCopy = (path: string, drop = false): Promotion => {
  const { copy, base } = devCopyOf(path);
  if (!existsSync(copy)) return { did: "nothing", file: path };
  if (!drop) {
    const real = existsSync(path) ? readFileSync(path, "utf8") : "";
    const merged = mergeTractTexts(existsSync(base) ? readFileSync(base, "utf8") : real, readFileSync(copy, "utf8"), real);
    if (!merged.ok) return { did: "conflict", file: path, why: merged.why };
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, merged.text);
    renameSync(tmp, path);
  }
  rmSync(copy, { force: true });
  rmSync(base, { force: true });
  return { did: drop ? "dropped" : "promoted", file: path };
};

export const readDoc = (path: string): Tract => parseDoc(docText(path), path);

// One read of a product asks for its file dozens of times, and both YAML and the checks on it are slow:
// a file with a month of agent runs in it took over a second a screen. Each text is read once, and
// callers change what they get, so each gets its own copy. Keyed by the text itself, so it can't be stale.
const READS = new Map<string, { doc: Tract; later: Record<string, unknown> | null }>();
// Held by size, not by count: a person with fifty businesses reads fifty files in turn, and a cache of
// thirty-two files then never holds the next one (a screen across them took half a minute).
const READS_CHARS = 16_000_000;
let held = 0;
// Plain data only, which is all a .tract file holds: far quicker than structuredClone.
const copyOf = <T>(v: T): T => {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(copyOf) as T;
  const out: Record<string, unknown> = {};
  for (const k in v) out[k] = copyOf((v as Record<string, unknown>)[k]);
  return out as T;
};
const readOnce = (text: string, label: string): { doc: Tract; later: Record<string, unknown> | null } => {
  let raw: unknown;
  try {
    raw = parse(text) as unknown;
  } catch (e) {
    throw new TruthError(`${label} isn't valid YAML: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  const r = DocSchema.safeParse(raw ?? {});
  if (!r.success) throw new TruthError(`${label}: ${r.error.issues.map((i) => `${i.path.join(".") || "file"} ${i.message}`).join("; ")}`);
  withSubjects(r.data);
  // Fields a newer Tract wrote that this one doesn't know: written back as they were, so an older
  // build (stage0, a teammate's) never drops them (expand and contract, tests/expandcontract.test.ts).
  const extra = raw && typeof raw === "object" && !Array.isArray(raw) ? Object.entries(raw).filter(([k]) => !(k in DocSchema.shape)) : [];
  return { doc: r.data, later: extra.length ? Object.fromEntries(extra) : null };
};

// A .tract file's text, read as readDoc reads it: a past version from git (replays), named by `label`
// in what it says is wrong.
export const parseDoc = (text: string, label: string): Tract => {
  const had = READS.get(text) ?? readOnce(text, label);
  // Newest last, so the first one is the longest unused. The one just read always stays.
  if (!READS.delete(text)) held += text.length;
  READS.set(text, had);
  for (const oldest of READS.keys()) {
    if (held <= READS_CHARS || oldest === text) break;
    READS.delete(oldest);
    held -= oldest.length;
  }
  const doc = copyOf(had.doc);
  READ.set(doc, shown(doc));
  if (had.later) LATER.set(doc, copyOf(had.later));
  return doc;
};
const LATER = new WeakMap<object, Record<string, unknown>>();

// ------------------------------------------------------------------ subjects
// Every subject lives once, in `subjects`. Reading fills each card that shows one with its name, line
// and address; writing leaves them out of the card again, so the file holds each thing once. Older
// files (offer `audiences`, cards that own their words, `audience:` written as free text) are brought
// forward in memory on every read, and written in the new shape only when the file is next written.

type Node = Tract["board"]["nodes"][number];
export const boardsOf = (d: Tract): Tract["board"][] => [d.board, ...d.pages.flatMap((p) => (p.board ? [p.board] : []))];

// What each card on the open board showed of its subject when the file was read, so a write can
// tell a card someone edited (its words become the subject's) from one that only came along.
type Shown = Map<string, { subject: string; label: string; notes?: string; url?: string }>;
const READ = new WeakMap<object, Shown>();
const shown = (d: Tract): Shown => new Map(d.board.nodes.flatMap((n) => (n.subject ? [[n.id, { subject: n.subject, label: n.label, notes: n.notes, url: n.url }] as const] : [])));

const fill = (n: Node, s: Subject): void => {
  const t = cardText(s);
  n.label = t.label;
  if (t.notes) n.notes = t.notes;
  else delete n.notes;
  if (t.url) n.url = t.url;
  else delete n.url;
};

// Bring a file forward and fill every card from its subject. Run on every read and before every
// write; running it twice changes nothing.
const withSubjects = (d: Tract): void => {
  const subjects = d.subjects as Subject[];
  const byId = (id: string) => subjects.find((s) => s.id === id);
  // The offer's audiences are subjects of kind audience, with the same ids.
  for (const a of d.audiences) if (!byId(a.id)) subjects.push({ id: a.id, kind: "audience", name: a.who.trim() || a.id });
  d.audiences = [];
  const buyersBefore = subjects.filter((s) => s.kind === "audience").map((s) => s.id);
  const boards = boardsOf(d);
  for (const b of boards)
    for (const n of b.nodes) {
      const want = SUBJECT_OF_CARD[n.kind];
      if (!want) {
        delete n.subject;
        continue;
      }
      // Its own reference (or one merged since), else a subject with the card's id: the same group,
      // drawn before cards referenced anything. A card of another kind than its subject gets its own.
      const named = n.subject ? findSubject(subjects, n.subject) : null;
      const found = named ?? (!n.subject ? (byId(n.id) ?? subjects.find((s) => s.mergedFrom?.some((m) => m.id === n.id))) : undefined);
      if (found && found.kind === want) {
        if (!n.subject && n.label.trim()) {
          // A card from before subjects: it's what the person sees, so its words win; the offer's line stays as the about.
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
      subjects.push(subjectFromCard({ label: n.label || n.subject || n.id, notes: n.notes, url: n.url }, id, want));
      n.subject = id;
    }
  // `audience:` names a subject by id. Older files wrote a card's id or the group's name.
  for (const b of boards)
    for (const n of b.nodes) {
      const said = n.audience?.trim();
      if (!said) continue;
      const card = b.nodes.find((x) => x.id === said && x.kind === "audience" && x.subject);
      const s = card ? byId(card.subject ?? "") : findSubject(subjects.filter((x) => x.kind === "audience"), said);
      if (s) n.audience = s.id;
      else {
        const id = freeSubjectId(subjects, said);
        subjects.push({ id, kind: "audience", name: said });
        n.audience = id;
      }
    }
  for (const b of boards)
    for (const n of b.nodes) {
      const s = n.subject ? byId(n.subject) : undefined;
      if (s) fill(n, s);
    }
  for (const f of d.facts) {
    const s = f.subject ? findSubject(subjects, f.subject) : null;
    if (s) f.subject = s.id;
  }
  keepNewBuyersOnTheirGtm(d, buyersBefore);
};

// Groups of buyers are the product's, and a GTM without its own list sells to all of them. So a group
// first drawn on a branch would join main's buyers too. Instead every other GTM without its own list
// is pinned to the groups it had, the way starting a branch with a new buyer pins them (pages.ts).
const keepNewBuyersOnTheirGtm = (d: Tract, before: string[]): void => {
  const born = d.subjects.filter((s) => s.kind === "audience" && !before.includes(s.id)).map((s) => s.id);
  if (!born.length || d.pages.length < 2) return;
  const main = d.pages.some((p) => p.id === MAIN_PAGE) ? MAIN_PAGE : d.pages[0]?.id;
  const boards: [string, Tract["board"]][] = [[d.page, d.board], ...d.pages.flatMap((p): [string, Tract["board"]][] => (p.board && p.id !== d.page ? [[p.id, p.board]] : []))];
  const homes = new Set(born.flatMap((id) => boards.filter(([, b]) => b.nodes.some((n) => n.subject === id || n.audience === id)).map(([page]) => page)));
  if (!homes.size || homes.has(main ?? "")) return;
  const prior = ["default", ...before.filter((id) => id !== "default")];
  d.pages = d.pages.map((p) => (homes.has(p.id) || p.offer?.audiences ? p : { ...p, offer: { ...p.offer, audiences: prior } }));
};

// A card on the open board whose words someone changed since the file was read changes its subject.
const takeEdits = (d: Tract, before: Shown | undefined): void => {
  if (!before) return;
  for (const n of d.board.nodes) {
    const was = before.get(n.id);
    const s = n.subject ? (d.subjects as Subject[]).find((x) => x.id === n.subject) : undefined;
    if (!was || !s || was.subject !== n.subject || SUBJECT_OF_CARD[n.kind] !== s.kind) continue;
    if (n.label.trim() && n.label !== was.label) s.name = n.label.trim();
    if ((n.notes ?? "") !== (was.notes ?? "")) {
      if (n.notes?.trim()) s.about = n.notes.trim();
      else delete s.about;
    }
    if ((n.url ?? "") !== (was.url ?? "")) {
      const domain = domainOf(n.url);
      if (n.url) s.url = n.url;
      else delete s.url;
      if (domain) s.domain = domain;
      else delete s.domain;
    }
  }
};

// A card as the file holds it: a card that shows a subject keeps only the reference.
const stored = (n: Node): Record<string, unknown> => {
  const out = Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== ""));
  if (n.subject) {
    delete out.label;
    delete out.notes;
    delete out.url;
  }
  return out;
};
const storedBoard = (b: Tract["board"]) => ({ ...(b.frames?.length ? { frames: b.frames } : {}), nodes: b.nodes.map(stored), edges: b.edges });
// Only the fields a GTM really sets: blank ones fall back to the product's, so they aren't written.
const storedOverride = (o: OfferOverride): OfferOverride => Object.fromEntries(ownFields(o).map((f) => [f, f === "audiences" ? o.audiences : o[f]?.trim()]));
const storedSubject = (s: Subject) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)));

// Fold one subject into another everywhere in the file: cards on every GTM and in Claude's history,
// audience links, rule scopes and claims. Returns the subject that's left.
export const mergeSubjectsIn = (path: string, from: string, into: string, on = today()): Subject => {
  let left: Subject | undefined;
  updateDoc(path, (d) => {
    const histories = [d.history, ...d.pages.map((p) => p.history ?? [])].flat().map((h) => h.board);
    const boards = [...boardsOf(d), ...histories];
    const w = mergeSubjects({ subjects: d.subjects, boards, rules: d.rules, claims: d.facts }, from, into, on);
    d.subjects = w.subjects;
    boards.forEach((b, i) => (b.nodes = w.boards[i]?.nodes ?? b.nodes));
    d.rules = w.rules;
    d.facts = w.claims;
    // A GTM's own groups of buyers name the one that's left.
    for (const p of d.pages) if (p.offer?.audiences) p.offer.audiences = [...new Set(p.offer.audiences.map((a) => (a === from ? into : a)))];
    for (const j of d.work) {
      if (j.buyers === from) j.buyers = into;
      for (const r of j.roles) if (r.subject === from) r.subject = into;
    }
    // Every card now shows the subject that's left.
    for (const b of boardsOf(d)) for (const n of b.nodes) if (n.subject === into) fill(n, w.subjects.find((s) => s.id === into) as Subject);
    READ.delete(d);
    left = w.subjects.find((s) => s.id === into);
  });
  return left as Subject;
};

// Subjects a person or agent adds by hand (a channel, a market): new ids only; an id that's taken is left alone.
export const addSubjects = (path: string, add: Subject[]): string[] => {
  const added: string[] = [];
  updateDoc(path, (d) => {
    for (const s of add) {
      if (findSubject(d.subjects, s.id)) continue;
      const domain = s.domain ?? domainOf(s.url) ?? undefined;
      d.subjects.push({ ...s, ...(domain ? { domain } : {}) });
      added.push(s.id);
    }
  });
  return added;
};

export const readSubjects = (path: string): Subject[] => readDoc(path).subjects;

const HEADER = "# Go-to-market for this product, kept by Tract. Change it in the Tract app or through the tract MCP.\n";

// Written in a fixed order so diffs stay small and readable; empty sections are left out.
export const writeDoc = (path: string, doc: TractDoc): void => {
  const text = docText_(doc);
  const from = readPath(path);
  // Nothing changed: the file isn't touched, so reading or registering a repo leaves no diff.
  if (existsSync(from) && readFileSync(from, "utf8") === text) return;
  // A dev build writes its copy; its first write keeps the real file as it was, for the merge back.
  let to = path;
  if (devBuild() && existsSync(path)) {
    const dev = devCopyOf(path);
    if (!existsSync(dev.copy)) {
      mkdirSync(dirname(dev.copy), { recursive: true });
      writeFileSync(dev.base, readFileSync(path, "utf8"));
    }
    to = dev.copy;
  }
  // Written beside it and moved into place, so a reader never sees half a file.
  const tmp = `${to}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, to);
};

// The file's text for a doc, as writeDoc writes it.
const docText_ = (doc: TractDoc): string => {
  const d = DocSchema.parse(doc);
  takeEdits(d, READ.get(doc));
  withSubjects(d);
  const out: Record<string, unknown> = { tract: 1, product: d.product, name: d.name, promise: d.promise, buyer: d.buyer, offer: d.offer, ...(d.price.trim() ? { price: d.price } : {}) };
  if (d.bet) out.bet = d.bet;
  if (d.subjects.length) out.subjects = (d.subjects as Subject[]).map(storedSubject);
  for (const k of ["pillars", "disqualifiers", "facts", "dropped", "rules"] as const) if (d[k].length) out[k] = d[k];
  if (d.pages.length) {
    out.page = d.page;
    const offer = (p: Tract["pages"][number]) => ({ ...(ownFields(p.offer).length ? { offer: storedOverride(p.offer ?? {}) } : {}), ...(p.merged ? { merged: p.merged } : {}), ...(p.base ? { base: p.base } : {}) });
    out.pages = d.pages.map((p) => (p.id === d.page ? { id: p.id, name: p.name, ...offer(p) } : { id: p.id, name: p.name, ...offer(p), ...(p.board ? { board: storedBoard(p.board) } : {}), ...(p.history?.length ? { history: p.history } : {}), ...(p.bet ? { bet: p.bet } : {}) }));
  }
  out.board = storedBoard(d.board);
  if (Object.keys(d.versions).length) out.versions = d.versions;
  if (Object.keys(d.assets).length) out.assets = d.assets;
  if (d.history.length) out.history = d.history;
  if (Object.keys(d.briefs).length) out.briefs = d.briefs;
  if (d.touches.length) out.touches = [...d.touches].sort((a, b) => a.on.localeCompare(b.on));
  if (d.work.length) out.work = d.work;
  if (d.becoming) out.becoming = d.becoming;
  for (const [k, v] of Object.entries(LATER.get(doc) ?? {})) out[k] ??= v;
  return HEADER + stringify(out, { lineWidth: 0 });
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
  subject?: string;
  versions: number;
  // New words on an unchanged proof, waiting for a person to read them against it.
  reworded?: true;
}

const day = (iso: string): string => iso.slice(0, 10);
const today = (): string => localDay();

// When a claim from an older file started: the day a person confirmed it, else the file's date.
const sinceOf = (f: Fact, fileDay: string): string => f.since ?? (f.confirmed ? day(f.confirmed.on) : fileDay);
const fileDayOf = (path: string): string => (existsSync(path) ? localDay(statSync(path).mtime) : today());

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
  ...(f.reworded ? { reworded: true as const } : {}),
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
      if (!l) return f;
      // A person's yes covers the words as they stand now.
      const next = { ...f, confirmed: { print: l.fingerprint, excerpt: l.excerpt, on: l.confirmedAt } };
      delete next.reworded;
      return next;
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
    const fact = (f.kind ?? "fact") === "fact";
    const keepLock = f.confirmed && next.says === f.says && next.proof === f.proof && fact;
    // New words on the same proof: the proof was read against the old words, not these, so the fact
    // waits for a person (and stays waiting) until someone reads them against it.
    const reworded = fact && !!next.proof && next.proof === f.proof && (next.says !== f.says || !!f.reworded);
    d.facts[at] = { ...next, ...(keepLock && f.confirmed ? { confirmed: f.confirmed } : {}), ...(reworded ? { reworded: true as const } : {}), was: [...(f.was ?? []), pastOf(f, on, fileDay)] };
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

// ------------------------------------------------------------------ two branches' files, merged
// Git's merge driver for *.tract (`tract merge-file %O %A %B`): each side is read the way every read
// reads it, the three are merged field by field (src/core/merge3.ts), and the result is checked and
// written the way every write writes it. The open GTM's board sits at the top of the file and the
// others' in `pages`, so each side is first unfolded into every GTM holding its own board: two
// branches that opened different GTMs still merge each GTM's cards with that GTM's.

type Raw = Record<string, unknown>;
type RawPage = Raw & { id?: unknown };

// A side as the file would hold it after a write, so formatting and old shapes don't read as changes.
const canonical = (text: string, which: string): Raw => {
  if (!text.trim()) return {};
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (e) {
    throw new TruthError(`${which} isn't valid YAML: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  }
  const r = DocSchema.safeParse(raw ?? {});
  if (!r.success) throw new TruthError(`${which}: ${r.error.issues.map((i) => `${i.path.join(".") || "file"} ${i.message}`).join("; ")}`);
  withSubjects(r.data);
  return parse(docText_(r.data)) as Raw;
};

const PAGED = ["board", "history", "bet"] as const;
const unfold = (r: Raw, paged: boolean): Raw => {
  if (!paged || !Object.keys(r).length) return r;
  const open = typeof r.page === "string" ? r.page : MAIN_PAGE;
  const pages = (Array.isArray(r.pages) && r.pages.length ? r.pages : [{ id: open, name: "Main" }]) as RawPage[];
  const out: Raw = { ...r, pages: pages.map((p) => (p.id === open ? { ...p, ...Object.fromEntries(PAGED.flatMap((k) => (r[k] === undefined ? [] : [[k, r[k]]]))) } : p)) };
  return Object.fromEntries(Object.entries(out).filter(([k]) => k !== "page" && !(PAGED as readonly string[]).includes(k)));
};
const fold = (r: Raw, open: string | undefined): Raw => {
  const pages = r.pages as RawPage[] | undefined;
  if (!pages?.length) return r;
  const id = pages.some((p) => p.id === open) ? open : (pages[0]?.id as string);
  const page = pages.find((p) => p.id === id) as RawPage;
  const out: Raw = { ...r, page: id, pages: pages.map((p) => (p.id === id ? Object.fromEntries(Object.entries(p).filter(([k]) => !(PAGED as readonly string[]).includes(k))) : p)) };
  for (const k of PAGED) if (page[k] !== undefined) out[k] = page[k];
  return out;
};

export type TractMerge = { ok: true; text: string } | { ok: false; why: string; conflicts: MergeConflict[] };

// `base` is the common ancestor (empty when both sides added the file), `ours` the current branch's.
export const mergeTractTexts = (base: string, ours: string, theirs: string): TractMerge => {
  let sides: Raw[];
  try {
    sides = [canonical(base, "The common version"), canonical(ours, "Our version"), canonical(theirs, "Their version")];
  } catch (e) {
    return { ok: false, why: e instanceof Error ? e.message : String(e), conflicts: [] };
  }
  const paged = sides.some((s) => Array.isArray(s.pages) && s.pages.length > 0);
  const [o, a, b] = sides.map((s) => unfold(s, paged)) as [Raw, Raw, Raw];
  const conflicts: MergeConflict[] = [];
  const merged = merge3(o, a, b, "", conflicts) as Raw;
  if (conflicts.length) return { ok: false, why: `Both branches changed ${conflicts.map((c) => c.path).join(", ")}`, conflicts };
  const open = typeof sides[1]?.page === "string" ? sides[1].page : undefined;
  try {
    return { ok: true, text: docText_(fold(merged, open) as TractDoc) };
  } catch (e) {
    const why = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".") || "file"} ${i.message}`).join("; ") : e instanceof Error ? e.message : String(e);
    return { ok: false, why: `The merged file doesn't hold together: ${why}`, conflicts: [] };
  }
};

// ------------------------------------------------------------------ first touches across the team
// One line per first touch sent from this clone; lines older than a month go, since the cap is per day.
export const logTouch = (path: string, line: Omit<TouchLine, "id">): void =>
  void updateDoc(path, (d) => {
    const month = new Date(Date.parse(`${line.on}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
    d.touches = [...d.touches.filter((t) => t.on >= month), { ...line, id: randomBytes(5).toString("hex") }];
  });

export const touchesOn = (path: string, on: string): TouchLine[] => readDoc(path).touches.filter((t) => t.on === on);

// ------------------------------------------------------------------ people kept out of git
// What in the file would put a person in git (adr 0011): an address, a handle, their words with their
// name on them. Read as it's being committed when the hook runs.
export const peopleInFile = (path: string): PeopleFinding[] => {
  const raw = (parse(docText(path)) ?? {}) as Raw;
  const d = readDoc(path);
  const proofs = d.facts.flatMap((f) => (f.proof && /^https?:\/\//.test(f.proof) ? [f.proof] : []));
  return peopleData(raw, { names: [d.product, d.name], domains: proofs.flatMap((u) => domainOf(u) ?? []) });
};

// Who committed the approval of copy `id` for words `hash`: the author of the first commit whose file
// holds that approval when its parent's didn't. Not the last commit to touch the hash: publishing or a
// suggestion writes the same hash elsewhere in the file later. "" when no commit added it.
export const approvalAddedBy = (repo: string, file: string, id: string, hash: string): string => {
  const rel = relative(repo, file);
  const log = spawnSync("git", ["-C", repo, "log", "--reverse", "--format=%H %an", `-S${hash}`, "--", rel], { encoding: "utf8" });
  if (log.status !== 0) return "";
  const approvedIn = (rev: string): boolean => {
    const shown = spawnSync("git", ["-C", repo, "show", `${rev}:${rel}`], { encoding: "utf8" });
    if (shown.status !== 0) return false;
    try {
      return parseDoc(shown.stdout, rev).assets[id]?.approved?.hash === hash;
    } catch {
      return false;
    }
  };
  for (const line of log.stdout.split("\n").filter(Boolean)) {
    const sp = line.indexOf(" ");
    const sha = line.slice(0, sp);
    if (approvedIn(sha) && !approvedIn(`${sha}^`)) return line.slice(sp + 1).trim();
  }
  return "";
};
