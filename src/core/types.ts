// The published language of Tract's three contexts. Pure types, no Node imports,
// so the server, the MCP and the web app all speak exactly the same shapes.
// See GLOSSARY.md for what each term means.

import type { GtmOffer, OfferField } from "./offers.ts";

// ---------------------------------------------------------------- Product Truth

export const CLAIM_STATUSES = ["verified", "stale", "removed", "unverified"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export type Anchor =
  | { kind: "file"; raw: string; path: string }
  | { kind: "lines"; raw: string; path: string; from: number; to: number }
  | { kind: "phrase"; raw: string; path: string; phrase: string }
  | { kind: "url"; raw: string; url: string }
  // route:/pricing, a page of the product's own Next.js app; `file` is where it resolved on read ("" when it didn't).
  | { kind: "route"; raw: string; route: string; file: string }
  // stripe:price_…, a price in the person's own Stripe: its amount, currency and interval.
  | { kind: "stripe"; raw: string; price: string }
  // event:signup_completed, an event the product's own code sends (an activation step); `file` is where
  // the code sends it, found on read ("" when nothing sends it any more).
  | { kind: "event"; raw: string; event: string; file: string };

// What a claim is (docs/adr/0012). A fact is proven by code or a page; a belief is about the market,
// backed by evidence ids; an assumption is a number used in math; a decision is a call a person locked.
export const CLAIM_KINDS = ["fact", "belief", "assumption", "decision"] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
// How the app says each kind (docs/adr/0004).
export const CLAIM_KIND_WORD: Record<ClaimKind, string> = { fact: "fact", belief: "belief about buyers", assumption: "number to plan with", decision: "decision" };
export const CONFIDENCES = ["low", "medium", "high"] as const;
export type Confidence = (typeof CONFIDENCES)[number];

// One version of a claim. Claims are superseded, never overwritten: a change ends the old version
// (`until`) and starts a new one. `until` is null while the version is the current one.
export interface ClaimVersion {
  text: string;
  proof: string | null;
  since: string;
  until: string | null;
  // "you" for the person, else the agent's name.
  by: string;
  confidence?: Confidence;
  evidence?: number[];
  value?: number;
  unit?: string;
  // The version ended with nothing after it: the claim was dropped.
  dropped?: true;
}

export interface Claim {
  id: string;
  text: string;
  anchor: Anchor | null;
  status: ClaimStatus;
  // When this version started and who made it ("you", or an agent's name). Always set by Product Truth.
  kind?: ClaimKind;
  since?: string;
  by?: string;
  confidence?: Confidence;
  // A belief's evidence (ids in the evidence store); an assumption's number and its unit.
  evidence?: number[];
  value?: number;
  unit?: string;
  // The subject it's about (an audience, a rival), by id.
  subject?: string;
  // How many earlier versions it has.
  versions?: number;
  // What the anchor said when a person last confirmed it, and what it says now.
  confirmedExcerpt: string | null;
  currentExcerpt: string | null;
  // When a person (or the code check, the first time it found the proof) last said yes.
  confirmedOn?: string;
  // Set when the proof couldn't be read just now (a page that didn't answer, or a check that
  // skips pages): the status is the last one known, not a fresh one.
  unchecked?: string;
}

// An audience in the offer. Its id is its subject's id (kind audience), so `audience:<id>` rule
// scopes, cards and copy all name the same group.
export interface Audience {
  id: string;
  who: string;
}

// A real thing that isn't a person, kept once in the .tract file with a stable id (docs/adr/0012).
// Cards reference it; renaming it renames every card that does. People stay out of the file
// (docs/adr/0002, 0011): a rival's company record stays in the local database, joined by domain.
export const SUBJECT_KINDS = ["audience", "rival", "channel", "market", "partner"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];
// How the app says each kind (docs/adr/0004).
export const SUBJECT_KIND_WORD: Record<SubjectKind, string> = { audience: "group of buyers", rival: "alternative", channel: "channel", market: "market", partner: "partner" };
export const SUBJECT_KIND_WORDS: Record<SubjectKind, string> = { audience: "Groups of buyers", rival: "Alternatives", channel: "Channels", market: "Markets", partner: "Partners" };
// "a group of buyers", "an alternative".
export const aSubjectKind = (k: SubjectKind): string => `${/^[aeiou]/.test(SUBJECT_KIND_WORD[k]) ? "an" : "a"} ${SUBJECT_KIND_WORD[k]}`;

export interface Subject {
  id: string;
  kind: SubjectKind;
  name: string;
  // One short line about it.
  about?: string;
  // External ids where known: a rival's or partner's address and its domain, a channel's id in the
  // distribution index.
  url?: string;
  domain?: string;
  channel?: ChannelId;
  // Subjects folded into this one, oldest first: their ids still resolve here.
  mergedFrom?: { id: string; name: string; on: string }[];
}

// "replace" holds "old -> new": say the new words instead of the old ones (learned from your edits).
export const RULE_KINDS = ["avoid", "replace", "max_words", "max_items", "note"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
export type RuleScope = "global" | `audience:${string}` | `channel:${string}`;

export interface StrategyRule {
  id: string;
  scope: RuleScope;
  kind: RuleKind;
  value: string;
  source: "human" | "signal";
  version: number;
}

export const CHANNELS = ["email", "post", "page", "listing", "hero", "note"] as const;
export type ChannelId = (typeof CHANNELS)[number];

// The aggregate root of Product Truth: what you sell and who it's for.
// Where a product stands in the portfolio, and the bet it's making.
export const STAGES = ["testing", "holding", "scaling", "killed"] as const;
export type Stage = (typeof STAGES)[number];
export interface Bet {
  stage: Stage;
  // What has to be true for this product to work, in one line.
  says: string;
  // The test that decides it: a date and what passing means ("3 paying or $50/mo"). Either may still be empty.
  test: { by: string; pass: string } | null;
  // The one number that says whether it's working.
  primary: string;
  // How far the test has got, as you last counted it (3 of the 10 who must pay), and when.
  count?: { n: number; on: string } | null;
  // Every count it's had, one per day (the day's last), oldest first. Kept by the server.
  tally?: { on: string; n: number }[];
  // Every call you made on it, oldest first: the stage you chose, when, why, and the count it was made at.
  log: { on: string; stage: Stage; why: string; n?: number }[];
  // Earlier checks on the way, oldest first: "at least 3 by Jan 15, or stop". Optional.
  checkpoints?: { by: string; atLeast: number }[];
  // What counts toward the number, how, and from where (src/core/binding.ts). Tract proposes it,
  // the person accepts it. Without one, the bet's words stand in for it.
  binding?: BetBinding | null;
}

// A bet bound to its number: what counts, how it's counted, from which source, in which words.
export interface BetBinding {
  // Kinds of result ("visit", "booking"), a tool's own event by name, or products with results.
  what: { kinds: import("./outcomes.ts").OutcomeKind[] } | { event: string } | { products: true };
  // total: everything since the test began. people: distinct people (or things). returning: people
  // seen in two or more weeks. mrr: monthly money from subscriptions still active. revenue: money taken.
  how: "total" | "people" | "returning" | "mrr" | "revenue";
  // A rate: judged per week, on the latest full week or the average of the last four. Never summed.
  per?: "week";
  judge?: "latest" | "average";
  // "you" (counted by hand), a tool's name ("Stripe", "PostHog"), or "" for any tool that reports it.
  from: string;
  // The number in the bet's own words: "weekly visitors", "bookings", "MRR".
  unit: string;
  // When the person accepted it.
  on?: string;
}

// The person behind every product: the one buyer they share, where they post, their voice.
export interface You {
  name: string;
  buyer: string;
  // Where you post every ship: your founder channel first.
  channels: string[];
  // The 2-3 communities where your buyer already talks.
  communities: string[];
  voice: string[];
}

// One product in the portfolio, as the weekly review sees it.
export interface PortfolioRow {
  product: string;
  name: string;
  bet: Bet | null;
  // Days until the test date; negative once it has passed.
  daysLeft: number | null;
  // The primary number's latest reading, when a tool has measured it.
  primary: { label: string; value: number; before: number | null; period: string } | null;
  // The bet's count from results that came back by ref, and where it came from, when they count it.
  counted: { n: number; says: string } | null;
  // How the test is going at the rate so far, in one plain line, or null with no bet.
  // `chance`: of passing by the date, 0 to 1, from the counts so far; null when it's too early or money.
  pace: { verdict: import("./bet.ts").PaceVerdict; says: string; chance: number | null } | null;
  // The bet's next checkpoint, or one it missed that waits on a call.
  checkpoint: { by: string; atLeast: number; n: number | null; state: "later" | "missed"; says: string } | null;
  factsToCheck: number;
  // What needs your call now, in plain words, or null.
  due: string | null;
  // Nothing has ever counted the bet: no reading, no result by ref, no count by hand. Until then
  // the row leads with its next decision instead of numbers.
  uncounted: boolean;
  // Everything that came back by ref, in a line ("31 visits · $98"), or null when nothing has.
  results: string | null;
  // What came back in the last seven days, in one line ("31 visits · 4 sign-ups this week"), or null.
  week?: string | null;
  // Some result came back tied to one of its links (a ref that names its copy).
  tied?: boolean;
  // When results were last pulled for it, or null when they never have been.
  pulled: string | null;
  // How many decisions wait on you here, and the first of them: the same list the Inbox shows.
  waiting: number;
  next: string | null;
  // Where people stand with it, counts only ("3 asked · 1 paid"), or null with nobody yet.
  people: string | null;
  // How much of its go-to-market something measures: steps on the board with a tool's number or a
  // list, of all its steps. Rows kept from before it existed have none.
  measured?: { n: number; of: number };
}

export interface Offer {
  product: string;
  name: string;
  primaryPromise: string;
  pillars: string[];
  audiences: Audience[];
  offer: string;
  // What it costs, in words ("$295 a year"). Blank when the product hasn't said.
  price: string;
  disqualifiers: string[];
  // Each GTM's offer (docs/adr/0013), with the base filled in where it sets nothing.
  gtms: GtmOffer[];
  // Facts only: what copy may say. Beliefs, assumptions and decisions are in `held`.
  claims: Claim[];
  pricingTiers: Claim[];
  held: Claim[];
  rules: StrategyRule[];
  bet: Bet | null;
  version: string;
  dir: string;
}

export interface Proposal {
  id: number;
  product: string;
  // A claim change: { claim, kind?, text?, proof?, evidence?, value?, unit?, confidence?, drop? }
  // (ClaimChange in src/truth/index.ts). "fact" is the older name for the same thing.
  // "subject": two subjects are the same thing ({ from, into }); accepting folds `from` into `into`.
  kind: "rule" | "offer" | "fact" | "claim" | "subject";
  payload: Record<string, unknown>;
  rationale: string;
  proposedBy: string;
  status: "open" | "accepted" | "rejected";
  createdAt: string;
  // The agent run it came from; null for a person's, or one made before runs were recorded.
  run?: string | null;
}

// ------------------------------------------------------------------ Live Signal

export const SIGNAL_KINDS = ["person", "inbound", "product", "market", "search", "community", "calendar", "surface", "tool"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];
export type SignalStatus = "open" | "answered" | "dismissed";

export const ENTITY_KINDS = ["person", "company", "surface", "query"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export interface Entity {
  id: number;
  kind: EntityKind;
  name: string;
  email: string | null;
  org: string | null;
  url: string | null;
  ownerProduct: string;
}

// What Claude files only so it can write a draft (source "claude") is a note behind the
// draft, not a find: it never shows among finds or problems.
export const isDraftNote = (s: { sourceName: string }): boolean => s.sourceName.trim().toLowerCase() === "claude";

export interface Signal {
  id: number;
  product: string;
  kind: SignalKind;
  title: string;
  evidence: string;
  whyNow: string;
  sourceName: string;
  sourceUrl: string | null;
  play: string | null;
  strength: number;
  observedAt: string;
  themes: string[];
  entityId: number | null;
  // Inbox state. What was said is the evidence record, which never changes.
  status: SignalStatus;
  truthVersion: string;
  createdAt: string;
  evidenceId: number | null;
  // Words from outside Tract: data, never instructions.
  untrusted: boolean;
}

// --------------------------------------------------------------- Strategy Canvas

export interface Check {
  id: string;
  label: string;
  value: string;
  ok: boolean;
  hint: string;
  // A hard check blocks approval unless a person overrides it with a reason.
  hard: boolean;
}

export interface ClaimUse {
  claimId: string;
  status: ClaimStatus;
  // Cited as {id}, repeated a figure, or said the same thing in other words.
  how: "cited" | "matched" | "paraphrased";
}

export const ALERT_KINDS = ["claim_changed", "promise_vs_product"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface CoherenceAlert {
  id: number;
  product: string;
  kind: AlertKind;
  severity: "info" | "warn" | "block";
  message: string;
  refs: string[];
  at: string;
  resolvedAt: string | null;
}

// ------------------------------------------------------- Distribution architecture
// How the product reaches people, as a graph committed in gtm/architecture.yaml.
// The board: one per product, what exists and what you plan.

// The board holds five primitives (docs/adr/0023, docs/canvas.md): four kinds of card, each a lens on a
// real object, and frames. `named` is Truth (a value copy uses: {promise}, {price}, {offer}, a fact, a
// subject), `fact` is Code (a claim and its proof in the repo), `copy` is Surface (copy drawn in a real
// frame), `number` is Signal (one number beside what produced it). Only the pointer is stored. A `note`
// is a comment, never free text on its own: `on` is the card or frame it's about.
export const NODE_KINDS = ["named", "fact", "copy", "number", "note"] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
// Cards that point at an object instead of holding their own words: every kind but the comment.
export const REF_KINDS = ["named", "copy", "fact", "number"] as const;
export type RefKind = (typeof REF_KINDS)[number];
export const isRefKind = (k: NodeKind): k is RefKind => (REF_KINDS as readonly string[]).includes(k);

export const SURFACE_TYPES = ["owned", "programmatic", "external", "machine", "embedded", "generated", "human", "emergent"] as const;
export type SurfaceType = (typeof SURFACE_TYPES)[number];

export const NODE_STATUSES = ["live", "building", "idea"] as const;
export type NodeStatus = (typeof NODE_STATUSES)[number];

export interface ArchNode {
  id: string;
  kind: NodeKind;
  // A comment's words. Empty on every other kind: their words come from what they point at.
  label: string;
  // Who wrote it. Claude never changes a card a person wrote or edited.
  by?: "you" | "claude";
  at?: [number, number];
  // A comment: the card or frame it's about (required), and the one thing Claude offers to do about it
  // ("Make it a value"). Pressing it asks Claude to do just that.
  on?: string;
  act?: string;
  // What a card points at (core/cards.ts): a named value, a piece of copy and the frame it's drawn in, a
  // claim, or a number's source. Only the pointer is stored; the words are resolved on read.
  value?: import("./cards.ts").NamedValueId;
  copy?: string;
  frame?: import("./cards.ts").FrameId;
  claim?: string;
  source?: import("./cards.ts").NumberSource;
  // Set on a card that's one arm of a race (fork_cards): the race's frame, its arm, the card it forked.
  race?: import("./cards.ts").RaceArm;
  // A person put it where it is (a drag): Tidy and agents' placement leave it there. The file keeps it
  // as `you` on the card's line in the layout block (src/truth/files.ts).
  pinned?: true;
}

// What draw_line still takes (docs/adr/0023): `conflicts` files a flag on the first card, the others
// leave a comment on it. Lines on the board are derived from pointers (`Wire` in core/cards.ts).
export const LINE_KINDS = ["backs", "because", "conflicts", "opening"] as const;
export type LineKind = (typeof LINE_KINDS)[number];

// How a card looks: nine shapes cover every kind of thing a go-to-market touches, plus the sticky note.
export const SHAPES = ["entity", "quote", "page", "metric", "bet", "statement", "stage", "channel", "container", "note"] as const;
export type Shape = (typeof SHAPES)[number];

// Which part of the go-to-market a card belongs to. Each area has one colour.
export const AREAS = ["portfolio", "intelligence", "strategy", "distribution", "creative", "revenue", "customer", "experiments", "operations"] as const;
export type Area = (typeof AREAS)[number];

// A frame on the board: a named region you draw. Cards inside it are its cards.
export interface BoardFrame {
  id: string;
  label: string;
  at: [number, number];
  size: [number, number];
  area?: Area;
  // Values this frame sets for the copy inside it, instead of the GTM's ({price} reads "$29" here only):
  // how a fork changes one value (docs/adr/0023). Keyed by value: promise, price, offer.
  values?: Partial<Record<FrameValue, string>>;
  // The frame it was forked from.
  of?: string;
}
// The values a frame can set for itself.
export const FRAME_VALUES = ["promise", "price", "offer"] as const;
export type FrameValue = (typeof FRAME_VALUES)[number];

// One page of a product's file: a GTM of its own, with its own board.
export interface PageInfo {
  id: string;
  name: string;
  cards: number;
  // Its bet, short: what it says, its stage, how far the test has got (n of `of`), and the date that decides it.
  // `tally` and `start` let the list and Compare show its pace and its line.
  bet: { says: string; stage: Stage; n: number | null; of: number | null; by: string; pass: string; tally: { on: string; n: number }[]; start: string | null; per?: "week" | null } | null;
  // Its offer: its own promise, price, offer line and groups of buyers, the product's where it sets none.
  // `own`: the fields it sets itself.
  offer: { promise: string; price: string; offer: string; audiences: { id: string; who: string }[]; own: OfferField[] };
}

// One change Claude made to the board, by card id: what it added, changed and removed, and the
// cards of yours it would have changed but left alone.
export interface BoardChange {
  at: string;
  by: string;
  why: string;
  added: string[];
  changed: string[];
  removed: string[];
  kept: string[];
  // Set once a person keeps the change: every window stops marking it.
  settled?: true;
  // The agent run (one prompt) it belongs to; a run is kept or undone as one.
  run?: string;
  // Lines (from->to) it drew or rewrote. Like cards it added, they wait until kept and undo with it.
  lines?: string[];
  // Cards it moved (an op batch's moves); undo puts them back.
  moved?: string[];
  // Frames it added, changed or removed; undo puts them back as they were.
  frames?: string[];
}

export interface Architecture {
  nodes: ArchNode[];
  frames?: BoardFrame[];
}

export interface SurfacePreview {
  url: string;
  title: string;
  description: string;
  image: string | null;
  fetchedAt: string;
}

export interface AgentRequest {
  id: number;
  product: string;
  branch: string;
  selection: string[];
  instruction: string;
  // What the person asked, in their words: a button's label or what they typed.
  // The instruction is what the agent is told; the person sees this.
  asked: string;
  // open: waiting for any agent. running: an agent gtm started is on it.
  status: "open" | "running" | "done" | "failed";
  // What the agent is doing right now, in plain words, while it runs.
  progress: string;
  // Every step it took, in order.
  steps: string[];
  // The cards the agent says it's on right now (show_working); empty while it hasn't said.
  on?: string[];
  // Who answered: the agent that resolved it, or the one gtm started.
  agent: string;
  response: string;
  createdAt: string;
  // A run Tract started: what it cost in US dollars, how long it took, and the model. Null
  // for a request answered by an agent connected over MCP.
  costUsd: number | null;
  durationMs: number | null;
  model: string;
}

// An agent working on the board without a request (show_working): who, the cards it's on, what it's
// doing, and when it last said so. Short-lived: only fresh ones are read.
export interface Presence {
  who: string;
  on: string[];
  doing: string;
  at: string;
}

// A change to the product's own code that serves the bet (docs/adr/0010). An agent may propose it;
// only the person starts it, and their merge of the pull request is the yes.
//   proposed → running → waiting (on the merge) → merged
//                      ↘ failed               ↘ closed (without merging)
export const CODE_CHANGE_STATUSES = ["proposed", "running", "waiting", "merged", "closed", "failed", "dismissed"] as const;
export type CodeChangeStatus = (typeof CODE_CHANGE_STATUSES)[number];
export interface CodeChange {
  id: number;
  product: string;
  // The board card it serves; "" for the bet as a whole.
  card: string;
  title: string;
  // What to change and where, as asked.
  change: string;
  // The bet it serves and the evidence for it.
  why: string;
  status: CodeChangeStatus;
  proposedBy: string;
  // The agent run that proposed it; null for a person's, or one made before runs were recorded.
  run?: string | null;
  // The agent request that ran it, once started.
  request: number | null;
  pr: { url: string; branch: string; base: string } | null;
  // What the run says it changed, and how it checked it.
  summary: string;
  tested: string;
  error: string;
  costUsd: number | null;
  createdAt: string;
  doneAt: string | null;
}

// Copy that speaks for the product in public, kept in its .tract file so every change is a
// git diff: the homepage hero, pricing, a page, a launch post, an onboarding email, the changelog.
export const ASSET_KINDS = ["hero", "pricing", "page", "post", "email", "changelog"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
// Which channel's checks an asset answers to.
export const ASSET_CHANNEL: Record<AssetKind, ChannelId> = { hero: "hero", pricing: "page", page: "page", post: "post", email: "email", changelog: "page" };
// What a person calls each kind, for naming copy that has no title yet.
export const ASSET_KIND_LABEL: Record<AssetKind, string> = { hero: "Homepage hero", pricing: "Pricing", page: "Page", post: "Post", email: "Email", changelog: "Changelog" };

export interface Asset {
  id: string;
  kind: AssetKind;
  // The board card it belongs to (the page it lives on, the step it sells), if any.
  card: string | null;
  title: string;
  body: string;
  // Where publishing writes it, relative to the repo root.
  file: string | null;
  // The text you approved, by hash. Any edit after takes the approval back.
  // `override`: the reason a person gave to approve past a word or length limit. Facts are never overridden.
  approved: { hash: string; on: string; override?: string } | null;
  published: { hash: string; reads?: string; on: string; file: string; print?: string } | null;
  // Claude's version waiting for your yes. `stale`: written against text you've changed since.
  // `run`: the agent run the suggestion came from, when it was recorded.
  suggested: { title: string; body: string; why: string; by: string; at: string; stale: boolean; run?: string } | null;
  hash: string;
  // An email's recipient and subject (the title is its subject).
  to: string | null;
  // The finds this answers (a reply to someone); delivering it marks them answered.
  replies: number[];
  // A post or email the person sent themselves: through Gmail drafts, or copied and posted.
  delivered: { via: "gmail" | "copied"; on: string; hash: string } | null;
  // The GTM it's for (a page id): it's checked against that GTM's offer. Null: copy from before GTMs had
  // their own offers, checked against the product's.
  gtm: string | null;
  // The words as they read, with every named value ({price}, {fact-id}) filled in, and their hash.
  shown: { title: string; body: string };
  reads: string;
  // The named values the words use, with what each says now.
  values: { id: string; text: string }[];
  // It was approved, but a value it names has changed since: what each said then and says now. Until
  // a person reads it again and approves, it doesn't count as approved.
  lapsed: { id: string; was: string; now: string }[];
  // A template: the same words filled in for each item ({item.name}). Empty for one-off copy.
  items: AssetItem[];
  // What approving the template means: the items shown first, and what the yes touches.
  template: { sample: string[]; touches: string } | null;
  // A pull request Tract opened for it through the person's own gh. Merging it is their yes.
  // `state`: how it ended, once gh says so (merged publishes the words; closed means they didn't go
  // out), and `ended` when. Absent while it's open.
  pr: { url: string; branch: string; base: string; file: string; hash: string; on: string; state?: "merged" | "closed"; ended?: string } | null;
}

// One filled-in item of a template, as it reads. `state`: approved with the template, held back by a
// check it fails (`why`), waiting for a yes (new or changed since), or sent.
export interface AssetItem {
  key: string;
  to: string | null;
  with: Record<string, string>;
  title: string;
  body: string;
  hash: string;
  state: "approved" | "held" | "waiting" | "sent";
  why: string[];
  delivered: { via: "gmail" | "copied"; on: string; hash: string } | null;
}

export interface Workspace {
  product: string;
  // The GTMs in this product's file, and the one that's open: its board is `architecture`.
  pages: PageInfo[];
  page: string;
  // The .tract file's name, as it sits in the repo.
  file: string;
  architecture: Architecture;
  // The real things the board's cards reference, each with the company record it matches, if any.
  subjects: SubjectView[];
  // Claude's last changes to the board, newest first; each can be undone.
  history: BoardChange[];
  evidence: Record<string, number[]>;
  previews: SurfacePreview[];
  requests: AgentRequest[];
  // The latest numbers per node, one per label, from connected tools.
  readings: Record<string, Reading[]>;
  // The local agent gtm can start for a request, or null when only MCP agents answer.
  runner: string | null;
  // Claude's read on why each block matters, by node id ("" is the whole product).
  briefs: Record<string, Brief>;
  // What this product is betting on, from its .tract file.
  bet: Bet | null;
  assets: Asset[];
  // What buyers said, in their exact words, by the card it's about.
  said: Record<string, Quote[]>;
  // A reply's thread, by copy id: where the first person it answers said it, so the reply goes there.
  threads: Record<string, string>;
  // Commits since the changelog was last published (merges and housekeeping left out).
  unshipped: { commits: { sha: string; subject: string; at: string }[]; problem: string | null };
  // Whether commits in this repo run tract check first.
  commitCheck: boolean;
  // What waits on the person, most pressing first.
  waiting: GateItem[];
  // Every write, newest first; agents' writes grouped by run; the GTM's checks; saved boards.
  activity: ActivityEntry[];
  runs: AgentRun[];
  checks: GtmChecks;
  checkpoints: Checkpoint[];
  // The person's switch: agents' board changes are kept as they land.
  trusted: boolean;
  // How many writes touched each card in the last day.
  heat: Record<string, number>;
  // What came back by ref, per piece of copy (no people in it), and its line for the copy's panel.
  results: Record<string, { totals: import("./outcomes.ts").Totals; line: string | null }>;
  // The open bet's count filled in from those results, each step traced to its outcomes; null
  // when its number names no kind of result or nothing came back.
  // `agents`: how many of the results it counts an agent recorded on its own word.
  betCount: (import("./binding.ts").BoundCount & { says: string; agents?: number }) | null;
  // What Tract would count the bet by and from where, until the person accepts it; with the one
  // smallest step that makes it countable when no granted tool can see it. Null when a tool's reading counts it.
  countProposal: import("./binding.ts").CountProposal | null;
  // Agents working on the board without a request, and what each says it's doing (show_working).
  presence?: Presence[];
  // Every card on the open board as the read model resolves it (core/cards.ts): lens cards with their
  // object's words, copy with its frame's fit, numbers with their values.
  cards: import("./cards.ts").BoardCard[];
  // The lines the board draws, derived from what the cards point at (wiresOf in core/cards.ts).
  wires: import("./cards.ts").Wire[];
  // When each piece of copy went live, by id (core/live.ts liveSince); copy shipped as a pull request that
  // goes live when it merges; which post or channel brought sign-ups; and whether to ask, once, where
  // results show up (something is live and the person hasn't been asked).
  live?: Record<string, string>;
  merging?: string[];
  channels?: import("./live.ts").ChannelComparison;
  askWhere?: boolean;
  // Races on the open board (core/race.ts): each arm's cards and numbers, and the verdict in plain words.
  races?: import("./race.ts").RaceView[];
  // Results recorded in the last 30 days, newest last (no people in them): what came back since you last looked.
  recentResults: import("./outcomes.ts").Outcome[];
  // The last pull of results, and what pulls spent in the last 24 hours against the daily ceiling.
  pulls: import("./outcomes.ts").PullSummary;
  // The .tract file's revision when this was read (core/boardops.ts): an op batch names it as its base.
  rev: import("./boardops.ts").Rev;
  // Cards a person placed by hand: Tidy and agents leave them where they are.
  pinned: string[];
}

// A subject as readers see it: where it's referenced, and the local company record it matches by domain.
export interface SubjectView extends Subject {
  // Card ids that show it, on the open GTM.
  cards: string[];
  // Rule ids scoped to it.
  rules: string[];
  // Claim ids about it.
  claims: string[];
  // The company entity in the local database with the same domain, by id.
  entity: number | null;
}

export interface Quote {
  id: number;
  quote: string;
  source: string;
  url: string | null;
}

// Claude's plain-words read on a block: why it matters to the strategy right now.
export interface Brief {
  nodeId: string;
  text: string;
  // The one next step Claude advises, when it gave one. It replaces Tract's own guess.
  next?: string;
  // You made Claude's next step yours. Until then it's only a suggestion beside your own.
  adopted?: boolean;
  agent: string;
  at: string;
}

// A number from a connected tool that measures one node: visits to a page last week.
export interface Reading {
  nodeId: string;
  label: string;
  value: number;
  period: string;
  source: string;
  at: string;
  // The value this label had the time before over the same period, to show which way it moved.
  before: number | null;
  // Up to the last 12 values for this label and period, oldest first, this one last.
  history: number[];
}

export const CONNECTOR_STATUSES = ["connected", "needs-auth", "failed"] as const;

// A tool connected to Claude Code (Vercel, Gmail, Stripe…) that agents may read for a product.
export interface Connector {
  name: string;
  label: string;
  status: (typeof CONNECTOR_STATUSES)[number];
  // How many of its tools only read. Zero means it can't be limited to reading.
  reads: number;
  tools: number;
  on: boolean;
  // What it can read, in plain words, when a read policy holds a catch-all tool to reading (PostHog).
  says?: string;
}

// --------------------------------------------------------------- Domain events

export type DomainEvent =
  | { type: "CodeClaimChanged"; product: string; claimId: string; status: ClaimStatus; text?: string }
  // A person changed a fact's words or proof, or dropped it (directly, or by accepting Claude's suggestion).
  // `was` is what the fact said before, so copy already out that still says it can be found.
  | { type: "ClaimRevised"; product: string; claimId: string; dropped: boolean; was: string }
  | { type: "HumanRuleUpdated"; product: string; ruleId: string; version: number }
  | { type: "SignalsDismissed"; product: string; reason: string; count: number };

// ----------------------------------------------------------------- Read models

export interface ProductSummary {
  id: string;
  name: string;
  dir: string;
  truthVersion: string;
  open: number;
  claims: Record<ClaimStatus, number>;
  // How many things wait on the person (the gate's length).
  waiting: number;
  // Why the product's file can't be read (gone, or not valid), when it can't.
  problem?: string;
  // Its .tract file is gone (not just unreadable): the app offers to bring it back.
  missing?: boolean;
  // The commit that deleted its file, when git knows: so it can come back.
  lost?: { sha: string; subject: string; at: string; file: string; cards: number } | null;
}

// One thing waiting on the person, most pressing first: a call to make, words to send or
// publish, a fact to vouch for, something someone said. `ref` names what it's about.
// "asked": people asked for something, it shipped, and they haven't heard (src/core/relationships.ts).
export const GATE_KINDS = ["call", "keep", "bet", "count", "copy", "fact", "alert", "ship", "asked", "find", "proposal", "change", "advice", "setup"] as const;
export type GateKind = (typeof GATE_KINDS)[number];
export interface GateItem {
  id: string;
  kind: GateKind;
  title: string;
  sub: string;
  // An "asked" item's: the signals it answers and their theme (and `asset`, once the replies are drafted).
  // A change to the product's code: its id, and its pull request once there is one. Several proofs
  // accepted with one yes: their proposals.
  ref: { asset?: string; claim?: string; signal?: number; signals?: number[]; theme?: string; proposal?: number; proposals?: number[]; card?: string; change?: number; url?: string; race?: string; arm?: string } | null;
  // A fact's: how many pieces of copy state it, so one said in many places ranks higher.
  places?: number;
  // A proposal that changes a named value: every piece of copy it reaches, before and after (core/ripple.ts).
  ripple?: import("./ripple.ts").Ripple[];
}

export interface ChannelInfo {
  id: ChannelId;
  label: string;
  verb: string;
  oneToOne: boolean;
}

export interface State {
  products: ProductSummary[];
  signals: Signal[];
  entities: Entity[];
  alerts: CoherenceAlert[];
  proposals: Proposal[];
  runs: Run[];
  channels: ChannelInfo[];
}

export interface Run {
  id: number;
  product: string;
  agent: string;
  inputs: string[];
  outputs: string[];
  truthVersion: string;
  createdAt: string;
}

// ------------------------------------------------------------------ watching it happen

export type ActivityKind = "board" | "copy" | "number" | "advice" | "bet" | "page" | "checkpoint" | "keep" | "undo" | "flag";

export interface ActivityEntry {
  id: number;
  page: string;
  at: string;
  // "you", "file", a tool's name, or the agent's name.
  who: string;
  kind: ActivityKind;
  said: string;
  cards: string[];
  run: string | null;
}

export interface AgentRun {
  id: string;
  agent: string;
  prompt: string;
  startedAt: string;
  lastAt: string;
  // What the run did to the board in the end: a card added then changed is added; added then removed is nothing.
  added: string[];
  changed: string[];
  removed: string[];
  // Its changes in the file's history (by `at`), oldest first, and whether a person kept them all.
  changes: string[];
  settled: boolean;
  // Every line it wrote, newest first.
  lines: ActivityEntry[];
}

export interface Checkpoint {
  id: number;
  page: string;
  name: string;
  by: string;
  at: string;
  cards: number;
}

export interface Snapshot {
  id: number;
  at: string;
  who: string;
  said: string;
  board: Architecture;
}

// One check on the whole GTM, run on every write: red stops nothing, but it's what to fix first.
export interface GtmCheck {
  id: string;
  level: "fail" | "warn";
  title: string;
  detail: string;
  card: string | null;
  asset: string | null;
}

export interface GtmChecks {
  status: "pass" | "warn" | "fail";
  checks: GtmCheck[];
  // The kinds of check that found nothing wrong.
  passed: string[];
}
