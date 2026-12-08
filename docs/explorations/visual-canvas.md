# The visual GTM canvas: architecture spec

What's built now, kept current: [../canvas.md](../canvas.md). This file is the design and its reasoning.

A spec, not a decision. It answers a brief for "a local-first, Git-backed visual GTM canvas inside the repo,
with an MCP server for coding agents", and maps it onto what Tract already is. The parts that need Jacob's
yes are listed at the end. Written 2026-12-07 against `main` at `23c7ebb`.

## The short version

Most of the brief is already built as data. What's missing is the data showing up as cards you can put on
the board.

| Brief asks for | Tract today | What this spec adds |
|---|---|---|
| `.gtm/canvas.json` in the repo | The board lives in `<product>.tract` (YAML, adr 0007), watched live (`src/server/live.ts`) | Diff-friendly layout, writes that never lose a drag, a git merge driver |
| Variable node | Named values: `{price}`, `{promise}`, `{offer}`, `{fact-id}`, per-GTM overrides (`src/core/offers.ts`, adr 0013) | A card that shows one value and edits it in place; the ripple drawn live |
| Surface preview node | Copy (`Asset`) with channel limits sourced and dated (`src/core/distribution.ts`, `channels.ts`) | A card that renders copy inside the real frame: hero fold, inbox row, post |
| Code-bound node | Claims anchored to file, lines, phrase or URL, with a lock and drift (`src/truth/anchors.ts`, adr 0003) | A card for a fact with its proof; `route` and `stripe` proof kinds |
| Signal node | Readings per card, results by ref per copy (`Workspace.readings`, `results`) | A card for one number, placed next to what produced it |
| Ripple | Named values fill in on read; an approval lapses when a value changes (`Asset.lapsed`) | A pure `ripple()` in core, so the app and the MCP preview the same thing |
| Fork and race | `fork_gtm` copies a whole GTM; Compare | `fork_cards`: race a group of cards side by side on one board |
| Opt-in reality check | `runChecks` on every write, shown in the look pill; Think and Run modes | Flags pinned to cards only when someone runs a check |
| Approval gate | Agents never approve, confirm or send (adr 0001); runs keep or undo; copy approval by hash; PRs | One review per run, with the ripple of each proposed change |
| MCP to think visually | 40+ tools: `get_architecture`, `arrange_board`, `draw_line`, `group_notes`, `comment_on_board`, `show_working` | Six tools: `get_view`, `place_cards`, `bind_card`, `fork_cards`, `check_board`, `flag_cards` |

Three parts of the brief I'd not build as written:

1. **No `.gtm/canvas.json`.** A second file splits the go-to-market in two. Adr 0007 chose one file so
   coding agents don't grep strategy during unrelated work, and setup already adds `*.tract` to `.ignore`.
   YAML diffs line by line just like JSON and is what the file already is. The diff problems the brief is
   worried about are real, and they're fixed inside the one file (see Sync).
2. **No sample numbers in the product.** The 2026-12-06 verdict rejected a card reading "3 of 10 paid ·
   sample". Mock fixtures belong in the gallery and e2e store only. In the product, a card with no number
   says what would measure it and offers Measure.
3. **No new store for variables.** Named values already exist. A value card is a lens on them, the same way
   an audience card is a lens on its subject today.

## 1. Where it lives and how it stays in sync

### The file

The board stays in `<product>.tract`. Four changes make it diff-friendly and safe to edit from two sides:

```yaml
board:
  nodes:
    - id: hero-a
      kind: copy
      copy: hero-v1          # the Asset it shows
      frame: hero-desktop
    - id: price
      kind: named
      value: price
  edges: []
  frames: []
layout:                      # positions, one line per card, sorted by id
  hero-a: [1040, 720]
  price: [720, 720, you]     # "you": a person put it there, so Tidy and agents leave it
```

- **Positions move to a `layout` block, one flow-style line per card.** Today `at` sits inside each node
  as a three-line list, so a Tidy pass rewrites every card's entry and buries the one wording change in the
  same commit. With the block, a content change and a layout change land in different hunks, and two
  branches that both move cards rarely touch the same line. Reading still accepts `at` on a node; writing
  moves it out.
- **A person's placement is pinned.** The third element `you` marks a card someone dragged. Tidy, Flow and
  an agent's `place_cards` never move a pinned card. `arrange_board` still may when the person asks for a
  layout change, as today, and undo puts it back.
- **Nodes and layout are sorted by id on write,** so a reorder in memory never shows as a diff.
- **Undo snapshots leave the file.** Each `history` entry holds a whole copy of the board today, so every
  agent change adds a board's worth of lines to the commit. They move to Postgres beside checkpoints and
  activity. The file keeps what the board is, not how it got there. Undo works the same, on this machine.

### Writes: operations against a revision

Today `propose_architecture` sends the whole board and the app writes the whole file. Agent content edits
already keep the current position (`at: n.at` in `src/truth/architecture.ts`), but the whole-board shape
invites lost updates. Every writer moves to operations:

```ts
// src/core/boardops.ts (pure)
export type Rev = string; // sha256 of the file's bytes, first 16 hex

export type BoardOp =
  | { op: "add"; card: NewCard; place: Placement }
  | { op: "words"; card: string; label?: string; notes?: string }
  | { op: "move"; card: string; at: Point; pin: boolean }
  | { op: "bind"; card: string; to: CardRef }
  | { op: "link"; from: string; to: string; label?: string; says?: string }
  | { op: "unlink"; from: string; to: string }
  | { op: "remove"; card: string }
  | { op: "frame"; frame: BoardFrame | { id: string; remove: true } };

export interface OpBatch {
  base: Rev;
  ops: BoardOp[];
  by: "you" | string; // an agent's name
  why: string;
  run?: string;
}

export type OpResult =
  | { ok: true; rev: Rev; change: BoardChange; placed: Record<string, Point> }
  | { ok: false; reason: "gone"; cards: string[]; rev: Rev }; // only when a target was deleted
```

Each op names its card by id, so applying a batch on a newer file than `base` is a replay, not a merge.
The only refusal is a card that no longer exists. `move` touches only `layout`. `words` and `bind` never
touch it. A person's drag is a `move` with `pin: true`, sent on drop, not during the drag. The authorship
rule doesn't change: an agent's `words` on a card `by: you` is refused and reported as `kept`.

`propose_architecture` stays (renaming or removing a tool needs a yes) and becomes a diff turned into ops
on the server.

### Edits from outside the app

- **The file edited by hand, a `git pull`, a branch switch.** The folder watch in `src/server/live.ts`
  already sees it. The server diffs the new file against the last one it read, by id, and records the
  difference as one activity entry from `file`. The board animates to the new state. Nothing is lost,
  because the app holds no unsaved state; every op is written as it happens.
- **Two branches both changed the board.** `tract init` (`src/truth/start.ts`, which already writes `.ignore`) adds `*.tract merge=tract` to `.gitattributes`
  and registers `tract merge %O %A %B` as a git merge driver. It merges by id, three ways: the union of
  cards, links and frames; layout takes the other branch's position unless only this side moved it; a card
  whose words changed on both sides keeps this side's words, and the other side's arrive as a note pinned
  to it ("On `pricing-test` this said ..."). The file always comes out valid YAML with no conflict markers.
  A conflict becomes something on the board to decide, not a broken file.
- **The code changed under a claim.** Unchanged: `tract check` in the commit hook and the proof engine
  mark it stale, `CodeClaimChanged` raises an alert, and copy that uses it can't be approved.

## 2. Cards: the node union

### Stored (additive to `BoardSchema` in `src/truth/files.ts`)

Four new kinds join `NODE_KINDS`. Every existing kind and field reads as before.

```ts
// src/core/types.ts
export const NODE_KINDS = [
  "audience", "intent", "surface", "value", "conversion", "loop", "partner", "competitor", "note",
  "named", "copy", "fact", "number",
] as const;
```

`value` is taken (the value moment on the map), so the variable card is `named`, after "named value", the
word GLOSSARY-MAP already uses. The UI calls them **value**, **copy**, **fact** and **number** (adr 0004).

### Read model (what the web app and MCP see)

One discriminated union, built from the stored card plus the object it points at. Pure, in
`src/core/cards.ts`, so the app resolves it locally and the MCP returns the same shapes.

```ts
export type Point = [number, number];
export type Author = "you" | "claude";

// What a card can point at. Template literals keep the ids typed without a lookup table.
export type NamedValueId = "promise" | "price" | "offer" | `fact:${string}`;
export type CardRef =
  | { to: "named"; value: NamedValueId }
  | { to: "copy"; asset: string; frame: FrameId }
  | { to: "fact"; claim: string }
  | { to: "number"; source: NumberSource };

export type NumberSource =
  | { from: "results"; asset: string; kind?: OutcomeKind } // came back by ref (adr 0005)
  | { from: "reading"; card: string; label: string }      // a tool's number on a card
  | { from: "bet" };                                       // the bet's count

interface CardBase {
  id: string;
  at: Point;
  pinned: boolean;
  by: Author;
  area?: Area;
  frame: string | null;  // the frame holding its corner
  race?: RaceArm;        // set on a card that's part of a race
  flags: Flag[];         // empty unless a check pinned some
}

export interface MapCard extends CardBase {
  kind: Exclude<NodeKind, "note" | "named" | "copy" | "fact" | "number">;
  node: ArchNode; // today's card, unchanged
}
export interface NoteCard extends CardBase {
  kind: "note";
  text: string;
  on: string | null; // a margin comment's card
  act: string | null;
}
export interface NamedCard extends CardBase {
  kind: "named";
  value: NamedValueId;
  reads: string;            // as the open GTM says it
  own: boolean;             // the GTM overrides the product's
  usedBy: string[];         // copy ids whose words name it; drawn as faint "uses" lines, never stored
  proof: ClaimStatus | null; // when it's a fact, or a price bound to Stripe
}
export interface CopyCard extends CardBase {
  kind: "copy";
  asset: string;
  frame: FrameId;
  shown: CopyText;          // named values filled in (core/claimtext renderCitations + offers)
  fit: FrameFit;            // what the real frame cuts, measured; see below
  state: "draft" | "suggested" | "approved" | "lapsed" | "out";
}
export interface FactCard extends CardBase {
  kind: "fact";
  claim: string;
  text: string;
  status: ClaimStatus;
  proof: Anchor | null;
  excerpt: string | null;   // what the code says now
}
export interface NumberCard extends CardBase {
  kind: "number";
  source: NumberSource;
  label: string;
  value: number | null;     // null: nothing measures it yet, and the card says what would
  before: number | null;
  history: number[];
  period: string;
}

export type BoardCard = MapCard | NoteCard | NamedCard | CopyCard | FactCard | NumberCard;
```

No `any`, no optional field that changes meaning by kind. The stored card carries only the pointer
(`value`, `copy` plus `frame`, `claim`, `source`); everything else is resolved on read, so renaming a
fact or changing the price can never leave a card saying the old thing.

### The four primitives

**Value (`named`).** Holds one named value from the open GTM's offer, or a fact used as a value. Clicking
its words edits them in place. A person's edit is a direct offer change, exactly as in Compare today. An
agent's is `propose_offer_change` or `propose_claim_change`, which waits in the Inbox with its ripple
attached. A price card can carry proof from Stripe (below), so "$19/mo" on the board is checked against
what Stripe charges.

**Copy (`copy`), rendered inside a real frame.** The card is the frame, not a text box. Each frame is a
record in the distribution index next to the channel's limits, with a source and the date it was checked
(AGENTS.md):

```ts
// src/core/distribution.ts
export const FRAMES = [
  "hero-desktop", "hero-mobile", "email-inbox", "email-open",
  "x-post", "bluesky-post", "listing", "search-result", "link-card",
] as const;
export type FrameId = (typeof FRAMES)[number];

export interface FrameSpec extends Sourced {
  id: FrameId;
  channel: ChannelId;
  label: string;                 // "Homepage, laptop", "Gmail on a phone"
  viewport: [number, number];    // CSS px the frame is drawn at; hero-desktop 1440x900, hero-mobile 390x844
  fields: ("title" | "subject" | "preheader" | "body" | "bullets")[];
  cuts: { field: string; limitId: string }[]; // which channel limit truncates which field
  fold: boolean;                 // judged by what's visible without scrolling
}

export interface FrameFit {
  cut: { field: string; at: number; unit: "chars" | "graphemes" | "lines" }[]; // where the frame cuts it
  belowFold: string[];           // fields pushed under the fold
  measured: "browser" | "counted"; // pixels in the app or a picture; characters in core
}
```

The frame shows the cut the way the real place does: a subject that ends in "…" at the phone's width, a
headline whose third line drops under the fold line, a post that goes red past 280 for X and 300 graphemes
for Bluesky. That's the constraint shown as the thing itself, always on, never a badge. Core counts
characters (it can't measure type), so the MCP gets `measured: "counted"`. The app measures pixels with
the frame's real font, and an agent that needs pixels asks `get_view` for a picture (section 4).

Preheader and fold numbers don't exist in the index yet. Each one goes in with its source and date before
it's used, like every number there.

**Fact (`fact`), bound to code.** A card for a claim: its words, its status (backed, stale, removed, not
yet checked), and the line of code that proves it as it reads now. Proof kinds grow by two:

```ts
export type Anchor =
  | { kind: "file"; raw: string; path: string }
  | { kind: "lines"; raw: string; path: string; from: number; to: number }
  | { kind: "phrase"; raw: string; path: string; phrase: string }
  | { kind: "url"; raw: string; url: string }
  | { kind: "route"; raw: string; route: string; file: string }   // "/pricing" -> app/pricing/page.tsx
  | { kind: "stripe"; raw: string; price: string };               // price_123: amount, currency, interval
```

- `route` resolves a Next.js app-router or pages-router path to its file on read and fingerprints the
  file. If the route disappears, the fact goes stale.
- `stripe` is read through the person's own Stripe connector under the per-server read policy
  (adr 0018; read-only tools only). The fingerprint is amount, currency and interval, so "Pro is $19 a
  month" goes stale the day Stripe charges $24. That's the drift check founders get wrong most often, and
  only Tract can see both sides.

An agent binds proof with `propose_claim_change` (exists). The first time the code check finds the proof
it locks, as today. A changed lock waits on the person.

**Number (`number`).** One number, placed beside what produced it. `place_cards` puts it just right of
its source card by default. It reads results by ref for a piece of copy, a tool's reading on a card, or
the bet's count. Each shows its last value, which way it moved, and up to 12 past values as a line, the
same data `Reading.history` already holds. A link between a copy card and its number says how many got
through, as links already do (adr 0020).

Fixtures: `tests/fixtures/numbers/` holds readings and results for the Strelva fixture, seeded through
`gtm.readings.record` and `record_outcome` the way `e2e/journeys.spec.ts` seeds today. The gallery
(`#/dev`) shows each number card empty, rising, falling and flat. None of it is reachable from a real
product.

### Sizes

Cards stop being one size. `CARD_W` and `CARD_H` in `src/core/think.ts` become a table, so placement
clears what's really drawn:

```ts
export const CARD_SIZE: Record<NodeKind, Point> & Record<`copy:${FrameId}`, Point>;
// hero-desktop draws at 1440x900 scaled to 480x300 on the board; email-inbox is a 360x72 row.
```

## 3. The loop

### Ripple

`src/core/ripple.ts`, pure:

```ts
export interface Ripple {
  copy: { asset: string; card: string | null; was: string; now: string; fit: FrameFit; lapses: boolean }[];
  facts: { claim: string; was: string; now: string }[];
  checks: { asset: string; fails: string[] }[]; // the copy's own checks, against the new words
}
export const ripple = (doc: ResolvedDoc, change: NamedValueChange): Ripple;
```

- **The person types in a value card.** The app runs `ripple` on every keystroke against the board it
  already holds. Every copy card that names the value re-renders in its frame in the same frame of
  animation; the faint "uses" lines from the value card light up; a card whose approval would lapse shows
  it. The write happens once, on blur or Enter.
- **An agent proposes a value change.** `propose_offer_change` and `propose_claim_change` return the
  `ripple` with the proposal, and the Inbox and the board show the proposed words in every affected frame
  as tracked changes, the way Claude's suggested copy shows today. Accepting applies it everywhere at once.
- **Copy that hard-codes a value is the one hygiene check that runs on its own.** "$19" typed into a hero
  when `{price}` exists won't ripple, so `check_board` flags it and offers "Use {price}".

### Fork and race

Racing whole offers already works: `fork_gtm`, then Compare. A different price or promise stays a GTM
fork, because each GTM has its own offer (adr 0013). Racing angles on one board is new:

- Select a card or a group and choose Fork (hover bar and ⌘K), or an agent calls `fork_cards`. Tract wraps the
  originals in a race frame ("Hero: A / B") and places a copy of the group just right of them, as arm B.
  Each forked copy card is a new `Asset` with its own id, so its links carry their own `?ref=` and results
  come back to each arm separately with no new plumbing.
- `RaceArm = { race: string; arm: "A" | "B" | "C" | "D"; of: string }` lives on the card in the file. A
  race holds at most four arms.
- A number card under each arm reads that arm's results. `src/core/race.ts` (the math module, step 7 of
  architecture.md) compares arms: each arm's rate, and the chance it's best from a beta-binomial. It says
  "too early" until each arm has a minimum sample, and names a leader only past 95%.
- Picking the arm to keep is the person's. "Keep B" drops the other arms' cards and copy (they stay in
  history and in git), and the race frame goes with them.

### Opt-in reality check

Brainstorming stays quiet. In Think mode nothing on a card turns red because a check failed.

- **Running a check is an act:** "Check this" on a selection or frame, "Check the board" in ⌘K, or
  `check_board`. It runs the deterministic checks over that scope and pins flags to the cards they're
  about.
- **What it checks:**
  - code truth: proof status, drift, a Stripe price against the words;
  - cross-channel coherence: the same value read differently in two frames, copy against the promise,
    `mayContradict` against facts;
  - copy hygiene: lint, the product's rules (avoid, replace, max words), hard-coded values, numbers with
    no trail (`untracedFigures`).
- **Judgment needs an agent.** Two pieces of copy that promise different things in different words is a
  judgment call, so an agent files it with `flag_cards`, citing what it compared.
- **Flags live in Postgres** (`canvas_flags`), not the file. They're a pass's findings, not strategy, and
  they'd otherwise churn the diff.
- **A flag clears itself** when its deterministic check passes on the next pass. A judgment flag clears
  when the person dismisses it or the agent's next pass doesn't file it again.
- **Run mode shows every open flag.** The look pill keeps counting checks as today.
- **The gate doesn't care which mode you're in.** A hard check still blocks approval whether anyone ran it
  or not.

```ts
export const FLAG_CHECKS = ["proof", "drift", "price", "coherence", "limit", "hygiene", "trail"] as const;
export interface Flag {
  id: number;
  card: string;
  level: "fail" | "warn" | "info";
  check: (typeof FLAG_CHECKS)[number];
  says: string;     // one short plain sentence
  cites: string[];  // card, claim, copy or evidence ids it rests on; never empty
  by: string;       // "check" for deterministic, else the agent's name
  run: string | null;
  at: string;
  clearedAt: string | null;
}
```

### Approval gate

Nothing new in principle (adr 0001, 0010). One addition: a run's review becomes one sheet, opened from
the run's row in the Claude thread (`views/board/Thread.tsx`, where Keep and Undo live today), in this order:

1. what changed on the board: cards, lines and moves, with their words before and after;
2. proposed value and fact changes, each with its ripple across every frame;
3. suggested copy in its frames;
4. any code change as its pull request.

Keep and Undo stay per run. Copy still needs its own approval by hash. Code still ships by the person's
merge. Live channels still end in a compose window the person sends from.

## 4. MCP: what an agent needs to think visually

Everything that exists stays, with the same names. Six tools are added. None of the names contain approve,
override, commit, confirm, send, execute or deliver, so the existing test still holds. Each new tool takes
`product`, `agent` and an optional `request_id`, and lands as the agent's change in the current run, which
the person keeps or undoes. Inputs are zod; outputs are typed `structuredContent` (architecture.md,
Surfaces).

```ts
// get_view: what the person is looking at, so the agent works where they are.
type GetViewIn = { product: string; picture?: boolean };
type GetViewOut = {
  page: string;
  open: boolean;                          // false: the app isn't open; viewport and selection are null
  mode: "think" | "run";
  layout: "map" | "flow" | "tree" | "list";
  viewport: { x: number; y: number; w: number; h: number; zoom: number } | null;
  selection: string[];
  card: string | null;                    // the card open in the panel
  inView: { id: string; kind: NodeKind; title: string; at: Point; size: Point; flags: number }[];
  free: { at: Point; size: Point }[];     // clear spots in view, largest first
  picture?: string;                       // a PNG of the viewport, path on this machine (src/signal/shots.ts)
};
```

The app posts its viewport, selection and mode to the server on change (debounced, short-lived, like
`Presence`). `picture` is also what intent.md lists as missing: "a picture of a region for Claude to judge
layout".

```ts
// place_cards: add cards without landing on anything.
type Placement =
  | { near: string }        // a card: just right of it, lower when taken
  | { into: string }        // a frame, its label, or a section name
  | { at: Point }
  | { view: true };         // the largest free spot in the person's view (the default)
type NewCard =
  | { kind: "note"; text: string; on?: string }
  | { kind: "named"; value: NamedValueId }
  | { kind: "copy"; asset: string; frame: FrameId }
  | { kind: "copy"; frame: FrameId; draft: { title?: string; subject?: string; body: string } } // new copy, as a suggestion
  | { kind: "fact"; claim: string }
  | { kind: "number"; source: NumberSource }
  | { kind: MapCard["kind"]; label: string; notes?: string; surface?: SurfaceType; subject?: string };
type PlaceCardsIn = { product: string; cards: (NewCard & { id?: string; place?: Placement })[]; link?: { from: string; to: string; label?: string }[]; why: string };
type PlaceCardsOut = { placed: { id: string; at: Point; size: Point }[]; skipped: { id: string; why: string }[] };
```

Placement goes through one pure function, `placeAll(board, sizes, cards)`. It grows out of
`besideCard`, `intoFrame` and `clearFrom` and checks real sizes against every card and pinned position.
Twelve cards per call keeps an agent from flooding the board.

```ts
// bind_card: point a card at a kernel object, or a copy card at another frame.
type BindCardIn = { product: string; card: string; to: CardRef; why: string };
type BindCardOut = { card: BoardCard; ripple?: Ripple };
```

Binding a fact to code stays in `propose_claim_change` (proof is truth, and truth waits on the person).
`bind_card` only changes what a card shows.

```ts
// fork_cards: race a group side by side.
type ForkCardsIn = { product: string; cards: string[] | { frame: string }; arms?: 1 | 2 | 3; name: string; why: string };
type ForkCardsOut = { race: string; arms: { arm: RaceArm["arm"]; cards: Record<string, string>; copy: Record<string, string> }[] };
```

The forked copy starts as a suggestion with the original's words. The agent rewrites each arm with
`suggest_asset`.

```ts
// check_board: run the deterministic checks on a scope and pin what fails.
type CheckBoardIn = { product: string; scope?: { cards: string[] } | { frame: string } | { view: true } | { board: true }; checks?: (typeof FLAG_CHECKS)[number][] };
type CheckBoardOut = { flags: Flag[]; passed: (typeof FLAG_CHECKS)[number][]; cleared: number };

// flag_cards: an agent's judgment, pinned to the cards it's about.
type FlagCardsIn = { product: string; flags: { card: string; level: Flag["level"]; check: "coherence" | "hygiene" | "proof"; says: string; cites: string[] }[] };
type FlagCardsOut = { flags: Flag[] };
```

`flag_cards` refuses a flag with no `cites` or with an id that resolves to nothing, and takes at most eight
per call. A badge without a reason is noise, and a wall of badges is the opposite of opt-in. For a
disagreement between exactly two cards, `draw_line` with `kind: "conflicts"` stays the better tool.

Changes to existing tools, all additive:

- `propose_offer_change` and `propose_claim_change` return `ripple`.
- `get_architecture` returns `cards: BoardCard[]` beside today's `architecture`, so an agent doesn't
  resolve pointers itself.
- `propose_architecture` writes through ops.

Only a person does these, in the app: keep or undo a run, pick a race's arm, dismiss a flag that isn't the
agent's own, accept a proposal, approve copy, merge.

## 5. v1 build plan

Headless first (architecture.md rule 1): each step ships its MCP tool and CLI line with its UI, or before
it. Each is one PR through `TZ=UTC pnpm check`, with a look at it running.

| # | Step | Where | Done when |
|---|---|---|---|
| 1 | Card kinds, `CardRef`, `BoardCard`, frame specs with sources, `CARD_SIZE` | `src/core/types.ts`, `cards.ts`, `distribution.ts`, `src/truth/files.ts` | Every kind round-trips the file; old files read and write byte-identical unless a new kind is used |
| 2 | Ops and revisions; the app's drags and edits as ops; pins | `src/core/boardops.ts`, `src/truth/architecture.ts`, `server/http.ts`, `FreeCanvas.tsx` | e2e: an agent places 10 cards while the person drags; no overlap, the drags stay |
| 3 | Layout block, sorted write, undo snapshots to Postgres (needs a yes) | `files.ts`, `src/shared/schema.ts` migration | A Tidy is one hunk under `layout`; undo after restart still works |
| 4 | `tract merge` driver, installed by `tract init` | `src/cli.ts`, `src/truth/start.ts`, `src/truth/merge.ts` | Two branches that move and reword the same cards merge to valid YAML with a note on the clash |
| 5 | Copy cards in frames | `web/src/views/story/CopyFrame.tsx`, gallery | Each frame renders its cut at its real width; gallery screenshots for each frame and state |
| 6 | Value cards and ripple | `src/core/ripple.ts`, `StoryCard`, offer write path | e2e: change the price, three frames re-read in one frame of animation, approvals lapse, the Inbox lists them |
| 7 | Fact cards; `route` and `stripe` proof | `src/truth/anchors.ts`, read policy | A Stripe price change makes the fact stale and blocks copy that names `{price}` |
| 8 | Number cards and fixtures | `NumberCard`, `tests/fixtures/numbers/` | Gallery shows empty, up, down, flat; a real product never shows a fixture |
| 9 | Flags: `check_board`, `flag_cards`, "Check this", Think and Run | `src/canvas/flags.ts`, migration, `Watch.tsx` | Think shows no flag until a check runs; a fixed problem's flag clears on the next pass |
| 10 | Races: `fork_cards`, race frame, `race.ts`, Keep B | `src/core/race.ts`, `src/mcp/think.ts` | Two arms get separate refs; the compare says "too early" until the sample is there |
| 11 | `get_view`, `place_cards`, `bind_card`; pictures | `src/mcp/think.ts`, `src/signal/shots.ts` | An agent asked "lay out three hero angles" places, binds and forks them where the person is looking |
| 12 | One review sheet per run | `views/board/Thread.tsx` and a new `RunReview.tsx` | A run with a value change shows its ripple before Keep |

Steps 1, 2, 5 and 6 are the core of it: the board stops being a drawing of the go-to-market and becomes the
go-to-market, live. Ship those first, look at them with Jacob, then decide how far to take 7–12.

What to verify beyond the gate:

- the diff of one Tidy before and after step 3;
- a `git merge` of two real branches of `tract.tract`;
- the ripple's frame time with 30 copy cards on the board;
- that no MCP tool name trips the adr 0001 test.

### Built (December 2026, `canvas/foundation`, PR #56)

All twelve steps landed as six tracks merged into one branch (#62 sync, #59 ripple, #58 facts and numbers,
#60 flags, #57 races, #61 agent surface), then integrated:

- **Writes.** Every board write is ops against a revision (`POST /api/products/:product/ops`). Pins, the layout
  block and undo history in Postgres (`board_history`, kept in `tract store export`). Forks, `place_cards` and
  `bind_card` write through the same path. A subject merge rewrites the boards undo keeps.
- **Cards.** Value, copy in nine real frames, fact (`route:` and `stripe:` proof) and number cards. Each draws at
  `sizeOf` on the canvas, in race arms and in placement, and has a non-blank face zoomed out. Drafted copy reads
  as its suggestion; a results number with no results says nothing measures it yet.
- **The loop.** The ripple, live while you type a value. Flags from `check_board` and `flag_cards`, including a
  price check: Stripe's price against `{price}`, on the price card and every copy card naming it. Approving copy
  that names `{price}` is held while that price's Stripe proof is stale or disagrees (step 7's "blocks copy").
  Races with a beta-binomial verdict, Keep, and undo from the toast or ⌘Z.
- **Agents.** `get_view` (with a picture), `place_cards`, `bind_card`, `fork_cards`, `check_board`, `flag_cards`,
  `clear_flag`, `record_price`. Every proposal, code change and suggestion records its run, and the run review
  matches by run id.
- Migrations 11–16: board history, Stripe prices, flags, race steps, board views, run ids.

Not built or not verified:

- the X frame draws no link card (no source for X's card ratio);
- `tract merge` against two real branches of `tract.tract`, and the ripple's frame time with 30 copy cards;
- Stripe's real `stripe_api_read` input shape (the read policy is tested against guessed shapes);
- a fact or value card's panel still shows the generic inspector sections;
- Tidy with a race on the board, and a race frame drawn round a card that sat between the arms;
- `get_view`'s picture through a real `tract mcp` against `tract open`;
- the narrow layout and dark mode for the new cards.

![The integrated board](ux/shots/canvas-integrated.png)

## 6. Needs a yes before building

1. **New card kinds in the `.tract` file** (additive). An older Tract can't read a file that uses them.
2. **Positions move from each card to a `layout` block,** and undo snapshots move from the file to
   Postgres. Both change the file's shape.
3. **`tract init` writes `.gitattributes` and a git merge driver** into each product repo.
4. **`stripe` proof reads the person's Stripe** through the read policy. It touches billing data, even
   read-only.
5. **The six new MCP tools.** Adding tools needs no yes; their names become a contract once shipped.

## 7. Open questions

- Does a race belong on the board, or is every race a GTM fork shown side by side in Compare? This spec
  says the board for angles and a fork for offers. If races on the board feel cluttered in step 10, fold
  them into Compare.
- Pixel measurement for agents: the picture from `get_view` covers judgment. A pixel-exact `fit` for
  agents would need a headless render per check, which is slow. Counted fit may be enough.
- The 10x version of the copy frame is the product's own page: Playwright opens the real route, swaps the
  words at the copy's anchor, and the frame is a screenshot of your site with the new headline. That needs
  copy anchored to a span in code (`asset.source`), which also makes publishing a one-line PR instead of a
  whole file. Worth a spec of its own after step 5.

Distribution: a finished race is a shareable page ("We tested three headlines; B got 2.1× the sign-ups"),
and the frame library alone ("see your subject line in Gmail on a phone") is a free public tool that leads
to Tract.
