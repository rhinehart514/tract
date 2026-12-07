# External capabilities: persistence, sync, history, interaction and visualization

Round two, one of seven. Scope: what outside libraries and standards could take over from Tract's
hand-built history, undo, live feed, canvas, palette and charts, and how pen.dev's interaction model
carries over to commercial objects that have deep structure. Nothing here is decided and no product code
changed.

This builds on the UX exploration in the sibling checkout (`tract/docs/explorations/ux/`), especially
`pen-dev.md` (pen.dev's architecture, verified there), `objects-and-interactions.md` (objects separate
from representations, thirteen interactions) and `time-and-agents.md` (one history you can scrub). It
doesn't repeat them. It asks which of their ideas an outside library hands us nearly for free.

How to read the marks:
- **Verified** means checked in this session: library docs through Context7 (IDs cited), versions and
  sizes from `npm view` and `npm pack`, and activity and licence from the GitHub API on 2026-12-06.
- **Assumption** means my inference, not checked.
- npm "unpacked size" is not bundle size. Where size matters I measured the actual file.

## 1. The finding

1. **History is the biggest win, and it can be one library on the server.** Tract has built about six
   versions of "what changed, who did it, go back" (experience.md counted six surfaces and six undo
   paths). A CRDT with real history, Loro being the best fit, gives four things as data-structure
   features: who changed what, a checkout at any moment, a diff between any two moments, and revert as a
   new change. It can run only in the Node server and the MCP process. The browser keeps getting JSON
   over the existing SSE stream, so it adds nothing to the web bundle. The `.tract` YAML file stays the
   only truth. The CRDT is the journal *between* commits, the way an editor's undo stack sits between
   saves.
2. **Hosted sync engines don't fit.** Zero, Electric and PowerSync all need a Postgres (or similar)
   server with replication. Tract is one person, one laptop, git plus local SQLite (ADR 0002 and 0007).
   They solve a problem Tract doesn't have and bring ops it shouldn't carry.
3. **MCP Apps is the biggest distribution and interaction unlock.** Tract's MCP server can return a
   real interactive representation (a run to keep or undo, a bet's pace, a card) that renders inside
   Claude and other MCP App hosts. It uses the same `@modelcontextprotocol/server` package Tract already
   depends on. "Decide" can then happen where the agent works, without opening the app.
4. **Agents should choose representations, not draw them.** Agents pick from a fixed catalog of views,
   each with a schema (json-render's model), and never emit layout or arbitrary chart specs. The same
   catalog renders in the app, in MCP Apps and on public share pages.
5. **The canvas engine question resolves to: keep the hand-built board for now.** tldraw is the most
   capable option but costs a licence or a watermark, owns its own store, and fights the pen.dev look.
   React Flow (MIT) is the only realistic swap. It pays off only when the board becomes "the canvas of
   real things" (UX direction 2), not before.
6. **Tracked changes on sentences come cheap without paying for Tiptap.** ProseMirror plus the
   MIT-licensed `@handlewithcare/prosemirror-suggest-changes` covers the bet sentence, the promise, facts
   and copy. Tiptap's tracked changes are a paid add-on, and BlockNote's AI package is copyleft.

## 2. What Tract hand-rolls today (verified, this checkout)

| Concern | Where | Size | What it does |
|---|---|---|---|
| Write feed, runs, checkpoints, replay, heat | `src/canvas/activity.ts` | 276 lines | Every write stores the *whole board after it* as JSON (`activity.board`). Diffs come from comparing consecutive boards (`diffBoards`), are put into words (`sayDiff`), and runs are grouped by a 20-minute gap. Only the newest 800 rows are kept. |
| Agent undo | `src/truth/architecture.ts` | 141 lines | `history` inside the `.tract` file holds up to 20 whole boards (`KEEP = 20`). `undoAgent` cuts history at a change and takes Claude's later changes with it. `rebase` merges a stale window's edit onto the current board. |
| Your undo and redo | `web/src/views/ProductView.tsx` (lines 261–310) | about 60 lines | In-memory stacks of whole-board snapshots, with nudges merged within 1.5s. Lost on reload. |
| Live updates | `src/server/live.ts`, `web/src/hooks/useLiveEvents.ts` | 235 and 80 lines | Watches the folder and polls `pragma data_version` plus per-product signature queries. SSE events become React Query invalidations. |
| History list, replay, catch-up, change review | `views/board/History.tsx`, `Watch.tsx` (ReplayBar), `CatchUp.tsx`, `ChangeReview.tsx` | 39, 489, 102, 115 lines | Four views of the same past. |
| Canvas | `components/signature/FreeCanvas.tsx` | 1,225 lines | Pan and zoom, selection, box select, drag, snapping, links, frames, motion, ghosts, Claude's cursor, all hand-built. |
| Command palette | `views/board/CommandPalette.tsx` | 169 lines | Base UI Dialog plus hand-written matching and keyboard handling. |
| Charts | `web/src/lib/arch.tsx` `Sparkline` | small | Hand-drawn SVG polyline. No uncertainty, target or band. |

**A bug found while reading (verified by reading, not run):** `live.ts` emits events of kind
`"activity"` (runs, checkpoints, the trust switch, lines written by `tract mcp` in another process). But
the client's schema in `useLiveEvents.ts` accepts only
`["file","requests","signals","offer","products","start"]`, so `safeParse` drops every activity event
without a sound. An agent's `begin_run` or `save_checkpoint` with no board write shouldn't reach the
Activity tab until something else refetches. It's a one-line fix, but it shows the deeper problem: three
change channels (file, database, runner) are joined by hand, and each new kind of change needs a matching
edit on both ends.

## 3. The central question: a CRDT journal against truth in a git-versioned YAML file

### What a history-bearing CRDT gives, checked against the docs

| Need in Tract today | Loro (`/websites/loro_dev`) | Automerge (`/automerge/automerge`) | Yjs (`/yjs/docs`) |
|---|---|---|---|
| Who made each change | Each change belongs to a peer. `getAllChanges()` returns changes per peer with `counter`, `length` and `timestamp` (verified) | Each change has an actor. `getHistory(doc)` returns each change with the snapshot after it (verified) | A transaction `origin` exists, but it isn't stored in the document (verified that origin is a transaction argument; assumption that it isn't persisted) |
| Why: the run and the prompt | `commit({ message, origin, timestamp })`. The message is "persisted and synced to all peers"; the origin is local only (verified) | Change messages (verified that the metadata exists via decodeChange; field names not checked) | None built in |
| Replay a day (ReplayBar) | `checkout(frontiers)` goes read-only to any version; the docs include a timestamp slider recipe (verified) | `view`/query at `heads`; `forkAt(heads)` makes a fast copy at a past point (verified) | Snapshots need `gc: false` (assumption, not checked this session) |
| Compare two moments | `diff(from, to)` returns per-container diffs (verified) | Diffing between heads exists (assumption on exact API) | Manual |
| "Go back to here" as a new entry (Figma's rule, from time-and-agents.md) | `revertTo(frontiers)` writes inverse operations as a new change, so going back can itself be undone (verified) | Fork at the old heads, then merge or overwrite (assumption) | Manual |
| Your own undo | `UndoManager`: local peer only, `mergeInterval` (default 1000ms), `excludeOriginPrefixes` (verified) | Not built in (assumption) | `UndoManager` with `trackedOrigins` and `captureTimeout` (verified) |
| Size in Node | wasm 4.58 MB, 1.54 MB gzipped (measured, loro-crdt 1.20.0) | wasm 3.64 MB, 1.14 MB gzipped (measured, @automerge/automerge 3.5.0) | Pure JS, 2.3 MB unpacked (measured) |
| Activity | Pushed today, 6.3k stars, MIT (verified) | Pushed 2026-12-04, MIT (verified) | Pushed 2026-11-23, 23k stars (verified) |

**Pick: Loro.** It is the only one of the three whose docs make history a first-class product feature:
commit messages that persist, checkout, diff and `revertTo` as a new change. Those four map one to one
onto Tract's runs, replay, compare and "go back to here". Automerge is a close second with `getHistory`
and `forkAt`. Yjs is built for live co-editing of text, which Tract doesn't need with a single server
writer.

### How it fits with ADR 0002 and 0007: the journal and the file

The rule that makes it fit is that **the CRDT is never truth, and it is never committed.**

```
person (app) ──┐                        ┌──> <product>.tract (YAML, git)   ← truth, as today
agent (MCP)  ──┼──> journal (Loro doc)──┤
file changed ──┘    in local SQLite     └──> SSE "changed" → app refetches JSON (as today)
 (git checkout,     one doc per product page; updates appended as rows
  hand edit)        peer → who (you / Claude Code / Codex / file / tool); commit message → run + prompt
```

- **Writes:** every writer (the app's server, `tract mcp` in another process) loads the page's journal
  from SQLite, applies its edit, commits with `message = run id + prompt`, appends the update bytes as a
  row, then writes the YAML exactly as `updateDoc` does now. The YAML is materialized from the journal on
  every write, so git sees what it sees today.
- **Outside edits:** `live.ts` already notices the file changing. The journal imports the difference
  between the YAML and its own state as one commit by the peer "file", with the message "git checkout
  abc1234" (from `git rev-parse`). That makes hand edits and branch switches show up in history with
  the right author, which today's snapshot diff can only describe as "changed the board".
- **Loss is cheap:** delete the journal and Tract rebuilds it from the file. You lose history finer than
  a commit, and `git log` still has the rest. This is LiveStore's principle, "the eventlog is truth;
  state is a derived, disposable view" (`/livestorejs/livestore`, verified), turned around: here the file
  is truth and the log is a disposable record of how we got there.
- **People data stays out:** entities, signals and readings never go into the journal. They stay in
  their tables (ADR 0002). Only what the `.tract` file holds is journaled.
- **Cross-process for free:** both processes append to the same SQLite table, which `live.ts` already
  watches through `data_version`. The "activity" signature query becomes a single `max(id)` over the
  journal table.

### What Tract stops building

| Today | After |
|---|---|
| `activity.board` (a whole board per write), `diffBoards`, snapshot `heat`, 800-row pruning | Change records from the journal; heat counts changes per card key |
| `history` inside the `.tract` file (20 whole boards), plus each page's own history | Gone from the file, so git diffs shrink a lot. **This changes the file's shape: Jacob's call** (a data-shape change, CLAUDE.md) |
| `rebase` for stale windows | Concurrent edits merge (assumption: per-card map entries merge last-writer-wins per field, fine for cards) |
| Client undo stacks in ProductView (lost on reload) | Server-side `UndoManager` per person. It survives reloads and works across tabs |
| Checkpoints as stored boards | A checkpoint is a named frontier, a few bytes |
| ReplayBar snapshots endpoint | `checkout(frontier)` → JSON |
| Six undo paths | Two: undo your last edit, and "go back to here" (`revertTo`, which writes a new entry) |

Rough deletion: most of `activity.ts`, the history half of `architecture.ts`, and about 60 lines of
ProductView. The module that replaces them, `src/canvas/journal.ts`, could plausibly be about 200 lines
(assumption).

### What it doesn't solve

- **"Undo Claude's run but keep the cards you touched since."** This is Tract's ownership rule (cards
  you edited are yours; Claude's later changes go with its run). Loro reverts a whole document to a
  version. Selectively inverting one peer's operations while keeping later operations from others isn't
  a documented primitive. So this stays domain code: compute the run's `diff` and apply its inverse only
  to cards still owned by that agent (assumption that `diff` plus applying the inverse composes cleanly;
  the docs list "Revert & Apply Diff", details not read). This is the riskiest claim in this section. A
  spike should test it first.
- **Copy and fact edits** go through other functions (`truth/assets.ts`, claims). To journal them too,
  the whole `.tract` document has to be in the journal, not only the board. That's bigger but more
  uniform (assumption).
- **The git diff of the YAML** stays the review surface for coding agents (UX direction 5). The journal
  adds nothing there.

### The rest of the sync field, and why not

| Option | What it is (verified) | Verdict |
|---|---|---|
| **Zero** (Rocicorp, `/websites/zero_rocicorp_dev`) | `zero-cache` server, Postgres with `wal_level=logical` required, SQLite replica, a Docker deployment | Rejected. Needs a Postgres server. Built for multi-user web apps. |
| **Electric** (`/websites/deepwiki_electric-sql_electric`, repo now `neondatabase/electric`) | One-way read sync from Postgres via shapes; writes go through your own API; logical replication | Rejected. Same reason. Read-only sync of data Tract keeps in a file. |
| **PowerSync** (`/powersync-ja/powersync-docs`) | Syncs a source database (Postgres, MongoDB, MySQL, SQL Server) with on-device SQLite; writes are uploaded through your backend's `uploadData` | Rejected. Built for phone apps with a cloud backend. Worth revisiting only if Tract gets a hosted phone app. |
| **LiveStore** (`/livestorejs/livestore`, 0.5.1) | Event log as truth, materializers into SQLite, rebase via SQLite session changesets, Node adapter | Rejected as a dependency because it wants to own the store and is pre-1.0. Copy the idea: named domain events (`v1.CardMoved`) are a better unit of history than board diffs, and ADR 0006 already has domain events. |
| **TinyBase** (`/websites/tinybase`, 10.1.0) | Reactive store with `Checkpoints` (`addCheckpoint(label)`, `goBackward`, `goForward`) and MergeableStore | Rejected. Checkpoints are labelled undo on an in-memory store, with no authors and no persistent history. Tract's data would have to move into TinyBase first. |
| **cr-sqlite** (`/vlcn-io/cr-sqlite`) | `crsql_as_crr` turns tables into CRDTs, with a `crsql_changes` virtual table carrying `site_id`/`db_version` | Rejected. People data lives on one machine and never syncs (ADR 0002). Column-level last-writer-wins doesn't help with history. Slower activity (last push 2026-08-10). |
| **automerge-repo** (`/automerge/automerge-repo`) | Many documents, pluggable network and storage, node-fs storage writes plain binary chunk files | Not needed. Its document-URL and network layer solves peer discovery, and Tract has one machine. If Automerge were chosen, use the core library alone. |

## 4. Canvas engines

| | tldraw (`/llmstxt/tldraw_dev_llms_txt`, 5.7.0) | React Flow (`/websites/reactflow_dev`, @xyflow/react 13.0.3) | Excalidraw (0.18.1) | Hand-built FreeCanvas |
|---|---|---|---|---|
| Licence | Production needs a licence key. Free use keeps a "Made with tldraw" watermark; the business licence is about $6,000 for teams under ten (verified via tldraw.dev/pricing and the license page in search, terms vary) | MIT (verified) | MIT (verified) | Ours |
| Store and history | Owns a reactive store: `store.listen` with `source: 'user' or 'remote'` and `scope`; `markHistoryStoppingPoint`, then undo and redo (verified) | Controlled: you own the nodes and edges; `onNodesChange` changesets with `applyTo` (verified) | Owns scene state | Ours |
| For agents | An agent starter kit ("agents that read, interpret, and modify canvas content", search result, licence unclear); `@tldraw/driver` for scripted pointer input (verified, v5 release notes) | None. Agents write data and the canvas renders it | None | Claude's cursor and ghosts already exist |
| Look | Its own UI and shapes, restyled through overrides | Headless nodes (any React), `ViewportPortal` for overlays in canvas coordinates, selection events, box-select hooks (verified) | Hand-drawn look | The verdicted pen.dev look |
| Size (unpacked, not bundle) | 16.7 MB | 1.3 MB | 46.8 MB | 0 |

**Verdict.**
- tldraw is rejected for Tract's board. Its store would be a second truth next to the `.tract` file,
  the licence is a recurring cost for one founder, and the pen.dev look was won by hand on 2026-12-04.
  Its comment-history example (comments that undo with the shape, or don't) is worth copying as an idea.
- Excalidraw is rejected because of its look.
- React Flow is the only realistic swap. It would take over pan and zoom, fit, selection, box select,
  connection handles and edge routing, likely 500–700 of FreeCanvas's 1,225 lines (assumption from
  reading what FreeCanvas does). Tract would keep frames, snapping guides, motion, ghosts and the cursor
  as custom nodes and overlays. It is worth doing **only** when the board becomes the canvas of real
  things (UX direction 2): live pages, threads and charts as nodes, where React Flow's "any React
  component is a node" is the whole point. Until then the hand-built board works and is verdicted.

## 5. Sentences with tracked changes

Round one's direction D ("a document agents edit with tracked changes") and the UX doc's direction 3
both need suggestion mode on short, important sentences: the bet, the promise, a fact, a hero line.

| Option | Verified facts | Verdict |
|---|---|---|
| **@handlewithcare/prosemirror-suggest-changes** (0.1.8, 84 kB unpacked) | MIT. Insertion, deletion and modification marks; a plugin turns suggestion mode on and off; apply or revert all (search, jsDelivr README) | **Adopt** for sentences. Small and permissive. One schema per kind of sentence. Pre-1.0. |
| Tiptap Tracked Changes plus the AI Toolkit (`/websites/tiptap_dev`) | Tracked Changes is "a separate Tiptap product… sold separately", tagged paid; `reviewOptions: { mode: 'trackedChanges' }` streams agent edits as suggestions; the free alternative is ephemeral decorations visible only to the current user (verified) | Rejected. Paid, and built around Tiptap Cloud documents. |
| BlockNote AI (`/websites/blocknotejs`) | `acceptChanges` and `rejectChanges`, `agentCursor`, built on the AI SDK; the `xl-` packages are copyleft, with a commercial licence in the Business plan (verified) | Rejected for closed source. Its agent cursor in text is a good reference. |
| Lexical (0.54.0, MIT) | Active (verified). No tracked-changes feature found (assumption, not searched deeply) | Not now. |

How it plugs in: a suggestion is a proposed change to one field of one object, which Tract already has
four shapes for (`Proposal`, `Asset.suggested`, `Brief.next`, `BoardChange`, per objects-and-interactions.md).
The editor renders it as an inline mark. Accept and reject are the **decide** verb. The journal records
the result as one commit by "you". Agents never touch ProseMirror; they propose text over MCP and the
server turns it into marks. That keeps "agents never approve" (ADR 0001) structural.

## 6. Generative and contextual UI

### MCP Apps: Tract's representations inside the agent's host

Verified (`/modelcontextprotocol/ext-apps`, `@modelcontextprotocol/ext-apps` 2.0.4):
- `registerAppTool(server, name, { …, _meta: { ui: { resourceUri: "ui://…" } } }, handler)` links a
  tool to an HTML resource.
- `registerAppResource` serves the bundled HTML with `RESOURCE_MIME_TYPE`.
- The tool returns a text fallback for hosts without UI, plus `structuredContent` for the view.
- CSP domains are declared per resource.
- The quickstart imports `McpServer` from `@modelcontextprotocol/server`, the package Tract already uses
  (2.4.0).
- The docs describe rendering inline "in Claude, ChatGPT, and other compliant chat clients". The ext-apps
  repo was pushed 2026-11-30. MCP-UI (`MCP-UI-Org/mcp-ui`, last push 2026-09-16) came before it
  (assumption: its ideas folded into MCP Apps).
- Assumption: Claude Code in a terminal doesn't render MCP Apps, while Claude's desktop and web apps do.
  So this reaches the founder when they work in Claude's apps, not in the CLI.

What it unlocks for Tract:
- **Decide where the agent works.** After `begin_run` and a batch of writes, `get_runs` returns a "Run
  review" view: the ask, the cards added, changed and removed, Keep and Undo. The person decides in the
  chat, through a call from the iframe back to a server endpoint that only a person's click can trigger.
  How to make sure the agent itself can't press Keep needs design. ADR 0001 is at stake (assumption
  about the app-to-server call model; not read this session).
- **The bet's pace inline**, when an agent reports on a product.
- **`open_board` becomes a live board view** instead of a link.
- **Distribution surface:** any MCP App host becomes a Tract client with no install beyond `tract mcp`.

Cost: one more build target (single-file HTML per view; the ext-apps docs use a Vite single-file
bundle, assumption on the exact plugin). The views should be the same React components as the app,
which only works if representations are a shared catalog (next section).

### A fixed catalog of representations that agents pick from

Verified (`/vercel-labs/json-render`, `@json-render/core` 0.23.2, Apache-2.0, 20k stars, pushed today):
`defineCatalog` declares components with zod `props`, `slots` and a `description` the model reads.
`defineRegistry` maps each to a React implementation. `createSpecStreamCompiler` turns a model's
streamed output into patches, so a view appears as soon as its root exists. Actions are declared with
zod params.

Verified (`/vercel/ai`): the AI SDK renders typed tool parts (`tool-<name>`) by state: `input-streaming`,
`input-available`, `approval-requested`, `approval-responded`, `output-available`, `output-error`,
`output-denied`, with `addToolApprovalResponse`. Tract doesn't run its own chat loop (agents come in
over MCP), so the AI SDK adds little. But its state list is the right set of states for Tract's
in-progress work on objects, the pen.dev `placeholder` idea.

**Proposal: own a small catalog, borrow json-render's shape.** Every object kind declares its
representations with a schema. An agent asks for `show(ref, as)` and never for markup:

| Representation | Used for | Rendered by |
|---|---|---|
| `card` | canvas, MCP App compact | StoryCard today |
| `row` | tables, lists, queue | ListRow |
| `sentence` | bet, promise, fact, copy, with tracked changes | ProseMirror (section 5) |
| `pace` | bet against target and date, with uncertainty | Observable Plot (section 7) |
| `timeline` | an object's history | journal plus History |
| `compare` | two versions or siblings, side by side | Compare, generalised |
| `page` | a live URL with what changed | CardPanel LivePage |

Whether to depend on json-render or write about 150 lines is open. The catalog is the product; the
renderer is small. Do it as an adapter if adopted: catalog definitions in `src/core`, renderers in
`web/`.

## 7. Visualization: readings, bet pace, uncertainty

| | Observable Plot (`/observablehq/plot`, 0.6.19, ISC) | Vega-Lite (`/websites/vega_github_io_vega-lite`, 6.5.0, BSD-3) | visx (MIT) |
|---|---|---|---|
| Uncertainty | `areaY` with `y1` and `y2` for bands (verified) | `errorband` with `extent: "ci"` (95% bootstrapped CI), `stderr`, `stdev`, `iqr` (verified) | Build it yourself |
| Output | `Plot.plot()` returns SVG, or a figure with title or caption; a `document` option for server-side rendering (verified) | JSON spec rendered through vega-embed; JSON Schema for validation (verified) | React SVG primitives |
| Agents emit it? | Not a spec format | Yes, any spec | No |
| Activity | Pushed 2026-12-05 (verified) | Pushed 2026-12-02 (verified) | Last push 2026-06-22 (verified) |

**Pick: Observable Plot inside the app's own representations.** Agents don't author charts. They pick
`pace` or `reading` and pass refs. Plot draws:
- the count against its target
- a band for what the stop rule tolerates
- a rule at the date
- the noise check from time-and-agents.md as a band, not a red alert

That replaces `Sparkline` and answers synthesis section 13's "the numbers strip blames agents for
noise" by drawing the noise. Server-side SVG means the same chart serves a public pace page or a share
image (a distribution surface).

Vega-Lite is rejected as an agent output format: an open spec lets an agent draw anything, and it would
break the quiet look in a week. It could remain an **export** ("open this reading in a notebook").

## 8. Command surfaces

`cmdk` (`/dip/cmdk`, 1.1.1, MIT, 82 kB unpacked) offers composable `Command.Input`, `Command.List` and
`Command.Item` with automatic filtering and sorting, a custom `filter(value, search, keywords)` returning
0–1, and nested pages through state (verified). It would replace the matching and keyboard code in
`CommandPalette.tsx` (169 lines) but not the preview pane. Small payoff, small cost. Its repo was last
pushed 2025-10-29 (verified): mature, but quiet.

The bigger payoff is in what ⌘K *searches*. If selection is a set of refs and verbs are fixed (section
11), ⌘K becomes "verb + object query": "history stale facts", "compare pest-pros landlords". Typed scopes
are cmdk pages. The same parser serves the agent: an MCP `select(query)` returns a suggested selection
(objects-and-interactions.md's "returns a query result as a suggested selection").

## 9. Pen.dev's principles on commercial objects with deep structure

pen-dev.md established that pen.dev's agent API *is* the file's schema, the selection is shared scope,
work in progress is marked on the object, and history is git plus app snapshots. Here is how each holds
up when the object is a bet with a stop rule, a fact with proof in code, or a rival whose page changes on
its own, and which capability above carries it.

| Pen.dev principle | Holds for commercial objects? | What carries it in Tract |
|---|---|---|
| Direct manipulation | Partly. You can drag a card or retype a sentence. You can't drag "conversion rate". Deep objects get manipulated through their **one editable surface** (the sentence, the target, the date), and everything else is derived | ProseMirror sentences; `pace` with a drag-to-set target as a shortcut to edit |
| Everything is an object on a canvas | No. Sentences on a canvas gain a position that means nothing (experience.md). Objects exist once; the canvas is one representation among several | Representation catalog; refs |
| Contextual properties | Yes, if the panel shows **what differs from the default and what is waiting**, not every field. Pen.dev's overrides only list what differs (pen-dev.md); same rule here | Object declarations drive the panel |
| Agent works visibly on the same surface | Yes, and it's stronger with a journal: Claude's cursor sits on the object its current commit touches; `placeholder` becomes the in-progress state on the object | Journal commits by agent peer; the AI SDK state set as the vocabulary |
| History is git | Half. Git is truth between commits; the journal holds the rest; outcomes arrive later from outside (readings) and are never undoable | Journal plus `git log` plus readings tables |
| One transactional write with checks in the response | Yes. Pen.dev's `execute` rolls back a failed call | A journal commit is all or nothing per MCP call; run `get_checks` inside the same call and return the reds |
| A manual served to agents | Yes. The MCP server already has `instructions` | Add the catalog's descriptions to it |

**Hiding the internals.** The person never sees a ref, a peer, a frontier or an object kind. They see:
- sentences from `sayDiff`
- names of people and agents
- "2 hours ago"
- the thing itself in its native look

Depth is reached by asking "why" (the evidence chain under a sentence), never by navigating a tree.
Pen.dev does the same: nested frames exist, but you work on what you see.

## 10. Ranked by payoff

| # | Capability | Unlocks | Domain objects | Tract stops building | Dependency or adapter | Real constraints | Fit with ADR 0002 and 0007 |
|---|---|---|---|---|---|---|---|
| 1 | **Loro journal, server only** | Attributed history of every object; replay; compare any two moments; go back as a new entry; merged concurrent edits; history leaves the YAML | Board, cards, frames, pages, then the whole `.tract` doc | Most of `activity.ts`, the history half of `architecture.ts`, `rebase`, client undo stacks, checkpoint boards, replay snapshots | Adapter: `src/canvas/journal.ts` owns the only import | 1.5 MB gzip wasm in Node only; selective run undo is still domain code (unverified); file-shape change needs Jacob | Strong. File stays truth; journal is local, disposable and never committed |
| 2 | **MCP Apps** | Decide and look inside Claude's apps; `open_board` becomes live; distribution through any MCP App host | Run, bet, card, copy | Some "open the app" round trips | Dependency (`@modelcontextprotocol/ext-apps`), same SDK family | Host support varies; the CLI doesn't render (assumption); ADR 0001 needs a person-only click path | Neutral. Reads the same data |
| 3 | **Representation catalog** (json-render shape) | Agents choose the view; one component set for app, MCP Apps and share pages | Every object | Per-surface rendering forks (StoryCard, rows, Compare, Gate rows) | Own about 150 lines, or adopt json-render core | Discipline: no free-form layouts | Neutral |
| 4 | **Observable Plot** | Pace with uncertainty; noise drawn, not blamed; SSR for share images | Bet, reading, number | `Sparkline`, ad hoc red thresholds | Dependency, wrapped in two representations | Plot's default styles need token overrides | Neutral |
| 5 | **ProseMirror suggest-changes** | Tracked changes on bet, promise, facts and copy; accept per sentence | Bet, claim, asset, offer | Proposal UIs per kind (AssetPanel's Accept and Reject, fact proposals) | Dependency, pre-1.0, MIT | ProseMirror learning curve; a schema per sentence kind | Neutral. The result writes to the file |
| 6 | **React Flow** (later) | Rich live nodes on the canvas of real things | Board | Half of FreeCanvas | Dependency | Migration risk to a verdicted surface; only with UX direction 2 | Neutral |
| 7 | **cmdk** | Verb-plus-object ⌘K with pages | All | Palette matching and keyboard code | Dependency, quiet repo | Small | Neutral |

## 11. Interaction architecture: one object model, many representations, five verbs

**One object model.**
- Everything the person or an agent can point at is addressed as `kind:id` (objects-and-interactions.md).
- The journal stores objects keyed by ref, not boards.
- A board card is a representation entry (where and how big) pointing at a ref. Deleting the card
  doesn't delete the object.
- The tension the UX doc named, that editing a card edits something shared, becomes visible and safe
  because every edit lands in the object's history with an author.

**Many representations.** Each kind declares its native representation and which catalog views it
supports. Context picks the default (canvas → `card`, queue → `row`, document → `sentence`, MCP App →
compact `card` or `pace`). Agents may switch views with `show(ref, as)` from the catalog only. A new
capability adds a representation or a data source, never a screen.

**Five verbs, each backed by one capability:**

| Verb | Person | Agent | Backed by |
|---|---|---|---|
| **Select** | Click, shift-click, box, a ⌘K query | Reads the selection (an MCP tool like pen.dev's `get_app_state`); can suggest one | A selection row in SQLite per product, refs only |
| **Ask** | A, then type, with the selection as scope | Starts a run: one journal peer, commit messages carrying run and prompt | Journal plus `begin_run` |
| **Decide** | Y, N or E, with the consequence stated; "every one like this" after a sample | Never | A journal commit by "you"; tracked-change accept; the MCP App button routed to a person-only endpoint |
| **History** | The object's timeline; scrub; "go back to here" | Reads; may propose a go-back | `getAllChanges` filtered to the ref; `checkout`; `revertTo` |
| **Compare** | Two versions, or two siblings | Reads the differences | `diff(frontierA, frontierB)`, or the `compare` view over two refs |

The UX doc's other eight verbs fold in:
- Open is select plus Enter.
- Edit is direct manipulation of the one editable surface, not a verb.
- Connect, make, check, watch and fork are kinds of ask, offered in ⌘K by the object's declaration.
- Publish is a decide whose consequence says "can't be undone after it's sent".

**How deep domain stays invisible:**
1. The UI shows the thing itself and sentences about change, never ids, kinds or versions.
2. The properties panel shows only what differs from the default and what waits on you.
3. Depth is a "why" chain (proof under the sentence), not a hierarchy to navigate.
4. Agents see the full model over MCP, as pen.dev's agents see its full schema. The person sees its
   consequences. Same objects, different reading level.

## 12. Not verified, and what to check first

- Selective undo of one agent's run with Loro `diff` plus applying the inverse, keeping later human
  edits. **Spike this before anything else in section 3.**
- Loro's merge behaviour for concurrent edits to the same card field (assumed last-writer-wins per map
  key).
- How an MCP App calls back to the server, and whether an agent could trigger it. That decides whether
  Keep can live in the chat under ADR 0001.
- Which hosts render MCP Apps today; Claude Code's terminal assumed not to.
- tldraw's exact commercial terms and the agent kit's licence (sources conflict).
- Bundle cost of Plot and ProseMirror in the web build (only unpacked sizes checked).
- The live-event `"activity"` bug was found by reading. A test of "begin_run with no write shows in the
  Activity tab" would confirm it.

## 13. Decisions only Jacob can make

1. **May the board's `history` (and each page's) leave the `.tract` file for a local journal?** It
   changes the file's shape and what a coding agent sees in a diff.
2. **Is "Keep" from inside Claude (MCP Apps) an acceptable yes,** if only a person's click can trigger
   it?
3. **Do agents get to choose representations,** within a fixed catalog, or does the person always
   choose?

Sources: Context7 `/websites/loro_dev`, `/automerge/automerge`, `/automerge/automerge-repo`,
`/yjs/docs`, `/livestorejs/livestore`, `/websites/zero_rocicorp_dev`, `/websites/tinybase`,
`/websites/deepwiki_electric-sql_electric`, `/powersync-ja/powersync-docs`, `/vlcn-io/cr-sqlite`,
`/llmstxt/tldraw_dev_llms_txt`, `/websites/reactflow_dev`, `/websites/tiptap_dev`,
`/websites/blocknotejs`, `/modelcontextprotocol/ext-apps`, `/vercel-labs/json-render`, `/vercel/ai`,
`/observablehq/plot`, `/websites/vega_github_io_vega-lite`, `/dip/cmdk`. Web:
[tldraw pricing](https://tldraw.dev/pricing), [tldraw licence](https://tldraw.dev/community/license),
[tldraw starter kits](https://tldraw.dev/starter-kits/overview),
[prosemirror-suggest-changes README](https://cdn.jsdelivr.net/npm/@handlewithcare/prosemirror-suggest-changes@0.1.8/README.md),
[Tiptap Tracked Changes changelog](https://tiptap.dev/docs/resources/changelog/pro-extension-tracked-changes).
Package versions and sizes from npm on 2026-12-06; repo activity and licences from the GitHub API on
the same day.
