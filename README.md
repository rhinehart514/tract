# Tract

Go-to-market as code. Each product's strategy lives in a `.tract` file next to its code: the promise, the facts it may
say (each tied to the code that proves it), the bet it's making and the test that decides it, and the board. Your coding
agent reads it through MCP, `tract check` keeps the facts true on every commit, and once a week it tells you which
products to keep, kill or scale. Nothing reaches a buyer without a person's yes.

## Three contexts

| Context | Owns |
|---|---|
| **Product Truth** | The Offer (one primary promise, audiences, pricing), claims anchored to code, strategy rules, proposals |
| **Live Signal** | Signals (what people said and did), the people and companies behind them |
| **Strategy Canvas** | Coherence alerts, and the gate: what waits on a person |

They change each other only through domain events (`CodeClaimChanged`, `SignalsDismissed`, …). See [GLOSSARY-MAP.md](./GLOSSARY-MAP.md) and [docs/adr](./docs/adr).

## Invariants the system enforces

- A product has exactly one promise.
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

People data (finds, drafts, readings, tool permissions) lives in
`~/.local/share/tract/tract.db`, never in git.

## Use

Once per computer:

```bash
pnpm install && node bin/tract.mjs setup   # tract on your PATH, the app built, Tract in ~/Applications, the MCP in Claude Code
```

Open **Tract** from Applications (or Spotlight). It opens on the product with the most waiting on you. The product
menu at the top left switches products, starts another one and opens Settings.

In Claude Code, inside any product repo:

- `/mcp__tract__start` reads the code, writes the `.tract` file (one promise, who it's for, facts tied to the code, all
  unconfirmed), proposes the first board and hands you its link.
- `/mcp__tract__ship` after a change: a changelog entry, posts for your channel and community checked against the
  facts and waiting for your yes, and any fact the change affects.
- `/mcp__tract__status` once a week: keep, kill or scale for each product, and the one next move.

From the terminal:

```bash
tract init            # a blank .tract file here
tract status          # every product: bet, test, number, and what waits on you first (as the app lists it)
tract check           # fails when a fact's proof changed or is gone; --strict also fails on warnings
tract hooks           # before every commit, check the facts against what's being committed
tract facts           # each fact: proven by code, you said it's true, waiting on you, proof gone, changed since you checked
tract facts confirm --all
tract                 # the board at http://127.0.0.1:4317 (--no-open: don't open a window)
tract register [dir]  # add a repo with a .tract file to Tract (~/ works, here and in the app)
tract mcp             # the agent interface over stdio
tract doctor          # data, app build, Tract app and Claude Code MCP
```

Agents (added by `tract setup`): `{ "tract": { "command": "node", "args": ["<tract>/bin/tract.mjs", "mcp"] } }`. Start: `list_products`, `get_portfolio`, `start_product`, `open_board`, and the prompts `start`, `ship` and `status`. Read: `get_offer`, `get_signals`, `get_coherence_alerts`,
`get_architecture`, `get_assets`. Safe writes: `add_signal` (something seen that matters), `suggest_asset` (copy, including replies, waiting for a yes),
`propose_offer_change`, `propose_rule`, `propose_fact_change` (new words, a new proof or dropping a fact the code moved; a person accepts it), `propose_architecture` (changes the board; undoable, never a person's cards), `link_evidence`, `record_reading`, `write_brief`, `resolve_agent_request`.
Never exposed: approve, override, commit, confirm, send.

The app is one canvas per product, like a design tool. Cards and sticky notes go anywhere; tidy puts them back
into four lanes (who, where, proof, pay). The product's facts sit under Proof and its copy under Where and Pay. Top
left: the product menu and the bet, a sentence you fill in. A card opens its editor right beside it: what it is, is
it working, what next, what buyers said, its copy, and its conversation with Claude.

One bar at the bottom holds everything else. The tools: select (V), card (C), note (N) and the zoom. A box that asks
Claude about what's selected; type "/" in it for a command (copy, facts, waiting on you, conversation, new note, tidy,
fit, undo Claude's last change, settings, start another product). And "N waiting": what needs you, one at a time (a
call on the bet, words to read, send or publish, a fact nothing proves and Claude's fix for it, something someone said,
a rule Claude proposes), each with one action. When a commit stops because a fact's proof moved, the fact waits there:
ask Claude to find it (it proposes the new proof or words), or drop the fact.

Claude changes the board directly and never touches a card you wrote. Its new cards are dashed until you keep the
change. A line above the bar says what it changed, with Keep and Undo. Keep is saved in the .tract file, so every
window sees it. ⌘Z undoes your own edits first, then Claude's change if you haven't kept it. Copy Claude writes waits
for your yes, checked against your facts; you publish it into the repo or send it yourself. Settings (tools Claude may
read, you, rules) and starting a product open as sheets. Below 1024px it stacks: what waits on you, the bet, Claude's
line, then the lanes, with a tab per product.

If the Claude Code CLI is installed, the app starts it headless for each request, with Tract's read and propose
tools and read-only access to the repo: no shell, no edits, no web. Otherwise any agent on `tract mcp` picks it up.
Your click is the only way anything goes out.

Tools: Tract builds no integrations. Connect tools in Claude (claude.ai/settings/connectors: Vercel, Gmail, Stripe,
HubSpot and the rest), then turn on what Claude may read for each product in Settings.
Agents get only tools whose names read (get, list, search…) and never ones that could change, send or expose secrets; a
tool that can't be limited that way (one catch-all `exec`) can't be turned on. Runs use Claude Code's restricted mode,
so your own Claude settings and allow rules never apply, and anything Tract didn't name is denied. Numbers land on cards
as readings; notable things land as finds. Only a person turns a tool on: no MCP tool can.

Try it: copy `tests/fixtures/strelva` somewhere and run `tract` there. (`examples/strelva` still has the old `gtm/`
folder, which Tract no longer reads.)

## Develop

```bash
pnpm dev                          # the app with hot reload (it talks to a running `tract`)
pnpm check                        # typecheck, lint, unit tests, build, browser tests
pnpm e2e --update-snapshots       # after a visual change you meant: new reference screenshots
```

`pnpm check` is the gate: it passes before anything ships. Every component in its states (long text, empty, loading,
error) is at `#/dev` in the app, on Strelva's data. COMPONENTS.md says what each one is for.
