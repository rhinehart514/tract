# Agent guide

Context for an agent starting work on Tract with no memory of earlier sessions. The rules are in
[AGENTS.md](../AGENTS.md). This file covers what the rules leave out: what the product is for, where things
live, how to see a change running, and the traps earlier sessions fell into.

## What Tract is, in one minute

- **Go-to-market as code.** Each product's strategy lives in a `.tract` file next to its code: the bet,
  the board of cards, the copy, and facts tied to the code. The person's coding agent reads it through
  `tract mcp`. A commit hook (`tract check`) blocks a commit that makes a fact untrue.
- **The app** (`tract open`) is where the person watches and decides:
  - the portfolio home: what to decide first across every product;
  - a product's board: cards on a canvas, laid out like pen.dev or Figma;
  - the inspector for the open card;
  - Claude, and the activity feed.
- **Agents propose; people decide.** No MCP tool lets an agent approve, confirm, commit or send
  ([adr 0001](adr/0001-agents-never-deliver.md)). Anything that leaves the machine waits on the person, in
  the Inbox ("waiting on you"). On this machine an agent could still reach the API, the CLI or the file, so
  the rest of the boundary is honest rather than total: the API takes only the app's own page (Host, Origin,
  JSON, a launch key), every yes is recorded with where it was said, the CLI's yeses need a person at the
  keyboard, and `tract check` fails on an approval in the file nobody gave here. See "Trust" in
  [canvas.md](canvas.md).
- **Built for a studio of many products**, one founder ([adr 0015](adr/0015-studio-first.md)). Its own go-to-market is
  in `tract.tract`. Don't edit that file by hand; change it through the tract MCP.

For the longer story read, in order: [README](../README.md), [architecture.md](architecture.md) (where
it's going), [product-map.md](product-map.md) (the sections and their status), then
[exploration.md](exploration.md) before proposing what Tract should become.

## Map of the code

| Where | What |
|---|---|
| `src/core/` | Pure shared kernel: types, bet math, checks, channels, dates. No Node imports, because the web app imports it too. |
| `src/truth/` | Product Truth: the `.tract` file (`files.ts` is its only reader and writer), claims anchored to code, assets. One board per product: older GTM pages fold into frames (`src/core/foldpages.ts`). |
| `src/signal/` | Live Signal: readings (numbers from tools), finds, evidence, page snapshots and pictures, connectors. |
| `src/canvas/` | Strategy Canvas: the gate (what waits on you), board changes, agent requests and runs, checks, results by ref. |
| `src/shared/` | Store host (PGlite behind one background process), schema migrations, domain events. |
| `src/mcp/` | The `tract mcp` server: the tools agents call. |
| `src/server/http.ts` | The Hono API the app talks to (`/api/...`) and the live event stream. |
| `src/app.ts` | Wires the three contexts together through ports. `createGtm(store)` is the whole backend in one object. |
| `web/src/App.tsx` | Shell and routing: `#/` home, `#/p/<product>[/b/<card>]`, an optional `/s/settings` or `/s/start` sheet (`lib/route.ts`). |
| `web/src/views/ProductView.tsx` | A product's one view, about 2,100 lines. Search for its `// ----` section markers: edits and undo, Claude, copy, what a card shows when open, the bar, watching it change, keys, narrow screens, the wide layout (pen.dev), discoverability, how a card reads at a glance. |
| `web/src/components/signature/FreeCanvas.tsx` | The canvas: pan and zoom, frames, wires, ghost cards, flashes, hover bar, overview. |
| `web/src/views/story/` | `StoryCard` (a card on the board), `CardPanel` (the inspector), `BetSentence`, `plain.tsx` (the plain words). |
| `web/src/views/board/` | Parts around the canvas: `Panels` (Layers), `Watch` (look pill, checks, numbers, Activity, replay), `ChangeReview`, `CommandPalette`. |
| `web/src/views/Decisions.tsx` | What waits on you, the one list in two densities (wide, narrow) everywhere it shows: Start here, the Inbox, an opened item, the phone, the home. A new kind of decision is one entry in its `KINDS` (adr 0024). |
| `web/src/views/things/Live.tsx` | What Tract reads from a card's real page: the page's picture, facts and proof, a rival's changes. Its glance is on the card; `PageDetail` and `RivalDetail` are its detail in the card's panel. |
| `web/src/views/board/Widgets.tsx` | The board's own widgets (the bet; sources, facts, shipped, drafts from ⌘K), laid out right of the board. |
| `src/core/boardops.ts`, `src/truth/history.ts`, `src/truth/merge.ts` | Every board write as ops against the file's revision (`applyOps`; the app diffs its edits with `diffOps`, `propose_architecture` diffs the wanted board on the server); the undo history in Postgres; the `tract merge` git driver. Removing a card or frame removes the comments on it. |
| `src/core/cards.ts`, `web/src/views/story/lens/` | The five primitives ([adr 0023](adr/0023-five-primitives.md), [spec](canvas.md)): value, copy (drawn in its real frame, `lens/frames/`), fact and number cards, resolved from what they point at, and comments on them. `sizeOf` is how big each draws on the board; placement, forks and `get_view` all measure by it. `wiresOf` derives the lines the board draws (uses, proves, counts; `Workspace.wires`). `priceTrouble` is the {price}-against-Stripe check. |
| `src/core/fold.ts` | How an older board (map cards, loose notes, hand-drawn lines) folds into the five on read (`foldBoard`). `src/truth/files.ts` runs it on every board it reads, and Postgres readers of stored boards (activity, history, races) run it too. |
| `src/core/ripple.ts` | Every piece of copy a value change reaches, before and after, in its frame (`ripple`), and a value typed out where its {token} would follow it (`hardcodedValues`). |
| `src/core/flagchecks.ts`, `src/canvas/flags.ts`, `src/mcp/flags.ts`, `web/src/views/board/Flags.tsx` | The opt-in reality check: `check_board`, `flag_cards`, `clear_flag`, flags pinned to cards in `canvas_flags`. |
| `src/core/stripe.ts`, `src/signal/prices.ts`, `src/mcp/prices.ts` | `stripe:price_…` proof: what the person's Stripe last returned (`stripe_prices`, `record_price`), and `priceMismatch`. `route:/path` proof is in `src/truth/anchors.ts`. |
| `src/core/race.ts`, `src/truth/races.ts`, `src/mcp/races.ts`, `web/src/views/board/Race.tsx` | Fork and race: `fork_cards`, arms side by side, the verdict, Keep (person only), undo (`race_steps`). |
| `src/core/placement.ts`, `src/canvas/view.ts`, `src/mcp/view.ts`, `web/src/views/board/RunReview.tsx` | What the person is looking at (`board_views`, `get_view`), `place_cards` and `bind_card`, and one run reviewed as one. |
| `src/core/wide.ts`, `src/truth/wide.ts`, `src/mcp/wide.ts`, `web/src/views/board/GoWide.tsx`, `web/src/views/HomeWide.tsx` | Going wide: a frame per kind of customer (its `subject`, `buyer` and `asks`) with the angle drafted per channel, `draft_for_customers`, totals per frame, kinds of customer beside channels on home, the `cut` call (person-only), and the scoreboard (`scoreboardOf` in `src/core/live.ts`). |
| `src/core/layout.ts` | Tidy (`tidy`): each frame's cards packed inside it by their real size, pinned cards left alone, cards outside every frame packed to the right. |
| `web/src/components/ui/` | Primitives on Base UI (button, menu, popover, sheet, tooltip...). `patterns/` holds shared patterns. |
| `web/src/views/dev/Gallery.tsx` | Every component in its states at `#/dev`, screenshotted by `e2e/gallery.spec.ts`. |
| `COMPONENTS.md`, `DESIGN.md` | What each component is for, and the repo's design rules. Update them when you change a surface. |
| `GLOSSARY-MAP.md` + `src/*/GLOSSARY.md` | Words in code, and the plain words the UI uses instead (a claim is a "fact", an asset is "copy"). |

## The product view today (wide screens)

The board holds five things ([adr 0023](adr/0023-five-primitives.md); the living spec is [canvas.md](canvas.md)):
value cards (`named`: `{promise}`, `{price}`, `{offer}`, a fact, or a subject such as the buyer), fact cards (a
claim and its proof), copy cards (copy drawn in its real frame), number cards, and frames. A card stores only its
pointer. A note is a comment, always on a card or a frame. The lines are derived (`wires`), never drawn by hand:
a disagreement is a flag (`flag_cards`), anything else a comment (`comment_on_board`). Older files fold on read and are written in the new
shape on their first save.

- **One top bar:** the product menu; the numbers; "Claude is
  working"; one pill that counts what needs a look and opens the Inbox and the checks; ⌘K.
- **One board, no left panel.** The canvas takes the full width. Tidy (⌘K) packs each frame's cards inside it
  (`src/core/layout.ts`). Layers float over the board from the toolbar (remembered in `localStorage` under
  `tract:layers`).
- **Right panel:** with a card open, the Card tab (the inspector, with the ask box at its foot); with none open,
  the Claude tab (Start here, Claude's last change, the conversation); Activity, either way.
- **Narrow screens, below 1024px:** what waits on you (the one list, narrow), the bet sentence, and cards open as sheets.

## Seeing a change running

`pnpm check` is the gate: typecheck, lint, unit tests, build, then the browser tests. A UI change also needs
you to look at it. The browser tests and a manual preview both run the **built** app (`pnpm build`) against
a throwaway copy of the Strelva fixture (`tests/fixtures/strelva`):

```bash
pnpm build
E2E_PORT=4791 node e2e/serve.ts &          # own DB, own repo copy, no agent; nothing touches real data
KEY=$(curl -s 127.0.0.1:4791/ | sed -n 's/.*name="tract-key" content="\([^"]*\)".*/\1/p')
curl -s -XPOST 127.0.0.1:4791/api/register -H 'content-type: application/json' -H "x-tract-key: $KEY" \
  -d "{\"dir\":\"$PWD/e2e/.run/strelva\"}"
open http://127.0.0.1:4791/#/p/strelva      # or drive it with Playwright and screenshot
```

- **Seeding numbers or an agent's run:** call the backend directly, as `e2e/journeys.spec.ts` does. Connect
  to `e2e/.run/tract.pg` with `connectStore`, build it with `createGtm`, then call
  `gtm.readings.record({...})`. For MCP tools, call `buildServer(gtm)._registeredTools[name].handler(args)`:
  for example `begin_run` and then `propose_architecture` with `agent: "Codex"`.
  The phone layout is any viewport under 1024px.
- **Stop your preview server before running `pnpm e2e`.** Both use `e2e/.run/` and the second one wipes it.
- **After a visual change you meant:** run `pnpm exec playwright test e2e/gallery.spec.ts --update-snapshots`,
  then look at the new PNGs before committing them.
- **Measuring "less UI":** count visible controls and text runs per screen with Playwright. Leave out the
  canvas world layer: the element whose inline style has both `translate(` and `scale(`. Compare against
  the old build with `git stash`, `pnpm build`, measure, `git stash pop`, then rebuild. Before and after shots
  from earlier passes are in `docs/explorations/ux/shots/`.

## Design: read before touching UI

1. **`design/verdicts/log.md`.** Jacob's own accept and reject calls on rendered screens, newest first.
   They override everything else. In short:
   - the look is pen.dev: a light gray canvas, white objects on a soft shadow, small quiet type, colour only
     as a small pastel dot or tag;
   - no dark tinted boards, no sparkle icons, no metric tiles without meaning;
   - no generic SaaS parts (avatar circles, grey callout boxes, pill chips joined by arrows);
   - it should feel agentic: show what Claude is doing, live, where it's doing it.
2. **`DESIGN.md`.** One solid button per screen, a `Tooltip` instead of a `title=` attribute, no all-caps
   labels, semantic tokens from `web/src/styles.css` (no raw colours), plain words (adr 0004).
3. **`COMPONENTS.md`.** Reuse or extend a pattern before you build a new one, and record new ones there.

When Jacob reacts to a screen ("slop", "generic", "this is it"), record it in the verdicts log with a
screenshot. The `design-verdicts` skill does this.

## Traps earlier sessions hit

- **Home rows are kept in the store** (`portfolio_rows`, `src/home.ts`). Change what a row holds or how it's
  worked out and bump `VERSION` there, or every product shows its old row until something else changes.
- **The fixture board is an older file**: map cards and no positions. It folds on read (audiences become value
  cards, the rest comments), so its first save rewrites it in the new shape. Opening it would also lay it out
  once; `playwright.config.ts` marks it laid out already through `storageState`, and a test that wants the
  first-open layout clears `tract:laid-out:strelva` itself (see `board.spec.ts`).
- **Every write is validated** (`src/truth/files.ts`): a comment on nothing, or on a card or frame that isn't
  there, and a value, copy, fact or number card without its pointer, are refused. Reading repairs an older file's
  loose comments; writing never does.
- **Date tests fail after 7pm US Eastern**, because UTC has rolled over to the next day. They fail on main too.
  Run the gate as `TZ=UTC pnpm check`.
- **Never `pkill` by pattern.** Other sessions run preview servers on this machine. Run your preview on a port
  nobody else uses (`E2E_PORT=4811`) and kill only the PID you started. `e2e/serve.ts` spawns `tract open` as a
  child: kill serve.ts itself (it stops the child), and note `$!` of a `( … & )` subshell is the subshell, not node.
- **Migrations 11–16 came from parallel branches.** They're written to run again safely, and `migrate()` reruns
  one recorded under another name. A new migration is the next number, and should be safe to run twice too.
- **Every agent write carries its run.** Proposals, code changes and suggested copy record `run` (from `runOf`
  in the MCP), and board changes carry it in `board_history`. A new tool that writes should pass it, or the run
  review falls back to guessing by agent and time.
- **Board writes go through ops.** Use `gtm.truth.applyOps` (or `applyByAgent`, which diffs into ops) so a write
  gets a rev, respects pins and lands in the undo history. Writing `d.board` with `updateDoc` skips all three;
  only undo and its race cleanup (`sweepRaces`) still do it.
- **Timing tests flake when the machine is busy** (`import.test.ts`, `live.test.ts`). Rerun the file alone
  before you believe a failure.
- **On the canvas, motion's `animate` scale overrides a `style` transform.** To keep a label the same size
  at any zoom, put `scale(1/k)` on an inner element.
- **`ProductView` builds card lists eagerly.** A helper they call (such as `pictureOf` or `quoteOf`) must be
  declared above `cardView`, or it throws a temporal-dead-zone error at runtime.
- **The `react-hooks/refs` lint rule** rejects a render-time helper function that gets a ref-touching
  callback. Make it a small component instead.
- **Prompt strings:** write them in double quotes or backticks. An apostrophe in a single-quoted string has
  broken the build twice.
- **Commits:** stage and commit by explicit path (`git commit -- <paths>`), never `git add -A`. Other sessions
  may have work in the tree. The repo's pre-commit hook runs `tract check`.
- **Positions live in the file's `layout` block,** one `[x, y]` or `[x, y, you]` line per card; in memory they're
  still `ArchNode.at` (and `pinned`). A card the person dragged is pinned: Tidy and agents leave it. Board writes
  go through ops (`POST /api/products/:product/ops`, `gtm.truth.applyOps`); a batch on an older revision is replayed,
  and only a card that's gone refuses it.
- **The undo history is in Postgres** (`board_history`), not the file. A spec that puts the file back also puts
  the history back (`e2e/history.ts`); look for "settled" with `gtm.truth.history`, not in the file.
- **Calling the API by hand** (curl, a script, a test) needs the launch key: the server writes it into the
  page it serves as `<meta name="tract-key">`; send it as `x-tract-key`, with `content-type:
  application/json` on any body. The browser tests share one through `TRACT_LAUNCH_KEY` (`playwright.config.ts`);
  `tract open` reads that once and drops it from its environment. `pnpm dev` (Vite) copies the key from the
  running server on port 4317 (`TRACT_PORT`).
- **A yes needs `by`.** A new human-only action records where it was said (`gtm.truth.yeses.record`, "app"
  from HTTP, "terminal" from the CLI behind `atKeyboard`). A new writer of approvals or fact locks in the
  file must record them too, or `tract check` will call them forged.
- **Undo is per change.** `truth.undo` takes back one agent change by its inverse and refuses when a later
  change touched the same card; it never cuts later history.
- **Ask first** before renaming or removing anything people or agents depend on: MCP tool names, API fields,
  `.tract` shapes, URLs, env vars (`TRACT_*`).
- **e2e selectors follow accessible names.** If you move a control, keep its `aria-label` or update the
  spec. The current names are:
  - `To look at:` (the look pill; its text is "N waiting · N checks", the first number the Inbox's);
  - `Capabilities` (the four buttons in a card's panel) and `What Tract read from it` (its Live section);
  - `[data-card="w:bet"]` opens the bet's detail (the `The bet` region); board widget ids start with `w:`;
  - `Find` (the ⌘K button; its `combobox`, then an `option` by name runs a command). Replay today is a ⌘K
    command, not a button. There's no GTM menu, Compare or Checkpoints any more (adr 0024);
  - `Layers`;
  - the `Inbox`, `Checks`, `Every write`, `Waiting for an agent` and `Start here` regions; on a phone the
    `Waiting on you` region, whose list is `Waiting on you, most pressing first`; the home's list is
    `Decisions, first things first`;
  - a post's send buttons are `Approve and open X` (then `Yes, approve and open X` when a check needs vouching),
    and the `Did it go out` group with `Yes, it's out`; tests route x.com and bsky.app to an empty page;
  - a new board's first run is the `First post` region (its drafts are `[data-live="first-N"]` rows with It's
    live; `Can this product count` is the check's line, `First visit` the first visit's); the bet waits for
    the first result, then `Write the bet` opens with Use this bet;
  - a run waiting in Activity is the `Run by <agent>` article; its `Review` button opens the `Review the run` dialog,
    whose parts are the `On the board`, `Proposed changes`, `Suggested copy` and `Code changes` regions;
  - decisions in the Inbox are held 6 seconds with Undo in the toast before they're sent: poll the file
    with a longer timeout, or check the toast's words ("Dropped", "Accepted").

- **The app tells the server what the person is looking at** (`web/src/lib/seenview.ts`, `PUT
  /api/products/:product/view`, kept in `board_views`): get_view reads it, and place_cards puts cards there.
  A picture of the view opens the app at `?view=x,y,zoom`, which never posts its own view or tidies the board.
  Pictures land in `~/.local/state/tract/views/` (the newest 20 are kept).

## Where to put new knowledge

- A decision with lasting consequences: a new ADR in `docs/adr/`.
- A rule every agent must follow: one line in `AGENTS.md`.
- Context, a map or a trap: this file.
- A design verdict: `design/verdicts/log.md`.
- What a component is for: `COMPONENTS.md`.
