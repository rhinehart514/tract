# Tract's architecture

The target architecture, decided 2026-12-06. This file is the authority on where Tract is going. The
code doesn't match it yet, and the last section says what changes first. Explorations that led here are
in [docs/explorations](./explorations). Decisions are recorded in [docs/adr](./adr).

## What Tract is

An environment where people and agents work on the same commercial objects to research, decide, make,
ship and learn. It's built first for a studio running many products ([0015](./adr/0015-studio-first.md)).
Every commercial domain is a way of looking at one small set of shared objects, not a module with its own
data.

**Where it runs** ([0048](./adr/0048-hosted-and-the-business-stays-theirs.md)): a hosted application that never requires
people to surrender their business data. Cofork owns the protocol for operating businesses, not the underlying data.
Hosted first, built so that connected and self-hosted don't need a rebuild. How the hosted one works is in
[hosted.md](./hosted.md).

## Three tensions it has to resolve

1. **Feedback is slow.** Code gets a compiler and tests in seconds. Commercial work hears back days or
   weeks later, and noisily. Tract answers this with three speeds of feedback, all wired to the objects
   that caused them:
   - **Instant:** proof checks, rule checks and deterministic math (`tract check`, `tract ci`).
   - **Days:** leading numbers such as clicks, replies and installs, arriving by ref.
   - **Weeks:** revenue and retention, compared against the bet's forecast.
2. **Nine domains, one kernel.** Six object kinds carry every domain ([0012](./adr/0012-one-kernel-shared-objects.md)).
3. **One product's depth, many businesses' learning.** Strategy lives with each product's code. What's
   shared and personal lives in one Postgres that can span the studio ([0011](./adr/0011-strategy-in-git-the-rest-in-postgres.md)).

## The kernel

| Object | What it is | Lives in |
|---|---|---|
| **Subject** | A real thing with stable ids and merge history: a product, a market, a rival, a group of buyers, a channel, a customer account, a person | `.tract` for non-people; Postgres for people and accounts |
| **Evidence** | Immutable and dated: a page snapshot, a quote, a reading, a Stripe event, a code check. Never overwritten | Postgres, content-hashed |
| **Claim** | An interpreted statement with proof (code or evidence), `valid_from`, `valid_to`, confidence and who made it. Kinds: fact, belief about the market, assumption, locked decision | `.tract` |
| **Asset** | Copy and other market-facing work, built from claims and named values | `.tract`; published into the repo |
| **Bet** | A move: the claims it rests on, its assets, its channel, a target number, a forecast and a stop rule. A GTM's arms are bets on different offers | `.tract` |
| **Outcome** | A measured result tied to its bet, asset and subject by ref | Postgres for rows; `.tract` for totals with no people in them |

**Links** between objects are typed and time-bounded ("competes with since March").

**Offers and audiences are components.** Each GTM uses them with overrides
([0013](./adr/0013-an-offer-per-gtm.md)). Prices and facts are named values that copy refers to. Cards on
the board, rows in a table and sentences in copy all **reference** objects; none of them owns data.

**How each domain uses the kernel:**

| Domain | What it does with the objects |
|---|---|
| Research | Gathers evidence; creates and updates subjects and claims |
| Strategy | Locks the claims that matter (buyer, promise, price, differentiation) and picks bets |
| Distribution | Channel subjects, their cost and reach, and the assets placed on them |
| Creative | Assets bound to locked claims and verified facts |
| Revenue and Customers | Account subjects, their evidence and outcomes; relationship state derived, never typed ([0014](./adr/0014-outcomes-and-relationships-return.md)) |
| Experiments and Performance | Bets move through draft, live, measured, kept or killed. Outcomes against forecasts raise or lower a claim's confidence |
| Portfolio | Queries across every product's objects; patterns that worked move to products with a similar buyer |

## Engines, each built once

| Engine | Does | Built on |
|---|---|---|
| Proof | Any claim with proof has a status. When the proof changes, everything that relies on it is flagged | Today's anchors and locks, extended to evidence |
| Time | Supersede, never overwrite. Any object's history; compare any two dates | `valid_from`, `valid_to`, `expired_at` (Graphiti's fields) |
| Math | All numbers come from pure TypeScript in `src/core`: unit economics, a bet's chance of passing, thresholds. Agents propose assumptions, code computes | `src/core/chance.ts` (a bet's chance of passing); unit economics and assumptions are next |
| Attribution | Refs on every link and payment; outcomes land on the objects that caused them | `src/core/ref.ts`, Stripe `client_reference_id` |
| Safety | Web and inbound content is tagged untrusted and cleaned before a model sees it. Agents propose; every yes says what it touches ([0010](./adr/0010-a-yes-through-your-own-accounts.md)) | Agent SDK hooks: PostToolUse rewrite, PreToolUse defer |
| Memory | What's reusable (channel results, buyer objections, structures that worked) separated from one product's state. Every record that crosses products carries a **scope** (universal, category, channel or company) and a **decay clock** (observed date and sample size). Agents weight old or narrow learnings down and run Verify before a new bet rests on one | Postgres plus pgvector embeddings |

## The distribution index

A Context7 for distribution ([0016](./adr/0016-distribution-index.md)). Coding agents got better once they
could pull current library docs instead of guessing. Commercial agents fail the same way: they don't know
how a channel works this month. The index is a versioned, structured, agent-readable record of each
channel:

- **Mechanics and rules:** limits, formats, submission steps, community rules, deliverability thresholds,
  and what ranking or review requires. Each entry has a source and the date it was checked. Today's six
  hard-coded channels in `src/core/channels.ts` are the seed. Bluesky's limit there was out of date
  (coded as 280; Bluesky takes 300), which is exactly the problem the index solves. Seeded in
  `src/core/distribution.ts` and served by `get_channels` and `tract channels`.
- **Bindings:** which MCP server, CLI or API acts on or measures the channel, with its auth scopes, rate
  limits and unit costs.
- **What happened:** cost floors, bounce rates and conversion from the studio's own outcomes. Each entry
  has a scope and a decay clock (see Memory below).

Agents query it the way they query Context7: resolve a channel, then ask about it. It's served over Tract's
MCP. Public mechanics and bindings are a shared, versioned dataset that can later be published as its own
MCP server and become a way people find Tract. The studio's observed results live in Postgres and never
leave the studio unless it opts in.

## Runtime operations

Six operations, each with a deterministic half that code owns and a judgment half that agents own. Every
operation takes and returns kernel objects and can read the distribution index. These are the contracts
under the thirteen interactions people see.

| Operation | Code owns | Agent owns | Person's interactions it serves |
|---|---|---|---|
| Discover | Cache lookup, spend cap, storing raw evidence | Choosing angles and sources, filtering noise | ask |
| Expand | Following links, deduplicating by stable id | Finding adjacent rivals, audiences, channels | open, connect |
| Compare | Aligning fields, numeric diffs, unit math | Naming the gaps and trade-offs | compare, fork |
| Verify | Proof freshness, code parity, receipt links | Hunting for contradicting evidence | check |
| Monitor | Scheduled fetch, diffing, routing | Judging whether a change matters | watch |
| Synthesize | Keeping every citation on every output | Forming a thesis, an angle, a bet, copy | make |

Select, edit, decide, publish and history are the person's own interactions. Decide and publish are never
agent operations (0010).

Work emerges from composition, not from features. One example: Monitor (a rival's pricing), plus Discover
(searches for alternatives), plus Compare (against your facts), plus the index (search ad cost and rules).
Together they produce a staged acquisition bet. No "competitor price rise" feature was ever written.

## Layers

```mermaid
flowchart TB
    S["Surfaces: canvas and portfolio app · tract CLI · MCP server · coding-agent hooks and PRs"]
    A["Agents: collaborators on the selection · background watchers · verifiers (Agent SDK, 0009)"]
    E["Kernel and engines: six objects · proof · time · math · attribution · safety · memory"]
    D["Storage: .tract file in each repo (git) · Postgres (PGlite alone, shared for a studio)"]
    X["Outside: the person's connectors through a per-server trust policy · sources · places work ships"]
    S --> A --> E --> D
    E --> X
```

**Surfaces.** Every operation works from the CLI and MCP before it gets a button. The app is a client of
the same core ([AGENTS.md](../AGENTS.md) already keeps business logic out of React). MCP results are
typed (`outputSchema`, `structuredContent`), with objects exposed as resources an agent can subscribe to.

**Agents** have these roles, all on the Agent SDK:
- **Collaborators** work on the person's selection.
- **Watchers** run on a schedule, write evidence and surface only material changes.
- **Verifiers** run deterministic checks, plus an adversarial pass that looks for missing stop rules and
  counter-evidence.
- **Builders** change the product's own code when that's the lever for a bet. They work in a fresh
  worktree with edits held inside it and a shell limited to git and the repo's tests, and hand back a
  pull request; the person's merge is the yes (ADR 0010). Agents may propose one; only the person
  starts it. Landed 2026-12-06 (`src/canvas/changes.ts`).
- **Provers** are the verifiers' code half: they look for the line of code behind each fact only docs
  back, and Tract checks the phrase before proposing it. Only a fact the code contradicts reaches the
  person as a call. Landed 2026-12-06 (`src/canvas/proving.ts`).

**Outside.** Tract builds no integrations of its own. It uses the person's connectors under a per-server
trust policy, which replaces the name filter. Sources are optional and come through the person's keys:
Firecrawl, Exa, DataForSEO, Similarweb, SEC EDGAR, Context7. The free layer comes first:
- Playwright `ariaSnapshot` for pages
- local embeddings
- PostHog's query API
- Search Console

Work ships as pull requests, Gmail drafts, Stripe drafts and prefilled posts.

## The experience

Since [adr 0042](./adr/0042-signals-flows-and-wakes.md) the board screen is gone. The app is one screen at every
depth ([adr 0035](./adr/0035-one-screen-at-every-depth.md)) with the morning list as home, and flows drawn and
turned on beside it; signals, flows and wakes are protocol kinds (`src/env`). The app reads and acts through
`look` and `say`; its own `/api` routes cover only the list of products, settings, starting and recovering.
What follows about the board is the decision as it was in 2026, kept for what its data still means.

Recorded in [explorations/ux](./explorations/ux/README.md), direction 2 with direction 4's portfolio:

- **A product opens on one board in five sections** (Market, Product, Presence, Distribution, Growth),
  laid out as a bento of soft regions ([adr 0022](./adr/0022-sections-are-regions.md)); each card shows what Tract read from it at a glance, its panel shows the detail
  with proof under every sentence, and every card has four capabilities (Observe, Explore, Execute,
  Measure). The pen.dev look ([adr 0019](./adr/0019-one-board-five-sections.md)).
- **The board is the workflow, not the market.** A card's list holds its rows (the finds pinned to
  it), shown as a count and opened as a table. Claude fills a list on a schedule once the person says
  what belongs on it and turns its job on, and links say how many got through
  ([adr 0020](./adr/0020-the-board-is-the-workflow.md)).
- **Each section says how it's doing:** a band with its lead number and how much of it is measured,
  opening the section's numbers, steps, blind spots and Explore / Observe / Measure. Start asks
  whether you're already selling; if so, Claude reads what's already out there onto the board
  ([adr 0021](./adr/0021-sections-say-how-they-are-doing.md)).
- **Across products:** a ranked list of decisions above a portfolio table.
- **Thirteen interactions work on every object:** select, open, edit, connect, compare, ask, make,
  check, watch, fork, decide, history, publish.
- **Selection is the agent's scope.**
- **One history:** you can scrub it, and change shows on the objects themselves.
- **Agent edits appear as tracked changes.**
- **The coding agent takes part** through hooks, the status line and PRs.

## Rules that keep it small

1. **Headless first.** A capability exists in the CLI and MCP before it has a button.
2. **One kernel.** No new schema for a domain unless it can't be expressed with the six objects.
3. **Every number has a trail.** It cites evidence or an assumption, and unsourced numbers fail
   `tract check`.
4. **Subtraction beats configuration.** Fix defaults and agent composition before adding settings.
5. **Own the model, the checks and the review; rent the pipes.**
6. **A locked core and a fluid shell** ([0017](./adr/0017-locked-core-fluid-shell.md)).
   - **The core is small and strict:** the kernel schema, the store interface, invariants, the math, the
     safety gates, the six operation contracts, and the CLI and MCP contracts. It's guarded by strict
     types, zod, unit tests and lint boundaries.
   - **The shell can be generated fast and thrown away:** views, adapters, and domain playbooks as
     Markdown skills.
   - **Views are lenses over objects.** Changing a view never changes stored data.

## Adopted from the outside proposal, and what changed

The six-object kernel, the engines, the layers, the three agent roles and the five rules come from a
proposal written without access to the code. They're adopted with these changes:

- **Claim, not Belief; Asset, not Artifact.** Those names already exist in the code and glossary, and
  plain words matter (0004).
- **One `.tract` file, not a `.tract/` folder.** ADR 0007 chose one file on purpose, so coding agents
  don't grep strategy during unrelated work. Revisit only if the file gets too large to review.
- **Evidence isn't a rebuildable cache.** A page snapshot is a point in time; deleting it loses history.
  It lives in Postgres, not a disposable local cache.
- **No separate portfolio index.** The studio's shared Postgres is the rollup, which fits the team-scale
  decision.
- **Rollback doesn't exist for a send.** The gate states what can't be undone instead.
- **A second outside proposal (2026-12-06) is adopted:** the distribution index, the six runtime
  operations, the locked core and fluid shell, and scope and decay on cross-product learning. Its storage
  line (`node:sqlite` plus syncing content-addressed blobs between studio machines) isn't adopted. It
  conflicts with 0011, where a studio shares one Postgres. A `WorkspaceStore` interface in the core keeps
  that choice swappable.
- **WebMCP is experimental** (behind a Chromium flag, per Playwright's notes). The canvas exposes
  selection over Tract's own MCP first.

## What changes first

A sequence of foundations, each keeping today's entry points: MCP tool names, routes, the CLI and the
file.

1. **The Agent SDK runner** (0009): structured results, spend caps, recorded cost, safety hooks. Built
   2026-12-06 in `src/canvas/runner.ts`.
2. **Postgres through PGlite** (0011). Built 2026-12-06: the `WorkspaceStore` interface in
   `src/core/store.ts` (async; a studio's shared Postgres can implement it later), PGlite behind it
   (`src/shared/store.ts`), the schema as numbered migrations (`src/shared/schema.ts`) with evidence's
   immutability as triggers, pgvector and an `embeddings` table nothing uses yet. One host process owns
   the PGlite folder and the server, CLI, `tract mcp` and the hook reach it over a local socket
   (`src/shared/storehost.ts`); it starts on first use and stops when idle. The old SQLite file moves in
   once, on first start, in one transaction with counts checked, and is left untouched as the backup
   (`src/shared/import.ts`; `tract store export` writes it back out). The live feed listens to
   Postgres's NOTIFY instead of polling SQLite.
3. **Evidence:** immutable, with url proof fingerprinting content. `add_signal` and previews write it.
   Built 2026-12-06: `src/signal/evidence.ts`, page snapshots in `src/signal/previews.ts`,
   `get_evidence`. In Postgres since step 2.
4. **Claims with time, confidence and authorship;** supersede instead of delete. Built 2026-12-06 in the
   `.tract` file: `kind`, `since`, `by`, `confidence` and `was` on each claim (`valid_from` and `valid_to`
   are written `since` and `until`), dropped claims in `dropped`, `propose_claim_change`, briefs kept as
   beliefs, `tract facts --history <id>`, and a typed `get_offer`.
5. **Subjects with stable ids.** Audiences and rivals become shared objects that cards reference. This
   also fixes copy being checked against the "default" audience. Built 2026-12-06 in the `.tract` file:
   `subjects` (audience, rival, channel, market, partner) with external ids (domain, channel id) and
   `mergedFrom`; the offer's audiences, audience, competitor and partner cards, surfaces' `audience`, rule
   scopes and claims all reference subject ids; `src/core/subjects.ts`, `get_subjects`,
   `propose_same_subject`, `tract subjects [merge]`. Rivals join company entities by domain at read time.
6. **Outcomes by ref,** and relationship state. Started 2026-12-06 ahead of step 2: refs on every link that
   leaves (and `client_reference_id` on Stripe Payment Links), outcome rows with no people in them in
   `signal_outcomes` (in Postgres since step 2), `record_outcome` and `get_outcomes`, a Haiku
   pull over the person's granted read-only tools (once a day while Tract is open, within $0.25 a day per
   product, `src/canvas/schedule.ts`), and the bet's count filled in from them.
   Relationship state built 2026-12-06: a relationship per person or company per product, derived on read
   by one pure function (`src/core/relationships.ts`) from evidence that already exists: their signals
   (asked), copy delivered to their address or replies answering their signal (told), results a tool tied
   to them (tried on a sign-up or install, paid on a payment, left on a `cancel` after the last payment),
   and quiet after 30 days with nothing new. Each stage lists its evidence. The only thing stored is what
   can't be recomputed: which person a result was, when the tool said who (`record_outcome`'s `who`,
   matched to an entity locally, in `signal_outcome_people`); the result row stays free of people. "You
   asked, we shipped": when a commit or copy that went out names a theme people at "asked" asked about,
   they become one ranked decision ("3 people asked for csv export. It shipped"), in place of a find each;
   Claude drafts one email filled in for each through `suggest_asset`, and the person approves the
   template after a sample (0010) and sends each. Read through `look` (kind person),
   `tract people` and a counts-only line on the portfolio row that opens the list. Nothing about a person
   reaches a `.tract` file or a committed path; a test runs the whole flow and scans for it.
7. **The math module,** and assumptions. Started with a bet's chance of passing (`src/core/chance.ts`).
8. **Components and named values;** an offer per GTM. Built 2026-12-06: each GTM page can set its own
   promise, groups of buyers (subject ids), price and offer line over the product's (`pages[].offer`, a
   base `price`; `src/core/offers.ts`), copy on a GTM is checked against that GTM's offer and its groups'
   rules, `fork_gtm` takes the offer with it, and Compare shows and edits each GTM's. Copy names facts and
   offer lines as named values (`{fact-id}`, `{price}`, `{price.<gtm>}`) that stay references and render
   when read, checked, published or sent; an approval keeps what each said, so a change asks for a fresh
   look. A template is approved once after a sample, with every item still checked; and copy can publish as
   a pull request through the person's own `gh` (`src/truth/pullrequest.ts`).
9. **The canvas of real things and the portfolio table.** Started 2026-12-06 with the portfolio home:
   the app opens on one ranked list of decisions across every product (`src/core/decide.ts`: what each
   unblocks, how soon its bet ends) over the products table; each Inbox and the phone deck read the same
   list; until a bet's first count, its row and board lead with the next decision. `tract status` and a
   typed `get_portfolio` give the same list. The canvas of real things built 2026-12-06: a product
   opened on its pages, each shown as a picture taken with Playwright's
   Chromium when its snapshot is (`src/signal/shots.ts`, the `page_shots` table: a small JPEG, content
   hashed, never changed, like evidence; without a browser the page shows its link preview and says
   so). Every sentence on a page that states a fact is listed under it with its proof, read from the
   page's text in its latest snapshot (`src/core/things.ts`); selecting one opens where it's said,
   what proves it and when, and It's true, fix the wording, or drop it. Audiences show in their own
   words, rivals with what changed between their last two snapshots, and copy waiting on you as the
   real draft. Claude's new words for a fact and its suggested copy show in place as tracked changes
   with Keep edit and Undo. Until the bet's first count the canvas leads with the next decision. Where
   you put things is kept per product; the board of strategy cards stays as the Map. A fact only you
   can vouch for asks for your yes again after 90 days (`reconfirmDue` in `src/core/decide.ts`).
   On 2026-12-07 the canvas of real things folded into the board ([adr 0019](./adr/0019-one-board-five-sections.md)):
   one canvas in five sections, the real things' glance on each card and their detail in its panel
   (`views/things/Live.tsx`); the Things view is gone,
   and so is the board (adr 0042).
   Of the thirteen interactions, select (and multi-select), open, ask (the selection is sent with the
   request), check and history work on the canvas; edit, connect, compare, make, watch, fork, decide
   and publish are still to come there.

## Not decided yet

- How Tract is priced, and whether it's sold.
- Which company's computers hosted Cofork runs on, and how people sign in to it.
- Whether the `.tract` file splits when it grows.
- The per-server trust policy itself, beyond the read policy for catch-all connectors
  ([0018](./adr/0018-per-server-read-policy.md)). It's a security rule and needs its own yes.
- Products before code, killing a product as one step, and a business level above products. All three
  are out of scope for now (0015).
