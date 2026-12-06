# Exploration: research as a business capability

The second round on Research, done as business strategy rather than interface design. It builds on
[research.md](./research.md), which concluded that Research produces three things: proof for beliefs
about the market, a record of what was tried and what happened, and delivery into the work. This round
asks how much more valuable Tract could become because of it. Nothing here is a roadmap.

Six agents explored in parallel, each with one lens:
- the market and willingness to pay
- sources and infrastructure
- horizontal and multiplicative effects
- business model and defensibility
- experience
- research that decides what gets built

Claims are marked **verified** (with a file or source), **assumption** or **speculation**.

## The finding, in short

Nobody will pay for research itself. One research pass now costs about a dollar. Public market facts are
rebuilt in minutes, and the incumbents sell reports to teams that have a research role. What's valuable,
and what only Tract can see, sits where three things meet:

- **The code:** what's true about the product.
- **What went out and what came back:** a person approves everything that leaves, so Tract sees every
  piece and could see its results.
- **The whole portfolio:** every product one person or studio runs.

Built on that, research turns into five product directions. The strongest of them is a category
expansion: products start as a tested bet before any code exists, and every test, passed or failed,
makes the next product cheaper to commercialize. The paying customer is most likely the operator of 10
or more products, not the solo founder with one.

## What's actually true today

Checked in the code during this round. These sharpen or correct earlier docs.

- **A claim with a web page as proof never goes stale.** The `url` anchor's fingerprint is a hash of the
  address, not the page (`readAnchor` in `src/truth/anchors.ts`). Outside proof exists in the type but
  not in how it behaves. *Verified.*
- **Results by ref have nowhere to land.** The `results` table was dropped in v3 (`src/shared/db.ts`).
  ADR 0005 describes a path that no longer exists. Refs still go out on links (`src/core/ref.ts`), but no
  outcome is stored against them. *Verified.* This corrects research.md, which said results come back by
  ref.
- **Only four domain events exist:** `CodeClaimChanged`, `ClaimRevised`, `HumanRuleUpdated` and
  `SignalsDismissed` (`src/shared/events.ts`). Nothing fires when a signal arrives, a reading moves or
  outside evidence changes. *Verified.*
- **The founder's own telemetry is unreachable.** The PostHog connector exposes one tool, `exec`, and
  the read-only filter rejects "exec" (`src/signal/connectors.ts`). The same filter blocks Playwright's
  `browser_snapshot`, GitHub issue search and typical scrape and ask tools. *Verified by running the
  filter.*
- **The MCP server has 29 tools.** None returns ranked context for a file, card or task, and none
  records a result (`src/mcp/server.ts`). *Verified.*
- **A product can only start in a real folder with code** (`checkStartable` in `src/truth/start.ts`).
  *Verified.*
- **The canvas can't take a pasted or dropped link.** Competitors are already cards in the Who lane,
  but nothing watches them (`web/src/views/story/plain.ts`). *Verified.*

## The business of research

| Segment | Job | Typical price | What AI breaks |
|---|---|---|---|
| Competitive intelligence (Klue, Crayon) | Track rivals, write battlecards for sales | About $16k–60k a year (third-party estimates) | Collecting and summarizing rival pages costs cents |
| Customer research (Dovetail, Enterpret, Gong) | Turn calls and feedback into themes | About $10k–60k a year; Gong's median contract is about $55k (third-party) | Grouping feedback into themes is free inside any model |
| Data and enrichment (Clay, Apollo, ZoomInfo) | Contacts and company data | Clay $185–495 a month; ZoomInfo about $15k–50k a year | The workflow layer gets copied by agents; licensed data keeps its value |
| Audience and demand (SparkToro, Semrush, Exploding Topics) | Where buyers are, what they search, what's rising | $39–500 a month | Their data is hard to rebuild; reading it is cheap, so they become data feeds |
| AI research (Exa, Perplexity) | Answers with citations | Exa about $5 per 1,000 searches; a deep research pass about $0.40–1.30 | This is what breaks the others |
| AI-answer visibility (Profound, Peec) | Is the brand named in AI answers | About $95–495 a month | Counts mentions; none checks whether what the AI says is true (assumption) |

Prices are third-party figures and some sources conflict. Sources are in the agents' reports from this
session.

**What still has value:**
- Data nobody else holds.
- Delivery into the work.
- Outcomes.

**Who buys nothing today:** solo founders and small studios. Prices are set for teams, research has no
owner, a report is one more thing to read, and with few outcomes nobody can tell whether research helped
(assumption). They use ad hoc deep research in a chat tool, and nothing is kept, so the next product
starts from zero.

**What would make them use it** (assumption):
- It costs nothing extra on top of their own agent subscription.
- It appears only when a decision is waiting.
- It arrives as an edit, a draft or a kill call.
- It saves minutes they can see.

## Fundamental and inherited

**Fundamental:**
- People's privacy and consent. People data stays on the machine (ADR 0002).
- Anything that reaches a buyer needs a person's yes (ADR 0001).
- Claims about rivals have to be true.
- Evidence goes stale.
- Platform terms apply. Reddit's free API tier is non-commercial (assumption, secondary source).
- Small samples per founder.
- Confounding: later launches do better partly because the founder's audience grew.
- Honesty in demand tests. "Coming soon" is fine; a fake buy button isn't.

**Inherited:**
- Research as a team function, a report or a phase.
- Seat pricing.
- Monitors a person sets up.
- A filter that judges safety by words in tool names.
- Products that must have code before they exist in Tract.
- Results that live only in other vendors' dashboards.
- A local app that can't receive webhooks.
- Runs only while the laptop is awake.

## Vertical: how far research could go

**Valuable problems, most valuable first:**
1. **Which products get the founder's next hour.** Keep, kill or scale, judged on pace, agent cost,
   founder minutes and results. Nobody sells this. Worth little at 1 product, a lot at 10, essential at
   100 (assumption).
2. **Public claims that stay true in both directions.** A claim breaks when your code changes (built
   today) or when a rival's page changes (not built). A false comparison is a legal and trust risk, and no
   competitive-intelligence tool can see your code.
3. **Demand that becomes shipped work, plus the people who asked hearing about it.** "14 asked, it
   shipped, here's the commit, replies are drafted." Feedback tools stop at the roadmap. Tract sees the
   commit.
4. **What AI answers say about you, checked for truth.** Ask the answer engines about the product,
   compare against code-backed facts, and propose page fixes (speculation).
5. **Each new product starting from what the last ones learned.** The nearest earlier product, matched
   by buyer, with what worked attached.
6. **Deciding what to build before building it.** A product that starts as a bet with a demand test
   and a stop rule. See direction 3 below.

**Intelligence that used to be out of reach:**

| Source | What it reveals | Cost | Status |
|---|---|---|---|
| Own PostHog and Stripe, joined to what shipped | The funnel tied to the copy and facts that went out | Already paid | Blocked by the filter today (verified) |
| HTTP Archive in BigQuery | Which sites run which technology, BuiltWith-style | Free tier (verified) | Compose |
| MCP Registry `updated_since` | Who shipped an agent-facing product in a category this week | Free, no key (verified, live call) | Compose |
| npm and PyPI download stats | Rivals' adoption curves | Free (verified, live call) | Compose |
| HN Algolia, App Store review feed | Buyers' words and complaints, dated | Free (verified, live calls) | Compose |
| Firecrawl change tracking | Dated diffs of a rival's page, by pull | Normal scrape credits (verified, Context7) | Compose |
| Exa Websets | Lists of companies or people matching criteria, kept fresh | Usage-priced (not checked) | Compose |
| Playwright | Signing up for a rival's product as a customer would | Free, local | Compose, person approves each run |
| Your own product's checks run on prospects | The product as a research instrument | Your own compute | Compose |

Everything above can be pulled on a schedule, so it fits a local app. Every source except a small MCP
Registry reader already exists as an MCP server or a plain fetch. **Tract should build no source.**

**What becomes continuous and 10x cheaper** (assumption on comparison prices):
- A weekly diff of a rival's pricing page for cents, instead of a $100–300 a month tool.
- Technology lists for nearly free, instead of $300+ a month.
- Adoption curves and new entrants daily, for free.
- Funnel readings joined to what shipped, instead of an analyst's afternoon.

## Horizontal: build once, use everywhere

Almost nothing should be a Research feature. Research is mostly made of engines every part of Tract
needs:

| Engine | Built once, used by | Today |
|---|---|---|
| **Verification**: anything with a fingerprint and a re-check, whether code, a page snapshot, a reading past a threshold, or a quote's age. One status, one event, one gate item, one approval block | Strategy, Creative, Revenue, Portfolio | Code only; url proof doesn't go stale |
| **Outcome record**: per piece and per fork, the claims used, channel, audience, cost, minutes and results by ref. No people | Experiments, Performance, Portfolio, Creative | Missing; `results` dropped |
| **Context delivery**: one ranked read by file, card, audience or task, used by hooks, briefs, catch-up and drafting | Every agent, every section | Missing |
| **Observability**: run cost, read logs, spend caps | All of Tract | Missing |
| **Connector trust policy**: per-server read permissions instead of guessing from names | All of Tract | Name-based filter |
| **Events**: evidence went stale, reading moved, signal filed | Re-checks, catch-up, alerts, agents that act on their own | Four events |

**What belongs to Research alone:**
- choosing sources
- expiry per kind of evidence
- turning repeated unanswered questions into re-checks
- grouping asks into themes

**What emerges from combining existing pieces, with no new object:**
- "A rival moved" is a stale claim plus the copy that uses it.
- "An opportunity" is a group of themed signals with no card yet.
- "A market view" is a cached answer to a context read.

## Multiplicative combinations

| Combination | Second order | Third order |
|---|---|---|
| Url proof that fingerprints the page, plus `claimsUsed` on copy | Comparison copy can't be approved once the rival's page changes. Same for pricing pages, partner terms, listings | The bet's "what has to be true" goes amber on its own, so strategy reopens on evidence, not the calendar. Each new proof type is one fingerprint function that every section gets free |
| Refs, readings, `claimsUsed` and run cost, together making the outcome record | Performance knows which claim or quote earned results | Starting estimates for product N+1. Human minutes per outcome becomes measurable. The only asset that compounds across products and time |
| Shared entities, portfolio-wide evidence and the shared buyer | One rival or community check serves every product; cost per product falls as products are added | A signal that fits no product is a candidate for a new one, so opportunity discovery comes for free |
| Context read, a coding-agent hook and claim anchors | Editing `pricing.ts` shows the price claims, rival snapshots and copy that depend on it | Every future section ships with context on day one |
| `fork_gtm`, the outcome record and matching by buyer | New products start from their nearest sibling | Launch as a diff: review only what's different. The biggest cut in the cost of the next product |
| Dismissals into rules, generalized to every no | Every rejected suggestion, losing fork or expired re-check teaches a rule | The person's attention per decision keeps falling |
| More events, plus agent runs | Re-checks, catch-up and alerts become handlers, not features | Agents combine events in ways nobody designed. This is the cheapest path to software that spots opportunities on its own |
| A bet with no code, plus demand tests, plus the outcome record | Ideas get killed before code is written | Product 101 knows which of the last 100 ideas failed their test and why. The record is also the due diligence an acquirer wants |

## Five product directions

These are distinct directions, not stages. They share the engines above.

**1. Proof everywhere.** Generalize verification from code to the world. Every sentence of copy shows
its proof on hover: a commit, a buyer's quote with its date, a dated snapshot of a rival's page. Proof
that ages or contradicts turns amber and blocks approval. *Makes Tract:* the only GTM tool whose claims
are always true. *Strongest at:* any scale. *Moat:* code plus outside proof in one status.

**2. The learning portfolio.** The outcome record, the nearest-product fork, kill or scale ranked across
products with evidence and cost, and launch as a diff. *Makes Tract:* growth infrastructure for an
operator. *Strongest at:* 10 to 100 products. *Moat:* first-party outcomes that can't be bought later.

**3. Start before code.** A product starts as a promise, a buyer, a bet and a stop rule ("50 waitlist
signups from 500 visits in 14 days, or kill"). It runs demand tests: a coming-soon page, a waitlist,
replies to the threads where people asked. When a test passes, research becomes the build spec a coding
agent works from, with each feature citing the evidence behind it. *Makes Tract:* the place that decides
which products exist, not only how they sell. *Strongest at:* portfolios and studios. *Moat:* the record
of passed and failed tests.

**4. Research inside the coding loop.** Evidence arrives where work happens. The coding agent sees "14
asked for this" when it opens the file. A PR gets a Tract comment ("this closes 14 asks, replies
drafted"). A public "you asked, we shipped" changelog links each line to its ask. *Makes Tract:* part of
how software gets built, not a tool beside it. *Moat:* position in the repo and the agent's context.

**5. Public proof.** Published, opt-in, dated pages: facts checked against code, outcomes tied to refs,
what AI answers say about you and whether it's true. Used by buyers, AI answer engines, investors and
acquirers. At scale, this could become an index of which small software products are real and working
(speculation). *Makes Tract:* a trust layer between small software and everyone evaluating it.
*Moat:* nobody else can verify claims against code. *Risk:* it only works if publishing is opt-in per
fact. A founder choosing to show what's true is fine; Tract exposing founders isn't.

## Business implications

**Who pays:**

| Buyer | Pays for | Willingness |
|---|---|---|
| Solo founder, 1–3 products | Work a laptop can't do: re-checks while it sleeps, spend caps | Weak (assumption) |
| Portfolio operator, studio or accelerator, 10–100 products | Each launch costing less; kill or scale with evidence | Strongest (assumption) |
| Agencies | Per client product, white-label proof pages | Real, but cuts against "one small system" |
| Acquirers and investors | Verified claims and traction | Only via what founders choose to publish; paying for it directly would set Tract against its founders |

**Business models:**

| Model | Fits | Tradeoff |
|---|---|---|
| Per seat | Poorly | These users have no teams |
| Per product per month | Operators and studios | Matches the 101st-product test |
| Usage: hosted re-checks and agent compute | Everyone | Matches cost; thin margin if it only passes compute through |
| Outcome-based | Not yet | Tract never sends, so it doesn't own the outcome, and results by ref aren't stored |
| Give-to-get benchmarks | 1,000+ users | Pave grew its dataset this way (verified, contrary.com). Only opt-in fits ADR 0002 |
| Marketplace take rate for templates, playbooks, re-checks | 100,000 users | Apify takes 20% (verified, docs.apify.com); needs many publishers |

**Defensibility:**

| Kind | Defensible? | Why |
|---|---|---|
| Market facts, competitor lists | No | Any agent rebuilds them |
| Your own portfolio's outcome record | Yes, within one founder | Can't be bought or searched for later. The `.tract` files are open, so lock-in is small; that's a trust choice |
| Opt-in benchmarks across founders | Above a threshold | Only past roughly 1,000 contributing businesses (assumption) |
| Claims verified against code, published | Yes | Unusual, and a distribution surface |
| Owning the coding agent's context | Yes | A stronger position than owning a dashboard (assumption) |

**Scale:**

| Scale | What research is worth | What Tract becomes |
|---|---|---|
| 1 product | Time saved, evidence at the decision | A GTM tool (today) |
| 10 products | Nearest-product starts; cheaper launches; ranked kill or scale | Growth infrastructure for one operator |
| 100 products | Launch as a diff; ideas killed before code; deciding where money, attention and compute go | A platform for launching businesses, sold to studios and holding companies |
| 1,000 users | Opt-in benchmarks open up, in bands | A research network for small software businesses |
| 100,000 users | Published proof plus outcome bands | An index of which small software products are real (speculation) |

**Distribution surfaces:**
- a "claims checked against code" page per product
- the "you asked, we shipped" changelog
- a public benchmark page from your own portfolio's numbers
- PR comments

Each one carries Tract's name to buyers or to other founders.

## Architecture implications

What these directions would require. These aren't tasks.

- **Verification engine:** url proof fingerprints the content, not the address. Proof gets types (code,
  page, reading, quote) with expiry and confidence. The claim lock has to accept more than one kind of
  fingerprint.
- **Outcome storage:** something has to replace the dropped `results` table. Either readings get a ref
  key, or the ADR 0005 path is rebuilt. Rows hold no people, so they might live in the `.tract` file (git,
  shareable) rather than SQLite. That's open.
- **Events:** evidence went stale, reading moved, signal filed. Re-checks, catch-up and alerts become
  handlers.
- **One context read tool** in the MCP server. A Claude Code hook calls it.
- **Connector trust policy:** per-server permissions that ship with Tract and that the person can
  approve tool by tool. This replaces the name filter. It's a security rule, so it needs a yes.
- **Run cost and spend caps** on every agent run.
- **Products without code:** `start_product` accepts a `.tract` with no repo. That's a data shape change.
- **Structured audiences,** so evidence and outcomes can be matched across products.
- **Hosting:** anything that runs while the laptop sleeps, or any shared benchmark, needs a server or the
  user's own GitHub Actions. The smallest version is page checks in the user's Actions, with only
  people-free rows ever leaving the machine.

## Experience implications

The domain model shouldn't dictate the interface. Research needs **no new screen**: every surface it
needs exists already. The card's quiet evidence line, catch-up, the gate, the inspector, notifications,
the terminal and the coding agent all exist.

- **Additive: the canvas listens.** Paste or drop a rival's link onto "Who they'd pick instead". A card
  appears with "watching pricing and the hero, last checked today". When their page changes, a dot
  appears. The inspector shows only the changed words, next to the sentences in your copy that compare
  you to them.
- **Consolidative: evidence under the copy.** Select copy, and each claim sentence gets an underline.
  Hovering shows its proof. A dotted underline means nothing proves it, an amber one means the proof is
  old. The "saved finds" count, the signals list and the separate fact list collapse into this one hover.
  After Granola's inline citations (verified, granola.ai), without its chat entry point.
- **Transformative: the app reviews, the terminal works.** Research arrives in the coding agent's
  context, in PR comments and in `tract watch`. The app opens only to say yes. After Vercel's PR comments
  and Linear's customer requests (verified, vercel.com/docs/comments and linear.app/docs), without
  Linear's customer object.

**Moments worth a screenshot:**
- A rival's card turns amber overnight: "$29 to $19, Tuesday", with your "cheaper than X" line struck
  through and the edit ready.
- The hero with a source chip under every sentence, and one dotted line: "nothing proves this".
- A PR comment: "This closes 14 asks. Replies drafted. [Review in Tract]". One Enter, and 14 replies
  land in your drafts.

**What disappears:**
- a research section
- the signals list
- setting up monitors
- a market overview page
- most of the "saved finds" counts

## Unresolved questions

**Calls for Jacob:**
1. Do products start before code (`.tract` without a repo)?
2. Does a per-server trust policy replace the name-based read-only filter? This is a security rule.
3. Do outcome rows live in git (shareable, no people) or SQLite?
4. Is the paying customer the portfolio operator or studio rather than the solo founder? That decides
   pricing and what gets built first.
5. Is there ever a hosted layer, and does an open, local brand survive it?
6. Are outside actions such as Playwright sign-ups on rivals, GitHub issues opened from asks and PR
   comments allowed, and with what permission?

**Questions only evidence can answer:**
- Does stored evidence plus outcomes beat a cold agent at all at one founder's scale? (Test 3 in
  research.md.)
- Do agents use context pushed into their session? (Test 2.)
- Does a passed demand test actually change what gets built?
- Is a dotted "unproven" underline motivating, or shaming?
- Is checking AI answers for truth technically sound, and allowed by the answer engines' terms?
- At what number of businesses do opt-in benchmarks become worth showing?
