# How Cofork works

The parts under the hood: the three contexts, what the system enforces, where things are stored, every
command and agent tool, and how the app behaves. For the short version, see the [README](../README.md).

Each product's strategy lives in a `.tract` file next to its code: the promise, the facts it may say (each tied to the
code that proves it), the bet it's making and the test that decides it, and its cards. Your coding agent reads it
through MCP, `cofork check` keeps the facts true on every commit, and once a week it tells you which products to keep,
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
- A fact proven by code is checked the first time Cofork sees it, and stays confirmed only while that proof matches. When code changes it, the fact goes stale, copy using it can't be approved, and an alert appears. A fact only docs back waits for a person.
- Copy can't be approved on an unverified fact (never overridable) or past a word or length limit (unless a person gives a reason). Any edit, or a new recipient, takes the approval back.
- Cofork never sends. An approved email goes into your Gmail drafts (through Claude's Gmail connector, allowed only to create that one draft); anything else you copy and post yourself.
- Claude edits the cards directly; every change it makes can be undone, and it never changes a card a person wrote. Claude only suggests copy, rules and offer changes; a person approves them. Only a person sets a product's bet.

## Files

```
your-repo/
  strelva.tract    the product's whole go-to-market (see docs/adr/0007): promise, buyer, offer, bet,
                   facts with proof and confirmations, rules, the cards and Claude's last changes, briefs,
                   and the public copy (hero, pricing, pages, posts, emails, changelog)
  .ignore          *.tract, so coding agents' searches skip it
~/.tract/you.tract the buyer every product shares, where you post, your voice
```

People data (finds, drafts, readings, results, tool permissions) lives in Postgres, embedded on your
machine through PGlite, in `~/.local/share/tract/tract.pg`, never in git. A small background process
keeps it open while Cofork, the CLI or an agent uses it, and stops on its own after. The first start
moves everything from the old `tract.db` into it and leaves that file untouched as a backup; `cofork store`
says where things are, and `cofork store export <file.db>` writes every row back into a SQLite file.

## Use

Once per computer, from npm (Node 24.15 or newer):

```bash
npm install -g cofork                   # the `cofork` command
claude mcp add --scope user cofork -- cofork mcp   # or install the Claude Code plugin: /plugin marketplace add rhinehart514/cofork
```

Or from a clone of this repo, which runs the TypeScript sources directly:

```bash
pnpm install && node bin/cofork.mjs setup   # cofork on your PATH, the app built, Cofork in ~/Applications, the MCP in Claude Code and Codex
```

Then run `cofork start` in a product's repo. The app's server logs to `~/.local/state/tract/server.log`.

The npm package ships compiled JavaScript (`pnpm build:node`, from `scripts/build-node.ts`, into `dist/`) and the
built app (`dist/web`), because Node won't run TypeScript from inside `node_modules`. `bin/cofork.mjs` runs the
sources when they're there and the compiled files otherwise.

Open **Cofork** from Applications (or Spotlight). It opens on what happened to every product: each one's
numbers as a line, what was done, and what came of it. Click a name to go in, Esc to come out. What waits on
you is one click away, at the top right. The product menu at the top left switches products, starts another one and opens Settings.

In Claude Code, inside any product repo:

- `/mcp__cofork__start` reads the code, writes the `.tract` file (one promise, who it's for, facts tied to the code, all
  unconfirmed), proposes the first cards and hands you the app's link.
- `/mcp__cofork__ship` after a change: a changelog entry, posts for your channel and community checked against the
  facts and waiting for your yes, and any fact the change affects.
- `/mcp__cofork__status` once a week: keep, kill or scale for each product, and the one next move.

From the terminal:

```bash
cofork start           # Claude reads the code and drafts the .tract file (name, promise, who it's for, facts tied to code)
                      # and the first cards, proves the facts, starts the app and opens it (--no-open: start it,
                      # print the link, open no window), and turns on the morning digest; without Claude
                      # Code it writes the file from the README and package.json and says how to get Claude's draft
cofork init            # a .tract file from what the repo says (README title, description), no agent
cofork status          # every product: bet, test, number, and what waits on you first (as the app lists it)
cofork check           # fails when a fact's proof changed or is gone; --strict also fails on warnings; --web also reads pages facts rest on
cofork hooks           # before every commit, check the facts against what's being committed
cofork facts           # each fact: proven by code, you said it's true, waiting on you, proof gone, changed since you checked
cofork facts confirm --all   # shows each fact beside its proof's line (was / now), then asks y/N; --yes skips the question
cofork facts --history <id>   # every version a fact (or belief, number, decision) has had, and who made each
cofork facts prove     # look in the code for proof of facts only your docs back (Haiku, $0.10 cap)
cofork proof           # write PROOF.md and tract-proof.svg: each fact beside its proof, and the bet's number
cofork change "<what>" # Claude prepares a pull request that changes the product ($2 cap); cofork changes lists them
cofork context         # a short brief for a coding session (the plugin's SessionStart hook)
tract                 # the app at http://127.0.0.1:4317 (--no-open: don't open a window)
cofork register [dir]  # add a repo with a .tract file to Cofork (~/ works, here and in the app)
cofork mcp             # the agent interface over stdio
cofork connect         # what to paste to add the MCP to Codex, T3 Code, Cursor, Windsurf, Zed or anything else
cofork watch           # every write to this product as it lands, in plain words, with the run it belongs to
cofork ci              # the GTM's checks (bet, copy, facts, links, numbers, frames); exits 1 on a red, GitHub annotations in Actions
cofork channels [id]   # how each channel works today: limits, rules, APIs, each with its source
cofork outcomes        # what came back by ref: totals per piece of copy and the bet's count; outcomes add logs one by hand
cofork results pull    # read the tools you granted for results by ref since the last pull (Haiku, $0.10 cap)
cofork share <a> <b>   # these products are one business: their agents may read each other's people (--off <p> undoes)
cofork budget [dollars]   # the daily budget for agent work across every product, and what's spent today
cofork people          # where each person or company stands (asked, told, tried, paid, left, quiet), with the evidence; stays on this machine
cofork subjects        # the real things the GTM is about (audiences, rivals, partners, channels, markets), each kept once
cofork subjects merge <a> <b>   # a and b are one thing: every card, rule and claim on a moves to b; a's id stays in b's history
cofork doctor          # data, app build, Cofork app, and the MCP in Claude Code and Codex
cofork on              # keep Cofork on with its window closed: it starts when you sign in and again if it stops, so loops
                      # and agents carry on (cofork off undoes it). A computer that's asleep or off still stops them
cofork digest          # run Cofork's jobs once and post one notification of what waits on you; setup runs it every
                      # morning at 8:30 (--off stops that, --on starts it); log in ~/.local/state/tract/digest.log
```

### Going fast with agents

Any agent on `cofork mcp` (Claude Code, Codex, Cursor, T3 Code, which runs Codex and Claude Code with their own
settings) works on the same products, and Cofork shows who did what:

- Runs. An agent calls `begin_run` with what you asked; everything it changes until the next one is one run, named
  after your ask. Asks you make from the app name their run themselves. A run's changes are kept or undone together.
- Every write, live. Your edits, each agent's, numbers from tools and the `.tract` file changed outside Cofork (a git
  checkout, a hand edit) as one feed, in `cofork watch`.
- Checks, like CI. Every write runs them: a bet without a stop rule or a date, copy that fails its checks or is out
  saying something no longer true, facts without proof, links that don't load. Agents get the reds from `get_checks`.
- Checkpoints and forks. An agent saves with `save_checkpoint` before a big pass and `restore_checkpoint` takes back
  only agents' cards. `fork_gtm` or `branch_from_main` tries something wild; `cofork branches` compares.

Agents (added by `cofork setup`): `{ "tract": { "command": "node", "args": ["<tract>/bin/cofork.mjs", "mcp"] } }`. Start with the two verbs: `look` (how every product or any address is doing, and what can be asked for) and `say` (what you did, saw, think or want done; signals, wakes and drawn flows go through them), then `start_product` and the prompts `start`, `ship`, `status` and `think`. The other tools are for what the two don't do. Read: `get_offer`, `get_signals`, `get_asks`, `get_product`, `get_channels`, `get_communities`, `get_subjects`, `get_evidence`, `get_outcomes`, `get_shipped`, `get_branches`. Safe writes: `add_signal` (something seen that matters), `suggest_asset` (copy, including replies, waiting for a yes),
`propose_offer_change`, `propose_rule`, `propose_same_subject` (two subjects are one thing; a person folds them), `propose_work`, `propose_product`, `propose_fact_change` (new words, a new proof or dropping a fact the code moved; a person accepts it), `propose_architecture` (changes the cards; undoable, never a person's cards; answers with the checks it left), `propose_claim_change`, `record_community_rule`, `record_outcome`, `arrange_board`, `resolve_agent_request`.
Working fast: `get_in_flight`, `begin_run`, `end_run`, `get_runs`, `get_checks`, `save_checkpoint`, `restore_checkpoint` (agents' cards only), `fork_gtm`, `branch_from_main`. `cofork traces` shows each run's tools in order. An agent calling a retired tool name is told what does it now.
Never exposed: approve, override, commit, confirm, send.

The app is one screen at every depth, on a phone or a desktop (docs/adr/0035, 0042):

- **Home** is the morning: what needs your yes (costliest to whoever is waiting first, answered in the row), what
  was done without you, what happened that nothing is on, then your products. j and k move, y and n answer.
- **Inside a product**, and anything in it: its numbers, what changed, what waits, and one box to say what you did,
  saw, think or want.
- **A flow** is what should happen when something happens: say it in a sentence or draw it, try it, then turn it on
  with a signed yes and its limits. It moves while Cofork is open. Nothing is sent: words a box asks about wait for
  your yes, then you copy and post them.
- Settings and starting a product open as sheets; without Claude Code you can still start with a blank file. A
  product whose `.tract` file went missing offers to bring it back from git. What was written on the old board is
  kept in the file and reads through `look` (kind card).

If the Claude Code CLI is installed, the app runs Claude through the Claude Agent SDK for each request, with Cofork's
read and propose tools, read-only access to the repo, and web search and fetch: no shell, no edits. Otherwise any agent on `cofork mcp` picks it up.
Your click is the only way anything goes out.

Tools: Cofork builds no integrations. Connect tools in Claude (claude.ai/settings/connectors: Vercel, Gmail, Stripe,
HubSpot and the rest), then turn on what Claude may read for each product in Settings.
Agents get only tools whose names read (get, list, search…) and never ones that could change, send or expose secrets; a
catch-all tool (PostHog's one `exec`) can be turned on only where a read policy lists which of its commands only read
(`READ_POLICIES` in `src/core/readpolicy.ts`, docs/adr/0018). Runs use Claude Code's restricted mode,
so your own Claude settings and allow rules never apply, and anything Cofork didn't name is denied. Numbers land on cards
as readings; notable things land as finds. Only a person turns a tool on: no MCP tool can.

Try it: copy `tests/fixtures/strelva` somewhere and run `cofork` there.

## Finding people

Find runs and list fills read four sources through Cofork's own code, never the agent's open web fetch, for
posts from the last 60 days (`src/signal/sources.ts`, sources and the date each was checked in `LISTENING` in
`src/core/distribution.ts`):

- Hacker News, through the Algolia API. No key.
- Bluesky post search, through `api.bsky.app`. No account.
- GitHub issues and discussions, through your own `gh`. Skipped when `gh` isn't signed in.
- Reddit. Its public JSON refuses most machines, so without an app Cofork reads a public archive, which only
  covers subreddits it names. For live search across Reddit, create a "script" app at
  reddit.com/prefs/apps and set `TRACT_REDDIT_ID`, `TRACT_REDDIT_SECRET` and `TRACT_REDDIT_USER` before
  starting Cofork.

Each person is saved as a find with the post as evidence. Replies are drafted as copy that waits for your yes.

## Develop

```bash
pnpm dev                          # Cofork from this checkout, updating as you change it: screens in place, the server on save,
                                  # writes to a dev copy of each .tract file until `cofork promote`
pnpm stage0                       # keep a trusted build of main that Cofork's tools fall back on when the code can't start
pnpm loop-speed                   # how long a saved change takes to show up: screens, the server, Cofork's tools
pnpm check                        # typecheck, lint, unit tests, build, browser tests
pnpm e2e --update-snapshots       # after a visual change you meant: new reference screenshots
```

`pnpm check` is the gate: it passes before anything ships. Every component in its states (long text, empty, loading,
error) is at `#/dev` in the app, on Strelva's data. COMPONENTS.md says what each one is for.
