# Exploration: experiments and performance

Explored with [the method](../exploration.md). Sections 8 and 9 of [the product map](../product-map.md)
(Experiments: hypotheses, interventions, validation, accumulated learning. Performance: outcomes,
attribution, economics, measurement, forecasting, growth accounting). This is one of several parallel
explorations. It builds on [research.md](./research.md) and
[research-opportunity.md](./research-opportunity.md), which proposed an outcome record and found that
results by ref have nowhere to land. Nothing here is a roadmap.

Claims are marked **verified** (with a file or source), **assumption** or **speculation**.

## Present reality

What exists in the code today:

- **The bet is already a hypothesis with a stop rule.** `Bet` holds what has to be true (`says`), a test
  with a date and a pass line, the one number that decides it (`primary`), a running count, a daily
  tally and a log of every call with its reason and the count it was made at (`src/core/types.ts`,
  `src/core/bet.ts`). *Verified.* A killed bet with its reason is already a learning record. It just
  isn't read by anything across products.
- **Pace is a straight-line projection.** `paceOf` divides the count by days in, projects to the date,
  and calls it ahead (projected at least 1.2x the target), on pace, or behind. Under 3 days, or a week at
  zero, it says "too early" (`src/core/bet.ts`). *Verified.* There is no uncertainty in it.
- **"What moved it" is a 7-day window.** `momentsOf` lists copy published in the week before each count
  went up, labeled "not proof, but the first place to look". *Verified.* That's honest.
- **The numbers strip flags any 20% drop and names the last agent change before it** ("down 46% since
  Codex's change at 3:12"). `dropOf` uses `DROP = 0.2` with no minimum count, and `causeOf` picks the
  latest agent board change within 7 days, ignoring the person's own changes
  (`web/src/views/board/Watch.tsx`). *Verified.*
- **Readings are bare numbers.** `signal_readings` stores product, card, label, value, period, source.
  No ref, no record of which piece or which run produced them (`src/signal/readings.ts`,
  `src/shared/db.ts`). *Verified.*
- **Refs go out but never come back.** `tagLinks` adds `?ref=<copy id>` to every link in rendered copy
  (`src/core/ref.ts`, used in `src/core/channels.ts`). The `results` table was dropped in v3
  (`src/shared/db.ts`), so ADR 0005's path doesn't exist. *Verified.*
- **Compare ranks GTMs by projected share of target** and badges the top one "Best pace"
  (`web/src/views/board/Compare.tsx`). *Verified.* GTMs (ADR 0008) usually run in different weeks or to
  different audiences, so this ranking compares things that aren't comparable (assumption about how they
  are used).
- **Checks warn when a live card has no number** (`src/canvas/gtmchecks.ts`). *Verified.* This is the
  seed of measurement as a rule rather than a dashboard.
- **No run cost, no person's minutes.** `runs` and `clicks` exist but hold no cost or duration
  (`src/shared/db.ts`). Human minutes per outcome can't be computed today. *Verified.*

## The problem space

What the founder actually wants from these two sections, in their words (assumption):
1. "Is this working, or am I fooling myself?"
2. "Where should my next hour go?"
3. "What did I learn that I won't have to learn again?"
4. "How much money and time am I putting in per customer?"

The difficulty is specific. A solo founder's product sees 5 to 50 outcomes a month. Tract never sends
(ADR 0001), so it doesn't see opens, clicks or replies directly. The founder's own audience grows over
time, so later launches look better regardless of what changed. Several products share one founder and
one audience, so they aren't independent.

## What conventional software gets wrong

- **It is built for traffic the founder doesn't have.** Detecting a lift from 2% to 4% conversion with
  80% power at the usual 5% threshold takes about 1,140 visitors per arm; 5% to 10% takes about 430; 10%
  to 20% about 200 (computed with the standard two-proportion formula). PostHog's Bayesian engine won't
  analyze a variant with fewer than 50 exposures, or a funnel with fewer than 5 conversions per variant
  ([PostHog docs](https://posthog.com/docs/experiments/statistics-bayesian)). *Verified.* Most solo
  products can't run a conventional A/B test on anything but their biggest page.
- **Every test starts from zero.** GrowthBook's Bayesian engine defaults to an uninformative prior, so
  past experiments don't inform the next one unless someone sets a prior by hand. Its optional default
  prior, N(0, 0.3) on lift, came from the distribution of effects GrowthBook has seen across customers
  ([GrowthBook docs](https://docs.growthbook.io/statistics/overview), checked through Context7).
  *Verified.* The accumulated learning exists in the vendor's data, not in the user's tool.
- **The hypothesis is written after the result.** Dashboards show numbers with no record of what anyone
  expected, so every move gets a story afterwards.
- **Attribution is treated as plumbing.** Multi-touch models chase credit across touchpoints the
  founder can't see anyway. Self-reported "how did you hear about us" answers disagree a lot with
  tracked data, overrepresent familiar channels, and fade within days
  ([RevenueCat](https://www.revenuecat.com/blog/growth/how-did-you-hear-about-us-surveys),
  [Formbricks](https://formbricks.com/survey-templates/marketing-attribution)). *Verified, vendor
  sources.* Neither method alone is right; together they cross-check.
- **Measurement is a destination.** Someone has to open the dashboard. At a few hours a week per
  product, nobody does.
- **Peeking.** Checking daily and stopping on a good day inflates false wins. Sequential methods fix
  this by widening intervals early: Statsig uses mixture sequential tests
  ([Statsig docs](https://docs.statsig.com/experiments/advanced-setup/sequential-testing)); GrowthBook
  offers sequential testing only in its frequentist engine
  ([GrowthBook](https://docs.growthbook.io/statistics/sequential)). *Verified.* Tract's numbers strip
  peeks every time a reading lands.

## One loop or two?

**Mostly one.** An experiment is a hypothesis, an intervention, a measurement and a decision.
Performance is the measurement and the decision without the hypothesis. Tract's bet already joins them:
`says` is the hypothesis, published copy and commits are interventions, readings and the count are the
measurement, and the log is the decision and the learning. A number with no bet attached is a dashboard.
A bet with no number is an opinion. Keeping them apart is how conventional tools ended up with both.

**What doesn't fit the loop:**
- **Accounting.** MRR, cash, refunds and runway are true regardless of any hypothesis, and investors,
  taxes and acquirers need them. These can be read from Stripe on demand (Sigma has MRR templates,
  [Stripe docs](https://docs.stripe.com/billing/subscriptions/view-metrics)) and shouldn't be stored or
  re-modeled by Tract. *Verified for Stripe.*
- **Allocation across products.** "Which product gets my next hour" sits above any one bet. It's the
  portfolio question and needs every bet's outcome and cost side by side.

So the shape is: one learning loop per bet, an accounting read on demand, and an allocation view across
products. No Experiments or Performance destination.

## Ideas by horizon

### H1: Evolution

**1. Pace as a chance of passing.** *Near-term:* `paceOf` in `src/core/bet.ts`, pure, no new data.
- *User sees:* "About 1 in 8 chance to reach 10 by the 20th" instead of "Behind: on pace for 6 of 10".
- *Agent does:* nothing new; the function changes.
- *How:* treat counts as a Poisson rate with a gamma posterior. Example: 3 counted in 14 days, 7 more
  needed in the next 14 days. The straight line says "on pace for 6". The posterior says about a 13%
  chance of passing (computed by simulation). Same data, an honest answer, and it tells the founder
  whether "test longer" is worth it.
- *Value:* the weekly keep, kill or scale call becomes a decision under stated uncertainty.

**2. Drops that are bigger than noise.** *Near-term:* `dropOf` and `causeOf` in
`web/src/views/board/Watch.tsx`.
- With a weekly count expected at 5, seeing 4 or fewer happens 44% of the time by chance, and 3 or fewer
  27% (Poisson, computed). Today both turn red and name an agent. That teaches the founder to distrust
  agents for no reason.
- *Change:* flag a drop only when it is unlikely under the recent history (a Poisson or binomial check
  against the last 12 values, which `Reading.history` already holds). List every change before it in
  the window, the person's own and published copy included, not only the latest agent's.

**3. One tap of attribution at the moment of counting.** *Near-term:* the "+ 1" button in
`web/src/components/patterns/Bet.tsx`, `Asset.delivered` and `Asset.published`.
- *User sees:* after "+ 1", a short row of the pieces that went out in the last 14 days, plus "a
  reply", "they found us", "don't know". One tap or skip.
- *Why it works:* at 5 to 50 outcomes, the founder often knows who paid and why (they emailed, they
  replied to a thread). That knowledge is lost today. This is self-reported attribution from the seller
  instead of the buyer, collected when recall is best.
- *Value:* the first outcome rows with a piece attached, without any integration.

**4. Record run cost and the person's minutes.** *Near-term,* from research.md: Agent SDK
`total_cost_usd`, time from a gate item appearing to the click in `clicks`. Without this, "human minutes
per outcome" is a slogan.

**5. A measurement check on the bet.** *Near-term:* `src/canvas/gtmchecks.ts`.
- A bet whose `primary` matches no reading (`primaryOf` returns null) and has no manual count gets a warn:
  "Nothing counts this number."
- A bet whose pass line can't be told apart from noise gets a warn with the reason: "10 signups in 14
  days from a page that gets about 80 visits a week can pass by luck. Make it 20, or run it 30 days."
- This is where measurement stops being a dashboard: it's a check like a failing test, fixed by an agent.

### H2: Transformation

**6. The ref survives to the payment.** *Near-term:* `tagLinks`, an agent's code change in the product
repo, Stripe metadata.
- Tract can't see sends, but it lives in the repo. An agent writes the small piece of product code that
  reads `?ref=` on landing, keeps it in a first-party cookie, and attaches it to the signup row and the
  Stripe customer's metadata. The founder merges the PR, which is the approval.
- Results then come back by query (PostHog, Stripe) and land as outcome rows keyed by ref. This rebuilds
  ADR 0005's path without vendor adapters, as ADR 0005 intended.
- *Value:* attribution with no tracking vendor, no people data in Tract (a ref is a copy id), and it
  works for any stack the agent can edit.
- *Caveat:* refs only cover clicks. Word of mouth, dark social and AI-answer referrals stay unattributed.
  That's why idea 3 stays.

**7. Every commit and every publish is an intervention on the timeline.** *Near-term:* git history,
`Asset.published`, `momentsOf`.
- No analytics tool knows when the product changed. Tract does. Each reading's history gets marks for
  deploys that touched a page's code, copy that went out, and bet calls.
- Pre/post comparisons around a mark, with honest intervals, become a cheap default analysis. Google's
  CausalImpact does this with a model fit on the period before and control series that weren't affected
  ([CausalImpact](https://google.github.io/CausalImpact/CausalImpact.html)). *Verified.* It warns that
  marketing data is noisy and intervals widen fast.

**8. A forecast before every bet and every piece.** *Near-term:* a field on the bet and on copy.
- *Agent does:* when a bet is set or copy is approved, the agent writes an expected range ("3 to 8
  signups in 14 days") with the evidence it used. The founder can adjust it.
- When the result lands, the forecast is scored. Over months, Tract knows whether the agent's and the
  founder's forecasts are calibrated, per channel and per product.
- *Why this matters at small scale:* one experiment with 12 outcomes says little. Sixty scored forecasts
  across products say a lot about whose judgment to trust. Calibration accumulates even when no single
  test is conclusive.
- *Evidence against:* calibration needs dozens of resolved forecasts before it means anything
  (assumption), and an anchored forecast can bias how the founder reads the result.

**9. Tests designed for the data you have.** *Near-term:* agent guidance plus Vercel Flags or PostHog
flags in the repo.
- The agent picks a design by expected volume:
  - under about 20 outcomes per test: big swings only (a different offer, price or audience, not a
    headline tweak), judged on direction and buyers' words.
  - a few hundred visits: alternate the variant by week (a switchback) when the page can't be split.
  - 1,000+ visits per arm: a real split using flags. Vercel Flags supports A/B tests with buckets measured
    in Web Analytics or the founder's own warehouse
    ([Vercel](https://vercel.com/docs/flags/vercel-flags)). *Verified.* The agent writes the flag in code;
    merging is the approval.
- Each test states up front what it can and can't show. This replaces "run an A/B test" as the default
  answer.

**10. Compare stops ranking what isn't comparable.** *Near-term:* `Compare.tsx`.
- When two GTMs ran in different weeks or to different audiences, Compare says so ("not a fair test:
  different weeks"). When they ran side by side on split traffic (idea 9), it shows a chance-to-win, as
  GrowthBook and PostHog do.
- Example of what honest looks like: 2 of 100 against 6 of 100 gives about a 92% chance the second is
  better (beta posterior, computed). That sounds decisive. The interval on the difference still runs from
  roughly zero to ten points.

### H3: Expansion

**11. Each product's tests start from the portfolio's priors.** *Longer-term.* Needs: outcome rows
across 5+ products with structured audiences and channels.
- A test of "reply in a community thread" for product 7 starts with a prior built from products 1 to 6
  (a hierarchical beta prior fit by empirical Bayes, so the pooling weight comes from how much products
  actually differ). Research on bandits shows warm-start priors help most when traffic is small, and that
  naive pooling biases results ([shrinkage in online experiments](https://arxiv.org/pdf/1904.12918),
  [multi-task bandits](https://arxiv.org/pdf/2002.01129v1.pdf)). *Verified as a method.*
- This is transfer of learning with a stated weight, not a playbook. If products differ a lot, the
  prior is weak and says so.
- *First step:* the outcome record with channel and format fields, and idea 3.

**12. The other products are the control group.** *Longer-term, speculation.* When one product changes
something, the founder's other products form the comparison series for a pre/post analysis
(synthetic control). *Risk:* they share one founder, one audience and one posting schedule, so a launch
in one spills into the others. This may fail exactly where it's most needed.

**13. Human minutes and dollars per outcome as the allocation number.** *Longer-term.* Needs: ideas 3,
4 and 6.
- The weekly status ranks products and channels by outcomes per founder hour and per agent dollar, each
  with its interval. "Product B: about 1 paying customer per 40 minutes. Product D: none in 6 hours,
  1 in 5 chance the bet passes. Kill D."
- Choosing where hours go is a bandit problem (Thompson sampling over products). *Speculation:* markets
  shift and the founder's hours aren't interchangeable, so a literal bandit would mislead. Use it as a
  ranking with uncertainty, not an autopilot.

**14. Opt-in effect sizes across founders.** *Longer-term.* Needs: roughly 1,000 contributing
businesses (assumption, from research-opportunity.md) and people-free rows. GrowthBook's default prior
is exactly this kind of asset built from its customers' effects. A GTM version (typical lift from a
price change, a community post, a launch on a directory) would make every new founder's first test less
noisy. *First step:* keep the outcome record free of people from day one.

## What can honestly be learned at small scale

From 5 to 50 outcomes, a founder can learn:
- **Whether anything works at all.** Zero in 40 tries bounds the rate below about 7.5% (the rule of
  three). 3 in 40 puts it somewhere between about 3% and 20% (beta posterior, computed).
- **Very large differences.** A 3x gap shows up; a 20% lift doesn't.
- **Why, from words.** Replies, objections and reasons for paying carry more information per outcome
  than counts. Research's quotes belong in this loop.
- **Calibration over many small tests,** not certainty from any one.

What can't be learned: small lifts, channel attribution percentages, or which of several simultaneous
changes caused a move. Tract should say so in place rather than display false precision. Sequential
methods (always-valid intervals) let the founder look daily without inflating false wins, at the cost
of wider intervals early.

## What the founder should stop doing

- Headline A/B tests on pages with a few hundred visits a month.
- Checking dashboards daily and reacting to week-on-week swings in small counts.
- Building funnels and attribution models before the first 20 customers.
- Writing up learnings after the fact. The bet log and scored forecasts are the write-up.

## Across scales

| Scale | What these sections are worth |
|---|---|
| 1 person, 1 product | Honest pace, noise-aware alerts, one-tap attribution, bets that can actually fail. Mostly H1 |
| 1 person, 10 products | Minutes and dollars per outcome rank products; priors from siblings; forecast calibration becomes meaningful |
| Small team, 100 products | Hierarchical priors per channel and audience; kill rates by idea type; a launch starts with a forecast that has a track record |
| Ecosystem | Opt-in effect sizes across founders; a public "what works for small software" benchmark as a distribution surface |

## Interactions with other domains

- **Research:** the outcome record is shared. Beliefs as claims (research.md) get scored by outcomes, and
  a belief contradicted by results goes stale.
- **Strategy:** the bet is the hypothesis. Test design (idea 9) and the noise check (idea 5) set the stop
  rule. Pricing and offer changes are the big swings small samples can detect.
- **Distribution:** results by channel come through refs and one-tap attribution. Channel priors (idea 11)
  are distribution intelligence for the portfolio.
- **Creative:** which claim or quote a piece used, joined to its result, says which words earn outcomes.
  Copy variants are the most common, and least detectable, test.
- **Revenue:** payments by ref through Stripe metadata (idea 6); dollars per outcome.
- **Customers:** retention is the outcome that matters most and the slowest to read. A bet that passes on
  signups and fails on 30-day retention needs a second number.
- **Portfolio:** allocation (idea 13), priors (idea 11), synthetic control (idea 12).
- **Product truth:** commits as interventions (idea 7). Tract's unique position is knowing when the
  product changed.
- **Overview and the gate:** "make the call" arrives with a chance of passing and the cost so far.
- **Agents and observability:** run cost and read logs feed minutes and dollars per outcome.

## External capabilities found

| Capability | What it offers | Source |
|---|---|---|
| PostHog experiments | Bayesian and frequentist engines; 50 exposures and 5 conversions per variant minimum | [posthog.com](https://posthog.com/docs/experiments/statistics-bayesian) |
| GrowthBook | Bayesian default, proper priors on lift, CUPED, sequential testing (frequentist only); `gbstats` Python package | [docs.growthbook.io](https://docs.growthbook.io/statistics/details), Context7 |
| Statsig | Sequential testing with mSPRT intervals | [docs.statsig.com](https://docs.statsig.com/experiments/advanced-setup/sequential-testing) |
| Vercel Flags and Flags SDK | Buckets for A/B tests, measured in Web Analytics or a warehouse; precompute for static pages | [vercel.com](https://vercel.com/docs/flags/vercel-flags) |
| Stripe Sigma and Billing metrics | MRR definitions and templates; customer metadata | [docs.stripe.com](https://docs.stripe.com/billing/subscriptions/view-metrics) |
| CausalImpact | Pre/post effect with control series and intervals | [google.github.io](https://google.github.io/CausalImpact/CausalImpact.html) |
| Empirical-Bayes bandits | Warm-start priors pooled across experiments | [arXiv 1904.12918](https://arxiv.org/pdf/1904.12918) |

Tract should build none of these. The statistics for ideas 1, 2, 5 and 10 are a few dozen lines of pure
math that fit `src/core`. Splits run on the founder's own flags. Accounting stays in Stripe.

Note: the PostHog connector exposes one tool, `exec`, which the read-only filter rejects
(research-opportunity.md, *verified* there). Until that changes, agents can't read experiment results
from PostHog through Tract.

## Contradictions and risks

- **The biggest: honesty against motivation.** Shown honestly, most solo founders' tests are
  inconclusive. "1 in 8 chance" and "can't tell yet" every week may feel worse than a straight line that
  says "on pace", and the founder may stop looking. Evidence against my favorite idea (pace as a
  probability): people misread probabilities, and a confident wrong answer often gets more use than a
  hedged right one (assumption). Test it with the founder before changing what the bet shows.
- **Goodhart on human minutes.** If minutes per outcome is the number, the fastest way to improve it is
  to approve without reading. That attacks ADR 0001's whole point. Minutes should be shown, not optimized.
- **Confounding never goes away.** Audience growth, seasonality, and launches across products that share
  one audience. Synthetic control (idea 12) may fail for this reason.
- **Refs into Stripe metadata** add product code that touches billing. It's the founder's code and a
  merged PR, but it's billing.
- **Self-reported attribution is biased** toward what the founder remembers and what Tract lists.
- **Forecasts can anchor** both the agent and the founder. Scoring them needs many resolved forecasts.
- **Agent blame.** The numbers strip naming "Codex's change" for a drop that's likely noise is already a
  trust risk (verified behavior, computed odds).
- **Retention lag.** Bets judged in 14 days on signups can pass products that fail on retention.

## Questions

**For Jacob:**
1. Where do outcome rows live, and does `signal_readings` get a ref key or does ADR 0005's path get
   rebuilt? (Same open call as research-opportunity.md.)
2. May agents write measurement code into a product repo as a standard step: ref capture at signup,
   refs into Stripe customer metadata, flags for split tests? Merging is the approval, but it touches
   billing and the product itself.
3. Does the bet show a chance of passing instead of (or beside) "on pace for N"? This changes what the
   weekly call rests on, and what `tract status`, Compare and the MCP report.
4. Should Compare stop badging "Best pace" when GTMs didn't run side by side?
5. Should the numbers strip stop naming an agent as the cause of a drop?

**For evidence:**
- Does one-tap attribution at "+ 1" get used, or skipped?
- Over three months, are agent forecasts better calibrated than the founder's?
- On Tract's own products, how many 20% drops in the last quarter were noise?
- Does a prior from sibling products predict the next product's results better than no prior?
