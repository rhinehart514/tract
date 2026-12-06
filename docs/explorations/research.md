# Exploration: research

A worked example of [the exploration method](../exploration.md). The question isn't "how do we make
research better?" It's what happens when intelligence about a market is continuous, cheap and shared.
The answer may not look like research software at all.

## Present reality

What exists in the code today:

- **Signals.** Agents record what they find, with evidence and a link. Duplicates by link are dropped
  (`add_signal` in `src/mcp/server.ts`).
- **People and companies.** They're shared across products (`src/signal/entities.ts`).
- **Competitor pages.** Kept as snapshots, with a diff from the last one.
- **Numbers.** Agents record them from connected tools (`record_reading`). Results come back through the
  `?ref=` on links (ADR 0005).
- **Connectors.** Any connector the person has added to Claude can be read by agents. Only its read-only
  tools are handed over (`src/signal/connectors.ts`).
- **Agent runs.** Background runs start the Claude CLI with a restricted tool list
  (`src/canvas/runner.ts`).

What doesn't exist:
- Research runs on a schedule.
- Findings grouped into a few asks with a count.
- A check of each ask against the code.
- Any memory of what worked that carries across products.

## External capabilities checked

These were checked in current docs through Context7, December 2026.

- **Exa search monitors:** a query, an interval, an output schema, and results with citations and
  confidence.
- **Exa Websets:** find companies or people by criteria, add enrichments, and keep searching on a cron.
- **Firecrawl monitors:** pages scraped on a schedule, with field-level change tracking against a JSON
  schema.
- **Claude Agent SDK:** structured output against a schema, `maxBudgetUsd`, `total_cost_usd`, and
  parallel subagents with concurrency limits.
- **MCP spec 2026-07-28:** clients subscribe to resource changes with `subscriptions/listen`. Long-running
  work moved to the official tasks extension, which clients poll with `tasks/get`.
- **Perplexity Sonar:** answers come with citations and search results.
- **PostHog:** surveys created through the API, targeted at people with given properties or events, with
  responses readable afterwards.
- **Context7 for library owners:** a `context7.json` in the repo with a description and rules for agents,
  a way to claim the library, and a refresh API that can run from a GitHub Action.

Already connected in a typical session: the Playwright browser, Gmail, Stripe, PostHog and Vercel.

## Limits

**Domain limits:**
- People's privacy and consent.
- Platform terms on scraping and automation.
- Buyers' attention.
- Evidence goes stale.
- A published claim about a competitor has to be true.

**Inherited limits:**
- Research as a separate phase, done before execution.
- Research as a report a person reads.
- Research tools a person picks and sets up.
- Each product researching alone.
- A local desktop app can't receive webhooks. That's a limit of the current architecture, not of the
  domain.

## Eight questions, three horizons

### 1. Every product has continuously updated market intelligence

- **H1, near-term:** One building block, the monitor: a question, its sources, how often, the shape of
  the answer, and a budget. Monitors live in the `.tract` file and agents write them from a sentence.
  They run on the Agent SDK, with a spend cap and the real cost of each run recorded.
- **H2, near-term:** Monitors are templates per kind of product, so a new product starts with
  intelligence on day one and nobody sets anything up.
- **H3, longer-term:** Tract keeps a model of each market: who's in it, what they want, what they pay,
  what moves them. It updates continuously and is queryable by any agent. *Has to become true first:*
  evidence volume and quality high enough that the model beats an agent researching from scratch.
  *First step:* the H1 monitors, and a measure of how often agents reuse stored evidence instead of
  searching again.

### 2. Research identifies distribution opportunities on its own

- **H1, near-term:** Findings are grouped into asks, and each ask is checked against the code. The four
  outcomes:
  - asked for and built: say it
  - asked for and not built: build it
  - built and never asked for: lead with it or drop it
  - neither: ignore it
- **H2, near-term:** Every opportunity arrives as finished work waiting for a yes: the replies to the 14
  people who asked, the page, the post. It's never a finding that waits for someone to act on it.
- **H3, longer-term:** Tract looks for channels nobody named: a directory, a registry, a community, an
  integration partner. It ranks them by the outcomes similar products got there.

### 3. Every execution generates reusable knowledge

- **H1, exists in part:** Results come back by ref (ADR 0005). *Near-term:* store each result with what
  produced it (audience, channel, format, claim used, timing) so it can be queried later.
- **H2, near-term:** Every new draft starts from that record: "posts about undo brought 40 visits, setup
  posts brought 3." Every edit a person makes to a draft becomes a rule.
- **H3, longer-term:** The record is portable across products. That's the base for question 4.

### 4. Research from one business benefits 100 others

- **Domain limit:** people's data, quotes and contacts never leave the machine without consent (ADR 0002).
- **H3, longer-term:** Opt-in sharing of outcomes only, with no people in them: "a launch post about a
  devtool on HN at 8am PT, first-week installs per 1,000 visits". Every business that shares improves the
  starting point for every new one. *Has to become true first:* enough businesses, and an outcome format
  that can't identify anyone. *First step:* the H1 outcome record from question 3, designed from day one
  so it holds no people data.
- **H2, near-term:** Across one person's own portfolio this needs no consent question. A win in product A
  is proposed to products with a similar buyer, with the evidence attached.

### 5. Agents discover datasets and capabilities on their own

- **H1, near-term:** Any MCP server is a source. When a question can't be answered, Tract names the
  source that would answer it, what it costs, and the one step to connect it.
- **H2, near-term:** Agents search MCP registries and Context7 for a source that fits a question, read its
  current docs, and propose adding it with a budget. The person says yes once.
- **H3, longer-term:** The set of sources grows with use. A source that never changes an outcome is
  dropped automatically, and one that does is suggested to similar products.

### 6. Market changes trigger experiments without manual work

- **Domain limit:** anything that reaches a buyer needs a person's yes (ADR 0001).
- **H2, near-term:** The person approves an experiment template once, for example "when a rival raises
  prices, put up a comparison page variant behind a flag." When the monitor fires, the PR, the flag and
  the stop rule are already written. Merging is the yes.
- **H3, longer-term:** Experiments on surfaces the person owns and can roll back (their site, in-product
  text, listings through PRs) run inside a weekly budget with automatic stop rules. Only messages to
  people still wait for a yes, one by one or as a batch.

### 7. Evidence accumulates into an understanding of how markets behave

- **H2, near-term:** Tract makes predictions before things ship ("headline B beats A with solo devs") and
  scores them against what actually happened. Its track record is shown next to every prediction.
- **H3, longer-term:** Starting estimates per audience, channel and format, drawn from the whole
  portfolio, and from shared outcomes once question 4 exists. A new product starts with estimates instead
  of guesses.

### 8. Users never do conventional research

- **H2, near-term:** Information comes to the work. When a coding agent opens `src/sync.ts`, Tract's MCP
  tells it that 14 people asked for offline mode, that it shipped in v0.9, and that nobody has been told.
  When a draft is being written, the buyers' exact words are already in its context. The person never
  opens research. It shows up where the decision is being made.
- **Systemic:** Research stops being a section of the app. It becomes a property of every other part:
  copy, the goal, the board, the coding agent's context.

## What research might become

Not a research tool. A continuously updated understanding of each market, shared across every product,
that any agent can query and that turns into finished work waiting for a yes. Measure it by human minutes
per outcome, and by how much less work the next product's launch takes.

## What to test first

1. Monitors on the Agent SDK with a budget. One product, three monitors. Does anything they find change
   a decision within two weeks?
2. Grouping asks and checking them against the code, on Tract's own repo. Do the "built and never said"
   items turn into copy that moves the number?
3. Information coming to the work: one read-only MCP tool that returns the evidence relevant to a file
   path. Do coding agents use it without being told to?

If none of the three changes what the person ships, research is the wrong place to invest and the
effort belongs in execution.
