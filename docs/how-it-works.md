# How Tract works

The parts under the hood: the three contexts, what the system enforces, where things are stored, every
command and agent tool, and how the app behaves. For the short version, see the [README](../README.md).

Each product's strategy lives in a `.tract` file next to its code: the promise, the facts it may say (each tied to the
code that proves it), the bet it's making and the test that decides it, and the board. Your coding agent reads it
through MCP, `tract check` keeps the facts true on every commit, and once a week it tells you which products to keep,
kill or scale. Nothing reaches a buyer without a person's yes.

## Three contexts

| Context | Owns |
|---|---|
| **Product Truth** | The Offer (one primary promise, audiences, pricing), claims anchored to code, strategy rules, proposals |
| **Live Signal** | Signals (what people said and did), the people and companies behind them |
| **Strategy Canvas** | Coherence alerts, and the gate: what waits on a person |

They change each other only through domain events (`CodeClaimChanged`, `SignalsDismissed`, …). See [GLOSSARY-MAP.md](../GLOSSARY-MAP.md) and [docs/adr](adr).

## Invariants the system enforces

- Each GTM has exactly one promise: the product's, unless the GTM sets its own (docs/adr/0013).
- A fact proven by code is checked the first time Tract sees it, and stays confirmed only while that proof matches. When code changes it, the fact goes stale, copy using it can't be approved, and an alert appears. A fact only docs back waits for a person.
- Copy can't be approved on an unverified fact (never overridable) or past a word or length limit (unless a person gives a reason). Any edit, or a new recipient, takes the approval back.
- Tract never sends. An approved email goes into your Gmail drafts (through Claude's Gmail connector, allowed only to create that one draft); anything else you copy and post yourself.
- Claude edits the board directly; every change it makes can be undone, and it never changes a card a person wrote. Claude only suggests copy, rules and offer changes; a person approves them. Only a person sets a product's bet.

## Files

```
your-repo/
  strelva.tract    the product's whole go-to-market (see docs/adr/0007): promise, buyer, offer, bet,
                   facts with proof and confirmations, rules, the board and Claude's last changes, briefs,
                   and the public copy (hero, pricing, pages, posts, emails, changelog)
  .ignore          *.tract, so coding agents' searches skip it
~/.tract/you.tract the buyer every product shares, where you post, your voice
```

People data (finds, drafts, readings, results, tool permissions) lives in Postgres, embedded on your
machine through PGlite, in `~/.local/share/tract/tract.pg`, never in git. A small background process
keeps it open while Tract, the CLI or an agent uses it, and stops on its own after. The first start
moves everything from the old `tract.db` into it and leaves that file untouched as a backup; `tract store`
says where things are, and `tract store export <file.db>` writes every row back into a SQLite file.

## Use

Once per computer, from npm (Node 24.15 or newer):

```bash
npm install -g tract-gtm                   # the `tract` command
claude mcp add --scope user tract -- tract mcp   # or install the Claude Code plugin: /plugin marketplace add rhinehart514/tract
```

Or from a clone of this repo, which runs the TypeScript sources directly:

```bash
pnpm install && node bin/tract.mjs setup   # tract on your PATH, the app built, Tract in ~/Applications, the MCP in Claude Code and Codex
```

Then run `tract start` in a product's repo. The app's server logs to `~/.local/state/tract/server.log`.

The npm package ships compiled JavaScript (`pnpm build:node`, from `scripts/build-node.ts`, into `dist/`) and the
built app (`dist/web`), because Node won't run TypeScript from inside `node_modules`. `bin/tract.mjs` runs the
sources when they're there and the compiled files otherwise.

Open **Tract** from Applications (or Spotlight). It opens on what happened to every product: each one's
numbers as a line, what was done, and what came of it. Click a name to go in, Esc to come out. What waits on
you is one click away, at the top right. The product menu at the top left switches products, starts another one and opens Settings.

In Claude Code, inside any product repo:

- `/mcp__tract__start` reads the code, writes the `.tract` file (one promise, who it's for, facts tied to the code, all
  unconfirmed), proposes the first board and hands you its link.
- `/mcp__tract__ship` after a change: a changelog entry, posts for your channel and community checked against the
  facts and waiting for your yes, and any fact the change affects.
- `/mcp__tract__status` once a week: keep, kill or scale for each product, and the one next move.

From the terminal:

```bash
tract start           # Claude reads the code and drafts the .tract file (name, promise, who it's for, facts tied to code)
                      # and the first board, proves the facts, starts the board and opens it (--no-open: start it,
                      # print the link, open no window), and turns on the morning digest; without Claude
                      # Code it writes the file from the README and package.json and says how to get Claude's draft
tract init            # a .tract file from what the repo says (README title, description), no agent
tract status          # every product: bet, test, number, and what waits on you first (as the app lists it)
tract check           # fails when a fact's proof changed or is gone; --strict also fails on warnings; --web also reads pages facts rest on
tract hooks           # before every commit, check the facts against what's being committed
tract facts           # each fact: proven by code, you said it's true, waiting on you, proof gone, changed since you checked
tract facts confirm --all   # shows each fact beside its proof's line (was / now), then asks y/N; --yes skips the question
tract facts --history <id>   # every version a fact (or belief, number, decision) has had, and who made each
tract facts prove     # look in the code for proof of facts only your docs back (Haiku, $0.10 cap)
tract proof           # write PROOF.md and tract-proof.svg: each fact beside its proof, and the bet's number
tract change "<what>" # Claude prepares a pull request that changes the product ($2 cap); tract changes lists them
tract context         # a short brief for a coding session (the plugin's SessionStart hook)
tract                 # the board at http://127.0.0.1:4317 (--no-open: don't open a window)
tract register [dir]  # add a repo with a .tract file to Tract (~/ works, here and in the app)
tract mcp             # the agent interface over stdio
tract connect         # what to paste to add the MCP to Codex, T3 Code, Cursor, Windsurf, Zed or anything else
tract watch           # every write to this product as it lands, in plain words, with the run it belongs to
tract ci              # the GTM's checks (bet, copy, facts, links, numbers, frames); exits 1 on a red, GitHub annotations in Actions
tract channels [id]   # how each channel works today: limits, rules, APIs, each with its source
tract outcomes        # what came back by ref: totals per piece of copy and the bet's count; outcomes add logs one by hand
tract results pull    # read the tools you granted for results by ref since the last pull (Haiku, $0.10 cap)
tract share <a> <b>   # these products are one business: their agents may read each other's people (--off <p> undoes)
tract budget [dollars]   # the daily budget for agent work across every product, and what's spent today
tract people          # where each person or company stands (asked, told, tried, paid, left, quiet), with the evidence; stays on this machine
tract subjects        # the real things the GTM is about (audiences, rivals, partners, channels, markets), each kept once
tract subjects merge <a> <b>   # a and b are one thing: every card, rule and claim on a moves to b; a's id stays in b's history
tract doctor          # data, app build, Tract app, and the MCP in Claude Code and Codex
tract digest          # run Tract's jobs once and post one notification of what waits on you; setup runs it every
                      # morning at 8:30 (--off stops that, --on starts it); log in ~/.local/state/tract/digest.log
```

### Going fast with agents

Any agent on `tract mcp` (Claude Code, Codex, Cursor, T3 Code, which runs Codex and Claude Code with their own
settings) works the same board, and Tract shows who did what:

- Runs. An agent calls `begin_run` with what you asked; everything it changes until the next one is one run, named
  after your ask. Asks you make from the app name their run themselves. The Activity tab shows each run waiting on
  you with what it did in the end (a card added then changed is just added), and Keep the run / Undo the run take
  it as one. Tab and U on the board do the same for the latest run.
- Every write, live. Your edits, each agent's, numbers from tools, the bet, and the `.tract` file changed outside
  Tract (a git checkout, a hand edit) as one feed in the Activity tab, in `tract watch`, and over MCP (`get_activity`).
- Checks, like CI. The pill in the top bar runs on every write: a bet without a stop rule or a date, copy that fails
  its checks or is out saying something no longer true, facts without proof, links that don't load, live cards with
  no number, empty frames. Agents get the reds back after every board change and from `get_checks`; Ask Claude to
  fix the reds files one ask.
- Checkpoints and forks. Save the board before a big pass (you, or an agent with `save_checkpoint`) and go back in
  one click; an agent going back only takes back agents' cards. Fork the GTM to try something wild, then Compare.
- Replay today. Scrub through the day's boards; cards that changed most glow. "Keeps changing" in the Activity tab
  lists cards rewritten four or more times, with Ask why.
- Numbers under the top bar. Every connected number with its line; a drop of a fifth or more turns red and names
  the agent change before it ("down 46% since Codex's change at 3:12").
- Ask while Claude works: asks queue, and a system notification says when one finishes or something new waits.
- Keep agents' board changes as they land: a switch in the Activity tab, off until you turn it on. Copy, publishing
  and sending always wait for you. No agent tool can turn it on.

Agents (added by `tract setup`): `{ "tract": { "command": "node", "args": ["<tract>/bin/tract.mjs", "mcp"] } }`. Start: `list_products`, `get_portfolio`, `start_product`, `open_board`, and the prompts `start`, `ship`, `status` and `think`. Read: `get_offer`, `get_signals`, `get_coherence_alerts`,
`get_architecture`, `get_assets`, `get_channels`, `get_channel` (the distribution index, typed output), `get_subjects` (audiences, rivals, partners, channels and markets, each once, with the cards, rules and claims on it; typed), `get_evidence`, `get_outcomes`, `get_relationships`, `get_shipped`, `get_openings`. Safe writes: `add_signal` (something seen that matters), `suggest_asset` (copy, including replies, waiting for a yes),
`propose_offer_change`, `propose_rule`, `propose_same_subject` (two subjects are one thing; a person folds them), `propose_fact_change` (new words, a new proof or dropping a fact the code moved; a person accepts it), `propose_architecture` (changes the board; undoable, never a person's cards; answers with the checks it left), `propose_claim_change`, `propose_code_change` (a person starts it; their merge is the yes), `link_evidence`, `record_reading`, `record_outcome`, `write_brief`, `resolve_agent_request`.
On the board with the person: `comment_on_board`, `draw_line`, `group_notes`, `show_working`.
Working fast: `begin_run`, `get_activity` (since an id), `get_runs`, `get_traces` (each run's tools in order; `tract traces` in a terminal), `get_checks`, `save_checkpoint`, `list_checkpoints`, `restore_checkpoint` (agents' cards only), `fork_gtm`. The server's instructions tell every harness this loop.
Never exposed: approve, override, commit, confirm, send.

The app works like a design tool (pen.dev, Figma). A product's `.tract` file holds its GTMs the way a design
file holds pages: Landlords at $295, Pest pros in packs of 40, each with its own bet and its own board.

- Top bar, one row: the product, the open GTM (its name opens the GTMs, each with a ring for how far its bet's test
  has got, Compare, and the file it's saved in) and its numbers; what Claude is
  doing, one pill for everything that needs a look (the Inbox of what waits on you, the checks, Getting started),
  and ⌘K. There is no left panel: the canvas takes the width.
- Layers: the open GTM's cards grouped by the frames you drew, floating over the Map's corner from the layers
  button in the tool bar, remembered open or closed.
- Canvas: cards drawn as what they are (a person or company, a quote, a page, a number, a bet, a statement,
  stages, a channel, a group, a note), one pastel dot for the part of the go-to-market they're in. Draw frames
  (F frames the selection; Tidy lays the board out as one region per section). Things waiting on you pin onto the card they're about.
  The floating bar holds only the tools: select (V), card (C), note (N) and the zoom.
- Right: the Card tab, an inspector like pen.dev's for the open card (its name and line, then fixed sections:
  Claude with the four capabilities, its list, what Tract read from its page, result, where it sits on the board,
  their words, proof, the live page, copy, what changed, and its properties folded at the foot; a section with
  nothing in it stays out of the way), with the ask box at its foot: an open card is where you ask about it. With
  no card open, the Claude tab: Start here (what waits on you, in order), the bet's detail when you open it from
  its widget in Growth, Claude's last change edit by edit, and the conversation, with the ask box under it.
  Activity is the other tab.
- ⌘K (or /) finds any card, GTM, fact or command, with a preview.

How it feels to use:

- Coming back after a while, a catch-up pass walks what happened ("Since Wednesday, 1 of 6"): each step brings
  its card to the middle with its one action; the right arrow moves on, Esc goes to the board.
- While Claude works you see its cursor on the board. Its new cards arrive faded; Tab (or K) keeps them, U undoes.
- Double-click a card to edit its name and line where it sits. Alt plus the arrow keys jumps card to card; Enter
  opens one.
- Links stay hairlines until you point at or select a card; then its links come forward saying what they are (finds,
  tries, pays) and the share that got through. P on a buyer (or Follow their path) lights their route to what they pay.
- Cards show what they are at any zoom: a page's picture, a channel's logo, a number with its line (red when it
  dropped), or a buyer's own words. What's wrong sits on the card as a red or amber dot; G keeps only what blocks the
  bet bright. Point at a card and its one or two actions float over it.
- A result that lands runs along the links into its card and pops its "+N"; cards an agent just wrote glow in that
  agent's colour for a minute and a half.
- Zoom out past about half and each frame becomes its totals ("592 visits"), with thick arrows for the links
  between frames.
- A number a connected tool reports can be the bet's count: it counts itself, and a rise floats up off its card.
- History (the Activity tab or ⌘K) lists your edits and Claude's together; undo to any point. "?" lists every key.

Finding what you can do, without knowing the keys:

- Select a card and a small bar floats over it: Edit, Ask Claude, Frame, More (two or more: Frame them, Ask
  Claude, Delete). On one of Claude's new cards it says Keep or Undo. Each button shows its key.
- Right-click anything (a card, a selection, a link, a frame, the empty board) for every action on it, with keys.
- One line at the foot of the canvas says what you can do right now, and stops once you've used it three times.
- An empty board offers three starter cards (who you sell to, where they find you, what they pay); an empty frame
  says to drag cards in.
- ⌘K finds actions by their verb ("keep", "frame", "count", "overview"), not only cards and GTMs.
- Getting started sits at the foot of what needs a look, folded to its progress under the Inbox and the checks; open it for four first steps (write the bet, keep Claude's first board, count a sale,
  publish or send one piece of copy), ticks them off as they happen, and hides for good.

Claude changes the board directly and never touches a card you wrote. Its first draft of an empty board is kept as
it lands; after that its new cards are dashed until you keep the change, and the Claude tab lists every edit with
Keep all / Undo all. ⌘Z undoes your own edits first, then Claude's change if you haven't kept it. Copy Claude writes
waits for your yes, checked against your facts; you publish it into the repo or send it yourself. A bet starts from
what your file says (buyer, price, a test four weeks out) or from what you type; dates without a year mean the next
one. Settings (tools Claude may read, you, rules) and starting a product open as sheets; without Claude Code you
can still start with a blank board. A product whose `.tract` file went missing offers to bring it back from git.
Below 1024px: GTM chips, what waits on you as a deck you swipe (the bet is asked for once, in its sentence), the bet, then the cards by lane.

If the Claude Code CLI is installed, the app runs Claude through the Claude Agent SDK for each request, with Tract's
read and propose tools, read-only access to the repo, and web search and fetch: no shell, no edits. Otherwise any agent on `tract mcp` picks it up.
Your click is the only way anything goes out.

Tools: Tract builds no integrations. Connect tools in Claude (claude.ai/settings/connectors: Vercel, Gmail, Stripe,
HubSpot and the rest), then turn on what Claude may read for each product in Settings.
Agents get only tools whose names read (get, list, search…) and never ones that could change, send or expose secrets; a
catch-all tool (PostHog's one `exec`) can be turned on only where a read policy lists which of its commands only read
(`READ_POLICIES` in `src/core/readpolicy.ts`, docs/adr/0018). Runs use Claude Code's restricted mode,
so your own Claude settings and allow rules never apply, and anything Tract didn't name is denied. Numbers land on cards
as readings; notable things land as finds. Only a person turns a tool on: no MCP tool can.

Try it: copy `tests/fixtures/strelva` somewhere and run `tract` there.

## Finding people

Find runs and list fills read four sources through Tract's own code, never the agent's open web fetch, for
posts from the last 60 days (`src/signal/sources.ts`, sources and the date each was checked in `LISTENING` in
`src/core/distribution.ts`):

- Hacker News, through the Algolia API. No key.
- Bluesky post search, through `api.bsky.app`. No account.
- GitHub issues and discussions, through your own `gh`. Skipped when `gh` isn't signed in.
- Reddit. Its public JSON refuses most machines, so without an app Tract reads a public archive, which only
  covers subreddits it names. For live search across Reddit, create a "script" app at
  reddit.com/prefs/apps and set `TRACT_REDDIT_ID`, `TRACT_REDDIT_SECRET` and `TRACT_REDDIT_USER` before
  starting Tract.

Each person is saved as a find with the post as evidence. Replies are drafted as copy that waits for your yes.

## Develop

```bash
pnpm dev                          # Tract from this checkout, updating as you change it: screens in place, the server on save,
                                  # writes to a dev copy of each .tract file until `tract promote`
pnpm stage0                       # keep a trusted build of main that Tract's tools fall back on when the code can't start
pnpm loop-speed                   # how long a saved change takes to show up: screens, the server, Tract's tools
pnpm check                        # typecheck, lint, unit tests, build, browser tests
pnpm e2e --update-snapshots       # after a visual change you meant: new reference screenshots
```

`pnpm check` is the gate: it passes before anything ships. Every component in its states (long text, empty, loading,
error) is at `#/dev` in the app, on Strelva's data. COMPONENTS.md says what each one is for.
