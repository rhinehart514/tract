# Exploration: research

Explored with [the method](../exploration.md). Section 1 of [the product map](../product-map.md).

## The answer, in short

Research doesn't produce a market model, a report or a page. It produces three things, all attached to
what Tract already has:

1. **Proof for what we believe about the market.** Beliefs like "landlords pay $200–400 for this", "rival
   X has no offline mode" or the bet's "what has to be true" become claims with outside proof: quotes,
   dated page snapshots, readings. They go stale when the evidence ages or contradicts them, the same way
   facts go stale when their code changes. Copy and bets built on a stale belief get flagged.
2. **A record of what was tried and what happened.** Every piece that went out stores its audience,
   channel, format, the claims it used, its timing, its agent cost, the person's minutes on it, and its
   result by ref. No people in it. This is the asset that compounds across products, and it can't be
   bought or searched for later.
3. **Delivery into the work.** The right evidence reaches the agent or person at the moment of a
   decision: the coding agent opening a file, the agent drafting copy, the weekly call. Nobody opens
   research.

A view of a market ("who's in it, what they pay") is generated when someone asks for it, from 1 and 2,
and cached with an expiry. It's never a source of truth.

**Status:** recommended. All five explorers reached it independently. It waits on the three calls at the
end of this doc.

## How this round ran

Five agents explored independently, one lens each, following the method:
- first principles and paradigm
- agent-native interaction
- economics and portfolio compounding
- external infrastructure, checked through Context7
- desirability and red team

The hypothesis they tested was that Research maintains a living model of each market. All five rejected
it as a separate object, and all five landed on the same alternative.

Why the model lost:
- **Public market facts are cheap to rebuild and go stale fast.** An agent re-gathers who's in a market
  and their prices in minutes. Storing a synthesized version adds upkeep and confident, stale answers.
- **"What they pay" and "what moves them" can't be verified** for small markets. An agent would fill the
  gaps with unsourced text. That's the first thing in Tract with no proof behind it.
- **It duplicates what exists.** The board already holds audiences, needs, places, competitors and
  partners, with evidence attached per card. The offer and the shared buyer already live in Product
  Truth. A second model adds a concept and removes none.
- **What's actually scarce is first-party.** The founder's outcomes, their calls, and buyers' exact words
  only come from doing the work.

## Corrections to what we thought existed

Checked in the code during this round:

- **Competitor page snapshots are gone.** The `market_snapshots` table was dropped in the v4 migration
  (`src/shared/db.ts`). `src/signal/previews.ts` only caches a page's title, description and image. The
  Live Signal glossary still defines "market snapshot".
- **The read-only filter blocks research tools** (`isReadOnly` in `src/signal/connectors.ts`). Tool names
  like `web_search_exa`, `firecrawl_scrape`, `perplexity_ask` and `search_issues` are rejected. "web" and
  "issue" are treated as unsafe, and "scrape" and "ask" aren't treated as reads. `firecrawl_search` and
  `get_posts` pass. (The Exa and Perplexity names are typical names, not checked against their servers.)
- **Nothing runs on a schedule.** The only timers are in `src/cli.ts` and `src/server/live.ts`.
- **Agent runs have no spend cap and no recorded cost.** They're capped at 6 minutes (`src/canvas/runner.ts`).
- **The MCP server logs writes, not reads** (`src/mcp/server.ts`). We can't measure how often agents
  reuse stored evidence.
- **`get_signals` returns the 50 strongest open signals,** with no sense of relevance or age. `get_architecture`
  returns the whole workspace.
- **Evidence doesn't carry across products.** Signals are unique per product and link, so the same
  evidence is filed again for each product. Audiences are free text, so product A's buyer can't be matched
  to product B's. Readings don't record what produced them.
- **Signals never expire,** and their strength never decays.
- **Results by ref have nowhere to land.** The `results` table was dropped in v3 (`src/shared/db.ts`),
  so the path ADR 0005 describes no longer exists. Found in the second round
  ([research-opportunity.md](./research-opportunity.md)).

## Ideas, by horizon

| Idea | Level | Horizon | Where it stands |
|---|---|---|---|
| Let research tools through the read-only filter: add scrape, ask, crawl as reads; stop treating "web" and "issue" as unsafe whole words | Functional | H1 | Near-term: `src/signal/connectors.ts` |
| Record every run's cost and the person's minutes on it. Without this, human minutes per outcome can't be measured | Economic | H1 | Near-term: Agent SDK `total_cost_usd` and `maxBudgetUsd`, the `runs` and `clicks` tables |
| Evidence expires by kind (about 14 days for a community post, 30 for a person, 90 for a market fact). Agents see "already known, as of" before searching again | Functional | H1 | Near-term: `observed_at` exists |
| Log what agents read, so unused evidence can be dropped and reuse can be measured | Systemic | H1 | Near-term: `run()` in `src/mcp/server.ts` |
| One `get_context` read tool: given a product plus a file path, card, audience or task, return a short ranked bundle with ids. It replaces whole-workspace dumps | Experiential | H1 | Near-term: claim anchors map file to fact, `link_evidence` maps fact to evidence |
| The gate shows grouped asks that come with finished work ("14 asked for offline mode: it shipped, here are the replies and a post"), not one row per finding | Experiential | H1 | Near-term: signal `themes`, Gate in `src/app.ts` |
| Beliefs about the market become claims with outside proof that go stale. The bet's "what has to be true" shows evidence for and against | Systemic | H2 | Near-term: `Claim` and its `url` anchor kind, the stale-fact alert path |
| Copy that compares you to a rival ("cheaper than", "only") can't be approved without a dated snapshot of the rival's page as proof | Systemic | H2 | Near-term: page change tracking (Firecrawl, or our own), the claim checks |
| Re-checks come from the claims. Every outside claim implies how it stays true, the way code facts re-check on commit. Money is spent only where a decision is waiting, and a re-check that changed nothing in 30 days pauses itself | Economic | H2 | Near-term: replaces a free-standing `monitors:` block |
| Push context into coding agents: a Claude Code hook on Read and Edit runs `tract context --path`, and the result lands in the agent's context with no tool call | Experiential | H2 | Near-term: `additionalContext` in Claude Code hooks (checked through Context7), installed by `tract setup` |
| Catch-up gets an "outside since you last looked" step: "Rival X went to $19 on Tuesday. Your page says you're cheaper. Here's the edit" | Experiential | H2 | Near-term: `web/src/views/board/CatchUp.tsx` |
| When an agent's `get_context` comes back thin, it logs the question. Questions that repeat become re-checks with a budget. Research runs on what the work needed | Systemic | H2 | Near-term |
| The outcome record: audience type, channel, format, claims used, timing, cost, minutes, result by ref. No people fields, from day one | Economic | H2 | Near-term: ADR 0005, `suggest_asset` |
| A public "you asked, we shipped" changelog. Each entry links to the thread where someone asked, with replies waiting for a yes | Distribution | H2 | Near-term: changelog copy, grouped asks |
| A new product starts from a fork of the nearest existing one, matched by buyer, with what worked and didn't attached | Paradigm | H2 | Near-term: `fork_gtm`, `start_product` |
| Launch product 101 as a diff: "what we'd do differently from product 37, and why". You review only the differences | Paradigm | H3 | Longer-term. First step: the nearest-product fork; measure minutes to first approved copy against a blank start |
| Starting estimates per buyer type, channel and format, from the whole portfolio's outcome record | Paradigm | H3 | Longer-term. Needs: enough scored outcomes. First step: record which evidence ids each piece used, and join them to its results |
| Agents find their own sources: when a question can't be answered, search Smithery for it and show the top three verified servers with their read-only tool counts | Paradigm | H3 | Longer-term. Needs: a found server can be granted read-only without a person reading every tool. First step: the Smithery lookup, person turns one on |
| Opt-in sharing of outcome rows across businesses, in coarse bands, shown only when enough businesses contribute | Paradigm | H3 | Longer-term. Needs: a network, and a format nobody can be identified from. First step: keep the outcome record free of people |

## Deferred, and why

- **Predictions with a track record.** With a handful of outcomes per product the sample means nothing,
  and a shown track record would hurt trust. Revisit when the outcome record holds enough rows.
- **Experiments triggered by a rival's change.** They react to noise and carry legal risk. Replaced by
  "a comparison needs dated proof".
- **Agents proposing new sources.** Each proposal costs the person a decision. Cap it at about one a
  month when it ships.
- **Sharing across businesses.** Kept only as a design rule for now: the outcome record never holds
  people.
- **Scheduled research with no decision attached.** It spends money and attention without changing
  anything.

## Limits

**Domain:**
- Evidence goes stale.
- Claims about competitors have to be true.
- Consent and platform terms apply to scraping people. People found in public posts stay local and keep
  their source.
- Buyers' attention: replying to a months-old thread reads as spam, so asks need a recency cut.
- Small samples. One founder's products give noisy estimates.
- Confounding: later launches do better partly because the founder's own audience has grown. A falling
  cost per launch can't be credited to Tract without a comparison.

**Inherited:**
- Research as a section, report or phase.
- Re-checks a person has to set up.
- The name-based read-only filter.
- Signals stored per product.
- Free-text audiences.
- Readings with no record of what produced them.
- No schedule, no spend cap, no read logging.
- A local app can't receive webhooks, so pull-based sources come first. Exa search monitors require a
  webhook URL. Firecrawl diffs and the MCP Registry's `updated_since` don't.
- Runs only while the laptop is awake. Public-page checks could run in a GitHub Action, but people data
  stays local.

## Tests, in order

1. **Decision audit and head-to-head.** Take one product's last 15–20 decisions (bet calls, accepted
   proposals, approved copy) and sort what decided each one into public facts, buyers' words, outcomes
   and the founder's calls. Then run 10 upcoming drafts twice: once with stored evidence and outcomes,
   once researching fresh. Rate them blind.
   *Changes our mind if:* the stored side wins mainly on public market facts, or wins 7 of 10. That would
   mean a maintained market view beats rebuilding it.
2. **`get_context` behind a path hook, on Tract's own repo, for two weeks.** Count pushed evidence that
   shows up in what agents do: a cited signal id, a fact fix, a "built and never said" turning into copy.
   *Changes our mind if:* agents ignore it, in which case we keep one pull tool and put the effort into
   execution. If agents keep asking the same unanswered questions, a stored per-audience view gets a
   second look.
3. **Backtest across the portfolio.** Hide the most recent launch's results. One agent plans it from cold
   research, the other from the other products' evidence and outcomes. Score both against what happened,
   and time the approval.
   *Changes our mind if:* the stored side doesn't win. Then compounding doesn't hold at one founder's
   scale, and research should stay stateless and on demand.

## Calls waiting on Jacob

Each one changes a data shape or the person's own setup, so none can go ahead without a yes.

1. **Beliefs about the market become claims with outside proof.** This extends the `Claim` shape beyond
   code anchors, and the gate gets a new kind of stale item.
2. **Evidence stored once for the portfolio and linked to each product.** This changes the signals
   uniqueness rule (product plus link).
3. **`tract setup` installs a Claude Code hook** that pushes context on file reads and edits. This touches
   the person's Claude Code settings.
