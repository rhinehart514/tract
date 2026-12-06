# Exploration: strategy

Explored with [the method](../exploration.md). Section 2 of [the product map](../product-map.md). Builds on
[research.md](./research.md) and [research-opportunity.md](./research-opportunity.md), which concluded that
research produces proof for beliefs, a record of what was tried and what happened, and delivery into the
work. This round asks what strategy (positioning, offers, pricing, business models, the bet) becomes on top
of that. Exploration only: nothing here is a roadmap, and nothing is decided.

Claims are marked **verified** (file or source), **assumption** or **speculation**.

## Present reality

What strategy is in the code today:

- **The offer is a handful of strings.** One promise, a buyer line, an offer line, up to three pillars,
  audiences as free text, disqualifiers (`DocSchema` in `src/truth/files.ts`). *Verified.*
- **There is no price object.** Pricing is any fact whose id starts with `price.` (`src/truth/index.ts`,
  `pricingTiers`). The suggested first bet regex-scans the offer line for a dollar amount
  (`src/core/dates.ts`). *Verified.*
- **Agents can propose only three offer fields.** `propose_offer_change` and `writeOfferFields` touch the
  promise, buyer and offer line. Audiences, pillars, disqualifiers and price can't be proposed
  (`src/mcp/server.ts`, `src/truth/files.ts`). *Verified.*
- **The bet is the strongest strategic object.** It has a one-line belief, a test (date and pass line), one
  number, a count history and a log of calls with reasons. Pace is a straight-line projection, and the
  target is the first number in the pass line (`targetOf`, `paceOf` in `src/core/bet.ts`). Only a person
  sets it. *Verified.*
- **A second GTM doesn't carry a second offer.** ADR 0008 sells pages as "Landlords at $295, Pest pros in
  packs of 40". But opening a page swaps only the board, its history and the bet (`swap` in
  `src/truth/pages.ts`). The promise, audiences, offer line and prices stay file-wide. Two strategies that
  differ in buyer and price share one promise and one price list, and copy on either page is checked
  against the same offer. *Verified.* This is the most important gap found this round.
- **Kill, keep or scale is prompt text, not code.** The rule ("a product past its test date without
  meeting its pass line is a kill") lives in `STATUS_STEPS` in `src/mcp/prompts.ts`. Each agent
  reapplies it in its own words. *Verified.*
- **Disqualifiers do almost nothing.** Their only use is a hint to score signals in `add_signal`'s
  description (`src/mcp/server.ts`). *Verified.*
- **Two alert kinds are defined but never raised.** `category_overlap` and `cross_channel_drift` appear
  only in `src/core/types.ts`. *Verified by grep.*
- **Copy checks already enforce part of strategy.** Every number in copy needs a fact or the offer behind
  it (hard check), and copy that uses none of the buyers' words is flagged (`src/core/checks.ts`).
  *Verified.*
- **Tract's own strategy is empty.** `tract.tract` has a blank bet and says "No pricing exists yet."
  *Verified.*

## The problem space

What founders want from strategy is not a strategy document. Underneath, they want three things
(assumption, consistent with the research rounds):

1. **To know what to stop.** Most small products die slowly, not quickly. The scarce resource is the
   founder's hours, and the expensive mistake is spending them on the wrong product, buyer or price for
   months.
2. **A price and a buyer that hold up.** Who pays, for what, how much, and why them instead of what they
   do today.
3. **Every piece of work pointing the same way.** Copy, pages, replies and the product itself agreeing
   with the bet, without re-reading a positioning doc.

The full space under "strategy": segmentation and targeting, positioning against alternatives, the
category the product competes in, offers and packaging, price level and metric, business model
(subscription, one-time, usage, service, marketplace), the bet and its stop rule, and allocation of effort
across products. Tract covers the bet well, positioning and offers thinly, price barely, business model and
allocation not at all.

## What conventional practice gets wrong

- **Strategy as an annual document.** Positioning decks and pricing studies are written once and drift
  from the product within weeks. Tract already treats facts this way for code; strategy hasn't caught up.
  *Inherited limit.*
- **Strategy separated from proof.** April Dunford's sequence runs from competitive alternatives to unique
  attributes to value to best-fit customers to market category, and says messaging comes last
  ([Commoncog summary](https://commoncog.com/obviously-awesome/),
  [Lenny's summary](https://lennysnewsletter.com/p/summary-april-dunford-on-product)). In practice the
  "unique attributes" step is asserted in a workshop. In Tract it could be the list of facts the code
  proves. *Speculation on value; the mapping is verified against the types.*
- **Price set by gut, then never touched.** Stripe's own guide warns that a test with a handful of sign-ups
  proves nothing and that tests take weeks ([Stripe](https://stripe.com/resources/more/pricing-experiments)).
  Small products never have the traffic for A/B price tests, so founders don't test at all. *Domain limit:
  small samples.*
- **Waitlists read as demand.** Sign-ups to a coming-soon page overstate demand; raising a hand is not
  paying ([Amplitude](https://amplitude.com/explore/experiment/fake-door-testing),
  [Userpilot](https://userpilot.com/blog/fake-door-testing/)). A paid pre-order or deposit is stronger
  evidence. *Verified as practitioner consensus, not research.*
- **Seat pricing as the default.** AI products moved toward paying per outcome. Intercom's Fin launched at
  $0.99 per resolution and in 2026 moved its metric from resolutions to "outcomes", while admitting that
  outcome pricing costs buyers predictability
  ([Intercom](https://intercom.com/blog/from-resolutions-to-outcomes-evolving-how-fin-delivers-value),
  [Stripe case](https://stripe.com/customers/intercom-pricing)). *Verified.*

What users should stop doing: writing positioning docs, running pricing surveys they can't act on,
picking a price once, and deciding kill or scale by mood.

## Ideas by horizon

Each idea: what the person sees, what the agent does, what objects take part, the value, and what it opens.

### H1: make the current strategy objects real

| Idea | Status |
|---|---|
| **Each GTM page carries its own offer.** Promise, audiences, offer line and prices move into the page alongside the board and bet. Copy on a page is checked against that page's offer. Compare then compares two real strategies, not two boards. | Near-term: `swap` in `src/truth/pages.ts`, `DocSchema`. Data shape change, needs a yes |
| **Price as a structured object.** Amount, currency, period or unit, audience, and the proof in the pricing code. The suggested bet, copy checks and payment links read one object instead of regex. | Near-term: `src/truth/files.ts`, `src/core/dates.ts` |
| **Proposals cover the whole offer.** An agent can propose an audience, a pillar, a disqualifier or a price, each with its evidence ids. | Near-term: `propose_offer_change`, `writeOfferFields` |
| **The bet's belief splits into what has to be true.** "Landlords pay $295" becomes two or three beliefs, each linked to evidence for and against (the research round's outside-proof claims). The bet card shows which belief is weakest. | Near-term: `Bet.says`, `link_evidence`, url anchors (which don't yet go stale, per research-opportunity.md) |
| **Kill, keep or scale computed once, in core.** A pure function over pace, test date, founder minutes and agent cost returns a verdict and its reason. Every agent, the CLI and the app show the same call. | Near-term: `paceOf`, `PortfolioRow`, `STATUS_STEPS` |
| **Disqualifiers do work.** Copy aimed at a disqualified buyer is flagged; signals from them sink; the board marks audiences that match a disqualifier. | Near-term: `checkCopy`, `add_signal` |
| **Tract writes its own bet and price.** The product that asks everyone for a stop rule has none. | Exists as a gap: `tract.tract` |

*User experiences:* the price on the pricing page, in the offer and in the bet are one thing, and a fork
is a genuine alternative strategy. *Value:* fewer wrong-buyer months. *Opens:* everything in H2 depends on
offers being per-page and prices being objects.

### H2: strategy that's checked and that reopens on evidence

**Positioning checked like copy.** The agent assembles the positioning chain from what exists: competitor
cards ("who they'd pick instead", `competitor` in `NODE_KINDS`), verified facts as unique attributes,
pillars as value, audiences and disqualifiers as best-fit buyers. Then it checks it: a pillar no fact
backs, an attribute a rival's dated page also claims, an audience no quote comes from, no alternative named
at all (including "a spreadsheet" or "doing nothing"). These become checks next to the bet, the same way
copy has checks. *Person sees:* a short list of weak links on the bet card, each with a fix drafted.
*Objects:* claims, board nodes, signals, checks. *Value:* positioning that can't quietly become false.
*Status:* near-term once outside proof goes stale (research call 1). Category is the one missing field.

**Strategy reopens on evidence, not the calendar.** When a belief under the bet goes stale or a rival's
price moves, the agent doesn't edit the offer. It forks the GTM, drafts the changed offer on the fork with
the evidence attached, and the person compares the two. *Agent:* reads stale-belief events (which don't
exist yet; only four domain events exist), drafts a page. *Value:* the "strategy changes as the market
changes" hypothesis without letting the market steer the founder week to week. *Status:* near-term after
per-page offers and new events.

**Price tests sized for small numbers.** Instead of A/B splits that never reach significance, tests that
decide on a handful of buyers: ask the next ten interested buyers at a higher price and stop at the first
three who pay, or offer two packs on two channels. The bet's pass line already holds this kind of rule.
Two Stripe payment links, one per price, carry refs. Stripe's MCP server has `create_price` and
`create_payment_link` (Context7, `/stripe/ai` manifest). Today Tract's name filter blocks both as writes,
and ADR 0001's line is about what reaches a buyer. An unshared payment link reaches nobody, much like a
Gmail draft. *Value:* a founder learns their price in weeks with real money. *Status:* near-term; needs a
yes on whether drafting a payment link counts as delivering.

**Offers built from what buyers said.** Quotes pinned to cards ("I only need it for the busy season",
"can you just do it for me?") become offer proposals: a seasonal plan, a pack, a done-for-you tier. Each
proposal cites the quotes. *Status:* near-term with whole-offer proposals.

**Offers that agents can read and buy.** `agentReadable` already exists on board nodes. The offer and
price could publish as structured data and, for physical goods, as a product feed. The Agentic Commerce
Protocol has merchants send a daily CSV or JSON feed with price and inventory, with access limited to
approved partners ([OpenAI](https://developers.openai.com/commerce/guides/key-concepts),
[Stripe docs](https://docs.stripe.com/agentic-commerce/protocols/acp)). *Value:* the offer stays true
in every place a buyer's agent reads it. *Status:* near-term for structured data on the product's own
pages; longer-term for feeds (partner approval).

**Products without a repo.** A local bakery, a consulting service or a hardware product still has a
promise, an offer, a price and claims. Proof is a menu page, a booking calendar or a spec sheet, so url
proof has to fingerprint the page (research-opportunity.md found it hashes only the address). Google
Business Profile's API accepts Offer posts with coupon code, redemption link and terms
([Google](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts)),
so a local offer could be drafted as one. *Status:* longer-term; needs products without code (research
call 1) and page fingerprints.

### H3: strategy as the deciding layer for many businesses

**Start from the bet, not the code.** Extends research direction 3. A product begins as an offer and a
stop rule. The test uses money, not sign-ups: a refundable pre-order through a payment link. Only a passed
test produces a build spec. *First step:* per-page offers plus payment-link tests on an existing product.
*Has to become true:* `start_product` accepts a file without code (`checkStartable` in
`src/truth/start.ts` refuses today).

**Founder time allocated like a budget.** Across 10 or 100 products, the strategic question is which bet
gets the next hour. A weekly allocation: "Spend 3 hours on A (ahead, cheap), 1 on B (behind, test ends
Friday), none on C (kill)". *First step:* record founder minutes and agent cost per run (research H1), then
the core kill or scale function. *Has to become true:* those minutes are measured reliably.

**Offers across the portfolio.** One buyer in `you.tract` across several products makes bundles,
cross-sells and shared pricing pages natural. *First step:* structured audiences so two products' buyers
can be matched. *Speculation:* most solo portfolios sell unrelated products to the same kind of buyer.

**Starting prices from what other businesses learned.** Opt-in, banded outcomes: "products sold to
landlords at $200 to $400 a year passed their test 3 times in 8". *Has to become true:* enough
contributing businesses and a people-free outcome record (research H3).

**Agents pre-screen offers on simulated buyers.** Evidence is against this as a price setter. A NeurIPS
2026 paper finds LLM willingness-to-pay estimates reverse the human ranking of attribute importance even
when error metrics look fine ([NeurIPS](https://neurips.cc/virtual/2026/169654)); another finds LLM
estimates around 64 to 90% of human willingness to pay in one study, while concept-level purchase intent
replicated reasonably ([arXiv 2510.08338](https://arxiv.org/html/2510.08338v2)). At most it cuts obviously
weak offer variants before a real test. *Speculation;* keep it out of anything that sets a price.

## Across scales

| Scale | What strategy is worth | Shape |
|---|---|---|
| 1 person, 1 product | A stop rule that gets honored, a price set from real payments | The bet, per-page offers, small-number price tests |
| 1 person, 10 products | Which product gets the next hour; killing on time | Core kill or scale verdict, time allocation, offers reused across a shared buyer |
| Small team, 100 products | Starting each product from a tested offer of a similar one; ideas killed before code | Start from the bet, launch as a diff of the nearest product's offer |
| Ecosystem | Starting prices and positioning patterns by buyer type | Opt-in banded outcomes; offers readable by buyers' agents |

## Interactions with other domains

| Domain | Strategy gives | Strategy needs |
|---|---|---|
| Portfolio | Per-product verdicts, the shared buyer, bundle candidates | Founder minutes and agent cost per product |
| Overview | The one call due and its reason | A place for it in the gate (exists) |
| Research | The beliefs worth checking, so re-checks have a decision attached | Outside proof that goes stale, quotes, rival prices |
| Distribution | Which audience and channel each page targets | Which channels reach which audience, at what cost |
| Creative | The promise, pillars, price and disqualifiers copy is checked against | Which claims and quotes earned results |
| Revenue | The price, the payment link, the pass line | Payments by ref (no `results` table today) |
| Customers | Who the best-fit buyer turned out to be | Retention and churn reasons, to correct the audience |
| Experiments | Hypotheses (beliefs), forks to compare | A decision rule that works on small numbers |
| Performance | The one number per bet | Readings tied to refs and pages |

The strongest combinations: per-page offers plus refs plus payment links (a real price test, end to end);
belief claims plus stale events plus forks (strategy reopens with the alternative drafted); founder minutes
plus core verdict plus shared buyer (portfolio allocation).

## External capabilities found

- Stripe MCP server: 23 tools including `create_price`, `create_payment_link`, `list_subscriptions`;
  restricted keys with only the assigned permissions are Stripe's recommended setup (Context7,
  `/stripe/ai`). *Verified.* Tract's name filter would pass `list_*` and block `create_*`.
- Agentic Commerce Protocol: product feeds and checkout inside ChatGPT, approved partners only, fee on
  completed purchases ([Stripe newsroom](https://stripe.com/newsroom/news/stripe-openai-instant-checkout)).
  *Verified.*
- Google Business Profile API: Offer posts via `localPosts` with `topicType: OFFER`. *Verified on the v4
  reference; current version not confirmed.*
- The FTC's click-to-cancel rule was vacated in July 2025; the 1973 negative option rule and state
  auto-renewal laws still apply ([WilmerHale](https://www.wilmerhale.com/insights/client-alerts/20250801-eighth-circuit-vacates-the-ftcs-click-to-cancel-rule-but-federal-and-state-regulators-likely-to-remain-active)).
  *Verified through August 2025.* Any subscription offer Tract drafts still needs clear renewal and cancel
  terms.

## Contradictions and risks

- **One promise per product versus several GTMs.** The README's invariant is one promise per product; ADR
  0008 wants several ways to sell it. Either the promise moves to the page, or a "product" really means one
  GTM and a page is a different product. This needs a call, not a workaround.
- **Strategy that changes with the market versus trust.** Research on price fairness finds frequent,
  unexplained price changes can lower trust, though one study found no effect on purchase intent
  ([VU thesis](https://epublications.vu.lt/object/elaba:229584085/229584085.pdf),
  [Friedman and Toubia](https://business.columbia.edu/sites/default/files-efs/citation_file_upload/Friedman%20and%20Toubia%202022.pdf)).
  Evidence against my favorite H2 idea: reopening strategy on every stale belief could make founders
  change course too often. A cooldown or a minimum test length may matter more than speed. *Assumption.*
- **Small samples.** Pace is linear and a test of 10 buyers is noise. The value of the bet may be that it
  forces a decision on a date, not that it measures well. If so, more statistics add nothing; honored stop
  rules do. *Assumption, and it cuts against optimizing price precisely.*
- **"Only a person sets the bet" versus agents drafting strategy.** Drafting forks keeps the person's yes,
  but a person comparing five agent-drafted strategies a week is attention spent, not saved.
- **Payment links versus ADR 0001.** A link isn't sent until a person shares it, but a person might share
  it without re-reading the price. The line has to be explicit.
- **Outcome pricing for Tract itself.** Attractive given Intercom's move, but Tract never sends and
  results by ref have nowhere to land, so it can't count the outcome it would charge for.
- **Blind spot:** none of this has been checked with a founder running more than three products. The
  portfolio buyer is still an assumption from the research round.

## Questions

**Calls for Jacob:**
1. Does the offer (promise, audiences, price) move into each GTM page, which changes the "one promise per
   product" invariant and the file's shape?
2. Does price become a structured object instead of facts named `price.*`?
3. Is drafting a Stripe price or payment link allowed, the way a Gmail draft is? It touches ADR 0001 and
   the read-only filter, a security rule.
4. What does Tract charge, and whom? Its own bet and price are blank.

**Questions only evidence can answer:**
- Do founders honor a computed kill verdict more often than one they work out themselves?
- On a real product, does a payment-link test at two prices settle the price within one test period?
- Does a checked positioning chain change any decision, or only add red marks?
- Would forks drafted from stale beliefs be read, or ignored like most alerts?
