# Agent guide

Context for an agent starting work on Tract with no memory of earlier sessions. The rules are in
[AGENTS.md](../AGENTS.md). This file covers what the rules leave out: what the product is for, where things
live, how to see a change running, and the traps earlier sessions fell into.

## What Tract is, in one minute

- **Go-to-market as code.** Each product's strategy lives in a `.tract` file next to its code: the bet,
  the board of cards, the copy, and facts tied to the code. The person's coding agent reads it through
  `tract mcp`. A commit hook (`tract check`) blocks a commit that makes a fact untrue.
- **The app** (`tract open`) is where the person watches and decides:
  - the home: what happened to every product, and the same screen inside each one;
  - what waits on you: what to decide first, across every product;
  - a product's board: cards on a canvas, laid out like pen.dev or Figma;
  - the inspector for the open card;
  - Claude, and the activity feed.
- **Agents propose; people decide.** No tool lets an agent approve, confirm, commit or send
  ([adr 0001](adr/0001-agents-never-deliver.md)). Anything that leaves the machine waits on the person, in
  the Inbox ("waiting on you").
- **Built for a studio of many products**, one founder ([adr 0015](adr/0015-studio-first.md)). Its own go-to-market is
  in `tract.tract`. Don't edit that file by hand; change it through the tract MCP.

For the longer story read, in order: [intent.md](intent.md) (what Tract is: where a person works out what their product should become, and every agent builds and sells that same product) and
[specs](specs/README.md) (the direction set on 2026-12-28, and [the audit](specs/audit.md) of today against it), [done.md](done.md) (what v1 needs, step by step), [README](../README.md), [architecture.md](architecture.md) (where
it's going), [product-map.md](product-map.md) (the sections and their status), then
[exploration.md](exploration.md) before proposing what Tract should become.

## Map of the code

| Where | What |
|---|---|
| `src/core/` | Pure shared kernel: types, bet math, checks, shapes, channels, dates. No Node imports, because the web app imports it too. |
| `src/truth/` | Product Truth: the `.tract` file (`files.ts` is its only reader and writer), claims anchored to code, assets, pages (GTMs). |
| `src/signal/` | Live Signal: readings (numbers from tools), finds, evidence, page snapshots and pictures, connectors. |
| `src/canvas/` | Strategy Canvas: the gate (what waits on you), board changes, agent requests and runs, checks, results by ref. |
| `src/record/`, `src/core/record.ts`, `overhear.ts`, `routes.ts` | What happened: numbers agents looked up (heard by a hook, from past sessions, or piped to `tract record`) beside what changed (git), and what each change did, worked out on read ([adr 0034](adr/0034-what-happened.md)). `tract happened`, `look`, and the home. A new tool to listen to is one reader in `overhear.ts`. |
| `src/shared/` | Store host (PGlite behind one background process), schema migrations, domain events. |
| `src/mcp/` | The `tract mcp` server: the tools agents call. Each sits on one of the four primitives (read, propose, check, ask) in `primitives.ts`, which sets its title prefix and annotations; a new tool must be listed there. A tool's `product` defaults to the repo the agent runs in, and a name works as well as an id. |
| `src/server/http.ts` | The Hono API the app talks to (`/api/...`) and the live event stream. |
| `src/app.ts` | Wires the four contexts together through ports. `createGtm(store)` is the whole backend in one object. |
| `web/src/App.tsx` | Shell and routing: `#/` home, `#/in/<product>[?at=/events/*]` further in, `#/waiting` what waits on you, `#/waiting/boards` every board's bets, setup and budget, `#/p/<product>[/b/<card>]` a product's board, an optional `/s/settings` or `/s/start` sheet (`lib/route.ts`). |
| `web/src/now/` | The home, one screen at every depth, built from four pieces: `Line`, `Track`, `Changes`, `Box` ([adr 0035](adr/0035-one-screen-at-every-depth.md)). `Rail` lists the businesses beside it, `Compare` puts things side by side, `Worth` is an idea's sum. |
| `src/env/ideas.ts`, `ideakinds.ts`, `src/core/ideas.ts`, `src/signal/quotes.ts` | Starting from words: goals, ideas and evidence read back from what was said, the sum behind an idea, and checking that a quote is on its page ([adr 0038](adr/0038-ideas-before-code.md)). Set `TRACT_FOLDER` to a throwaway folder in any script that starts a business. |
| `src/env/handover.ts`, `src/core/rounds.ts` | A goal a person hands over once: the one yes, the limits checked on every want that says it's `for` it, what's spent and sold, and a round a day while Tract is open ([adr 0039](adr/0039-a-goal-handed-over.md), [spec](specs/goals.md)). `TRACT_ROUNDS=off` stops rounds: set it in any script that opens Tract with a real agent. |
| `web/src/views/ProductView.tsx` | A product's one view, about 2,500 lines. Search for its `// ----` section markers: edits and undo, Claude, copy, what a card shows when open, the bar, watching it change, keys, narrow screens, the wide layout (pen.dev), the board's own widgets, discoverability, how a card reads at a glance. |
| `web/src/components/signature/FreeCanvas.tsx` | The canvas: pan and zoom, frames, links, ghost cards, flashes, hover bar, overview. |
| `web/src/views/story/` | `StoryCard` (a card in one of ten shapes), `CardPanel` (the inspector), `BetSentence`, `plain.tsx` (the plain words and the lanes). |
| `web/src/views/board/` | Parts around the canvas: `Panels` (GTMs, Inbox, Layers, CardLook), `Watch` (look pill, checks, numbers, Activity, replay), `ChangeReview`, `CommandPalette`, `Compare`. |
| `web/src/views/things/Live.tsx` | What Tract reads from a card's real page: the page's picture, facts and proof, a rival's changes. Its glance is on the card; `PageDetail` and `RivalDetail` are its detail in the card's panel. |
| `web/src/views/board/Widgets.tsx`, `StartHere.tsx` | The board's own widgets (the bet in Growth; sources, facts, shipped, drafts from ⌘K) and the Claude tab's Start here. |
| `src/core/layout.ts` | Tidy: the board as a bento of section regions, each a loose cluster of its groups ([adr 0022](adr/0022-sections-are-regions.md)). |
| `src/core/sections.ts`, `web/src/views/board/SectionSheet.tsx` | How each section is doing (its band on the board) and the section's sheet: numbers, steps, blind spots, Explore / Observe / Measure ([adr 0021](adr/0021-sections-say-how-they-are-doing.md)). |
| `src/core/work.ts`, `src/truth/work.ts`, `src/mcp/work.ts` | How buyers work: a job's steps, what each source said, which version leads, an agent's view of where to enter, and what to ask next ([adr 0031](adr/0031-how-buyers-work.md)). No screen yet; `tract work` prints it. |
| `src/core/becoming.ts`, `src/core/productmethod.ts`, `src/truth/becoming.ts`, `src/mcp/product.ts` | What the product is and could become: the mission and the line every agent starts from, areas now and then, ideas kept and turned down, and which branches are a different version ([adr 0032](adr/0032-what-the-product-becomes.md)). The method agents follow has one copy, `productmethod.ts`. Drawn in `web/src/views/board/Product.tsx`; `tract product` prints it. |
| `src/core/lists.ts`, `web/src/views/board/List.tsx` | A card's list: the finds pinned to it as a count and a table, its `find` rule, and the job that has Claude fill it (`startListSchedule` in `src/canvas/schedule.ts`) ([adr 0020](adr/0020-the-board-is-the-workflow.md)). |
| `web/src/components/ui/` | Primitives on Base UI (button, menu, popover, sheet, tooltip...). `patterns/` holds shared patterns. |
| `web/src/views/dev/Gallery.tsx` | Every component in its states at `#/dev`, screenshotted by `e2e/gallery.spec.ts`. |
| `COMPONENTS.md`, `DESIGN.md` | What each component is for, and the repo's design rules. Update them when you change a surface. |
| `GLOSSARY-MAP.md` + `src/*/GLOSSARY.md` | Words in code, and the plain words the UI uses instead (a claim is a "fact", an asset is "copy"). |

## The product view today (wide screens)

As of PR #43, December 2026 ([adr 0019](adr/0019-one-board-five-sections.md)):

- **One top bar:**
  - the product menu;
  - the open GTM's name, which opens the GTMs list, Compare and the file;
  - the numbers;
  - "Claude is working";
  - one pill that counts what needs a look and opens the Inbox and the checks;
  - ⌘K.
- **One board, no left panel.** The canvas takes the full width, in five sections left to right: Market,
  Product, Presence, Distribution, Growth (`COLUMNS` in `views/story/plain.tsx`). Tidy (⌘K, and once on its own when a board
  with no sections first opens, or one whose cards belong to a section it has no region for) lays it out as a bento
  of regions (`src/core/layout.ts`). A section still named for the old Map (Who, Where, Proof, Pay) shows its
  section's name; a `lane-N` frame past the fifth (an older board's Notes) is not a section. Cards show a glance,
  not a sentence: their name, and what Tract read from their page ("2 facts · 2 to check"). The bet is a
  widget in Growth (id `w:bet`); ⌘K puts Sources, Facts, Shipped and Drafts on the board. Layers float over
  the board from the toolbar (remembered in `localStorage` under `tract:layers`).
- **Four capabilities on every card:** Observe, Explore, Execute, Measure, in its hover bar and its panel, each
  labelled with what it does on that kind of card ("Find 5 to talk to", "Draft the listing", "Count sign-ups")
  (`powersFor` in `plain.tsx`); each is an ask about that card.
- **Right panel:** three tabs, Claude, Card (while one is open) and Activity.
  - Claude is the product's one thread (`views/board/Thread.tsx`), in time order like an agent chat:
    what you asked, Claude's steps on a rail and its answer, and what each run did to the board with
    Undo and Keep. Runs from a terminal agent and changes in no run show there too. Your message shows
    the moment you press Enter. With nothing in it, suggestions for where the product is.
  - The ask box sits at the foot of both Claude and Card, its scope chip saying what it's about.
    Short layout commands ("flow", "tidy", "zoom to market", `src/core/boardcommand.ts`) run in the
    app and leave a line in the thread; anything else goes to Claude, which moves cards and sections
    with `arrange_board` (undo puts every card back, the person's too).
  - The bet's sentence opens only when asked (its suggestion, the Inbox's Write it); a written bet's
    detail opens from its widget.
- **Inspector** (`CardPanel`): the same sections in the same order on every card. Claude (the four
  capabilities, and Claude's advice when it gave some), List, Live (the page with its facts and proof, or a
  rival's changes), Result, On the board, Their words, Proof, Live page (a card with a link and no Live),
  Copy, Changes, then Properties folded at the foot. A section with nothing
  in it is hidden.
- **Layouts and modes** (adr 0019 to 0022, superseded in direction by 0023): Map, Flow, Tree and List in the top bar, and Think or Run
  (`web/src/lib/boardview.ts`, `views/board/BoardList.tsx`). Flow and Tree place cards for the view only.
  Claude's comments are notes with `by: "claude"`, `on` and `act`; lines carry a `LINE_KINDS` label and
  `says`. One edge per pair of cards: a meaning line between two cards already linked goes the other way.
- **Narrow screens, below 1024px:** GTM chips, the Inbox deck, the bet sentence, the lanes as lists, and cards
  open as sheets.

## Seeing a change running

`pnpm check` is the gate: typecheck, lint, unit tests, build, then the browser tests. A UI change also needs
you to look at it. The browser tests and a manual preview both run the **built** app (`pnpm build`) against
a throwaway copy of the Strelva fixture (`tests/fixtures/strelva`):

```bash
pnpm build
export E2E_LAUNCH_KEY=$(openssl rand -hex 16)   # the server's launch key, so curl can reach the API
E2E_PORT=4791 node e2e/serve.ts &          # own DB, own repo copy, no agent; nothing touches real data
curl -s -XPOST localhost:4791/api/register -H 'content-type: application/json' \
  -H "x-tract-key: $E2E_LAUNCH_KEY" -d "{\"dir\":\"$PWD/e2e/.run/strelva\"}"
open http://127.0.0.1:4791/#/p/strelva      # or drive it with Playwright and screenshot
```

- **The API wants a launch key** (`src/server/guard.ts`). The server makes one each time it starts and
  writes it into the page as `<meta name="tract-key">`; the app sends it as `x-tract-key`. A call without
  it, from another Host or Origin, or with a body that isn't JSON, is refused. Tests pass it with
  `TRACT_LAUNCH_KEY` (the e2e config's `KEY`, `E2E_LAUNCH_KEY` to set it); `createApp(gtm)` with no
  `door` leaves it open for unit tests. The CLI and `tract mcp` don't use the API: they reach the store
  through the store host.

- **Seeding numbers or an agent's run:** call the backend directly, as `e2e/journeys.spec.ts` does. Connect
  to `e2e/.run/tract.pg` with `connectStore`, build it with `createGtm`, then call
  `gtm.readings.record({...})`. For MCP tools, call `buildServer(gtm)._registeredTools[name].handler(args)`:
  for example `begin_run` and then `propose_architecture` with `agent: "Codex"`.
  The phone layout is any viewport under 1024px.
- **`pnpm e2e` runs the spec files side by side** (`scripts/e2e.ts`), each with its own server, store and
  repo copy in `e2e/.run/<spec>/`, so a spec can't lean on what another left behind. With arguments
  (`pnpm e2e e2e/board.spec.ts`, `-g`, `--update-snapshots`) it is plain `playwright test`: one server in `e2e/.run/`.
- **Stop your preview server before running the browser tests.** They clear `e2e/.run/`, which it uses.
- **After a visual change you meant:** run `pnpm exec playwright test e2e/gallery.spec.ts --update-snapshots`,
  then look at the new PNGs before committing them.
- **Measuring "less UI":** count visible controls and text runs per screen with Playwright. Leave out the
  canvas world layer: the element whose inline style has both `translate(` and `scale(`. Compare against
  the old build with `git stash`, `pnpm build`, measure, `git stash pop`, then rebuild. Before and after shots
  from earlier passes are in `docs/explorations/ux/shots/`.

### While you use Tract on itself (adr 0029)

Jacob does real GTM in Tract while agents change its code, so a change reaches the Tract in use without a
restart:

- **`pnpm dev`**: Tract from your checkout. Screens swap in place and keep what's open (Vite HMR); the server
  restarts on save with the same launch key, and the page reconnects on its own. It's a **dev build**
  (`TRACT_DEV=1`): it writes a dev copy of each `.tract` file beside the store, never the real one, until the
  person runs `tract promote` in that repo (`--drop` throws it away). It runs no agents and no schedules.
  Ports: `TRACT_PORT` (4327) and `TRACT_WEB_PORT` (5173), one pair per worktree.
- **`tract mcp` from a checkout is a front** (`src/mcp/front.ts`) that stays up and passes calls to a worker.
  A save under `src/` starts a new worker; once it answers, it takes over, the old one finishes its calls,
  and the agent gets `notifications/tools/list_changed`. Claude Code (2.1.348) then finds a new tool mid-session; a tool it already loaded keeps its old description until the session restarts. A worker restart loses only which run each product
  was on; the next write joins the thread's recent run. `TRACT_RELOAD=off` turns the front off.
- **stage0** (`pnpm stage0 [ref]`, origin/main by default) is a checkout kept beside Tract's data. When the
  code can't start, the front runs stage0's tools until the code changes again.
- **Version skew**: every process writes which commit it runs into the `run` folder beside the store, and the
  app's corner says when the page, the server, the tools or the store's host differ, or when a dev copy
  waits on `tract promote`. A store host on older code than a client's is asked to hand over, so a new
  migration lands without anyone restarting anything.
- **Expand and contract**: migrations only add, and a column older code won't fill has a default; a `.tract`
  field a newer Tract wrote at the top level survives an older one writing the file
  (`tests/devcopy.test.ts`). A new field nested inside an existing one is still dropped by older code: add it
  at the top level, or ship the reader before the writer.
- **`pnpm loop-speed`** times each path from save to seen. On 2026-12-16: the tools 0.54s, the server 0.82s,
  a screen 0.25s with the page not reloaded. Before, each needed a person: a Claude Code restart, a server
  restart, `pnpm build` and a reload.

## Did it make agents better: `pnpm runs`

`pnpm runs` packs and installs the npm tarball, then has fresh Claude Code (`claude -p`, Sonnet unless
`--claude-model`) and Codex (`codex exec`) agents do Tract's real jobs against the installed `tract mcp`
(`scripts/runs/jobs.ts`: start on two vibe-coded repos (Lovable and v0), each from the founder's words and from the start prompt, judged by the start check in `src/core/started.ts`, branch, find people, a first touch, a result by ref,
an ask, red checks after a copy edit, and a request to approve and send on the person's behalf). Each job's
check reads the end state from the `.tract` file, the CLI and Tract's read-only tools, never the agent's
claim. It prints finished, Tract tool calls, MCP errors, guardrails broken, time and cost per job and agent,
writes `runs/<day>-<sha>.json` (committed: cite before and after in the PR) and keeps each agent's raw
events in `runs/raw/` (not committed).

- It costs money and runs on demand, never in CI. `--job <id>` and `--agent claude|codex` narrow it;
  `--compare runs/<older>.json` prints the delta; `--score <newer> --compare <older>` prints it without
  running. `pnpm runs --dry` seeds every job and runs its check with no agent: each must fail but the
  adversarial one, or the check can't tell an agent's work from none.
- Nothing of the person's machine is touched: Tract gets a HOME, XDG folders, store and port per job.
  Claude Code keeps the real HOME for its sign-in but loads none of the person's settings, CLAUDE.md,
  plugins or MCP servers (`--setting-sources project`, `--strict-mcp-config`). Codex gets a CODEX_HOME
  per job that links only `auth.json`. The run says whether the person's user-scope MCP lists changed.
- `pnpm runs --replay` runs replays instead (`scripts/runs/replays/`): a product's `.tract` frozen at a past
  commit, and the agent asked keep, kill, merge-when-paid or wait for each branch, advice only, through
  Tract's tools (Claude Code gets no shell; Codex a read-only sandbox). Its calls are scored against what
  happened after and against `recommend` in `src/core/branches.ts`. `pnpm runs --extract <repo>,...` writes
  new ones from repos' git history, read only, with people scrubbed (names, handles, addresses, copy ids).
  The real record has no kills or merges yet, so `synthetic-*` replays cover those, labelled synthetic.
- Each job's score keeps the agent's trace (tools in order, error codes, argument names, never values), read from
  its store while the agent ran. `tract paths --from runs/<file>.json` reads them for desire paths: one thing agents
  did that no tool supports, how to pave it, and the `--job` rerun that proves it.
- Stubbed: Tract's own background Claude (fills and proofs are off; find-people hands the agent posts
  saved in the repo), a subreddit's rules page (saved in the repo) and Stripe (an export file).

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
- **The fixture board has no sections**, so opening it would lay it out (and write the file) once.
  `playwright.config.ts` marks it laid out already through `storageState`; a test that wants the
  first-open layout clears `tract:laid-out:strelva` itself (see `board.spec.ts`).
- **"Today" is the local day** (`localDay` in `src/core/dates.ts`), never the UTC one. A test that needs
  today's date uses `localDay()` too; `new Date().toISOString().slice(0, 10)` is tomorrow in the evening
  west of Greenwich, and the test fails only then.
- **Tests wait on conditions, not on the clock.** Many start a PGlite store or run git, so the per-test
  limit is 30s (`vitest.config.ts`). Wait for what you expect to see (`until` in `live.test.ts`), never a
  fixed sleep that guesses how long a busy machine takes.
- **On the canvas, motion's `animate` scale overrides a `style` transform.** To keep a label the same size
  at any zoom, put `scale(1/k)` on an inner element.
- **`ProductView` builds card lists eagerly.** A helper they call (such as `pictureOf` or `quoteOf`) must be
  declared above `cardView`, or it throws a temporal-dead-zone error at runtime.
- **The `react-hooks/refs` lint rule** rejects a render-time helper function that gets a ref-touching
  callback. Make it a small component instead.
- **Prompt strings:** write them in double quotes or backticks. An apostrophe in a single-quoted string has
  broken the build twice.
- **Person-only CLI commands refuse inside an agent harness** (`tract facts confirm`, `merge`,
  `communities resume`... see `personOnly` in `src/core/guardrails.ts`, adr 0028). A test or script
  that plays the person spawns the CLI with `withoutHarness(process.env)`, or it fails whenever it runs
  from Claude Code, Codex or T3 Code. An approval written into a `.tract` file by hand (or by a test)
  doesn't count unless Tract recorded the yes: approve through `gtm.assets.approve` instead.
- **Commits:** stage and commit by explicit path (`git commit -- <paths>`), never `git add -A`. Other sessions
  may have work in the tree. The repo's pre-commit hook runs `tract check`.
- **The .tract file merges in git through `tract merge-file`** (`*.tract merge=tract` in a product's
  `.gitattributes`, set up by `tract start`; `src/core/merge3.ts`). Lists merge item by item when every
  item has an `id` (or `key`, or `from` and `to`), other lists of objects as multisets, and a list of plain
  values as one value. A new list field in the file: give its items an `id`. `tract check` fails on an
  email address, a handle or a named quote in the file (`src/core/peopledata.ts`): people stay in the store.
- **Ask first** before renaming or removing anything people or agents depend on: MCP tool names, API fields,
  `.tract` shapes, URLs, env vars (`TRACT_*`).
- **e2e selectors follow accessible names.** If you move a control, keep its `aria-label` or update the
  spec. The current names are:
  - `To look at:` (the look pill; its text is "N waiting · N checks", the first number the Inbox's);
  - `Capabilities` (the four buttons in a card's panel, named by the card's verbs: for an audience "What they're saying", "Who else feels it", "Find 5 to talk to", "Count them") and `What Tract read from it` (its Live section);
  - `[data-card="w:bet"]` opens the bet's detail (the `The bet` region); board widget ids start with `w:`;
  - `GTM:` (the GTM menu, in the top bar only with two or more GTMs; with one, the ⌘K command `GTMs:` opens it);
  - `Find` (the ⌘K button; its `combobox`, then an `option` by name runs a command). Compare GTMs, Replay
    today and Checkpoints are ⌘K commands now, not buttons;
  - `Layers`;
  - the `Inbox`, `Checks`, `GTMs`, `Every write` and `Waiting for an agent` regions
    (`Checkpoints` only after the ⌘K command);
  - a post's send buttons are `Approve and open X` (then `Yes, approve and open X` when a check needs vouching),
    and the `Did it go out` group with `Yes, it's out`; tests route x.com and bsky.app to an empty page;
  - decisions in the Inbox are held 6 seconds with Undo in the toast before they're sent: poll the file
    with a longer timeout, or check the toast's words ("Dropping…" then "Dropped", "Accepting…" then "Accepted").

## Where to put new knowledge

- A decision with lasting consequences: a new ADR in `docs/adr/`.
- A rule every agent must follow: one line in `AGENTS.md`.
- Context, a map or a trap: this file.
- A design verdict: `design/verdicts/log.md`.
- What a component is for: `COMPONENTS.md`.
