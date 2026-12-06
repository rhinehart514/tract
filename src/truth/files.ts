// A product's .tract file: its whole go-to-market in one plain YAML file at the root
// of its repo. The promise, who it's for, the facts it may say (each tied to the code
// that proves it), the bet it's making, the board and Claude's last changes to it, and Claude's
// brief on each card. People and agents change it through the
// app and MCP; coding agents leave it alone (setup adds *.tract to .ignore).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { AREAS, ASSET_KINDS, NODE_KINDS, SHAPES, NODE_STATUSES, RULE_KINDS, STAGES, SURFACE_TYPES, type You } from "../core/types.ts";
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
  facts: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9_.-]+$/i),
        says: z.string().min(1),
        proof: z.string().optional(),
        // What the proof said when a person confirmed it. A change since then makes the fact stale.
        confirmed: z.object({ print: z.string(), excerpt: z.string(), on: z.string() }).optional(),
      }),
    )
    .default([]),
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
  for (const k of ["audiences", "pillars", "disqualifiers", "facts", "rules"] as const) if (d[k].length) out[k] = d[k];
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

// A repo's .tract file, read: where it is, what it says, and the version of what it says to the
// market. The version leaves out confirmations and the board: confirming a fact must not make
// every open find look old.
export interface TruthFile {
  file: string;
  repo: string;
  doc: Tract;
  version: string;
}

export const readTruth = (repo: string): TruthFile => {
  const file = findTract(repo);
  const d = readDoc(file);
  const said = JSON.stringify([d.product, d.name, d.promise, d.buyer, d.offer, d.audiences, d.pillars, d.disqualifiers, d.facts.map((f) => [f.id, f.says, f.proof]), d.rules]);
  return { file, repo, doc: d, version: createHash("sha256").update(said).digest("hex").slice(0, 8) };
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
