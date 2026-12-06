# Feature audit: Tract today against its architecture

Every feature in the code on 2026-12-06, set against [docs/architecture.md](./architecture.md). Each row
says what the feature does, which part of the kernel it belongs to, a verdict, and which foundation step
changes it. The steps are numbered in the architecture doc's last section.

**Verdicts:**
- **Keep:** fits the architecture as it is.
- **Extend:** right idea, missing pieces.
- **Replace:** the architecture does this differently.
- **Merge:** one of several things doing the same job.
- **Delete:** remove.

The audit was read from the code by three agents covering the backend, the interfaces, and the app with
its tests, then cross-checked. Nothing was changed.

## What Tract is today, in one paragraph

A local app, CLI and MCP server that keeps one product's go-to-market in a `.tract` file next to its code.
Facts are anchored to code and re-checked on every commit, and copy is checked against them before a
person approves it. Agents edit a canvas of strategy cards with keep and undo. Findings, numbers and
people live in Postgres on the machine (PGlite, since step 2). What it does well matches the architecture's core:
- proof anchored to code
- copy checks
- approval bound to the exact words
- agents that propose and never send

What it lacks is what the architecture adds:
- outcomes that come back
- immutable evidence
- shared objects
- deterministic math
- a structured agent runtime
- a portfolio view

## Where it's misaligned

1. ~~**Nothing measured comes back.** Refs go out only on Gmail drafts. Readings attach to cards by a
   free-text label. The v3 migration dropped outcomes entirely.~~ Done 2026-12-06: refs ride every link
   that leaves, outcomes by ref land in `signal_outcomes`, and while Tract is open it pulls them once a
   day per product with a granted tool, within $0.25 a day (`src/canvas/schedule.ts`). They show on the
   copy's chip, in the catch-up and under the bet's count. Readings are still keyed by label.
   Relationships came back the same day: where each person or company stands with a product (asked, told,
   tried, paid, left, quiet) is derived on read from signals, copy that went to them and results a tool
   tied to them (`src/core/relationships.ts`), never typed; the only new row is which person a result was
   (`signal_outcome_people`, local only).
2. ~~**Copy stores rendered words, not references.** Citations are rendered into text at write time
   (`src/mcp/server.ts`), so a fact change can't flow into copy, and named values have nowhere to attach.~~
   Done 2026-12-06 (step 8): copy keeps `{fact-id}`, `{price}` and the other named values as references;
   they render when the words are read, checked, published or sent, and an approval keeps what each said,
   so a change asks for a fresh look.
3. **History lives in three places and change shows in six.**
   - Stored in: `.tract` history (20 entries), activity rows (pruned at 800), checkpoints.
   - Shown in: History, Every write, Replay, Change review, catch-up, checkpoints.
   - Undo works six ways.
   - Facts are overwritten or deleted, never superseded.
4. ~~**Evidence can change after the fact.** A signal's status changes in place, previews are overwritten,
   and url proof never fetches the page.~~ Done 2026-12-06: evidence records are immutable and
   content-hashed; a signal points at its record and keeps only inbox status; page snapshots keep every
   version; url proof is checked against the page's latest snapshot.
5. ~~**Cards own their data.** One audience has five unlinked representations. Rules scoped to an audience
   never ran, because copy was always checked with `audience: "default"` (`src/app.ts`; now fixed).~~
   Done 2026-12-06 (step 5): audiences, rivals, partners, channels and markets are subjects in the `.tract`
   file's `subjects`, each once with a stable id and merge history. The offer's audiences are subjects (same
   ids), audience, competitor and partner cards hold `subject: <id>` and show its name, `audience:` on a
   surface is a subject id, rule scopes and claims name subject ids. Older files are brought forward on
   read and written in the new shape on the next write. The buyer in `you.tract` is still its own copy
   (it moves to Postgres with 0011).
6. **Three concepts of a run** (requests, agent runs, MCP runs). The runner now uses the Agent SDK
   (spend cap, cost, structured answer) and its prompt no longer asks for a branch name; the three
   concepts are still separate.
7. **The app is the only place for most decisions.** You can't set the bet, approve copy, decide on
   proposals, keep or undo runs, manage GTMs or edit your profile from the CLI. That breaks the
   headless-first rule. Keeping these off MCP is right (ADR 0001); the CLI is where they belong.
8. **MCP returns text only:** no `outputSchema`, no `structuredContent`, no resources. (Started 2026-12-06:
   `get_channels`, `get_channel` and `get_evidence` return typed structured content; the rest is still text.)

## Backend

| Feature | Files | Today | Kernel | Verdict | Step | Notes |
|---|---|---|---|---|---|---|
| `.tract` read/write | truth/files.ts | zod schema, fixed key order, atomic write | Storage (git) | Keep | 4,5,8 | Reads can write: `offer()` adopts versions and locks code facts, so a read can create a git diff |
| Product registry | truth/index.ts | Register, forget, list | Subject (product) | Keep | 2,5 | The id is the file slug; there's no stable id |
| Proof anchors | truth/anchors.ts | file, lines, path#phrase, url; sha fingerprint; reads the staged index | Claim proof | Extend | 3 | ~~url anchors hash the address, never the page~~ Done: a url anchor's fingerprint is its latest page snapshot's hash; a fetch failure keeps the last status; `tract check` skips pages unless `--web` |
| Claim verify and lock | truth/index.ts | verified, stale, removed, unverified; emits `CodeClaimChanged` | Claim | Extend | 4 | ~~No `valid_from`, `valid_to`, confidence or author~~ Done 2026-12-06: every claim has `kind`, `since`, `by`, optional `confidence`, and `was` (earlier versions with since/until/by); a decision locks on its words |
| Confirm fact | truth/index.ts | A person locks the fingerprint | Claim | Keep | 4 | |
| Revise or drop fact | truth/files.ts | ~~Overwrites or deletes~~ Supersedes: the old version ends and stays under the claim; a drop moves it to `dropped` | Claim | Replace | 4 | Done 2026-12-06 (`supersedeClaim`, `claimHistory`, `tract facts --history <id>`) |
| Fact-change proposals | truth/index.ts | Agent proposes; checked against the code | Claim | Keep | 4 | The model for "agents propose". Now one claim change (`ClaimChange`) for every kind: fact, belief (evidence ids), assumption (value, unit), decision |
| Rule and offer proposals | truth_proposals | Wait for a person | Safety | Keep | 1 | ~~The offer payload is an unvalidated cast~~ Done 2026-12-06: offer and rule payloads are validated when proposed and accepted |
| Strategy rules | core/rulecheck.ts | avoid, replace, max words, max items, note, by scope | Claim (decision) | Keep | 5 | ~~The audience scope never runs~~ Done. `audience:<id>` names a subject; merging subjects moves the scope |
| Rules from edits | core/edits.ts | Turns your edits into suggested rules | Memory | Keep | - | Only the app calls it |
| Offer | truth/files.ts, core/offers.ts | Promise, buyer, offer, price, audiences, pillars; each GTM can override promise, audiences, price and offer line | Claims and subjects | Replace | 5,8 | ~~Audiences are their own list~~ Done 2026-12-06: they're subjects of kind audience, same ids. ~~No offer per GTM~~ Done 2026-12-06 (step 8): `pages[].offer` over the base; copy is checked against its GTM's offer and groups. A "default" audience is still made up from the buyer |
| Truth version hash | truth/files.ts | 8-character hash stamped on signals and runs | Time | Merge | 4 | Almost nothing reads it |
| Copy checks | core/checks.ts, claimtext.ts | Facts confirmed, paraphrase, contradiction, unbacked figures, buyer words | Proof on assets | Keep | 3,8 | Figures matched as strings, with no trail to evidence |
| Citations `{claim.id}` | claimtext.ts, core/offers.ts | Renders facts and offer lines (`{price}`, `{price.<gtm>}`) into copy | Named values | Replace | 8 | ~~Rendered at write time, so a change can't flow~~ Done 2026-12-06: stored as references, rendered on read and publish; a change lapses the approval |
| Channels | core/channels.ts, lint.ts, compose.ts | Six channels with limits and prefilled links | Subject (channel) | Extend | 5 | Done 2026-12-06: seeded the distribution index (`core/distribution.ts`) with sourced, dated limits, rules and bindings; Bluesky fixed to 300. Still no reach or outcomes |
| Ref tagging | core/ref.ts | Adds `?ref=` to links; Stripe Payment Links also get `client_reference_id` | Attribution | Extend | 6 | Done 2026-12-06: published files, copied posts, Gmail drafts and Open in Gmail all carry the ref, idempotently; `refsIn` reads them back. Outcomes by ref land in `signal_outcomes` |
| Copy save and suggest | truth/assets.ts | Person edits; agent fills one suggestion slot | Asset | Keep | 8 | One slot, not tracked changes |
| Approve bound to hash | truth/assets.ts | Hash of words and recipient, plus what each named value said; facts never overridden | Asset, safety | Extend | 1,8 | ~~No template approval; no "what it touches" line~~ Done 2026-12-06: a template is approved once after a sample of up to three items and a line saying what it touches and that sends can't be undone; every item is still checked and a failing one is held back on its own. Person-only (HTTP, no MCP tool) |
| Publish to repo | truth/assets.ts, truth/pullrequest.ts | Writes approved text into a repo file safely, or opens a pull request through the person's `gh` | Asset | Extend | 8 | ~~Writes the working tree, not a PR~~ Done 2026-12-06: "Open a pull request" writes the file on a `tract/` branch from a throwaway worktree off origin's default branch and opens the PR; merging is the yes, Tract never merges or pushes the default branch. The merge itself isn't read back yet. ~~No refs~~ Done: links carry the ref |
| Change the product | canvas/changes.ts, canvas/runner.ts, truth/pullrequest.ts | When the lever is the product's own code, Claude prepares a pull request in its repo: a fresh worktree of origin's default branch, edits held inside it, a shell limited to git and the repo's test command, $2 cap. Tract commits (never the `.tract` file), pushes a `tract/` branch and opens the PR through the person's `gh`, with the bet, the evidence, the facts check and the cost in its description | Asset (code) | Keep | 8 | Added 2026-12-06. Agents propose (`propose_code_change`); only the person starts it (Inbox, `tract change`). It waits on the card as "Waiting on your merge"; the merge is read back from `gh pr view` every ten minutes while Tract runs, and by `tract changes` |
| Re-prove facts | canvas/proving.ts | Facts only docs back are looked for in the code (Haiku, $0.10 cap) on `tract register`, on app register, while Tract runs when the code moved, and by `tract facts prove`. Tract checks each phrase is in a code file, proposes it as proof; several proofs are one yes. A fact the code says less than becomes one decision with both passages | Claim proof | Keep | 3,4 | Added 2026-12-06. Not in the commit hook, which stays fast and offline. Reruns only for facts it hasn't seen, or when the code moved and the last look is 12 hours old |
| Deliver | truth/assets.ts | Marks a send; answered finds close | Asset to outcome | Extend | 6 | ~~No outcome row~~ Done 2026-12-06: results come back by the copy's ref as outcomes (`signal/outcomes.ts`, `record_outcome`, `tract outcomes`), totalled per piece in `core/outcomes.ts` |
| Gmail draft run | canvas/runner.ts | Agent SDK run (Haiku, $0.25 cap) with only `create_draft` allowed; saved only on Gmail's own result | Safety | Replace | 1 | Done: on the SDK. Next: a PreToolUse `defer` so the person's yes resumes the run |
| Coherence alerts | canvas/index.ts, coherence.ts | Stale claims and copy the code no longer backs | Proof | Merge | 3,4 | Copy only, not bets or cards. The two kinds never raised are deleted (2026-12-06) |
| Event bus | shared/events.ts | Persists events, calls handlers | Time | Merge | 4 | The events table is written and never read |
| Board graph | core/architecture.ts, truth/architecture.ts | Nine card kinds, edges, frames; validate, lay out | Subject references | Replace | 5,9 | ~~Cards own their data~~ Done 2026-12-06 for audience, competitor and partner cards: they reference a subject (`subject`), editing one edits the subject, deleting one leaves it; Claude can't rename a subject a person's card shows. Other kinds still own their words |
| Board metrics | core/architecture.ts | Surfaces, loops, orphans | None | Delete | - | Done 2026-12-06: deleted, and `scores` dropped from `get_architecture` |
| Card shapes and areas | core/shapes.ts | Look derived from kind | View | Keep | 9 | |
| Agent edits and ownership | truth/architecture.ts | Agent edits land; your cards untouchable | Safety | Keep | 9 | Ownership per card, not per object |
| Undo and keep agent change | truth/architecture.ts | 20 earlier boards in `.tract` | Time | Merge | 4 | One of three histories |
| Trust switch | product_settings | Agents' board changes settle as they land | Safety | Keep | 1 | |
| GTM pages | truth/pages.ts | Swaps board, history and bet | Bet arms | Extend | 8 | No offer per page; opening a page rewrites the file |
| Bet | core/bet.ts | Stage, says, test, primary, count, tally, log | Bet | Extend | 6,7 | No linked claims, assets, channel or forecast; target read from prose. Done 2026-12-06: the count and tally fill in from outcomes whose kind the primary names (`measureOf`, `betCountOf`), each step traced to its outcomes; a typed count wins on its day. Done 2026-12-06 (Count it): a bet carries a binding (`core/binding.ts`): what counts, how (total, people, returning, MRR, revenue), per week or not, from which source, in its own words. Tract proposes it and the source; the card accepts it in one click |
| Pace and moments | core/bet.ts, chance.ts | Chance of passing; copy within 7 days gets credit | Math | Replace | 7 | Guessed credit, not by ref. Pace now reads the count from outcomes; moments still guess credit. Done 2026-12-06: the straight line is replaced by the chance of passing (Poisson rate, gamma posterior, `core/chance.ts`), "too early to tell" below a minimum, no odds on money; checkpoints on the way are kept in the bet and shown on the card, in `tract status` and the portfolio |
| Bet suggestion and dates | core/dates.ts | Starting bet from the buyer and price | Math | Keep | 7 | App only |
| Briefs | canvas/board.ts | Agent's read and next step per card | Claim (belief) | Merge | 4 | ~~No proof or confidence~~ Done 2026-12-06: each read is also a belief by the agent (`brief.<card>`) with its confidence, superseded by the next one |
| Agent requests | canvas/requests.ts | File, dedupe, run, recover | Agents | Merge | 1 | The `branch` column is always "production" |
| Runner | canvas/runner.ts | Agent SDK `query()`: allow-list enforced by canUseTool and PreToolUse, outside content fenced by PostToolUse, `maxBudgetUsd`, JSON-schema answer, 6-minute abort | Agents | Replace | 1 | Done. Cost, time and model are kept on the request and shown under the answer |
| Start a product | truth/start.ts | Draft checked against anchors; hook, rules | Subject, claims | Keep | 1 | |
| `tract check` and commit hook | truth/check.ts | Stale or removed facts fail | Proof (instant) | Keep | 3 | |
| GTM checks (CI) | canvas/gtmchecks.ts | Bet, copy, facts, links, numbers, frames | Verifier | Extend | 7 | ~~No unsourced-number check~~ Done 2026-12-06: numbers on cards and in copy with no fact, result, reading, offer line or "guess" behind them warn (`untracedFigures`); a missed checkpoint warns |
| Link check | canvas/gtmchecks.ts | Fetches card URLs, cached 10 minutes | Evidence | Merge | 3 | Results never stored |
| Activity and heat | canvas/activity.ts | Every write in words with a board copy; pruned at 800 | Time | Merge | 4 | Lossy, and duplicates the board per row |
| Agent runs | canvas/activity.ts | Writes grouped into keep or undo | Agents | Merge | 1 | |
| Checkpoints | canvas/activity.ts | Named board snapshots | Time | Merge | 4 | Board only: not copy, bet or facts |
| `runs` log | src/app.ts | MCP tool calls | Agents | Merge | 1 | A third run concept |
| Signals | signal/index.ts, signals.ts | Finds with evidence, strength, themes, status | Evidence | Replace | 3 | ~~Status changes in place; no hash; untrusted text not tagged~~ Done: each signal points at an immutable evidence record (signal/evidence.ts); status is inbox state; MCP output marks the words untrusted |
| Dismiss to rule | signal/index.ts | Three dismissals with one reason propose a rule | Memory | Merge | - | The rule says "score down" but nothing scores |
| Card evidence links | arch_evidence | Pins finds to cards | Link | Replace | 5 | Points at a card, not an object (a card's subject is now known, so the link can move to it); not time-bounded. `add_signal` now takes `card`, so adding and pinning is one call (`link_evidence` kept) |
| Entities | signal/entities.ts | People and companies by email or URL | Subject | Extend | 5,6 | Rival and partner subjects keep their domain and join a company entity by it (`get_subjects` `entity`), nothing copied into the file. Entities themselves still have no merge history |
| Relationships | core/relationships.ts | Where each person or company stands with a product, with the evidence behind each stage | Relationship | Keep | 6 | Done 2026-12-06: asked, told, tried, paid, left and quiet, computed on read; `record_outcome` takes `who` (a Stripe customer's email) and ties the result to an entity in `signal_outcome_people`; `cancel` is an outcome kind. Read by `get_relationships`, `tract people` and the portfolio row's people line. "You asked, we shipped": asks a commit or published copy answers become one ranked `asked` decision per theme, replacing a find per person, and open the drafted template once Claude writes it. A test runs the whole flow and scans every file in the repo for names and addresses |
| Readings | signal/readings.ts | Numbers per card and label | Outcome, evidence | Extend | 6 | Keyed by free text, not ref. Outcomes by ref now sit beside them; folding readings into outcomes is open |
| Previews | signal/previews.ts | Open Graph fetch, overwritten | Evidence | Replace | 3 | ~~Becomes a kept page snapshot~~ Done: every distinct version is kept as evidence, the preview is the latest; `get_evidence` diffs the last two. Playwright `ariaSnapshot()` is the planned extractor |
| Connectors and filter | signal/connectors.ts | Lists servers through the Agent SDK (no message, no model call, no settings files, the same way a run starts); name-based read-only filter | Safety | Extend | - | Fixed 2026-12-06: discovery ran `claude --restricted`, which in Claude Code 2.1.332 loads no servers, so nothing could be granted. ~~claude.ai PostHog exposes one `exec` tool, so the filter still can't grant it~~ Done 2026-12-06: the first per-server read policy (`src/core/readpolicy.ts`, ADR 0018) holds PostHog's `exec` to reads, checked on every call's input; a run now loads only the connectors it was given |
| Unannounced commits | truth/shipped.ts | Commits since the last changelog | Evidence (code) | Keep | 3 | Runs on every read |
| Lost file recovery | truth/lost.ts | Restores a deleted `.tract` from git | None | Keep | - | |
| You file | truth/portfolio.ts | Shared buyer, channels, voice | Subject | Replace | 5 | Not touched in step 5: the shared buyer is still a copy, not a subject. Moves to Postgres (0011) |
| Portfolio rows | src/app.ts | Bet, days left, number, pace | Portfolio | Extend | 9 | Done 2026-12-06: each row also says whether the bet was ever counted (`uncounted`), its last results by ref and when they were pulled, and its waiting count and next decision (`gtm.home`) |
| Gate | src/app.ts | Ranked waiting items | Decide | Extend | 9 | ~~Runs `git log` per product on every call.~~ Kept per product since 2026-12-06 (`src/home.ts`, `portfolio_rows`): worked out again only when the product's file, repo, watched code or store rows change, or the day turns. Alike decisions across products fold into one (`groupDecisions`); a killed bet is never a decision. Done 2026-12-06: ranked across every product by `core/decide.ts` (what it unblocks, how soon its bet ends), one list for the home, each Inbox, the deck, `tract status` and `get_portfolio`; a bet never counted asks for its first count; a fact weighs more the more copy states it |
| Storage and migrations | core/store.ts, shared/store.ts, schema.ts, storehost.ts, import.ts | ~~One SQLite file; sync calls~~ Done (step 2): Postgres through PGlite behind `WorkspaceStore`, numbered migrations, one host process per folder for every Tract process, the SQLite file moved in once and kept as the backup | Storage | Replaced | 2 | The old SQLite migrations stay in `shared/sqlite.ts` only to read an old file on import. A host started by an older Tract keeps its schema until it stops (idle) |
| Live updates | server/live.ts | ~~File watch and polling~~ File watch for `.tract`; Postgres NOTIFY for the store (no polling) | Surfaces | Replaced | 2 | Outcomes and pulls push to the board too, so a scheduled pull lands while it's open |
| Results schedule | canvas/schedule.ts | Pulls results once a day per product with a granted tool (and on startup if the last pull is a day old); $0.25 a day per product, enforced on every pull and recorded | Monitor | Extend | 6 | Runs only while Tract is open: no launchd job yet |

## Interfaces

**CLI (15 commands).** `setup`, `init`, `open`, `window`, `status`, `check`, `ci`, `hooks`, `facts`,
`facts confirm`, `mcp`, `connect`, `watch`, `register` and `doctor` all stay.
- **Merge:** `check` into `ci`.
- **Missing, for headless parity:**
  - `tract bet`
  - `tract approve` and `tract publish`
  - `tract proposals`
  - `tract runs keep|undo`
  - `tract gtm`
  - `tract ask`
  - `tract facts drop`
  - `tract rules`

**MCP (27 tools, 3 prompts).**

| Verdict | Tools |
|---|---|
| Keep | `start_product`, `open_board`, `suggest_asset`, `begin_run`, checkpoints, `fork_gtm`, the three prompts |
| Added | `get_subjects` (typed, 2026-12-06); `propose_same_subject` (a merge, as a proposal; "merge" is a word agent tools can't use) |
| Make typed and subscribable | ~~`get_portfolio`~~ (typed 2026-12-06, with the ranked decisions), ~~`get_offer`~~ (typed 2026-12-06, with each claim's kind, since and by), `get_signals`, `get_assets`, `get_architecture`, `get_activity`, `get_checks`, `list_checkpoints` |
| Merge | `list_products` into `get_portfolio`; `get_coherence_alerts` into `get_checks`; `get_runs` into `get_activity`; `link_evidence` into `add_signal`; ~~`propose_offer_change`, `propose_rule` and `propose_fact_change` into one claim change that supersedes~~ `propose_claim_change` added 2026-12-06 (every kind, supersedes on accept); `propose_fact_change` goes through the same check and supersede; rule and offer proposals stay separate until rules and the offer become claims (steps 5, 8) |
| Replace | ~~`write_brief` becomes a belief claim with authorship and confidence~~ done 2026-12-06 (it still writes the brief); `resolve_agent_request` goes away with the SDK runner |
| Extend | ~~`add_signal` writes immutable evidence~~ (done, and takes `card`); `get_evidence` added, typed; `record_reading` ties to refs; `propose_architecture` moves from whole-board replace to per-object patches |

**HTTP API (about 45 routes).**
- **Kept** behind the app.
- **Extended** with CLI equivalents for every person-only decision.
- **Never called by the app:** `GET checks`, signal reopen, blank start. These are candidates to remove,
  but they're API contracts, so ask first.
- **The trust switch stays app-only** on purpose.

## App

| Surface | Verdict | Target home | Notes |
|---|---|---|---|
| App shell, hash routes, card deep links | Keep | Product canvas | |
| Product menu with waiting counts | Replace | Portfolio table and decisions | ~~Count disagrees with the Inbox~~ Done. Done 2026-12-06: the app opens on the portfolio home (#/); the menu and phone tabs lead with Portfolio and its total, the sum of the products' counts |
| Recovery, start a product, empty board, draft from code | Keep | Canvas empty states | |
| Settings sheet (tools, you, rules) | Merge | Inspector, CLI and MCP | Three unrelated things |
| Connectors | Extend | Trust policy | Done 2026-12-06: the first entry of the per-server trust policy (PostHog, ADR 0018); a tool held by a policy says what it can read under its name |
| You | Replace | Shared subject | |
| Top bar | Extend | Canvas | Agent presence is only a pill |
| Getting started | Delete | Empty state | Asks for the bet a sixth time |
| GTM list | Extend | Portfolio, per product | ~~"1 cards" bug~~ Done |
| Inbox list, gate, phone deck, pins, menu count | Merge | One ranked decision list | Waiting shows in four places; the deck is the best decision UI. Menu count and Inbox now agree. Done 2026-12-06: one ranked list (`core/decide.ts`); the Inbox, deck and pins read it filtered to their product, in its order; each item's one action is `mainOf` in `views/Gate.tsx`, shared by the Inbox, the deck and the home |
| Layers list | Delete | ⌘K | |
| Card look pickers (shape, area, picture) | Delete | Derived | ~~Sit above the next step~~ Done: folded under Style at the foot |
| FreeCanvas | Replace | Canvas of real things | ~~Fit stops at 60%~~ Done. Done 2026-12-06: the canvas of real things reuses it (wide cards, faces off, nothing placed or linked there); the board stays as the Map |
| Selection scoping the ask | Keep | Canvas | Already "selection is scope" |
| Frames and overview totals | Replace | Portfolio table | |
| Typed links with numbers | Extend | Typed, time-bounded links | |
| Lanes and tidy | Merge | Default layout | Phone lanes read better |
| Card drawn as the thing it is (page shows a screenshot) | Extend | Canvas of real things | The seed of direction 2; ~~double-quote bug on quotes~~ Done. Done 2026-12-06: real page pictures, taken with Playwright when a snapshot is (`src/signal/shots.ts`), kept like evidence |
| Signal line, rising numbers, pins | Keep | Canvas | |
| Selection bar, right-click, ask box, `/` commands | Merge | The 13 verbs and ⌘K | Four places teach the same keys |
| Hint line, keys sheet, ⌘K | Keep or extend | ⌘K lists every object and verb | |
| Inline card editor | Keep | Canvas | |
| Card inspector | Extend | Leads with proof and next step | Done: look pickers moved to the foot |
| What they said, live page preview | Extend | Evidence, page snapshots | Done: both write evidence; previews keep their history |
| Confirm fact, next-step buttons | Keep | Top of inspector | ~~Next steps are the strongest agent feature, and buried~~ Done |
| Facts lens | Replace | Proof under sentences | Done 2026-12-06 on the canvas of real things (`views/things/RealThings.tsx`, `core/things.ts`); the lens stays on the Map |
| Copy panel | Extend | Tracked changes | Started 2026-12-06: Claude's suggested copy and new words for a fact show as tracked changes on the canvas, with Keep edit and Undo; approving stays in the copy panel |
| Bet sentence, starting bet, bet card | Keep | Inspector and portfolio row | The starting bet is hidden in a tab |
| Compare GTMs | Merge | Portfolio table | Done 2026-12-06: ranks by chance of passing; "Best chance" only when the tests ran over the same dates |
| Claude tab and thread | Replace | Ask in the inspector, plus history | Agent work lives only in chat; raw "exit 1" |
| Claude's dashed cards, Keep and Undo | Extend | Tracked changes | |
| Change review, History, Activity, Replay, Checkpoints, Catch-up | Merge | One history you can scrub | Six surfaces, six undo paths; ~~catch-up barely triggers~~ Done |
| ⌘Z undo stack | Keep | History engine | |
| Trust switch | Keep | Product inspector | Hidden in a third tab |
| Checks pill | Extend | Marks on objects | Goes red with nothing marked on the cards |
| Numbers strip | Merge | Portfolio and canvas | ~~Blames agents for noise~~ Done |
| Notifications, live events, optimistic saves | Keep | Infrastructure | |
| Phone lists and card sheet | Keep | Phone canvas | |
| Dev gallery, design-system primitives | Keep | Dev and everywhere | |

**Missing entirely from the app:**
- ~~the portfolio table~~ Done 2026-12-06: the portfolio home (`views/PortfolioHome.tsx`)
- ~~proof under each sentence of real pages~~ Done 2026-12-06: the canvas of real things, from each page's latest snapshot
- ~~shared subjects~~ in the file, CLI and MCP since 2026-12-06; the app shows them only as card labels so far
- typed, time-bounded links
- fork, watch and compare on any object
- agent presence on the objects it touched
- an inspector that leads with proof

## Tests

| Suite | Protects | Survives the change? |
|---|---|---|
| tests/domain.test.ts (92 tests) | Claims, anchors, the approval gate, sending, rules, MCP names, migrations, undo | Mostly; on PGlite since step 2 |
| tests/store.test.ts, import.test.ts, multiprocess.test.ts | The store's dialect, transactions, evidence guards, NOTIFY, pgvector; the SQLite import and export; the server, CLI and MCP writing at once on one host | Yes |
| tests/watch.test.ts | Feed wording, runs, trust, checkpoints, checks | Runs, trust and checks yes; feed rewritten for one history |
| tests/pages.test.ts | Pages, frames, shapes, bet per GTM, recovery | Partly; offer per GTM changes it |
| tests/bet.test.ts, dates.test.ts | Bet number, pace, dates, starting bet | Yes; moves to the math module |
| tests/route.test.ts, live.test.ts | Hash addresses, change routing | Yes |
| e2e/board.spec.ts | Canvas editing, undo, ghosts, keys | Rewrite |
| e2e/journeys.spec.ts | Bet, publish, GTMs, ⌘K, recovery, catch-up, deck, runs, replay, trust, the portfolio home and deep links | Rewrite; bet, copy and recovery journeys carry over |
| e2e/gallery.spec.ts | Screenshot of every component | Snapshots reset |

## Delete outright

Each of these is safe once its replacement lands. Asterisked items are API contracts or data shapes, so
ask first.
- ~~the alert kinds that are never raised (`cross_channel_drift`, `category_overlap`)~~ done 2026-12-06
- the write-only events log, or give it a reader
- ~~board metrics~~ done 2026-12-06
- `entities.owner_product`
- the truth-version stamps on signals and runs
- `agent_requests.branch`*
- ~~the dangling comment in `start.ts`~~ done 2026-12-06
- the `clicks` table, once dismissals feed memory
- unused API routes*
- Getting started, Layers and the card look pickers

## Bugs found along the way

- ~~Copy is always checked against the `default` audience (`src/app.ts`).~~ Done: checked against its card's audience.
- ~~Bluesky's limit is coded as 280; it's 300.~~ Fixed 2026-12-06: Bluesky posts up to 300 open in Bluesky; the check still warns past X's 280.
- ~~"1 cards".~~ Done.
- ~~Quote cards show double quote marks.~~ Done.
- ~~"Replay today" includes yesterday.~~ Done: from local midnight.
- ~~Catch-up's last-seen time resets on `pagehide`, so it barely triggers.~~ Done: set only after you finish it or spend a while on the board.
- ~~Waiting counts disagree: 9 in the menu, 8 in the Inbox, 3 on the checks pill.~~ Done: menu and Inbox are one list; the pill says "checks".
- ~~The numbers strip flags any 20% drop and names an agent as the cause.~~ Done: counts pass a noise check (`src/core/noise.ts`); the change is named as timing.
- ~~Fit-to-board stops at 60%, so titles drop to about 9px.~~ Done: fit goes to 25%; below 75% cards show name and number at 12px.
- Opening a GTM page rewrites the `.tract` file.
- `state()` runs `git log` for every product on every call.

## The execute loop (2026-12-06)

Fixed from [the agent evaluation](./evaluation/tract-and-agents.md) and [the RodentRadar run](./evaluation/rodentradar.md).
Tests: `tests/execute.test.ts`, and the runner's options in `tests/runner.test.ts`.
- ~~In-app agents can't search the web, so research asks you to paste links.~~ Board runs (research
  included) get `WebSearch` and `WebFetch`. Their output goes through the untrusted-content hook, and the
  rest of the allow-list and the $1 cap are unchanged. Mail and results runs still get no web.
- ~~A ship run drafts from commit titles because it has no shell.~~ `get_shipped`, a read-only MCP tool,
  lists every unannounced commit with a short body and the files it touched. Board runs may call it, and
  the prompt tells them to before any changelog or post.
- ~~"Write it up" fails above about 10 commits (3,376 characters against the 2,000 cap).~~ The ask no
  longer carries the commits, only their count, and the agent reads them with `get_shipped`. It's now
  `src/core/asks.ts`.
- ~~"Numbers backed" reads a list's "1." and "2)", "step 3", "3rd", "9am" and dates as unbacked figures,
  and no reason can approve past it.~~ They're left out. Prices, counts and percentages are still checked.
- ~~A 447-character post says "Checks pass" for X.~~ A post called for X (`launch-x`, a title or a card
  naming X or Twitter) fails plainly: "447/280 chars: too long for X". This blocks approval like a hard
  limit. `suggest_asset` refuses it until the agent shortens it, so it's fixed in the same run before you
  see it. A suggestion waiting for a yes that fails a check now keeps the header off "Checks pass". Other
  posts still only show X's limit.
- ~~A template item was approved with a literal `{agents-cant-send}`.~~ A fill-in's named values are
  filled in too. Any `{name}` still left (an unknown fact, an empty value, an `{item.*}` no item fills)
  fails "Every name filled in", a hard check with no override. It holds single copy and template items
  alike, and `suggest_asset` refuses it.
- ~~One research run took the list from 3 decisions to 13.~~ Two or more open finds that share a theme are
  one decision: "8 people asked about pricing", then ": replies drafted" once the drafts exist. It opens
  the replies, and "Not for us" dismisses them all. The drafts' own rows fold into it (`findDecisions` in
  `src/core/decide.ts`).
- ~~Connector discovery finds nothing (`claude --restricted` loads no servers in Claude Code 2.1.332), so no tool can be granted and no result comes back.~~ Fixed 2026-12-06: discovered through the Agent SDK's server status, with no message sent.
- ~~A bet on "Products with results" maps to no result kind, so Tract's own bet can never count itself.~~ Fixed 2026-12-06: it counts products in the portfolio with a result by ref on their own copy (`portfolioCountOf`, `src/core/outcomes.ts`).
- ~~"The bet has never been counted" can't be cleared: the bet card only offers "+ 1".~~ Fixed 2026-12-06: "It's 0 today", and "Set" for any count.
- ~~Days left disagree: 71 in the CLI, 72 in the app.~~ Fixed 2026-12-06: one local day (`localDay`, `daysLeft` in `src/core/dates.ts`) on every surface.
- ~~A pull request Tract opened never counts as published when it merges, so "Tell people what you shipped" comes straight back.~~ Fixed 2026-12-06: the person's gh is asked (cached five minutes per pull request) when copy is read; merged publishes the copy, closed says so.
- ~~Dismissing isn't atomic, and a rule said "Dismissed 5 times" for 3 signals.~~ Fixed 2026-12-06: one transaction, and each signal counts once toward its reason.
- ~~At 100 products the home took 6.6–7.8 s and `/api/state` 4.9–5.9 s, any edit refetched 1.1 MB, and `get_portfolio` was 852–919 KB.~~ Fixed 2026-12-06 (docs/evaluation/hundred.md, "After"): each product's row and decisions are kept and recomputed only when what they read changes (home 18 ms warm, 7.4 s once cold); the app reads the menu without people (35 KB) and, after a change, only that product's row (3 KB); `get_portfolio` is compact and paged (20 KB), `get_architecture` returns the latest few results, requests and history unless asked (22 KB however busy).
- ~~972 decisions with no grouping; killed bets near the top with "Bring it back" as Enter.~~ Fixed 2026-12-06: one decision per shape across products (15 rows for 1,052 decisions); "Check facts on every commit" is one step for the products you tick; a killed bet waits on nothing.
- ~~No portfolio spend cap; pulls one at a time.~~ Fixed 2026-12-06: one daily budget ($5 default, on the home and `tract budget`) caps every agent run of every kind (`src/canvas/budget.ts`, `agent_spend`); pulls run four at a time and stop when it's spent.
- ~~An agent on one product can read any product's people.~~ Fixed 2026-12-06: each MCP connection is bound to one product (the run's, the repo it runs in, or the first it reads) and refuses other products' finds, relationships, recipients and quoted words, unless the person grouped them with `tract share` (`src/mcp/scope.ts`).
- ~~A burst of 15 nudges went through the store as 15 saves.~~ Fixed 2026-12-06: edits made while a save is in flight go out together as the next one.

## Count it (2026-12-06)

Piece 1 of [the evaluation synthesis](./evaluation/README.md), from [Buffalo Projects](./evaluation/buffalo-projects.md)
and [100 businesses](./evaluation/hundred.md). Tests: `tests/binding.test.ts`. Screenshots: [shots/count-it](./evaluation/shots/count-it/).
- ~~A weekly target is summed: 5 weeks of 100 visits "pass" 500 weekly visitors.~~ A rate is judged per
  week, on the latest full week or the average of the last four; the chance is that the judged week reaches
  the target (`paceOf`, `ratePace` in `src/core/bet.ts`). The 5×100 case is "less than 1 in 50".
- ~~A bet's number is read from its words on every read, with no way to say what counts or from where.~~
  The bet's `binding` in the `.tract` file says what counts (kinds, a tool's event, or products with
  results), how, per week or not, from which source (a granted tool, or "you"), and the unit words. Without
  one, the words stand in, through the same code.
- ~~"Not measured", silently.~~ Tract proposes the binding and its source from the bet's words, the
  product's code (`src/truth/codetools.ts`: Stripe, PostHog, Google Analytics, Cal.com…) and what's granted
  or connected. When nothing granted can see it, the bet card and the count decision name the smallest
  step: "Add PostHog to buffaloprojects.com", "Grant Stripe to RodentRadar". Counting by hand is one click.
- ~~Bookings, calls, donations and listings never count; "Subscribers" counts payments; "MRR" sums every
  payment ever.~~ New outcome kinds booking, call, donation (with an amount), listing and subscriber.
  Outcomes carry `key` (the tool's anonymous id: a visitor, a subscription) and `event` (migration 7), so
  people count once, returning visitors are people seen in two or more weeks, and MRR is each active
  subscription's latest payment (a payment older than 35 days or cancelled drops out).
- ~~"If fewer than 500 weekly visitors pay, I stop", and "Count your first sale" ticks with nothing counted.~~
  A bet whose unit isn't money reads "I'm betting … if there are fewer than 500 weekly visitors, I stop."
  Getting started says "Count your first visitor" (the bet's own unit) and ticks only once a count exists.
  "+ 1" is gone where it doesn't fit (visits, rates, money); a rate says "of 500 a week" everywhere.
- Open: returning visitors and MRR need the pull to record `key`s; the results prompt asks for them, but no
  real pull has run against PostHog or Stripe yet. PostHog's part is below; its project has no events yet.

## PostHog reads (2026-12-06)

ADR [0018](./adr/0018-per-server-read-policy.md). Tests: `tests/readpolicy.test.ts`, `tests/runner.test.ts`, and the
live `tests/posthog.smoke.test.ts` (`TRACT_SMOKE=1`).
- ~~PostHog can't be granted: its one `exec` tool can read or delete, so the name filter refuses it.~~ A read
  policy holds `exec` to `help`, `tools`, `search`, `info`, `schema`, `learn`, and `call` of 19 read tools
  (trends, funnels, retention, stickiness, lifecycle, paths, web stats, the data schema, projects, insights,
  dashboards, actions, event definitions). `execute-sql` runs one SELECT or WITH statement, with no writes,
  no person properties and no emails. `--confirm`, every create, update, delete and switch, the `-actors`
  lists of people, and more than one command are refused. The runner checks the command in both its
  PreToolUse hook and canUseTool, for every run kind.
- PostHog is granted like any tool, by the person, per product. Its row in Tools says what it can read.
- ~~A pull through PostHog would have to learn PostHog's tools first.~~ The results prompt gives it three
  ready reads, each checked against HogQL on the real project: visitors per ref and day ("site" for no ref);
  each visitor once a week by PostHog's anonymous `distinct_id` (the outcome's `key`) when the bet counts
  people or returning visitors and there are 60 or fewer; else each week's own returning count. Never an email.
- Count it already proposes PostHog when the code loads posthog-js ("Grant PostHog to buffalo-projects").
- ~~Every run with a connector granted loaded all of the person's claude.ai connectors: 14 of them, 413k
  tokens of tool definitions, so a $0.10 pull cost $0.44 on its first turn and blew its cap.~~ A run now denies
  every connector it wasn't given (`deniedMcpServers`): 6.4k tokens. The live smoke read PostHog's event list
  and had a delete refused before it reached PostHog, for $0.08.
- Open: no real pull has counted a visitor yet (the project has no events). A query tool's breakdown by a
  person property isn't read by the SQL rule; the prompt and `record_outcome`'s no-email check cover it.

## Round 2 fixes (2026-12-06)

From [round 2](./evaluation/round-2.md), "Tract should fix". Tests: `tests/execute.test.ts`, `tests/codetools.test.ts`,
`tests/reddit.test.ts`, `tests/runner.test.ts`.
- ~~"Numbers backed" reads "$295," as a figure and blocks RodentRadar's reply, with no override.~~ A figure's
  commas sit only between groups of three digits, and its point only before more digits, so a comma, full
  stop, semicolon, colon, bracket or quote after it is left off. "1,000" and "$1,295.50" still read whole.
  The test runs the drafted Brownstoner reply word for word against its two facts.
- ~~Count it told Buffalo "Grant Vercel", and before that "Add PostHog" while PostHog couldn't be read.~~ A
  site's visits, returning visitors, events and signups are proposed only from a tool the site loads: a
  connected Vercel can't count a site Firebase serves. Buffalo gets "Add PostHog to buffaloprojects.com"
  (Google Analytics is on it, and nothing here reads GA) until its code loads posthog-js, then "Grant PostHog".
- ~~The code scan matches substrings: "implausible" is Plausible, a `"stripe"` provider name is a checkout,
  and Tract "uses" all 21 tools.~~ `src/truth/codetools.ts` reads what the code does: a dependency in a
  package.json, a script's address, an import, an SDK call (`\Stripe\Checkout`). Tests, fixtures,
  integrations (code that reaches other people's accounts) and a file using four or more tools (a list of
  them) don't count. It also reads the host from deploy config (vercel.json, apphosting.yaml, firebase.json
  hosting, netlify.toml, wrangler, fly, render), and Vercel Web Analytics counts only when Vercel serves the
  site or no other host is configured. On the round-2 clones: RodentRadar Stripe and Google Analytics;
  Buffalo Google Analytics, Supabase and Firebase on Firebase App Hosting; Tract none.
- ~~Research runs can't read Reddit, so two of three find runs found nobody.~~ Reddit refuses unsigned
  requests from this machine (403 on every `.json` endpoint) and old.reddit.com redirects to a login, so
  allowing WebFetch there wouldn't help. Board runs get two read-only tools from an in-process server
  (`src/signal/reddit.ts`): search recent threads in up to five named subreddits, and read one thread with
  its comments. Each tries Reddit's public JSON first, then Arctic Shift (a public archive, hours behind;
  its title search is retried, then its newest posts are matched by hand), then PullPush (older, steady).
  Only threads from the last 90 days come back, and an older thread is marked "don't answer it". Their
  output goes through the untrusted-content hook. A real run capped at $0.15 searched r/pestcontrol, read a
  thread and recorded two people for $0.06 (an earlier run, before the retries, found the archive busy: $0.14).
- ~~`begin_run` is blocked in every in-app run.~~ Board runs may call it: it only names the run their writes
  are grouped under. Writes that carry the request id were already grouped under the ask.
- Open: Reddit-wide search (no subreddit) works only where Reddit answers directly; elsewhere the agent is
  told to find the subreddits with WebSearch first. The archives are third-party services with no promise
  of uptime. Non-site counts (a Stripe payment) still say "Grant Stripe" when no Stripe connector exists.
