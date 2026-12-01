# gtm

An environment for go-to-market, the way Pen is an environment for design.
Plain files in each product repo, a local app, and an MCP server that agents work through.

## The objects

- **Signal:** something observed in the world, with evidence: a person describing your problem, a question
  where AI answers leave you out, a directory you're missing from, a usage spike, a dated window.
- **Entity:** who or what it's about (person, company, surface, query). Shared by every product, so history
  and the weekly cap follow the human.
- **Move:** what you do about one or more signals, on a channel: email, post, page, listing, note.
  One move can answer many signals.
- **Outcome:** what happened.
- **Truth:** the repo's `gtm/` folder.

## Where things live

- **In the repo (`gtm/`, committed):** `gtm.md` (message, pillars, buyer, disqualifiers, offer, kill numbers),
  `claims.md` (every figure a move may use, with its source), `voice.md`, `plays/*.md` (lenses: a filter over
  signals plus the move they usually call for), and `outbox/` (approved pages).
- **On your machine (`~/.local/share/gtm/gtm.db`, never in git):** entities, signals, moves, touches, clicks, the run log.

## Plug-ins

- **Sources** (`src/sources/`) turn a query into signals: Hacker News, GitHub, the MCP Registry. Add one by
  exporting a `Source` and listing it in `src/sources/index.ts`.
- **Channels** (`src/channels/`) define a move's fields, checks and how you deliver it. Delivery always ends in
  your hand: a Gmail compose window, an X or Bluesky compose window, a copy, or a file in `gtm/outbox/`.

## The app

- **Today:** the whole GTM map on one canvas. Nine frames (People, Search & AI, Lists, Market, You, Partners,
  Dates, Your product, Out the door). Finds land in their frame; empty frames say what would fill them.
  Select finds anywhere; the dock suggests one draft for all of them.
- **Drafts:** write it yourself, with checks beside you. Approval is bound to the exact text.
- **How it works:** what fed what, and rules learned from your clicks.

## Agents (MCP)

Agents read the truth, add and theme signals, propose moves with a reason, suggest and critique, and log outcomes.
There is no tool to approve or deliver. Only your click does that.

```json
{ "gtm": { "command": "gtm", "args": ["mcp"] } }
```

## Use

```bash
pnpm install && pnpm build
ln -s "$PWD/bin/gtm.mjs" ~/.local/bin/gtm   # once

cd ~/Desktop/strelva && gtm init strelva Strelva   # adds gtm/ and one pointer line in AGENTS.md
gtm find                                          # run the lenses' sources
gtm                                               # open the app at http://127.0.0.1:4317
```

Try it without touching a product repo: `cd examples/strelva && gtm register . && gtm find && gtm`.
A v0 database (cards and people) is migrated automatically the first time it's opened.

## Gate

`pnpm check` runs typecheck, lint, tests and the build.
