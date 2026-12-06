# Synthesis: what Tract could become

This ties together every exploration in this folder, done with [the method](../exploration.md) across
[the product map](../product-map.md). It's a map of possibilities and tensions, not a plan or a roadmap.
Each domain's detail lives in its own file; this one connects them and compares directions.

| File | Covers |
|---|---|
| [research.md](./research.md), [research-opportunity.md](./research-opportunity.md) | Research, two rounds |
| [strategy.md](./strategy.md) | Positioning, pricing, offers, hypotheses |
| [distribution.md](./distribution.md) | Channels, discoverability, listings, registries |
| [creative.md](./creative.md) | Messaging, pages, assets, formats |
| [revenue-and-customers.md](./revenue-and-customers.md) | Conversion, money, relationships, retention |
| [experiments-and-performance.md](./experiments-and-performance.md) | Hypotheses, measurement, learning |
| [portfolio-and-overview.md](./portfolio-and-overview.md) | Many products, priorities, starting and killing |
| [primitives-and-capabilities.md](./primitives-and-capabilities.md) | Objects, horizontal capabilities, the interaction matrix |
| [experience.md](./experience.md) | Four experience directions and one interaction system |
| [business.md](./business.md) | Landscape, models, category paths |

Nine agents explored independently, each grounded in the code and in outside sources. Claims below are
**verified** when a file or source is cited, otherwise **assumption** or **speculation**.

## 1. The finding, in short

The ten domains, explored separately, kept running into the same few missing pieces. Tract's capability
isn't limited by how many features it has. It's limited by six things that every domain needs and that
are either missing or were deliberately removed:

1. **Somewhere for outcomes to land.** Every domain wants to know what a piece of work produced. The
   `results` table was dropped in v3 (`src/shared/db.ts`), so nothing can be judged.
2. **Proof that can go stale for anything, not only code.** Rivals' pages, Stripe prices, readings,
   quotes. Today a claim backed by a web page never goes stale (`readAnchor` in `src/truth/anchors.ts`).
3. **One way to say yes.** Approval per item doesn't survive 10 products. Every domain asked whether a
   merged PR, or one approval per template, can count.
4. **One shape for "an agent proposes a change".** Four exist today, each with its own accept path:
   proposals, copy suggestions, brief advice, unkept board changes.
5. **Context delivered to whoever is working.** No read tool returns what matters for a file, card or
   task.
6. **Cost and attention, measured.** No run cost, no person-minutes, no spend cap. So "human minutes per
   outcome" can't be computed.

Build these six once and most of the ideas in every domain file become small. Leave them out and no
amount of domain features adds up.

## 2. The product today

What's true, consolidated from every exploration. All verified in code.

**What works and is unusual:**
- Facts are tied to code and re-checked on every commit.
- Copy can't be approved on an unverified fact.
- Agents work through MCP with keep and undo.
- One file per product holds the whole GTM.

**Gaps and contradictions found:**

| Finding | Where |
|---|---|
| Results by ref have nowhere to land; `results`, `accounts` and `touches` were dropped in v3 | `src/shared/db.ts` |
| A url-backed claim never goes stale: the fingerprint hashes the address | `src/truth/anchors.ts` |
| GTM pages swap only the board, history and bet. Promise, audiences and price stay file-wide, so ADR 0008's "landlords at $295 vs pest pros in packs of 40" can't be represented | `swap` in `src/truth/pages.ts` |
| Copy is always checked with `audience: "default"`, so rules scoped to an audience are never applied | `src/app.ts` |
| Email copy can't publish, so lifecycle emails can't be copy | `DELIVERED` in `src/truth/assets.ts` |
| There's no `listing` asset kind, though a listing channel exists | `ASSET_KINDS` in `src/core/types.ts` |
| The numbers strip flags any 20% drop and names the agent change before it as the cause. At small counts that's mostly noise | `dropOf` and `causeOf` in `web/src/views/board/Watch.tsx` |
| The app opens on the product with the most items waiting, which rewards noise over value | `web/src/App.tsx` |
| The read-only filter blocks PostHog (`exec`), Playwright snapshots, GitHub issue search, scrape and ask tools, and Stripe writes | `src/signal/connectors.ts` |
| Only four domain events exist | `src/shared/events.ts` |
| A product can only start in a folder that has code | `src/truth/start.ts` |
| The real portfolio has three products, none with a bet, test, date or number; `you.tract` is empty | `get_portfolio` at the time of exploring |

The last row matters most. The machinery for weekly keep, kill or scale calls is ahead of its inputs.

## 3. The domains, redrawn

What the explorations suggest about the boundaries in the product map. These are suggestions, not
decisions.

- **Revenue and Customers are one relationship lifecycle.** Someone asks, gets told, tries the product,
  pays, stays or leaves. The stage can be worked out from signals, copy sent, refs, their Stripe customer
  and their PostHog person, so nobody types stages in.
  ([revenue-and-customers.md](./revenue-and-customers.md))
- **Experiments and Performance are one learning loop, and the bet already holds it.** `says` is the
  hypothesis, published copy and commits are the changes, readings are the measurement, the log is the
  decision. Accounting (MRR, cash) is read from Stripe when needed, not stored.
  ([experiments-and-performance.md](./experiments-and-performance.md))
- **Overview is the queue across products,** not a page of charts. ([portfolio-and-overview.md](./portfolio-and-overview.md))
- **A missing domain: starting and ending products.** This covers starting a product as a bet before
  code, demand tests, and killing a product as one complete step that records why it died. It sits
  between Portfolio and Strategy. ([research-opportunity.md](./research-opportunity.md),
  [portfolio-and-overview.md](./portfolio-and-overview.md))
- **A missing horizontal: proof.** Verification isn't a Research or Creative feature. It's what makes
  every domain trustworthy, and it's Tract's clearest difference from everyone else.

## 4. Horizontal capability architecture

How each capability should show up. Most should be behaviors of objects or contextual actions, not
destinations.

| Capability | Form | Exists | Missing |
|---|---|---|---|
| Verification | Object behavior: anything with proof has a status | Code facts, copy checks | Proof types beyond code, expiry, confidence |
| Proposed change | Object behavior: any object can carry a proposed edit | Four separate shapes | One shape, one accept path, a policy per kind on edit vs propose |
| Decision record | Object behavior: every yes, no, override, keep, undo or call is appended | Bet log, scattered | One record, reused for learning from every no and for measuring minutes |
| Outcome record | Object behavior on copy, surfaces and forks | Refs on links | Storage, the join to Stripe and analytics |
| Context delivery | Contextual: arrives where work happens | None | One read tool, a coding-agent hook, MCP resources |
| Execution | Contextual action: "make it" on any object | Agent runs, drafts, publishing | Merge-as-yes, template approval |
| Automation | Object behavior: re-checks come from claims and bets | Commit hook | Events beyond four, schedules |
| Experimentation | Object behavior: a kept run with a checkpoint is a test | Forks, checkpoints, undo | Honest small-sample math, forecasts |
| Observability | Dedicated, but one: the timeline | Activity, replay, history, catch-up (six places) | Run cost, read logs, one timeline |
| Governance | Object behavior: per-kind policy | ADR 0001 test on tool names | Per-server trust policy, spend caps, team permissions |
| Versioning and portability | Already structural: git and an open file | `.tract` in git | Typed refs from cards to objects |
| Learning | Emerges from the decision and outcome records | Dismissals become rules | Rules from every no; priors across products |
| Simulation | Contextual, labelled as a forecast | None | Forecasts scored against results before anyone trusts them |
| Collaboration | Same objects for people and agents | Agents on the board with keep and undo | Team scale, who decided what |
| Connectivity | Horizontal, invisible | Read-only connectors | A trust policy, writes that end in the person's hands (Stripe drafts, PR comments) |

## 5. Primitives

From [primitives-and-capabilities.md](./primitives-and-capabilities.md). The proposed core set is
thirteen objects, most of which already exist:
- product
- offer (per GTM page)
- audience
- person or company
- claim with typed proof
- evidence item
- copy with its delivery
- surface
- bet with its arms
- decision
- outcome
- run
- rule

A signal becomes one kind of evidence item.

Three ways domain objects should relate to visual ones:
- **A card on the board references a domain object** instead of copying it. One audience or rival
  appears on many cards and pages without duplicates.
- **The same object has several representations:** a card on the board, a row in a table, a sentence in
  copy, a line in the terminal, a dot on the timeline. Choose by what the work needs, not by the model.
- **Audiences have five unlinked representations today.** Structured audiences are what make evidence,
  outcomes and wins move between products.

## 6. Multiplicative capability

### Strongest intersections across domains

The full 45-pair matrix is in [primitives-and-capabilities.md](./primitives-and-capabilities.md). These
are the intersections several explorers found independently:

| Combination | First order | Second order | Third order |
|---|---|---|---|
| Price as a claim with two proofs (the code and the Stripe Price), plus rival snapshots | Pricing copy can't be approved when code and charge disagree | A price commit flags every comparison sentence it makes false | Strategy reopens on evidence, not the calendar |
| `client_reference_id=<ref>` on Stripe payment links, or ref carried into the Stripe customer by a small code change the founder merges | Revenue per piece of copy | The outcome record exists | Starting estimates for the next product, and human minutes per outcome |
| A kept run, its checkpoint and the readings after it | Every agent change is a test with a control | Undo becomes experimentation with no new object | A ranked record of which kinds of agent work move numbers |
| The changelog, grouped asks and relationship stage | "You asked, we shipped" replies waiting for a yes | The relationship moves from asked to told to trialed to paid with no CRM | Churn reasons matched to what shipped drive win-back |
| Distribution as files shipped by merge, plus verification | Pages, listings, registry manifests in one PR; CI fails any unproven sentence | Listings stay true when code changes | A cross-portfolio record of which surfaces worked |
| Approved words and verified facts rendered to every format | One approval covers the post, social card, video caption and listing | The fact check reaches images and video | New formats cost no extra approvals |
| Activation defined in code as a fact tied to its `posthog.capture` line | Renaming the event makes the metric stale instead of silently breaking | Onboarding experiments have a trustworthy number | Activation compares across products |
| Signals that fit no product, plus a product started before code, plus forking the nearest sibling | New products tested before anything is built | Kill decisions happen before code | Product 101 knows which ideas failed and why |
| Bet, outcome record, cost and minutes | Kill or scale on value per founder hour | One queue across products ranked by value per minute | Allocation of money, attention and compute |

### Does capability grow faster than complexity?

Each row above adds no new destination. They come from the six engines in section 1 plus existing
objects. The test the explorers applied: an idea that adds a concept must remove at least as much. The
proposed-change shape removes three shapes, the timeline removes five places, and the queue removes the
per-product gate and the phone deck.

## 7. External infrastructure that changes what's possible

The most consequential discoveries. Sources are in each domain file.

| Discovery | What it makes possible | Verified? |
|---|---|---|
| Stripe payment links accept `client_reference_id`, returned on the completed checkout; Stripe's MCP has `create_price` and `create_payment_link` | Revenue per piece of copy; price tests drafted by agents and approved by a person | Verified (Stripe docs through Context7) |
| Satori for images, Remotion for video | Every format rendered from approved words | Verified (docs) |
| IndexNow, structured data, the MCP Registry `updated_since` | Distribution as files, discovered quickly | Verified |
| HTTP Archive in BigQuery, npm and PyPI stats, HN Algolia, App Store feeds | Intelligence that used to need paid tools | Verified (live calls) |
| PostHog Workflows and support | PostHog is moving into lifecycle email and support | Verified (PostHog docs) |
| Lovable Grow runs Google and Meta ads from the build chat, paused until approved, with Semrush data | App builders are reaching founders' GTM before Tract does | Verified as vendor claims |
| Anthropic's marketing plugin, free, in the same agent Tract runs on | A floor Tract has to beat | Vendor claim |
| Google's scaled content abuse policy; AI referrals about 1% of visits; 97% of `llms.txt` files got no requests in a month | Evidence against programmatic pages and llms.txt as a channel | Verified (Google, Search Engine Land, Ahrefs) |
| FTC 2024 rule on fake and AI-generated reviews and testimonials | Public quotes need consent | Verified (secondary) |

**What to own, integrate or leave to agents:**
- **Own** only verification, the outcome record, the decision record and context delivery.
- **Integrate** through the person's own accounts: Stripe, PostHog, Gmail, GitHub.
- **Let agents find the rest:** data sources, renderers, registries.
- **Leave external** anything that sends or spends.

## 8. Business and economics

From [business.md](./business.md) and [research-opportunity.md](./research-opportunity.md).

**Category paths:**
1. **Infrastructure for people who launch many products.** Studios, holding companies and indie
   portfolios. This is the 101st-product test made literal.
2. **A verified-claims layer for small businesses.** Public proof pages, plus a facts endpoint that
   buyers' agents and AI answer engines can query. Code is only the first system of record; Stripe, a
   booking system or an inventory system could be others. That opens services and local businesses.
3. **A studio that uses Tract internally,** earning from the businesses rather than the software. It
   proves the thesis directly, but competes with selling to other studios.

**Strongest model:** per active product per month. The first product is free and the `.tract` format
stays open. Hosted re-checks are the add-on, and your own studio is the first customer. It grows exactly
as the 101st-product test says and needs no change to ADR 0001 or 0002 (assumption).

**Biggest threat:** app builders, not marketing tools. Lovable reaches the founder at build time and
already runs ads after approval.

**Tract's real ground:**
- facts checked against code
- the approval gate
- the repo position
- the portfolio

**Contradiction:** every capture point and network effect needs something hosted or something done on
the person's behalf: benchmarks, proof pages, overnight re-checks, outcome pricing. ADR 0001 and 0002
block that by design, and the open file makes switching cheap. There may also be a market of one: Jacob
is the ideal customer, and there may be few portfolio operators like him.

## 9. Experience directions

From [experience.md](./experience.md).

- **A. One timeline on the canvas.** The pen.dev board stays home. Six places that show change fold into
  one strip, and undo becomes "go back to here". Comfortable up to 10–20 products.
- **B. A queue of decisions is home.** One queue across every product: finished work with its
  consequence stated, Enter to say yes. The board is where you go to understand why.
- **C. The terminal and coding agent come first.** Status line, hooks and one "Review in Tract" link.
  A merged PR is the yes for board changes.
- **D. A table and a document.** The portfolio is a table where each column is a question an agent
  answers for every row. Inside a product, the bet, facts and copy become a document agents edit with
  tracked changes.

The explorer's bet: B as home, C as where work gets made, and A's timeline inside the board. Human
attention is the scarce resource, and the queue is the only option that spends it on decisions instead
of looking around.

**One interaction system for every object** (card, copy, fact, bet, run, GTM, product, row):
- Select
- Ask
- Decide: yes, no, edit, or "every one like this"
- History
- Compare

⌘K finds anything.

**Tension:** B and D take the canvas off the opening screen, which cuts against the 2026-12-04 pen.dev
verdict. The look can stay even if home changes.

## 10. Across scales

| Scale | What matters most | What breaks first |
|---|---|---|
| 1 person, 1 product | Proof everywhere; drafts that are ready; honest pace | Approving everything one by one is fine here |
| 1 person, 10 products | One queue ranked by value per minute; outcome record; nearest-sibling starts; kill as a step | Per-item approval; opening on the busiest product |
| Small team, 100 products | Template approval with a sample; budgets agents spend within; a business level above products | ADR 0002's "people data on one machine"; entities shared across unrelated businesses |
| Ecosystem | Opt-in, people-free outcome bands; public proof; facts endpoints for agents | Needs hosting and a network Tract doesn't have |

Evidence against a central optimizer at scale: the best-known operators decentralize. Constellation sets
rules and shares practice without mandating, and Tiny runs no shared services
([portfolio-and-overview.md](./portfolio-and-overview.md)). So shared rules and shared learning may beat
central allocation.

## 11. Horizons

| | H1: Evolution | H2: Transformation | H3: Expansion |
|---|---|---|---|
| Proof | Url proof fingerprints content; per-audience rules actually checked; price as a structured claim | Proof from Stripe, PostHog, rivals' pages; listings that stay true | A facts endpoint and public proof for any business with a system of record |
| Outcomes | Somewhere for results to land; `client_reference_id`; run cost and minutes | Chance of passing instead of straight-line pace; forecasts scored | Priors pooled across products, then across businesses with consent |
| Saying yes | Per-template approval with a sample | Merge as the yes for files; one proposed-change shape | Budgets agents spend within |
| Work | Agent-drafted bets for empty products; email as template copy | Distribution and creative as files by merge; every format rendered from approved words | Products started before code; kill as one step |
| Experience | One timeline; open on the queue | Queue home, terminal first, document for sentences | A table of products whose columns are agent questions |
| Business | Dogfood on Jacob's three products | Per active product pricing; hosted re-checks | Studio infrastructure, verified-claims layer, or a studio |

## 12. Comparing the directions

Six directions emerged. They aren't exclusive, but each would lead differently.

| Direction | What it is | Value | Desire | Multiplies | Compounds | Different | Coherent | Feasible now |
|---|---|---|---|---|---|---|---|---|
| **Proof everywhere** | Verification as the core of every domain: code, Stripe, rivals, readings, quotes | High | High | High | Medium | Highest | High | High |
| **The learning portfolio** | Outcome and decision records, honest odds, ranked next hour, nearest-sibling starts | High at 10+ | Medium | High | Highest | High | High | Medium (needs outcomes back) |
| **Start and end products** | Bets before code, demand tests, kill as a step | High for portfolios | High | Medium | High | High | Medium (new state) | Medium |
| **Repo-native execution** | Pages, listings, emails and assets as files shipped by merge, rendered from approved words | High | High | High | Medium | Medium (app builders close) | High | High |
| **Agent-first operation** | Queue as home, terminal and hooks where work happens, one proposed-change shape | Medium | High | High | Medium | Medium | Highest | High |
| **Commercial infrastructure** | Per-product pricing, studios, public proof, facts endpoints | Highest long-term | n/a | High | Highest | High | Medium | Low (needs hosting, network) |

**Reading the table:**
- **Proof everywhere** and **repo-native execution** are the most feasible and most differentiated today.
  They're also what makes the other four trustworthy.
- **The learning portfolio** compounds most but depends on outcomes having somewhere to land, which means
  revisiting the v3 removal.
- **Commercial infrastructure** is the largest prize, and the least supported by the current
  architecture and evidence.

## 13. Contradictions, risks and blind spots

**Contradictions in what exists:**
- "Exactly one promise per product" (README) against ADR 0008's GTMs as different ways to sell.
- v3 dropped results and customers under "Tract never sends", but storing outcomes isn't sending.
- The numbers strip names agents as the cause of drops that are mostly noise.

**Risks found while searching for contradicting evidence:**
- **The yes gets weaker as it scales.** A 40-page PR approved in 30 seconds, or one template yes
  reaching thousands of people, is a weaker yes than ADR 0001 meant. It needs a sample shown first and a
  pause on everything it sent.
- **Honesty may cost motivation.** Most solo tests come out inconclusive, and "1 in 8" each week may get
  used less than a confident line.
- **Small samples.** About 7,500 visitors per variant are needed to detect a 20% lift, so most
  single-founder A/B tests mean nothing. False lessons then spread across a portfolio.
- **Programmatic pages and llms.txt are weak channels by current evidence.** Pages hold up only when
  each one has a fact and a real ask behind it.
- **More output with no quality signal.** Tract checks whether copy is true, never whether it's good.
- **Agents moving cards break spatial memory,** which is why a free canvas works in the first place.
- **Portfolio intelligence on empty bets is theatre.** The real portfolio has none.
- **Capture versus privacy.** Every network effect needs hosting or acting for the person.

**Blind spots no explorer covered in depth:**
- Legal and compliance beyond testimonials: CAN-SPAM, GDPR consent for scraped people, platform terms.
- Paid acquisition, which Lovable is already doing.
- Non-English markets.
- Mobile app stores as a primary channel.
- Security of agents with write access to Stripe, GitHub and the site.
- Tract's own GTM. Its bet, test and price are blank in `tract.tract`.

## 14. Decisions only Jacob can make

Deduplicated across every exploration, most consequential first.

1. **What "never sends" means.** Does ADR 0001 become "nothing leaves without a person's yes, through
   their own accounts"? Within that: does a merged PR count as the yes for files, and can one approval
   cover a template with a sample shown first? Every domain hit this.
2. **Do outcomes and customers come back after the v3 removal?** One option: per-customer state in SQLite,
   and people-free totals per ref in git.
3. **One offer per product, or per GTM page?** This decides whether ADR 0008's own example can exist.
4. **What is home?** The board, a queue across products, the terminal, or a table.
5. **A business level above products, and team scale.** This touches ADR 0002 and the boundaries
   between businesses.
6. **Products before code,** and **kill as one step.**
7. **A per-server trust policy** instead of the name filter. **Agents drafting Stripe prices and payment
   links** the way they draft Gmail messages.
8. **Any hosted layer**, and what may leave the machine.
9. **Sell Tract, run a studio on it, or both,** and in which order.
10. **Small honesty fixes that are product calls:**
    - show a bet's chance of passing instead of a straight-line projection
    - stop naming agents as the cause of a drop that's within noise
    - drop "Best pace" in Compare when the GTMs didn't run at the same time

**One step before any of these:** fill the real portfolio. Three products with no bet means every
portfolio and learning idea has nothing to work on. An agent drafting each bet for Jacob to accept is the
smallest move that makes the rest testable.
