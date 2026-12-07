# Domain model: revenue, customers, experiments and performance

Second-round exploration. Round one ([revenue-and-customers.md](../revenue-and-customers.md),
[experiments-and-performance.md](../experiments-and-performance.md)) listed ideas. This round models the
domain formally: what the objects are, what must always be true about them, how they change, where each
number comes from, and which parts are code, which are agent judgment and which belong to Stripe or
PostHog. Nothing here is implemented or decided.

Claims are marked **verified** (file or source cited), **assumption** or **speculation**.

## 0. Grounding

Read for this round: `AGENTS.md`, `GLOSSARY-MAP.md`, every ADR, `docs/exploration.md`,
`docs/product-map.md`, the synthesis, primitives and both round-one files, plus `src/core/types.ts`,
`src/core/bet.ts`, `src/core/ref.ts`, `src/signal/readings.ts`, `src/signal/entities.ts`,
`src/shared/db.ts`, `src/shared/events.ts`. External capabilities checked through Context7:
Stripe (`/websites/stripe`) and PostHog (`/websites/posthog`).

Facts in the code that shape the model (all **verified**):

| Fact | Where | Why it matters here |
|---|---|---|
| `Reading.value` is a `real` with a free-text `period` and `source`, no subject, no sample size | `src/signal/readings.ts`, `db.ts` | Money stored here would be a float with no currency. A reading can't say what it counted or over whom |
| `Bet.count` is typed by hand; `withHistory` keeps one count per day (the day's last) | `src/core/bet.ts` | Earlier counts that day and who entered them are lost |
| `Bet.log[].n` stores the count a call was made at | `src/core/types.ts` | The seed of "a decision records what was known when". Only one number is kept |
| `targetOf` takes the first integer in the pass line | `src/core/bet.ts` | "3 paying or $50/mo" becomes 3; the `$50/mo` half is ignored |
| `primaryOf` binds the bet's number to a reading by fuzzy label match | `src/core/bet.ts` | Renaming a reading can silently rebind the metric that decides a bet |
| `paceOf` is a straight-line projection with no uncertainty | `src/core/bet.ts` | Replaced below by a posterior |
| Entities resolve by email or profile URL and are shared across products | `src/signal/entities.ts` | The party object exists; it has no relationship state |
| `results`, `accounts`, `touches` dropped in v3 | `src/shared/db.ts` | Outcomes have nowhere to land |
| Four domain events, none commercial | `src/core/types.ts` `DomainEvent` | Every event below is new |
| `AGENTS.md` names three contexts; ADR 0006 names four (with Execution & Safety) | both files | Minor drift; this doc uses the three in code |

## 1. Pressure-testing the kernel

Round one proposed thirteen objects: product, offer per GTM, audience, person or company, claim with typed
proof, evidence item, copy with delivery, surface, bet with arms, decision, outcome, run, rule. These four
domains add six candidates: relationship, metric, observation, ledger, cohort and attribution. The test
for each: does it have its own identity and invariants that no other object can hold, or is it a query or
a property of something that already exists?

| Candidate | Own identity? | Own invariants? | Verdict |
|---|---|---|---|
| **Observation** | Yes: a source said a value about a subject at a time | Immutable; provenance required; money as integer minor units; idempotent by external id | **Primitive.** It generalizes reading, signal, evidence item and outcome |
| **Metric** | Yes: a named, versioned definition | Definition is code or a fixed query; version changes when the definition changes; can't be edited by a model | **Primitive.** Today it's a fuzzy label match (`primaryOf`) |
| **Outcome** | No. It's an observation joined to a ref | None beyond the observation's | **Composition:** observation + attribution |
| **Reading** | No. It's an aggregate of observations under a metric for a period | Must name its metric version and n | **Derived view.** Keep the word for the UI number |
| **Relationship** | No. Its state is a pure function of observations about one party and one product | Stage is derived, never typed | **Projection.** Cached in SQLite, never authored |
| **Ledger** | No. It's a property: money observations are append-only and keyed by the external id | Append-only, no updates, corrections as new rows | **Property of observation**, not an object |
| **Cohort** | No. It's a set definition: parties whose first observation of kind K fell in period P | Membership fixed once its period closes | **Value object** inside a metric definition |
| **Attribution** | No. It's the output of a named model applied to observations | Always labeled with the model; never stored as a fact | **Value object** (model name + version + weights) |
| **Evidence item** | Same shape as observation (source, time, subject, value), with text instead of a number | Same as observation | **Merged into observation** (speculation: see risk below) |

### Is "outcome" the same as "observation" or "reading"?

No, and keeping them separate words in the model clears up the blur round one had.

- An **observation** is raw and immutable: "Stripe reported `checkout.session.completed` for 2,900 USD
  cents with `client_reference_id=launch-post`, event `evt_…`, created at T, fetched at T2."
- An **outcome** is what a piece of work produced. It's that observation plus an attribution: "launch-post
  produced one payment." Change the attribution model and the outcome changes; the observation doesn't.
- A **reading** is an aggregate shown on a card: "Paying landlords: 4 this month (n = 4, source Stripe,
  metric `paying@2`)." It's a computed view over observations under one metric version.

### The tightened set

Thirteen, the same count as round one, but covering six more concepts:

| # | Primitive | Lives in | Change from round one |
|---|---|---|---|
| 1 | Product | `.tract` + `products` table | Unchanged |
| 2 | Offer (per GTM page) | `.tract` | Holds price claims and the plan list |
| 3 | Audience | `.tract` | Unchanged |
| 4 | Party (person or company) | SQLite `entities` | Renamed in the model only; the code word stays `Entity` |
| 5 | Claim with typed proof | `.tract` | Proof may point at an observation (a Stripe Price read) |
| 6 | **Observation** | SQLite (people) or `.tract` (people-free aggregates) | Absorbs signal, evidence item, reading rows and outcome |
| 7 | **Metric** | `.tract` | New. Absorbs cohort and the bet's `primary` |
| 8 | Copy with delivery | `.tract` | Its ref is the join key to observations |
| 9 | Surface | `.tract` | Unchanged |
| 10 | Bet with arms and its registered test | `.tract` | Test becomes a frozen pre-registration |
| 11 | Decision | `.tract` (bet log) + SQLite (per-person calls) | Records a snapshot of what was known |
| 12 | Run | SQLite | Carries cost and person-minutes |
| 13 | Rule | `.tract` | Unchanged |

Removed as primitives: outcome, evidence item (both into observation). Never added: relationship,
cohort, ledger, attribution, reading (projections, value objects or properties).

**Risk in merging evidence into observation (speculation):** a quote and a payment have very different
invariants. The merge only holds if `kind` is a closed, typed union with per-kind rules (money kinds
require `Money`; text kinds require consent state when public), not a generic JSON payload, which the
primitives doc already warned against. If the per-kind rules end up diverging more than they share,
keep evidence item separate and the count goes to fourteen.

## 2. Shared value objects

These are used by all four domains. Each is immutable and compared by value.

| Value object | Shape | Invariants |
|---|---|---|
| `Money` | `{ minor: integer, currency: ISO-4217 }` | Integer only. Arithmetic only within one currency; mixing currencies needs an explicit `FxRate` observation with its source and date. Never a float. Stripe already returns integer minor units (`unit_amount: 1099`, `currency: "usd"`; **verified**, Stripe subscription object via Context7) |
| `Instant` | ISO timestamp, UTC | Two instants on every observation: `occurredAt` (when it happened at the source) and `observedAt` (when Tract fetched it) |
| `Period` | `{ from, to, tz }`, half-open | Weeks and months are named in the product's time zone; a period with `to` in the future is "open" and its aggregates are provisional |
| `Ref` | string | Must match `^[A-Za-z0-9_-]{1,200}$` because Stripe silently drops an invalid `client_reference_id` while the page keeps working (**verified**, Stripe payment-links URL parameters). Today's ref is the copy id (`src/core/ref.ts`); ids with dots would be lost without an error |
| `Provenance` | `{ source, sourceObjectId, query?, queryHash?, by, observedAt }` | Required on every observation. `by` is a person, an agent run id or a connector. A manual entry has `source: "manual"` and is shown as such |
| `Count` | `{ k, n, unit }` | Successes `k` out of exposures `n` over a stated unit (visitors, trials, customers). Rates are never stored without `n` |
| `Estimate` | `{ point, low, high, level, method, methodVersion, k, n }` | Produced only by deterministic code. The method and its version are part of the value |
| `MetricRef` | `metricId@version` | Every reading, test and decision names one |
| `Snapshot` | `{ metrics: MetricRef → Estimate, asOf, truthVersion, observationsUpTo }` | What was known at a moment. Attached to every decision |

## 3. Revenue

**Scope:** leads, qualification, pipeline, conversion, pricing realization, monetization.

### Objects

| Object | Kind | Definition |
|---|---|---|
| Lead | Projection | A party with at least one observation for this product and no paid observation yet |
| Qualification | Projection with reasons | Deterministic evaluation of the offer's `disqualifiers` and audience fit rules over a party's observations, returning `fits / doesn't fit / unknown` plus which rule decided. An agent may add a *proposed* fit note (an observation by an agent run) that the function reads only once a person keeps it |
| Pipeline | Projection | A sort order over parties by derived stage and last activity. Not stored |
| Conversion | Observation | `payment` kinds (below), joined to a ref when present |
| Price point | Claim with two proofs | The code line and the Stripe Price (`unit_amount`, `currency`, `recurring`). Drift in either makes it stale |
| Realized price | Metric | Collected revenue per paying party for a plan over a period, net of discounts and refunds, divided by list price. Shows discount leakage |
| Plan / entitlement | Observation of Stripe state | Active entitlements per customer (`GET /v1/entitlements/active_entitlements`, **verified**) |
| Usage | Observation of Stripe state | Meter event summaries; eventually consistent, so readings from them are provisional until the period closes plus a lag (**verified**: "aggregated asynchronously … eventually consistent") |

### Observation kinds this domain adds

`checkout_completed`, `invoice_paid`, `invoice_payment_failed`, `charge_refunded`, `dispute_opened`,
`subscription_started`, `subscription_changed` (plan or quantity), `subscription_ended` (with
`cancellation_details.reason`, `feedback`, `comment`; **verified** field names), `entitlements_seen`,
`usage_summary`, `price_seen`.

### Invariants

1. Money is `Money`. No floats, no unit-less numbers. `Reading.value: real` can't carry money as is.
2. Money observations are append-only and unique by `(source, sourceObjectId)`. A refund is a new
   negative observation, never an edit of the payment.
3. MRR is computed, never entered. Its definition (normalize annual to monthly, exclude one-time charges,
   treat discounts as reducing MRR) is a metric version in `.tract`.
4. A price claim is `verified` only when the code anchor and the latest `price_seen` agree on amount,
   currency and interval.
5. Stripe keeps events for 30 days (**verified**, `GET /v1/events`). Tract must snapshot the money
   observations it relies on, or a decision's evidence can disappear from the source. The snapshot stays
   in SQLite (it holds customer ids, so it's people data under ADR 0002).

### Relationship stage, derived

Stage is a pure function `stageOf(observations for party P and product X, at time T)`. Rules are ordered;
the first that matches wins. Nothing types a stage.

| Stage | Rule (first match, evaluated at T) |
|---|---|
| left | latest `subscription_ended` after latest `subscription_started`, and no later payment |
| past due | an `invoice_payment_failed` with no later `invoice_paid` |
| paying | an active subscription, or a `checkout_completed` for a one-time offer within its period |
| trialing | a `signup` observation (from PostHog or the product's own event) and no payment |
| talking | a delivered copy addressed to P, or an inbound observation from P, in the last 60 days |
| aware | any other observation about P for X |
| returned | modifier: paying after a previous `left` |
| advocate | modifier: a public quote with recorded consent, or a referral observation |

Thresholds (60 days) are part of the stage function's version in `.tract`, so changing them is a diff.
A person's typed note ("said yes on the call") is an observation the function may read; it is never a
stage override. *Assumption:* this covers sales-led exceptions without a stage model.

### Events (new)

`PaymentObserved`, `RefundObserved`, `SubscriptionEnded`, `PriceDrifted` (code and Stripe disagree),
`StageChanged` (emitted by the projection when a recomputation differs; carries both stages and the
observation that caused it).

### Behaviors and who does them

| Behavior | Agent | Person | Code |
|---|---|---|---|
| Read Stripe and record observations | Yes, through a read connector | Can import CSV | Dedupes, validates `Money` |
| Propose a fit note on a lead | Yes | Keeps or dismisses | Reads kept notes only |
| Draft a reply, upgrade note or win-back | Yes (copy) | Approves and sends | Checks facts in it |
| Draft a Stripe Price or payment link | Speculation: a draft through Stripe's MCP that the person activates | Activates in Stripe | Ties it to the price claim |
| Change a price | Never | Yes, in Stripe and in code | Flags drift until both agree |

## 4. Customers

**Scope:** activation, retention, churn, expansion, advocacy, feedback.

### Objects

| Object | Kind | Definition |
|---|---|---|
| Activation | Metric | `k` parties who did the activation event within D days of signup, of `n` who signed up in a cohort period. The event name is a claim anchored to its `posthog.capture(...)` line, so renaming the event makes the metric stale (round-one idea, now an invariant) |
| Retention | Metric | For a signup cohort, the share still paying (or active) at day 30, 60 and 90. Cohort membership freezes when its period closes |
| Churn | Observation + metric | `subscription_ended` observations; the rate is a metric with `k` churned of `n` paying at period start |
| Expansion / contraction | Metric | MRR delta on parties paying at period start, split by sign |
| Advocacy | Observation | `quote` (with consent state: none, private, public) and `referral` (a ref whose owner is a party, not copy) |
| Feedback | Observation (text) | Support mail, cancellation comments, replies. Themes are agent-generated labels on it, stored as proposals until a person keeps them |

### Invariants

1. Activation and retention name a `MetricRef`. A chart with no version is a defect.
2. A cohort's `n` never changes after its period closes. Late-arriving observations (Stripe meters,
   delayed webhooks) go into a reprocessing window that the metric declares (e.g. 3 days); after it, the
   reading is final and later corrections create a new reading flagged "restated".
3. A quote shown in public needs `consent: public` recorded as an observation with its own provenance
   (FTC 2024 rule, from round one, verified there as secondary).
4. Marketing consent is per party per product. A party paying for product A is not contactable for B
   without a B consent observation.
5. Under `n < 30`, customer metrics show counts and names, not percentages (honesty rule, section 7).

### Events (new)

`ActivationReached`, `CohortClosed`, `ChurnObserved` (with reason code), `ExpansionObserved`,
`ConsentRecorded`, `FeedbackThemed` (a person kept a theme).

### Lifecycle note

Customer "health" is not stored. It's the stage function plus metric thresholds evaluated on read. An
agent may *explain* a quiet trial ("stopped at import, like 3 others") but the fact that it's quiet comes
from code.

## 5. Experiments

**Scope:** hypothesis, intervention, arms, assignment, measurement, decision, learning.

### Objects

| Object | Kind | Fields |
|---|---|---|
| Bet | Aggregate root (exists) | `says` (hypothesis), stage, log. Gains a registered test |
| Test (pre-registration) | Value object, frozen at registration | primary `MetricRef`; guardrail metrics; arms; assignment unit (visitor, party, week); assignment method; analysis method and version; prior; stop rule (horizon date, max n, optional early-stop threshold); decision rule (what result means keep, kill or scale); minimum detectable effect computed at registration; `registeredAt` and the git commit that recorded it |
| Arm | Entity inside the test | id, the intervention (a GTM page, a copy id, a flag variant, a price id), allocation share |
| Intervention | Observation | A publish, a deploy commit, a delivered copy, a price change. Already partly in `momentsOf` |
| Assignment | Executed externally | By a flag provider (PostHog, Vercel Flags), by calendar (switchback), or by audience (GTM pages). Tract records which; it never assigns people itself |
| Exposure | Observation | Who or what saw which arm, from the assignment system |
| Analysis | Deterministic output | An `Estimate` per arm and for the comparison, with method version and inputs hash |
| Decision | Primitive | Choice, why, by, at, and a `Snapshot` |
| Learning | Decision + tags | Audience, channel, intervention type, effect estimate. What a sibling product's prior is built from |

### Lifecycle

```
draft ──register──▶ registered ──first exposure──▶ running ──horizon or max n──▶ ended ──▶ decided
   ▲                    │                              │                                      │
   └──── amend (new version, reason, old kept) ◀───────┤ early stop rule met ──▶ ended         ▼
                                                       └ abandoned (with reason) ──▶ decided  learning
```

### Invariants

1. **Pre-registration is frozen.** After `register`, the primary metric, its version, arms, assignment,
   analysis method, prior and stop rule can't change. An amendment creates test version 2 with a reason;
   results before the amendment are reported separately. Speculation worth testing: the git commit that
   writes the registration into `.tract` is a timestamp a reader can check, so "the metric was chosen
   before the results" is provable from the repo history, not just asserted.
2. **The stop rule is evaluated by code.** "Behind" is not a reason to stop early unless the registered
   rule says so.
3. **A decision carries the snapshot it was made on.** `Bet.log[].n` generalizes to a `Snapshot`.
   Later restatements don't rewrite past decisions; they're shown beside them ("decided at 4 of 10;
   restated to 5 after a late payment").
4. **Comparability is checked, not assumed.** Two arms are compared only when they ran over overlapping
   periods with randomized or alternating assignment. Otherwise the analysis returns
   `not-comparable` with the reason (fixes Compare's "Best pace" badge, verified in round one).
5. **Every arm names its intervention by ref,** so outcomes can attach to it without a model.

### Events (new)

`TestRegistered`, `TestAmended`, `ExposureObserved`, `StopRuleMet`, `TestEnded`, `BetDecided`
(replaces silent log appends), `LearningRecorded`.

## 6. Performance

**Scope:** metrics, attribution, unit economics, growth accounting, forecasting.

### Objects

| Object | Kind | Definition |
|---|---|---|
| Metric definition | Primitive | id, version, kind (`count`, `sum-money`, `ratio`, `cohort-retention`, `duration`), source query or observation filter, unit, period grain, reprocessing window, owner. Lives in `.tract` |
| Reading | Derived view | `MetricRef` × period → `Estimate` (or `Count`/`Money` for exact sums), with provenance of the observations used |
| Attribution model | Value object | Name and version: `last-ref`, `first-ref`, `seller-tap` (the founder's one-tap answer), `buyer-said` (survey), `unattributed`. Applies to observations and returns weights per ref |
| Attribution | Derived output | `(observation, ref, weight, model@version)`. Always shown with the model. Two models that disagree are both shown |
| Unit economics | Derived metrics | CAC = spend (`Money`) + person-minutes × the founder's stated hourly value, over new paying parties in the period; payback = CAC / monthly gross margin per customer; LTV only as an `Estimate` from observed retention, never from a formula with assumed churn |
| Growth accounting | Derived identity | `MRR_end = MRR_start + new + expansion + reactivation − contraction − churned` |
| Forecast | Registered estimate | Made before the period with an interval and its basis; scored when the period closes (interval coverage, Brier score for pass or fail) |
| Cost | Observation | Agent run cost (`total_cost_usd` from the Agent SDK, per research.md) and person-minutes (gate item shown to click) |

### Invariants

1. **Growth accounting must balance.** If the parts don't sum to the change in MRR, the reading is
   invalid and says which observations are unclassified. This is the single best check on the money
   pipeline.
2. **Attribution is a model, not a fact.** No attribution row is stored without its model and version.
   Weights per observation sum to 1, with `unattributed` as an explicit ref, so totals across refs equal
   the observed total under any model.
3. **Metric definitions are code or fixed queries,** versioned in `.tract`. A query an agent writes is a
   proposed metric until a person keeps it; after that, it's frozen like any other version.
4. **Readings cite their inputs.** Each reading has the observation ids or the source query hash and
   `observedAt`, so the number can be recomputed.
5. **Forecasts are immutable once the period starts** and are always scored. An unscored forecast is a
   check failure after its period closes.
6. **Stripe stays the accounting system of record.** Tract's MRR is a reading over its snapshot of Stripe
   observations, labeled as such; if it disagrees with Stripe Sigma, Stripe wins and the reading shows the
   gap (assumption about precedence; it's the founder's call).

### Events (new)

`ReadingComputed`, `ReadingRestated`, `AccountingUnbalanced`, `ForecastRegistered`, `ForecastScored`,
`CostObserved`.

## 7. Statistics: what must be code

The math is small and well known. It must be deterministic code in `src/core` (pure, no Node imports),
versioned, and covered by tests with fixed fixtures. An agent may choose among registered methods when
drafting a test, and may explain a result in words. It may never produce the number.

| Question | Method (deterministic) | Small-sample rule |
|---|---|---|
| What's this conversion rate? | Beta-binomial posterior with a stated prior (default Beta(1,1); Jeffreys Beta(½,½) as an option); report median and 90% interval | Below `n = 30` show `k of n` and the interval, no percentage headline |
| Is arm B better than A? | Probability B > A from two beta posteriors (exact, or Monte Carlo with a fixed seed) and the interval on the difference | No chance-to-win until each arm has `n ≥ 50` and `k ≥ 5`, matching PostHog's floor (**verified** in round one) |
| Will the bet pass by its date? | Gamma-Poisson: rate posterior from counts so far, predictive probability of reaching the target in the remaining days | Shows "can't tell yet" before 7 days or 3 events |
| Did this drop exceed noise? | Poisson or binomial tail against the last 12 values (`Reading.history` holds them) | Never names a cause; lists every intervention in the window |
| Can I look every day? | Always-valid intervals (mixture SPRT or confidence sequences) when the registered stop rule allows early stopping | Wider early; stated in the result |
| Is anything working at all? | Zero in `n` gives an upper bound of about 3/n (rule of three) | Always shown when `k = 0` |
| Priors from sibling products | Empirical-Bayes hierarchical beta, pooling weight estimated from between-product variance | Needs at least 5 products on the same metric version; otherwise the prior is flat and says so |
| Is the test big enough? | Minimum detectable effect at registration from expected `n` | A test whose MDE is above any plausible effect gets a warn check |
| Is the forecast calibrated? | Interval coverage and Brier score over resolved forecasts | No calibration claim before 20 resolved forecasts (assumption on the threshold) |

Worked examples, computed for this doc (Monte Carlo, 200k draws, fixed seed):
- 3 of 40 trials paid on arm A, 7 of 38 on arm B: about a **92%** chance B is better. With both arms
  under 50, the honesty rule above withholds that number and shows the counts and intervals instead,
  because the interval on the difference still includes zero.
- A bet needs 10 by day 42 and has 4 at day 21. The straight line says "on pace for 8". The
  gamma-Poisson predictive says about a **31%** chance of reaching 10.

**On Bayesian peeking:** a Bayesian posterior is valid at any moment, but a *decision rule* that stops at
the first good-looking posterior still inflates false wins. So the stop rule, not the method, carries
the discipline: early stopping is allowed only when registered with its threshold. PostHog's frequentist
engine offers sequential testing based on Waudby-Smith et al. 2023 confidence sequences, and its Bayesian
chance-to-win uses a normal approximation to the posterior (**verified**, `/websites/posthog`,
statistics-frequentist and statistics-bayesian). At small counts the normal approximation is poor, which
is one reason Tract computes its own beta-binomial numbers and shows PostHog's beside them, labeled by
source, when both exist.

## 8. Responsibility classification

● marks the main owner; words mark a secondary role.

| Responsibility | Deterministic, enforced | Reasoned by agent | Discovered at runtime | Generated in context | Executed externally | Observed continuously | Learned from outcomes |
|---|---|---|---|---|---|---|---|
| Money arithmetic, MRR, growth accounting | ● | | | | | | |
| Stage of a relationship | ● | explains | | | | ● (recompute) | |
| Qualification | ● (rules) | proposes fit notes | | | | | rules from dismissals |
| Metric definitions | ● (frozen version) | drafts | which events exist (PostHog schema) | | | | |
| Pre-registration and stop rule | ● | drafts the test | expected volume | | | | priors |
| Assignment to arms | | | | | ● (flags, calendar) | | |
| Statistical estimates | ● | interprets in words | | | | | |
| Attribution | ● (per model) | | | | | | which model predicts best |
| Feedback themes | | ● | | | | | kept themes become rules |
| Replies, win-backs, upgrade notes | checks | | | ● | sent by the person | | which words earn outcomes |
| Price and plan state | ● (drift check) | | | | ● (Stripe) | ● | |
| Forecasts | scoring | ● (proposes ranges) | | | | | calibration |
| Which connector to read | trust policy | | ● | | | | |
| Decisions | record and snapshot | advises | | | | | ● |

## 9. Never left to a model

1. Financial state: any `Money` value, MRR, refunds, growth accounting.
2. Metric definitions once kept, and which version a reading or test uses.
3. A test's pre-registration and stop rule, and whether the stop rule is met.
4. Decision records and their snapshots. An agent can draft the "why"; the person's click makes it a
   decision, and nothing rewrites it.
5. Relationship stage, cohort membership and consent state.
6. Statistical estimates and the honesty thresholds that gate them.
7. Attribution weights (the model is code; which model to show is a person's setting).

An agent's job across these four domains is drafting tests, metrics, forecasts and copy, explaining
results, and noticing what to look at. ADR 0001 holds unchanged: no tool registers a test, records a
decision or changes a price for the person. Tool names like `propose_test` and `record_observation`
pass the name test. Registering stays a click, because freezing a test is a commitment in the same
sense the test's banned words (approve, commit, confirm) guard (assumption on naming).

## 10. Evidence and provenance

Every number shown in these domains answers four questions in place: **which system, which query, when,
over how many.**

| Field | Example |
|---|---|
| Source | `stripe` (connector `stripe_api_read`), `posthog` (HogQL), `manual`, `tract` (computed) |
| Source object or query | `evt_…`, `cs_…`, or the HogQL text and its hash |
| Occurred / observed | `2026-11-30T14:02Z` / `2026-12-01T08:00Z` |
| Sample | `k = 4, n = 38` |
| Method | `beta-binomial@1, prior Beta(1,1)` |
| Freshness | Provisional until the period plus the reprocessing window closes |
| Confidence | The interval, never adjectives |

Where each kind lives, respecting ADR 0002 and 0007:

| Data | Where | Why |
|---|---|---|
| Metric definitions, stage function version, test registrations, bet decisions with snapshots of aggregates, forecasts, attribution model choice | `.tract` (git) | Truth: reviewable in a diff, timestamped by commit |
| Observations about parties (payments, signups, quotes, consent), Stripe snapshots, stage cache | SQLite | People data |
| People-free aggregates per ref and per period (e.g. "launch-post: 3 payments, 8,700 USD cents") | Optionally `.tract` | Lets portfolio learning work across machines without people data (round-one open call) |
| Raw events | Stripe, PostHog | Systems of record; Tract reads, never mirrors wholesale |

## 11. External capabilities relied on

All checked through Context7 this session unless marked.

| Capability | What the model uses it for | Status |
|---|---|---|
| Stripe payment link `client_reference_id` URL parameter, returned on `checkout.session.completed`; up to 200 letters, digits, `-` or `_`; invalid values silently dropped | Ref-to-payment join | **Verified**, `/websites/stripe` (payment-links/url-parameters, buy-button) |
| Stripe metadata placement: top-level Checkout Session `metadata` appears on session events; `subscription_data.metadata` lands on the Subscription and its events | Carrying a ref onto later renewals and cancellations, not only the first checkout | **Verified**, `/websites/stripe` (metadata/use-cases) |
| Stripe Events list, 30-day window | Snapshot requirement (Revenue invariant 5) | **Verified**, `/websites/stripe` (api/events) |
| Stripe `cancellation_details { reason, feedback, comment }` on Subscription | Churn reason observations | **Verified**, `/websites/stripe` (subscriptions/cancel) |
| Stripe Entitlements `GET /v1/entitlements/active_entitlements?customer=` | Plan state per customer | **Verified**, `/websites/stripe` |
| Stripe Billing meter events and eventually consistent event summaries | Usage observations; provisional readings | **Verified**, `/websites/stripe` |
| Stripe amounts in integer minor units with currency | `Money` matches the source without conversion | **Verified** (`unit_amount: 1099`, `currency: "usd"`) |
| PostHog `POST /api/projects/:id/query/` with `HogQLQuery` over events and persons | Activation, signups, retention cohorts as metric queries | **Verified**, `/websites/posthog` (api/queries, sql) |
| PostHog experiments API with `stats_config`, metrics, exposure cohorts | Reading externally assigned tests | **Verified**, `/websites/posthog` (api/experiments) |
| PostHog Bayesian chance-to-win (normal approximation) and frequentist sequential testing (Waudby-Smith et al. 2023) | Shown beside Tract's numbers, labeled | **Verified**, `/websites/posthog` |
| PostHog through Tract's read filter | Blocked today: the single `exec` tool fails the name filter | **Verified** in round one, `src/signal/connectors.ts` |

## 12. Cross-domain composition

How the four domains connect through the thirteen primitives:

```
Offer ── price claim ──proof──▶ Stripe Price observation          (Strategy ↔ Revenue)
Copy ── ref ──▶ payment observation ──attribution model──▶ outcome  (Creative ↔ Revenue ↔ Performance)
Party ── observations ──stageOf()──▶ relationship stage            (Research ↔ Revenue ↔ Customers)
Metric@v ── over observations ──▶ reading ──▶ bet's registered test (Performance ↔ Experiments)
Test ── stop rule met ──▶ decision + snapshot ──▶ learning ──▶ prior for sibling products (Portfolio)
Feedback observation ──themes kept──▶ rule or claim change ──▶ copy re-check   (Customers ↔ Truth)
Run ── cost + minutes ──▶ unit economics per outcome                (Operations ↔ Performance)
```

| Pair | What carries it | Invariant at the seam |
|---|---|---|
| Revenue × Strategy | Price claim with code and Stripe proof | Pricing copy can't be approved while they disagree |
| Revenue × Creative | Ref on copy and on `client_reference_id` | Ref format valid for Stripe |
| Customers × Truth | Activation event as an anchored claim | Renamed event makes the metric stale |
| Experiments × Distribution | Arm = GTM page, copy id or flag variant | Arms compared only when comparable |
| Performance × Portfolio | Learning rows with metric versions | Priors pool only within one metric version |
| Customers × Research | Feedback and churn reasons as observations | Themes are proposals until kept |

## 13. Contradictions and risks found

- **`Reading` can't hold money honestly** (`real`, no currency). Either readings get a typed value or
  money never goes through readings. **Verified** gap.
- **`primaryOf` fuzzy-matches.** That's deterministic, but a rename rebinds the metric deciding a bet.
  A pre-registered `MetricRef` removes the fuzziness. **Verified** behavior.
- **`targetOf` drops compound pass lines.** Pre-registration needs a structured decision rule, so the
  free-text pass line becomes a rendering of it, not its source. **Verified** behavior.
- **Freezing tests versus a founder who changes their mind weekly** (assumption). Amendments are cheap,
  but each one splits results. Expect friction; measure how often amendments happen.
- **Snapshotting Stripe into SQLite** grows people data on the machine. It's what ADR 0002 intends, but
  it raises the cost of a lost laptop. Encryption at rest wasn't explored.
- **Observation as one primitive could become the generic table** the primitives doc warned against.
  The mitigation is a closed kind union with per-kind validation (speculation that this holds).
- **Honesty thresholds will hide numbers most weeks.** Same tension as round one: "can't tell yet" may get
  used less than a confident line.
- **Two analysis engines (Tract and PostHog) can disagree.** Showing both by source is honest but noisy.

## 14. Decisions this model needs from Jacob

1. Do observations about people (payments, signups, consent) come back into SQLite, reversing part of v3?
   The whole model depends on it.
2. Do test registrations and decision snapshots live in `.tract`, so git timestamps prove the metric came
   before the result?
3. Evidence item merged into observation (13 primitives) or kept separate (14)?
4. Is Stripe the money authority when Tract's computed MRR differs?
5. Which honesty thresholds (n ≥ 30 for rates, n ≥ 50 and k ≥ 5 per arm for comparisons) are defaults,
   and may a person lower them per bet?
6. May agents propose metric queries against PostHog, given the read filter blocks `exec` today?

**What would change this model:** if founders amend registered tests more often than they finish them,
freezing is the wrong default and the test should become a soft record with amendment history only. If
fewer than one in ten payments carry a ref after three months, ref attribution is too thin and
`seller-tap` should become the primary attribution model rather than a fallback.
