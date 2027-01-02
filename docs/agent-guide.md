# Agent guide

Context for an agent starting work on Tract with no memory of earlier sessions. The rules are in
[AGENTS.md](../AGENTS.md). This file covers what the rules leave out: what the product is for, where things
live, how to see a change running, and the traps earlier sessions fell into.

## What Tract is, in one minute

- **Go-to-market as code.** Each product's strategy lives in a `.tract` file next to its code: the bet,
  the board of cards, the copy, and facts tied to the code. The person's coding agent reads it through
  `tract mcp`. A commit hook (`tract check`) blocks a commit that makes a fact untrue.
- **The app** (`tract open`) is where the person watches and decides:
  - the main screen: every product, then one whole product (what it’s made of, what’s known about each part, and the coding agents on it);
  - what waits on you: what to decide first, across every product;
  - a flow: what should happen when something happens, drawn and turned on (ADR 0042, [shapes](specs/flows.md));
  - settings: the tools, the day's budget, you and the copy rules.
- **Agents propose; people decide.** No tool lets an agent approve, confirm, commit or send
  ([adr 0001](adr/0001-agents-never-deliver.md)). Anything that leaves the machine waits on the person, in
  the app ("waiting on you").
- **Built for a studio of many products**, one founder ([adr 0015](adr/0015-studio-first.md)). Its own go-to-market is
  in `tract.tract`. Don't edit that file by hand; change it through the tract MCP.

For the longer story read, in order: [intent.md](intent.md) (what Tract is: where a person works out what their product should become, and every agent builds and sells that same product) and
[specs](specs/README.md) (the direction set on 2026-12-28, and [the audit](specs/audit.md) of today against it), [done.md](done.md) (what v1 needs, step by step), [README](../README.md), [architecture.md](architecture.md) (where
it's going), [product-map.md](product-map.md) (the sections and their status), then
[exploration.md](exploration.md) before proposing what Tract should become.

## Map of the code

| Where | What |
|---|---|
| `src/core/` | Pure shared kernel: types, bet math, checks, channels, dates. No Node imports, because the web app imports it too. |
| `src/truth/` | Product Truth: the `.tract` file (`files.ts` is its only reader and writer), claims anchored to code, assets, pages (GTMs). |
| `src/signal/` | Live Signal: readings (numbers from tools), finds, evidence, page snapshots and pictures, connectors. |
| `src/canvas/` | Strategy Canvas: the gate (what waits on you), board changes, agent requests and runs, checks, results by ref. |
| `src/record/`, `src/core/record.ts`, `overhear.ts`, `routes.ts` | What happened: numbers agents looked up (heard by a hook, from past sessions, or piped to `tract record`) beside what changed (git), and what each change did, worked out on read ([adr 0034](adr/0034-what-happened.md)). `tract happened`, `look`, and the home. A new tool to listen to is one reader in `overhear.ts`. |
| `src/shared/` | Store host (PGlite behind one background process), schema migrations, domain events. |
| `src/mcp/` | The `tract mcp` server: the tools agents call. Each sits on one of the four primitives (read, propose, check, ask) in `primitives.ts`, which sets its title prefix and annotations; a new tool must be listed there. A tool's `product` defaults to the repo the agent runs in, and a name works as well as an id. |
| `src/server/http.ts` | The Hono API the app talks to (`/api/...`) and the live event stream. |
| `src/app.ts` | Wires the four contexts together through ports. `createGtm(store)` is the whole backend in one object. |
| `web/src/App.tsx` | Shell and routing: `#/` every product and `#/in/<product>` the whole of one (`web/src/whole/`, [adr 0067](adr/0067-the-whole-product-is-the-main-screen.md)), `?at=business/now` how it makes money, `#/in/<product>[?at=/events/*]` further in, `#/agents` what goes on without the person (`web/src/agents/`), an optional `/s/settings` sheet (`lib/route.ts`, `now/where.ts`). Old `#/p/<product>` links go to the product; links to screens that are gone are sent on by `environment/route.ts`. |
| `src/core/ahead.ts` | The next change a flow's counts ask for, already drawn. Offered by `fixes` in `src/env/growth.ts`, as a `next` move with `data.change`. A new idea goes here, with a count for its reason. |
| `web/src/lab/` | The app: `input/` (the one input), `shell/` (the sidebar, the frame and `⌘K`), `activity/` (what is under way, as the frame and Agents read it), `thing/` (one thing and what is on record), `acts/` (one form for any act). `web/src/now/` keeps only what flows and surfaces still use, and `where.ts`, the addresses. |
| `web/src/environment/` | The one place anything is worked on: panes over any kind, one business or all, linked by what is picked ([spec](specs/operating-environment.md), [adr 0055](adr/0055-an-environment-is-panes.md)). `starts.ts` are the starting environments, `useEnv.ts` what keeps and undoes one, `drawings/` what a pane of something else draws. A sentence is read in `src/core/panesaid.ts`, and one that orders something in `src/core/saidact.ts`. Browser spec: `e2e/environment.spec.ts`. |
| `src/core/offer.ts` | An offer worked out for every record of a kind: who comes out ahead, who can't be told yet, the letter with its blanks filled, and what came back ([adr 0057](adr/0057-an-offer-is-tried-on-everyone.md)). Drawn by `web/src/work/surfaces/Offer.tsx`, set up by an agent as a surface that `shows: "offer"`. Browser spec: `e2e/offer.spec.ts`. |
| `src/core/research.ts`, `terms.ts`, `allocate.ts` | What's been looked into and whether it still holds; what a bet has to show; how an objective's bets share work, money, decisions, people and time ([adr 0058](adr/0058-bets-share-what-runs-out-and-what-is-known.md)). Said and read in `src/env/research.ts` and `src/env/portfolio.ts` |
| `src/core/objectives.ts`, `src/env/objectives.ts`, `bulk.ts`, `carry.ts` | Objectives (measure, day, money, who has it), many at once (`each`, `undo-each`), and approaches combined, reused or saved as plays ([adr 0053](adr/0053-an-approach-has-a-life-and-travels.md), [0054](adr/0054-objectives-and-many-at-once.md)). |
| `web/src/work/`, `src/core/workspace.ts`, `src/env/workspaces.ts`, `workstore.ts` | What the workspace is made of, and how it's changed ([adr 0043](adr/0043-a-workspace-people-and-agents-share.md), [spec](specs/workspace.md)). `node scripts/demo.ts` fills one to look at. |
| `src/env/runs.ts`, `workkind.ts`, `src/core/workask.ts` | Work handed to an agent, what it's told, all it may say (`WORK_SAYS`), and steering it. |
| `src/env/capabilities.ts`, `src/signal/capabilities.ts` | Finding, connecting and using what Tract doesn't have. |
| `src/core/brought.ts`, `src/signal/bring.ts`, `src/env/brought.ts`, `web/src/work/files.ts` | Bringing in a link or a file as rows to work with ([adr 0044](adr/0044-anything-brought-in.md)). A new site to read is a branch in `readLink`; a new file type is a reader in `files.ts`. |
| `src/core/brief.ts` | What every surface comes to in a line, and what may not be hidden ([adr 0045](adr/0045-every-surface-sums-itself-up.md)). A new kind of surface needs a case here. |
| `src/core/whose.ts`, `src/env/whose.ts` | Whose words are whose: one record a person, however they were kept ([adr 0047](adr/0047-one-record-a-person.md)). |
| `src/core/live.ts`, `src/signal/live.ts`, `src/env/live.ts` | Putting a page live after a yes, opening it from outside, looking again ([adr 0046](adr/0046-put-live-and-looked-at.md)). Tests and scripts pass their own `hosting` to `createGtm`: never let one reach a real account. |
| `src/always.ts`, `src/server/launchd.ts` | `tract on` and `tract off`: started by the computer, and again when it stops. `TRACT_LAUNCHCTL=off` writes the file and loads nothing. |
| `src/hosted/`, `src/carry.ts`, `src/env/access.ts` | Cofork online: a sealed process a workspace, the gate, who has access and what they read, everything as one file ([hosted.md](hosted.md), [adr 0048](adr/0048-hosted-and-the-business-stays-theirs.md)). Inside the seal a program is always missing and a private address never answers: read `box.log` beside the workspace when something fails there. |
| `src/env/cards.ts` | What was written on the old board and its notes page, read-only as the `card` kind. |
| `src/env/ideas.ts`, `ideakinds.ts`, `src/core/ideas.ts`, `src/signal/quotes.ts` | Starting from words: goals, ideas and evidence read back from what was said, the sum behind an idea, and checking that a quote is on its page ([adr 0038](adr/0038-ideas-before-code.md)). Set `TRACT_FOLDER` to a throwaway folder in any script that starts a business. |
| `src/core/moves.ts`, `src/env/next.ts`, `src/core/forks.ts`, `src/env/forks.ts`, `forkacts.ts` | What the screen opens on ([one loop](specs/one-loop.md)): kind `next` (the moves worth making, ranked, each with the statements one press says) and kind `forks` (a want and the ways tried for it, with the steps each reached). Worked out on read; never store either. |
| `src/env/recordrules.ts`, `src/env/records.ts`, `standing.ts`, `web/src/environment/records.tsx` | Kinds of record a business was taught to keep: fields, rules, what holds what, and what every thing rests on ([adr 0056](adr/0056-a-business-can-teach-what-it-keeps.md)). Before adding a built-in kind, see whether a pack can say it. A new built-in kind needs a row in `standing.ts`. |
| `src/env/authority.ts`, `src/core/authority.ts` | Standing authority: what may happen without asking, its limits, who's left alone, and a receipt for each action ([adr 0052](adr/0052-standing-authority.md)). |
| `src/env/handover.ts`, `src/core/rounds.ts` | A goal a person hands over once: the one yes, the limits checked on every want that says it's `for` it, what's spent and sold, and a round a day while Tract is open ([adr 0039](adr/0039-a-goal-handed-over.md), [spec](specs/goals.md)). `TRACT_ROUNDS=off` stops rounds: set it in any script that opens Tract with a real agent. |
| `src/core/work.ts`, `src/truth/work.ts`, `src/mcp/work.ts` | How buyers work: a job's steps, what each source said, which version leads, an agent's view of where to enter, and what to ask next ([adr 0031](adr/0031-how-buyers-work.md)). No screen yet; `tract work` prints it. |
| `src/core/becoming.ts`, `src/core/productmethod.ts`, `src/truth/becoming.ts`, `src/mcp/product.ts` | What the product is and could become: the mission and the line every agent starts from, areas now and then, ideas kept and turned down, and which branches are a different version ([adr 0032](adr/0032-what-the-product-becomes.md)). The method agents follow has one copy, `productmethod.ts`. `tract product` prints it. |
| `src/core/lists.ts` | A card's list: the finds pinned to it, its `find` rule, and the job that has Claude fill it (`startListSchedule` in `src/canvas/schedule.ts`) ([adr 0020](adr/0020-the-board-is-the-workflow.md)). |
| `src/core/found.ts`, `src/truth/found.ts`, `src/env/found.ts`, `web/src/found/` | What's on this computer that could be a business ([adr 0062](adr/0062-open-knowing-what-theyve-built.md)). `truth/found.ts` is the only place that says which files are opened, and it never opens a secret or a chat. What a file is taken to mean goes in `core/found.ts`, as a pattern with at least five ways of writing it in `tests/found.test.ts`. `TRACT_HOME` says whose folders (`off` for nobody's, as in the tests); `node scripts/demo.ts --new` is somebody's first time with made-up projects. Never put a real project's name in a test, a shot or a commit. |
| `src/core/operating.ts`, `view.ts`, `src/env/business.ts`, `web/src/business/` | The business as it works, and the canvas that shows it ([adr 0060](adr/0060-the-business-is-a-model-and-the-canvas-is-a-view.md), [0061](adr/0061-one-model-of-a-business.md)). It's the only model of a business there is: the steps with numbers (`path.ts`), what's known about a part (`known.ts`) and every business together (`lineup.ts`, `src/env/across.ts`) come from it. A new part, tie or sum goes in the model first and knows nothing of where it's drawn. A new way of asking goes in `readAsk` or `readTweak`, and where its parts stand in `places.ts`; `tests/operating.test.ts` holds five ways of saying each, and that nothing covers anything else. |
| `src/core/brands.ts`, `web/src/logos/`, `scripts/logos.ts` | Which outside tool an address, a name or a sentence means, and its logo ([adr 0063](adr/0063-a-tool-is-shown-by-its-own-logo.md)). To add one: a line in `brands.ts` (`word: true` if it's an everyday word), where its logo is in `scripts/logos.ts`, then `node scripts/logos.ts`. Look at it at 14px before keeping it. Never fetch a logo while the app runs. |
| `src/core/productparts.ts`, `nextroutes.ts`, `codelinks.ts`, `codefile.ts`, `services.ts`, `placing.ts`, `src/truth/productmap.ts` | The parts of a Next.js product read from its code, and which part a change is on. `openProduct(folder(dir))` reads it, `changed(paths)` reads again only what changed, `place(map, touched)` names a part or says it isn't sure, with what may feel it kept apart. Nothing uses it yet: on real merged changes it named the right part about three times in four, under the bar of 85% set for it, so never show its answer as a fact. Its weights (`placingweights.ts`) were learned from changes labelled by reading what their authors wrote; refit them on new ones, never by hand to fix a case. |
| `src/core/picture.ts`, `aisteps.ts`, `shape.ts`, `picturefacts.ts`, `touches.ts`, `src/truth/picture.ts`, `shipping.ts`, `src/signal/sessions.ts`, `src/env/picture.ts`, `web/src/whole/` | The whole product ([adr 0067](adr/0067-the-whole-product-is-the-main-screen.md)): its parts from the code, what a source says of each, and the Claude Code and T3 Code sessions on it, as kinds `picture` and `coder`. A part has a sort (`SORTS`); a page is one of them, so never write code that needs one. What stands in front is picked from what the product is ([adr 0068](adr/0068-the-picture-takes-the-shape-of-the-product.md)). Where parts are drawn is `web/src/whole/layout/` and nowhere else. `node scripts/demo-whole.ts` shows it full, on made-up products. |
| `src/core/reading.ts`, `captain.ts`, `captainview.ts`, `src/env/whole.ts`, `captain.ts`, `captainread.ts`, `captainacts.ts`, `web/src/whole/{Brought,CaptainSwitch}.tsx`, `captain.ts` | The whole product in one read for agents (kind `whole`), and its captain (kind `captain`): [adr 0069](adr/0069-one-understanding-and-a-captain.md). Its limits are in code, and every one has a test in `tests/captain.test.ts`. `e2e/captain.spec.ts` runs the loop on a stand-in for Claude Code (`scripts/democaptain.ts`), which costs nothing. |
| `src/env/onpart.ts`, `src/core/partlist.ts` | An agent saying which part of the product it's on: kind `product-part` lists them, want `on-part` says one ([adr 0066](adr/0066-an-agent-says-which-part-its-on.md)). It's that agent's word and is shown as that. Agents aren't told to say it yet: it missed the bar set for it. Each connection is its own session (`src/mcp/two.ts`), so two Claude Codes stay apart. |
| `src/env/signals.ts`, `flows.ts`, `engine.ts`, `wakes.ts`, `flowstore.ts`, `morning.ts`, `src/core/flow.ts`, `wakes.ts`, `signals.ts` | Signals, flows and wakes: what happened, what should follow and whose turn it is ([adr 0042](adr/0042-signals-flows-and-wakes.md)). The canvas is `web/src/flow/`. |
| `web/src/components/ui/` | Primitives on Base UI (button, menu, sheet, tooltip...). `patterns/` holds shared patterns. |
| `COMPONENTS.md`, `DESIGN.md` | What each component is for, and the repo's design rules. Update them when you change a surface. |
| `GLOSSARY-MAP.md` + `src/*/GLOSSARY.md` | Words in code, and the plain words the UI uses instead (a claim is a "fact", an asset is "copy"). |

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
open http://127.0.0.1:4791/#/in/strelva     # or drive it with Playwright and screenshot
```

- **The API wants a launch key** (`src/server/guard.ts`). The server makes one each time it starts and
  writes it into the page as `<meta name="tract-key">`; the app sends it as `x-tract-key`. A call without
  it, from another Host or Origin, or with a body that isn't JSON, is refused. Tests pass it with
  `TRACT_LAUNCH_KEY` (the e2e config's `KEY`, `E2E_LAUNCH_KEY` to set it); `createApp(gtm)` with no
  `door` leaves it open for unit tests. The CLI and `tract mcp` don't use the API: they reach the store
  through the store host.

- **Seeding numbers or an agent's run:** call the backend directly, as `e2e/product.spec.ts` does. Connect
  to `e2e/.run/tract.pg` with `connectStore`, build it with `createGtm`, then call
  `gtm.readings.record({...})`. For MCP tools, call `buildServer(gtm)._registeredTools[name].handler(args)`:
  for example `begin_run` and then `propose_architecture` with `agent: "Codex"`.
  The phone layout is any viewport under 1024px.
- **`pnpm e2e` runs the spec files side by side** (`scripts/e2e.ts`), each with its own server, store and
  repo copy in `e2e/.run/<spec>/`, so a spec can't lean on what another left behind. With arguments
  (`pnpm e2e e2e/shell.spec.ts`, `-g`, `--update-snapshots`) it is plain `playwright test`: one server in `e2e/.run/`.
- **Stop your preview server before running the browser tests.** They clear `e2e/.run/`, which it uses.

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
- **Version skew**: nothing in the app says when two processes run different code (adr 0064 took the warning
  out). A store host on older code than a client's is asked to hand over, so a new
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
   - the look is Linear: a quiet gray frame, one near-white panel, hairlines, tight rows, small type, a key for
     everything, and the picture of the business as the main view with the only real colour;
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
- **"Today" is the local day** (`localDay` in `src/core/dates.ts`), never the UTC one. A test that needs
  today's date uses `localDay()` too; `new Date().toISOString().slice(0, 10)` is tomorrow in the evening
  west of Greenwich, and the test fails only then.
- **Tests wait on conditions, not on the clock.** Many start a PGlite store or run git, so the per-test
  limit is 30s (`vitest.config.ts`). Wait for what you expect to see (`until` in `live.test.ts`), never a
  fixed sleep that guesses how long a busy machine takes.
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
- **e2e selectors follow accessible names.** If you move a control, keep its `aria-label` or update the spec.
- **The Mac app is the same page under a window with no title bar** (`app/Tract.swift`, adr 0065). Anything new at the
  top left of the frame needs `data-bar="lights"` (or `"sheet"`), or the window's buttons cover it. `e2e/macapp.spec.ts`
  checks it. Never test on port 4317 or against the installed app.

## Where to put new knowledge

- A decision with lasting consequences: a new ADR in `docs/adr/`.
- A rule every agent must follow: one line in `AGENTS.md`.
- Context, a map or a trap: this file.
- A design verdict: `design/verdicts/log.md`.
- What a component is for: `COMPONENTS.md`.
