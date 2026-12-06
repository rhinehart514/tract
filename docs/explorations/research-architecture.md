# Research architecture: brownfield audit and reconciliation

A proposed architecture for Research arrived from outside the codebase. It describes five primitives
(Entity, Observation, Claim, Link, Assumption), a lifecycle, nine research areas, MCP adapters, a
pen.dev-style workspace, and a line between deterministic code and AI. It asked for a four-point audit of
what Tract already has before anything changes.

This doc is that audit, checked in the code (December 2026), followed by how the proposal maps onto
Tract, where it needs adapting, and where Research should go next. Nothing has been implemented. Read it
with [research.md](./research.md), [research-opportunity.md](./research-opportunity.md) and
[synthesis.md](./synthesis.md).

## 1. Brownfield audit

### Where facts die

These are places research ends up as text nobody can query, diff or recalculate, or gets overwritten.

| Where | What happens | File |
|---|---|---|
| Signals | Title, evidence and "why now" are free text. Any number, price or claim inside them can't be queried or recalculated. Signals are rows, but their content is prose | `signals` table, `src/shared/db.ts` |
| Quotes | A quote, a source string and an optional link. No date, no person or company, no audience. A buyer's words can't be found by who said them or when | `Quote` in `src/core/types.ts` |
| Briefs | Claude's read on a card. A new brief replaces the old one, so the history of what Claude concluded is lost | `briefs` in `src/truth/files.ts` |
| Agent threads | Research an agent does in answer to an ask lives in its steps and final text. It's stored, but as conversation | `agent_requests` in `src/shared/db.ts` |
| Card text | A card's label, "perception" and notes are free text, including a rival's positioning or a buyer's need | `ArchNode` in `src/core/types.ts` |
| Link previews | A page's title, description and image, fetched by hand-rolled regex and overwritten on refresh (`on conflict(url) do update`). The previous version is gone | `src/signal/previews.ts`, `surface_previews` |
| Competitor snapshots | Dropped in the v4 migration. Remaining rows were dumped to JSON beside the database | `migrateV4` in `src/shared/db.ts` |
| Web proof | A claim backed by a URL fingerprints the address, not the page, so it never goes stale | `readAnchor` in `src/truth/anchors.ts` |
| Prices | Facts whose id starts with `price.`. They're sentences, not numbers, so there's no math on them | `tract.tract`, `src/truth/*` |
| Readings | A number with a free-text label and a free-text source. Nothing records the query that produced it | `signal_readings` |
| Results by ref | The `results` table was dropped in v3, so outcomes have nowhere to land | `src/shared/db.ts` |

**What doesn't die:** facts proven by code. They have an anchor, a fingerprint lock, a confirmed date and
a status, and they're re-checked on every commit. That's the one place Tract already does what the
proposal asks for.

### What's duplicated

| Thing | Where it lives today | Linked? |
|---|---|---|
| Audiences | `Offer.audiences` (`{id, who}`), audience cards on the board, `ArchNode.audience` (a string), rule scopes (`audience:<id>`), the shared buyer in `you.tract` | No. Five representations, no shared id. Copy is always checked with `audience: "default"` (`src/app.ts`), so audience rules never apply |
| Competitors | Competitor cards on the board (with `url` and `perception`); companies in `entities` (unique `url`) | No join between a competitor card and a company entity |
| What buyers said | Quotes in the `.tract` file, signal evidence in SQLite, person entities | Three places for one kind of thing |
| Market numbers | Readings, the bet's hand-typed count and tally, price facts, number text on cards | Four places, no common unit or source |
| People and companies | `entities`, with an `owner_product` column, described as shared by every product | Partly. Shared by email or URL, but owned by one product |

There is no separate CRM, strategy or planning module with its own competitor or company records.
Duplication is inside Tract's own model, not across modules.

### Scrapers and wrappers that could go

- **`src/signal/previews.ts`.** About 40 lines that fetch a page and pull Open Graph tags with regular
  expressions. It's small and works, but it overwrites on refresh and can't render JavaScript. Replace it
  with an Observation written by a maintained extractor (Firecrawl, or the person's own browser tools),
  keeping every version.
- **The read-only name filter** (`isReadOnly` in `src/signal/connectors.ts`). It isn't a scraper, but
  it's a hand-built wrapper that guesses safety from words in tool names. It blocks PostHog's only tool
  (`exec`), Playwright snapshots, Firecrawl scrape, GitHub issue search and Stripe writes. Replace it
  with a per-server trust policy. That's a security rule, so it needs a yes.
- **Nothing else.** v3 and v4 already removed the outbound ledger, batches, results and market
  snapshots. Tract has no custom search index and no enrichment pipeline. On this point Tract is already
  lean.

### Blast radius

Everything that depends on today's research shapes. Any change should keep these working and swap the
model behind them.

| Kind | What depends on it |
|---|---|
| `.tract` file fields | `facts` (anchors, locks, statuses), `quotes`, `offer.audiences`, `board` nodes of kind audience, intent and competitor, `briefs`, `bet` |
| SQLite tables | `signals`, `entities`, `signal_readings`, `arch_evidence`, `surface_previews`, `truth_claims_seen` |
| MCP tools | `add_signal`, `get_signals`, `link_evidence`, `record_reading`, `get_architecture`, `propose_architecture`, `get_offer`, `propose_fact_change`, `write_brief`, `suggest_asset` (checks copy against evidence). A test enforces that no tool name lets an agent approve, confirm or send (ADR 0001) |
| HTTP routes | `/api/signals/dismiss`, `/api/signals/:id/reopen`, `/api/previews`, `/api/products/:product/said` and `/said/:id`, `/architecture`, `/claims/:claim/confirm` |
| CLI | `tract facts`, `tract facts confirm`, `tract check`, `tract ci`, `tract hooks` |
| Screens | The Inbox's "Is this true?" and found items, the card's "What they said" box and evidence line, link previews on page cards, the checks pill |
| Habits | Confirming facts, dismissing a find as "not for us" (three times becomes a rule through `SignalsDismissed`), pasting what someone said onto a card, the commit hook failing on a changed fact |
| Events | `CodeClaimChanged`, `ClaimRevised`, `SignalsDismissed` |

The safe path is the one the proposal suggests: keep these entry points, change what's underneath
them. For example, `add_signal` keeps its name and inputs but writes an Observation and, optionally, a
Claim. `get_signals` keeps returning what it returns today.

## 2. The proposal mapped onto Tract

| Proposed primitive | What Tract has | Gap |
|---|---|---|
| **Entity** | `entities` (person, company, surface, query) and board nodes | No stable external IDs beyond URL and email (no ticker, CIK, app store ID). No merge history. Segments, categories, channels and regions aren't entities. Board nodes and entities aren't joined |
| **Observation** | Nothing immutable. Signals mix the raw thing with its interpretation, previews get overwritten, snapshots were dropped | The biggest gap. Without it, nothing else can be traced or superseded |
| **Claim** | Facts: anchor, fingerprint lock, confirmed date, status (verified, stale, removed, unverified), checked on commit. The strongest existing piece | No `valid_from` or `valid_to`, no confidence, no record of who made it (person or agent). Only code can prove one today |
| **Link** | Board edges, and `arch_evidence` (signal to card) | Untyped and not time-bounded. A card can't say "competes with since March" |
| **Assumption** | None. The bet's target is the closest thing | No commercial math anywhere: no CAC, payback, price sensitivity |

**Lifecycle.** The proposal's lifecycle is Observed, then Verified, Linked, Watched and Superseded.
Tract's claim statuses are unverified, verified, stale and removed. They map closely:

| Tract today | Proposed |
|---|---|
| unverified | Observed |
| verified | Verified |
| stale | "needs re-checking" |
| removed | Superseded, but today the old claim is deleted rather than kept with an end date |

The change that matters is **supersede, don't overwrite**.

**Bi-temporal fields.** Graphiti, the temporal graph library the proposal cites, keeps three dates on
each fact: `valid_at` (when it became true), `invalid_at` (when it stopped being true) and `expired_at`
(when the system marked it invalid). Verified in the Graphiti source through Context7. Tract should copy
those three fields onto claims and links.

## 3. Where the proposal agrees with earlier explorations

Most of it. Independently, the earlier rounds reached:
- proof for every claim, including outside proof
- never erase, only supersede
- agents propose and never send
- selection scopes the agent
- facts and prices as named values, the pen.dev variable mechanism
- composing maintained sources rather than building scrapers
- an outcome record
- re-checks driven by the claims that bets and copy rely on

The proposal adds four things the earlier rounds didn't have:
- **Observation as its own immutable record,** separate from the claim drawn from it.
- **Assumptions, and deterministic commercial math.**
- **Typed, time-bounded links.**
- **Stable external IDs and merge history** for entities.

## 4. Where it needs adapting to Tract

1. **The "nine domains" are a different nine.** The proposal says it covers all nine commercial
   domains, then lists nine research areas: Markets, Audiences, Demand, Competition, Distribution,
   Economics, Trends, Ecosystems and Opportunities. These aren't the product map's sections. Following the
   proposal's own advice not to build nine modules, they should become **kinds of entity and kinds of
   claim inside Research**, not areas of the app.

2. **Opportunities already exist as the bet.** A bet has "what has to be true", a test and a stop rule.
   That's a thesis with falsification criteria. Rather than add an Opportunity object, let a bet cite the
   claims it rests on and go stale when one of them does. The "start before code" idea from earlier rounds
   is the same thing for products that don't exist yet.

3. **What goes in the file versus the database.** The proposal wants one open, plain file both people
   and agents edit. Tract already has that: the `.tract` file. But Observations are large, immutable and
   often contain people's words. Under ADR 0002, people data stays in SQLite on the machine. A split that
   respects both:
   - **In the `.tract` file, in git:** entities that aren't people, claims, links, assumptions.
   - **In local storage, content-addressed and never in git:** Observations, and anything about a person.

   A claim in the file cites its Observation by hash.

4. **Paid data sources are optional, not the foundation.**
   - **Mostly paid:** DataForSEO, Similarweb, Crunchbase, ad-library servers, sec-api.io. Earlier rounds
     found the likeliest user is a solo founder or small studio, and Tract builds no integrations of its
     own. So these come in through the person's own connectors and keys.
   - **Free or cheap starting points:** Firecrawl for known URLs, HN Algolia, npm and PyPI stats, the MCP
     Registry, and SEC EDGAR directly or through the open-source EdgarTools.
   - **Not checked:** the specific servers named for ad libraries (Proxy, Spyglass, Manifold,
     TrendTrack) and AlphaCreek. Their existence and terms haven't been verified.

5. **Graphiti as a library doesn't fit.** It's Python, needs a graph database (Neo4j, FalkorDB, Kuzu or
   Neptune, per its source), and uses an LLM to extract facts. Tract is TypeScript on SQLite, maintained
   by one person. Take its three date fields and its caution that a missing end date doesn't prove a fact
   is still true. Don't take the library.

6. **Scores need honest ranges.** The proposal's weighted opportunity scores and cascading
   recalculation are right to run as deterministic code. But earlier rounds found most single-founder
   numbers are small samples. Math should show ranges and name the assumption that moves the result most,
   not one confident score.

7. **Clipping from the browser.** pen.dev has a built-in browser. Tract has none, and a Chrome extension
   is a new surface to maintain. Cheaper equivalents:
   - paste or drop a URL onto the board to create an Observation
   - let any agent with browser tools (Playwright is already connected) write Observations over MCP

8. **Untrusted web content.** Partly handled already: agents can't approve or send (ADR 0001), and background runs get a
   restricted tool list (`src/canvas/runner.ts`). What's new is that an agent reading a scraped page could
   be told by that page to write misleading claims. Rule: a claim drawn from a scraped page is always
   unverified until a person or a deterministic check confirms it. It can never mark a person's claim
   superseded on its own.

## 5. Where Research goes next

These are ordered so each step removes something or keeps an entry point stable. They're a sequence of
foundations, not a feature roadmap.

1. **Observations.**
   - **What:** immutable, timestamped, content-hashed, stored locally.
   - **What changes:** url-backed claims fingerprint the Observation's content, not the address, so web
     proof can finally go stale.
   - **Removes:** the overwrite in `surface_previews`, and the dead end of dropped snapshots.
   - **Entry points kept:** `/api/previews`, page cards.
2. **Claims get time and authorship.**
   - **What:** add `valid_from`, `valid_to`, `expired_at`, confidence, and whether a person or an agent
     made it.
   - **What changes:** superseding replaces deleting. Claims can be proven by code (as today) or by
     Observations.
   - **Entry points kept:** `facts`, `tract check`, `/claims/:claim/confirm`.
   - **Needs:** the earlier call on beliefs with outside proof.
3. **One entity per real thing.**
   - **What:** audiences and competitors become entities with stable ids. Board cards, offer audiences,
     rule scopes and quotes reference them instead of repeating them.
   - **Removes:** four duplicate audience shapes and the unlinked competitor card. It also fixes the
     `audience: "default"` bug.
   - **Entry points kept:** `get_architecture`, `get_offer`, board cards.
   - **Needs:** the earlier call on cards as references.
4. **`add_signal` writes an Observation and an optional Claim.**
   - **What changes:** quotes become Observations with a person, a date and a source. Briefs keep their
     history.
   - **Entry points kept:** `add_signal`, `get_signals`, "What they said", the Inbox.
5. **Assumptions and deterministic math.**
   - **What:** a pure module in `src/core` (no Node imports, per `AGENTS.md`), starting with the bet's
     chance of passing, price and payback.
   - **What changes:** every number shows its source (an Observation or an Assumption). Unsourced numbers
     are marked.
   - **Removes:** the hand-typed bet count where a connected number exists.
6. **A trust policy, then sources.**
   - **What:** a per-server policy replaces the name filter. Firecrawl for rivals' pages comes first, then
     whatever the person has connected.
   - **What else:** cached Observations so two agents never pay for the same URL twice. A tool set scoped
     per research job.
7. **Watches derived from what's relied on.**
   - **What:** claims cited by a bet or by live copy get re-checked. Nothing else does.
   - **What it enables:** when one breaks, the bet and the copy go stale, and an agent drafts the fix.

## 6. Capabilities Research should use

Jacob decided on 2026-12-06 that Tract should support all seven of these, and that the Agent SDK becomes
the runner ([ADR 0009](../adr/0009-agent-sdk-runner.md)). Each one was checked in its current docs
through Context7, and each Tract fact in the code.

1. **The Agent SDK runs research.** It replaces the one-shot `claude -p` process in
   `src/canvas/runner.ts`.
   - `outputFormat: json_schema` returns validated Observations and Claims.
   - `maxBudgetUsd` caps a run's spend, and `total_cost_usd` records what it cost.
   - Subagents run one per source, with concurrency and depth limits.
   - A PostToolUse hook can replace a tool's output before the model sees it (`updatedToolOutput`, which
     works for MCP tools too). That's where web content gets stripped of instructions and tagged as
     untrusted, in code.
   - A PreToolUse hook can return `"defer"`, which ends the turn with the pending call and lets the same
     session resume after a person's yes. That fits ADR 0001.
   - The built-in WebSearch tool means basic research needs no extra key.
2. **Local semantic grouping.** Transformers.js computes sentence embeddings in Node
   (`pipeline("feature-extraction")`, mean pooling, normalized). sqlite-vec loads into the `node:sqlite`
   database Tract already uses: `new DatabaseSync(path, { allowExtension: true })`, Node 23.5 or later,
   and Tract requires 24.15. It's used to:
   - group findings into asks
   - merge duplicate Observations
   - match evidence to claims and files
   - check "already known" before searching again

   It's free, and people's words never leave the machine (ADR 0002).
3. **Structured MCP results and resources.** Today the server returns text only. It has no
   `outputSchema`, no `structuredContent` and no resources (`src/mcp/server.ts`). The 2026-07-28 spec adds:
   - typed tool results
   - resource links and templates, such as `tract://<product>/claim/<id>`
   - `subscriptions/listen`, so an agent hears when a claim it relies on changes
4. **Playwright accessibility snapshots as page Observations.** `page.ariaSnapshot()` returns a page's
   content as YAML, made to be stored and compared over time. It replaces the regex preview fetcher and
   brings back rival-page tracking for free. Playwright now also exposes sites' own WebMCP tools; that's
   experimental, so it's one to watch.
5. **MCP elicitation.** `elicitation/create` in form mode asks the person a structured question inside
   their own agent: confirm a claim, or give an Assumption a value. The app doesn't need to be open.
6. **PostHog's query API.** `POST /api/projects/:id/query` with a HogQL query returns first-party
   activation and demand as dated Observations. This needs the per-server trust policy, because the name
   filter blocks PostHog's only tool, `exec`.
7. **Optional paid sources, through the person's own keys:**
   - Firecrawl: batch extraction with one schema across many URLs, a site map, change tracking.
   - Exa: search by category and publish date, and deep search with an output schema and citations.

**Don't build on MCP sampling.** Sampling lets a server borrow the client's model. It's deprecated as of
the 2026-07-28 spec (SEP-2577). Model work goes through the Agent SDK runner instead.

**Suggested first slice.** Items 1, 2 and 4 together are the Observation store from section 5, built from
free parts:
- structured, capped research runs
- local grouping and deduplication
- free page snapshots

Item 3 follows so every agent can read the results.

## Decisions only Jacob can make

Decided 2026-12-06:
- support the capabilities in section 6
- adopt the Agent SDK as the runner

Still open:

1. **The file and database split.** Non-people entities, claims, links and assumptions go in `.tract`;
   Observations and people stay local.
2. **Beliefs with outside proof.** Claims can be proven by Observations, not only by code. This is call 1
   from research.md.
3. **Cards as references to entities.** Raised in every round.
4. **A per-server trust policy** in place of the name filter.
5. **Whether "Opportunity" stays the bet.** Or should Opportunity become its own object?
