# Domain model: Research, Strategy and Portfolio

Round two. Round one produced ideas per domain ([research.md](../research.md),
[research-opportunity.md](../research-opportunity.md), [strategy.md](../strategy.md),
[portfolio-and-overview.md](../portfolio-and-overview.md), [business.md](../business.md)) and a proposed
kernel of 13 objects ([primitives-and-capabilities.md](../primitives-and-capabilities.md),
[synthesis.md](../synthesis.md) §5). This document doesn't add ideas. It models the three domains
formally, says which responsibilities are code and which are agents, and then tests the kernel against
them. Nothing here is decided or scheduled.

Claims are marked **verified** (file or source cited), **assumption** or **speculation**.

## 0. The answer first

- **Most of Research, Strategy and Portfolio is queries over a small kernel.** Of 41 concepts named across
  the three domains (§8.1), 30 are views, compositions or derived values. Only one is a genuinely new
  primitive (a business boundary), and even that is a partition key at solo scale.
- **The 13 can shrink to 12.** Evidence item, outcome, reading and signal are one thing: an
  **observation** (dated, sourced, immutable). Decision and the four "waiting for a yes" shapes are one
  thing: a **change** with a verdict. Rule generalizes into **policy** (copy rules, spend caps, hurdles,
  expiry, approval). That frees room for the one missing piece, the business boundary, and still lands
  at 12.
- **Three ideas carry most of the weight:** a claim with no proof *is* an open research question; a bet's
  test is a "state and a date" kill criterion that can't move once running; and proof has a strength
  ladder where money beats behavior beats words, and generated text is never proof.

## 1. Ground truth this builds on

Checked in the code on 2026-12-06.

| Fact | Where | Status |
|---|---|---|
| `Anchor` is file, lines, phrase or url; a url's fingerprint is `sha(url)`, so outside proof never goes stale | `src/core/types.ts`, `readAnchor` in `src/truth/anchors.ts:43` | Verified |
| `Bet` = stage, says, test `{by, pass}`, primary, count, tally, log of calls with reasons | `src/core/types.ts` | Verified |
| Pace target is the first integer in the pass line; pace is straight-line | `targetOf`, `paceOf` in `src/core/bet.ts` | Verified |
| The kill rule lives in prompt text, not code | `src/mcp/prompts.ts:17` | Verified |
| `Offer` is file-wide: one promise, audiences `{id, who}`, offer line, prices as `price.*` claims | `src/core/types.ts`, `src/truth/files.ts` | Verified |
| `results`, `accounts`, `touches` dropped in v3; `market_snapshots` dropped in v4 | `src/shared/db.ts:98,117` | Verified |
| `Entity` kinds: person, company, surface, query; shared by every product | `src/core/types.ts`, `src/signal/GLOSSARY.md` | Verified |
| Four domain events only | `DomainEvent` in `src/core/types.ts` | Verified |
| A product needs a folder with code | `src/truth/start.ts` | Verified |

## 2. Practice the models are grounded in

| Practice | What it contributes to the model | Source |
|---|---|---|
| Dunford positioning | Five components: competitive alternatives, unique attributes, value, best-fit customers, market category. Alternatives come first; messaging comes last | [Lenny's guide](https://www.lennysnewsletter.com/p/positioning), [Commoncog](https://commoncog.com/obviously-awesome/) (verified, secondary) |
| JTBD four forces | A switch happens when push + pull > anxiety + habit. Captured by switch interviews that reconstruct a real purchase timeline | [jobstobedone.org](https://jobstobedone.org/the-four-forces/) (verified, primary) |
| Van Westendorp PSM | Four stated-price questions; acceptable range from where cumulative curves cross | [Wikipedia](https://en.wikipedia.org/wiki/Van_Westendorp%27s_Price_Sensitivity_Meter), [Penn State](https://courses.ems.psu.edu/ba850/book/export/html/733) (verified) |
| Kill criteria | "If by date I haven't reached state, I quit", set before starting | [Wharton on Annie Duke's *Quit*](https://knowledge.wharton.upenn.edu/article/its-not-you-its-your-goals-knowing-when-to-quit/) (verified; no controlled study shows they work) |
| Constellation | Head office sets hurdle rates and rules, convenes best practice; capital allocation pushed down; hurdles changed rarely | [Anish Patel](https://blog-hrw.pages.dev/the-constellation-model), [In Practise](https://inpractise.com/articles/constellation-software-competition-hurdle-rates-and-deal-flow) (secondary; exact hurdle tiers disputed) |
| Tiny | No shared services across holdings | [tiny.com/founders](https://tiny.com/founders) (verified in round one) |
| Competitive intelligence | Crayon leans on broad monitoring, Klue on win-loss; both need a curator to keep battlecards fresh | [ZoomInfo comparison](https://pipeline.zoominfo.com/sales/crayon-vs-klue), [Crayon](https://crayon.co/blog/win-loss-insights-to-use-in-your-battlecards) (vendor-adjacent) |
| Fake doors and waitlists | Sign-ups overstate demand; deposits are stronger | Cited in [strategy.md](../strategy.md) (practitioner consensus) |

What practice agrees on, and what the model has to encode: **proof has a strength order.** Paying beats
committing beats using beats saying (JTBD's "what they did, not what they say"; Van Westendorp is stated
preference; waitlists are weak). Round one's NeurIPS citation adds a floor below "saying": simulated
buyers. The model makes this order a type, not advice (§3.6).

## 3. Research

### 3.1 Entities and value objects

| Concept | Kind | Attributes | Notes |
|---|---|---|---|
| **Observation** | Entity, immutable | id, kind, about (refs), body (quote, snapshot hash + excerpt, number + period, event), source, observedAt, producedBy (person, connector, run), ref? (delivery it's attributed to), business | Replaces signal, evidence item, reading, snapshot, result. Never edited; a correction is a new observation |
| Source | Value object | kind (connector, url, interview, file, agent), name, locator | Who or what produced it; feeds trust |
| Proof strength | Value object (ordered enum) | paid > committed > behaved > stated > inferred; simulated is not a level | Assigned by code from observation kind, never by a model |
| Freshness | Derived value | fresh, aging, expired, from observedAt + expiry policy for the kind | Round one's 14/30/90 days per kind (assumption on values) |
| **Claim** (world kind) | Entity | statement, about, proofs[], status, lock | A belief about the market. With no proof it is an open question |
| Proof | Value object | target (anchor or observation id), direction (supports, contradicts), fingerprint at confirmation | A claim can hold several, in both directions |
| Alternative | Value object on audience or offer | label, kind (rival, diy, hire, nothing), party?, surface? | Dunford's first component. "A spreadsheet" isn't a company |
| Party | Entity | person or company, name, handles, business | People data. SQLite only (ADR 0002) |
| Surface | Entity | url or locator, owner party, kind | A rival's pricing page is a surface owned by a rival party |
| Theme | Derived | cluster of observations by shared words or about-refs | Computed, cached, never authoritative |

### 3.2 Relationships

| From | To | Semantics | Cardinality |
|---|---|---|---|
| Observation | Party, Surface, Audience, Product, Claim | is about | many to many |
| Observation | Copy delivery (via ref) | is attributed to | many to zero-or-one |
| Claim | Observation or Anchor | is supported or contradicted by | one to many |
| Surface | Party | is owned by | many to one |
| Alternative | Party | names (optionally) | zero-or-one |
| Theme | Observation | groups | derived |

### 3.3 Invariants

1. An observation has a source, a time and a producer. No anonymous evidence. *(enforced)*
2. Observations are append-only. Body and time can't be edited; the only mutation is a tombstone for
   privacy erasure. *(enforced)*
3. Generated text is never proof. An observation of kind `inferred` can be read as context but can't be
   the sole proof that moves a claim to verified. Simulated buyers can't be observations at all.
   *(enforced)*
4. A claim's status is computed, never set: verified only if a person confirmed it, every confirming
   proof's current fingerprint equals its lock, and none has expired. *(enforced)*
5. An observation naming a party never leaves the machine or its business. Aggregates by ref leave only
   as counts with no party ids. *(enforced)*
6. Comparative statements ("cheaper than X") need a proof that is a snapshot of X's surface within its
   expiry. *(enforced by copy checks once proof is typed)*

### 3.4 Lifecycles

Observation: `recorded`, then `aging`, then `expired`, by time only. Expired observations stay readable
as history and stop counting as proof.

World claim:

```
unproven ──proof attached──▶ supported ──person confirms──▶ verified
    ▲                            │                            │
    └──── all proof expired ─────┴──── fingerprint moved ─────▶ stale ──person re-confirms──▶ verified
                                 contradicting proof outweighs ─▶ contested ──person──▶ retired | verified
```

`contested` is new. Today a claim can only go stale; it can't be argued with (verified, `ClaimStatus`).

### 3.5 Domain events

`ObservationRecorded`, `ObservationExpired`, `ProofMoved` (fingerprint changed), `ClaimContested`,
`ClaimStatusChanged` (generalizes `CodeClaimChanged`), `QuestionOpened` (a claim with no proof that a bet
or copy depends on). Only the last justifies research spend.

### 3.6 Evidence and provenance

| Proof strength | Example observations | Decays | Who produces |
|---|---|---|---|
| paid | Stripe payment with `client_reference_id`, pre-order deposit | Never as a fact; relevance fades when the offer changes | Connector |
| committed | Booked call, signed letter of intent, waitlist with card on file | 90 days (assumption) | Connector, person |
| behaved | Signup, activation event, reply, click by ref | 30–90 days | Connector |
| stated | Interview quote, survey answer, Van Westendorp row, forum post | 14–90 days by kind | Person, agent capturing a public post |
| inferred | Agent summary, theme, market view | Expires with its inputs | Run |

A re-check isn't a schedule anyone sets. It is derived: for every proof whose claim is used by live copy
or a running bet, re-observe the target before it expires, within the spend policy. A claim nobody
depends on is never re-checked. This is round one's "re-checks come from the claims", stated as a rule
over the kernel.

### 3.7 Commercial behaviors, affordances, capabilities

- Commercial: research spend is a cost on runs, justified by a dependent decision. The measure is cost
  per decision changed, not per insight (assumption).
- Human: confirms a proof, conducts switch interviews, settles contested claims, erases a person.
- Agent: finds sources, captures observations, clusters themes, drafts claims with proposed proof,
  answers context reads.
- External: page diffs (Firecrawl change tracking), search (Exa), public APIs (HN Algolia, npm, MCP
  Registry), the founder's own Stripe and PostHog. All verified in round one. Tract builds none.

## 4. Strategy

### 4.1 Entities and value objects

| Concept | Kind | Attributes | Notes |
|---|---|---|---|
| **Offer** | Entity, one per GTM arm | promise, audience refs, alternatives[], value claims (pillars), price claims, disqualifiers, category, model (subscription, one-time, usage, service) | Moves from file-wide to per arm (open call in strategy.md) |
| **Audience** | Entity, portfolio-level | criteria (structured), job statement, forces (push, pull, anxiety, habit, each a claim), alternatives | Lives in the portfolio file so products can share it |
| Price | Claim with a structured value | amount (integer minor units), currency, period or unit, tier, audience? | Two proofs: the code line and the processor's price object |
| Positioning | View | assembled from offer + claims + alternatives + audience | Dunford's five components, computed |
| **Bet** | Entity | must-be-true (claim refs), test (state, date), metric, arms (offer refs), window | Today's `says` becomes claim refs |
| Test | Value object | state (number + unit + comparator), by date, minimum window | Duke's "state and date" |
| Call | A change on bet stage | choice, why, count at the time | Today's `Bet.log` |
| Hypothesis | Not a type | a world claim the bet references | Avoids a third word for "belief" |

### 4.2 Relationships

- An offer targets one or more audiences, is positioned against alternatives, promises one sentence and
  charges through price claims.
- A bet tests one or more offers (arms) on one metric over one window, and depends on claims.
- Copy speaks for exactly one offer and is checked against that offer's promise, prices and
  disqualifiers. Today it's checked against the file with `audience: "default"` (verified in synthesis).
- An audience is shared across products' offers. It is the join key for transfer and opportunity.

### 4.3 Invariants

1. Exactly one promise per offer (moved from "per product").
2. A price amount is an exact integer in minor units with a currency. A model never computes or rounds
   money; agents propose prices as structured values. *(enforced)*
3. A price claim is verified only when its code proof and its processor proof agree. *(enforced)*
4. A bet can't run without a test with a state, a date and a metric. *(enforced)*
5. Once running, a test's state, date and metric can't change. Changing them ends this run of the test
   (logged as a call) and starts a new one. This stops goalposts moving, the failure kill criteria exist
   to prevent. *(enforced; new)*
6. Arms of one bet share the metric and window, so Compare is legitimate. *(enforced)*
7. Stage changes only through a person's call, with a reason. *(enforced; exists in spirit, README)*
8. Copy aimed at a disqualified audience can't be approved. *(enforced; disqualifiers do almost nothing
   today, verified in strategy.md)*

### 4.4 Lifecycles

Offer: `draft`, `live`, `retired`. One live offer per arm; a retired offer keeps its observations.

Bet:

```
draft ──person sets test──▶ running ──date reached──▶ due ──person calls──▶ passed (hold | scale)
  ▲                           │                                         ──▶ failed (kill | restart as new run)
  └─ agent proposes ──────────┘ test edited ──▶ run ends, new run starts
```

`due` is derived from the date, not stored. A bet past due with no call is "unjudged", which the overview
ranks first.

### 4.5 Domain events

`OfferProposed`, `OfferWentLive`, `PriceChanged` (code or processor side), `PriceProofsDisagree`,
`BetStarted`, `BetDue`, `BetCalled`, `MustBeTrueWeakened` (a dependent claim went stale or contested).
`MustBeTrueWeakened` is how strategy reopens on evidence instead of the calendar.

### 4.6 Evidence

| Strategic question | Strongest usable proof | Weak proof (context only) | Never proof |
|---|---|---|---|
| Will they pay this price? | Payments by ref at two prices | Van Westendorp range, interview | Simulated willingness to pay |
| Is this the best-fit audience? | Retention or payment concentrated in that audience | Who replied | A persona written by an agent |
| Is this attribute unique? | Code fact plus dated snapshots of each rival's page lacking it | Rival's docs read once | "No one else does this" with no snapshot |
| Is the job real? | Switch stories with push and pull in buyers' words | Forum posts | Theme summaries alone |

Van Westendorp fits as a set of stated observations aggregated into an inferred claim ("acceptable range
$12–$30"). It can seed a price test's arms. It can't pass a bet. Assumption: it adds little at the sample
sizes a solo founder gets.

### 4.7 Commercial behaviors and affordances

- Price test: a bet with two offer arms differing only in a price claim, each with a payment link that
  carries a ref. The result is paid observations by ref. Whether drafting a payment link is allowed stays
  open (ADR 0001).
- Human: sets tests, calls bets, confirms prices, chooses category.
- Agent: drafts offers and bets, assembles positioning, finds weak links, drafts a forked offer when a
  must-be-true weakens.
- External: Stripe prices and payment links; structured data for agent-readable offers.

## 5. Portfolio (with Overview, starting and ending)

### 5.1 Entities and value objects

| Concept | Kind | Attributes | Notes |
|---|---|---|---|
| **Product** | Entity | id, name, repo? (optional), business, lifecycle state, opened, ended reason? | Repo becomes optional so ideas can exist |
| **Business** | Entity or partition key | id, name, people-data store, voice, connectors | The one new primitive. Implicit and single at solo scale |
| Lifecycle state | Value | idea, testing, holding, scaling, winding down, ended (killed, sold, archived) | Stage plus the two missing ends |
| Allocation | A set of policies | weekly hours and dollars per product, for a period | Not a new type: caps are policies |
| Hurdle | A policy at business scope | "no product past its date without a call", "cost per paying customer under $X" | Constellation's lever, as data |
| Queue | View | pending changes + due bets + findings, ranked | The overview |
| Wind-down | Derived checklist | findings computed from what's still live | Not stored |
| Sibling | Derived | products sharing an audience | Similarity query |
| Opportunity | Derived, then a product | observations matching no product's audiences | Accepting it creates a product in `idea` |

### 5.2 Product lifecycle

```
            agent proposes, person accepts
(opportunity) ─────────────────────────────▶ idea ──bet set──▶ testing ──call──▶ holding ⇄ scaling
                                              │                   │                  │
                                              └─ abandoned ◀──────┴── kill call ─────┴──▶ winding down ──all clear──▶ ended
                                                                                                         (killed | sold | archived)
```

- `idea` needs no repo: an offer, an audience and a bet with a demand test (verified gap:
  `checkStartable`).
- `testing` requires a running bet (strategy invariant 4).
- `winding down` exists because killing isn't one step: copy still published, pages still up, paying
  customers still billed.
- `ended` is terminal. Restarting creates a new product that forks the ended one's file, so the record of
  why it died is never overwritten.

### 5.3 Invariants

1. Every product past `idea` has a bet. Every bet past its date gets a call within N days, or ranks first
   in the queue as unjudged. *(enforced)*
2. A product can't reach `ended` while copy is published and not withdrawn, a bet is running, or a paid
   observation falls inside the current billing period with no notice drafted. *(enforced as findings;
   the person can override with a reason)*
3. An ended product needs a reason, and its observations are kept. Ending never deletes. *(enforced)*
4. People data and parties never cross a business boundary. Two products in different businesses can't
   share a party, even with the same email. *(enforced; breaks today's "shared by every product")*
5. Hurdles and caps are evaluated by code. An agent can propose a new hurdle; only a person accepts it.
   *(enforced)*
6. Spend never exceeds the cap. A run that would exceed it stops. *(enforced; no cap exists today,
   verified in research.md)*
7. One contact frequency cap per party across all products in a business. *(enforced, team scale)*

### 5.4 Domain events

`ProductProposed`, `ProductStarted`, `StageCalled`, `WindDownStarted`, `ProductEnded`, `HurdleBreached`,
`CapReached`, `SiblingWon` (an outcome in one product crosses a threshold, raised in products sharing its
audience).

### 5.5 Evidence, commercial behavior and affordances

- Evidence for a call: the bet's count against its test, its paid observations, run cost, and the
  person's minutes (from change timestamps). Pace stays honest: at small counts, "within noise" is a
  result, not a failure (synthesis §13).
- Commercial: allocating hours and dollars, killing on time, selling a product (a listing draft on a
  marketplace such as Acquire.com; assumption on fit), transferring a winning offer to siblings.
- Human: calls stages, sets hurdles and caps, accepts new products, ends products.
- Agent: drafts bets for unjudged products, ranks the queue, drafts wind-downs, proposes transfers,
  clusters opportunities.

## 6. Responsibility classification

The rule that sorts this table: anything that decides truth, money, permission, provenance or
verification is code. Agents produce proposals and context.

| Responsibility | Research | Strategy | Portfolio |
|---|---|---|---|
| Deterministically modeled | Observation, proof, strength ladder, freshness | Offer, price value, bet, test | Product lifecycle, business, allocation as policies |
| Deterministically enforced | Append-only, no generated proof, claim status, people stay local | One promise per offer, money as integers, frozen test while running, disqualifier check | Ended requires clear findings, business boundary on parties, caps, hurdles |
| Dynamically reasoned by agents | Which question matters, which source to try | Positioning weak links, which arm to try next | Queue ranking by value per minute, which product gets an hour |
| Discovered at runtime | Sources and MCP servers | Rival prices, category language | Siblings, opportunities, transfer candidates |
| Generated contextually | Themes, market views (cached, expiring) | Positioning view, drafted offers and bets | Weekly catch-up, wind-down drafts, kill rationale |
| Executed through external capabilities | Page diffs, search, public APIs | Stripe prices and links (as drafts), structured data | Gmail drafts for notices, marketplace listing drafts, redirects by PR |
| Continuously observed | Proofs used by live copy or running bets | Price proofs (code vs processor), must-be-true claims | Bet counts, cost, minutes, hurdle breaches |
| Learned from outcomes | Which sources produced proof that held | Which offers passed, per audience | Priors per audience and channel; which hurdles predicted kills |

Never left to a model:

| Area | Code-only |
|---|---|
| Invariants | Every one in §3.3, §4.3, §5.3 |
| Permissions | Which change kinds an agent may apply vs propose; business boundaries |
| Money | Price amounts, caps, spend, parsing payment observations |
| Provenance | Source, time and producer on every observation; strength assignment |
| Verification | Claim status, fingerprints, expiry, "generated text isn't proof" |
| Verdict math | Pace, due, within-noise. Today's kill rule in prompt text should move to core (verified gap) |

## 7. Cross-domain relationships

| From | To | Carried by | What it does |
|---|---|---|---|
| Research | Strategy | Claim status events | A weakened must-be-true reopens the bet with a forked offer drafted |
| Strategy | Research | `QuestionOpened` | Research spends only where a bet or copy depends on an unproven claim |
| Strategy | Portfolio | `BetCalled` | Stage changes; the queue reorders |
| Portfolio | Strategy | Hurdle and cap policies | Bounds which tests are allowed and what they may spend |
| Portfolio | Research | Business boundary | Which observations a product may read |
| Research | Portfolio | Unmatched observations | Opportunities become `idea` products |
| Revenue | All three | Paid observations by ref | Strongest proof for price, audience and stage |
| Creative | Strategy | Copy speaks for one offer | Checks run against that offer, not the file |

## 8. Pressure-testing the kernel

### 8.1 Every concept in the three domains, sorted

| Concept | Verdict | Expressed as |
|---|---|---|
| Signal (find) | Collapse | Observation, kind stated or behaved |
| Evidence item | Collapse | Observation |
| Reading | Collapse | Observation, kind number with period |
| Outcome / result | Collapse | Observation with a ref; tallies are a query |
| Market snapshot | Collapse | Observation, kind snapshot |
| Quote | Collapse | Observation, kind stated, verbatim |
| Belief / hypothesis | Collapse | Claim (world kind) |
| Open research question | Collapse | Claim with no proof that something depends on |
| Price | Collapse | Claim with structured value |
| Pillar / value | Collapse | Claim |
| Unique attribute | Collapse | Code claim |
| JTBD force | Collapse | Claim about an audience, proven by stated observations |
| Van Westendorp result | Collapse | Inferred claim over stated observations |
| Competitor | Collapse | Party + surfaces + alternative value object |
| Segment / ICP | Collapse | Audience |
| Bet call / decision | Collapse | Change with a verdict |
| Proposal, suggestion, advice, board change | Collapse | Change |
| Dismissal | Collapse | Change on observation status, with reason |
| Hurdle, cap, budget, allocation | Collapse | Policy |
| Evidence expiry per kind | Collapse | Policy |
| Approval policy per change kind | Collapse | Policy |
| Transfer | Collapse | Change proposed in the sibling, citing observations |
| Market view | View | Cached query over observations and claims |
| Theme | View | Cluster query |
| Positioning | View | Offer + claims + alternatives + audience |
| Battlecard | View | Positioning view per alternative |
| GTM page | View | Offer arm + its board |
| Queue / overview | View | Pending changes + due bets + findings, ranked |
| Opportunity | View, then product | Unmatched observations; accepting creates `idea` |
| Stage | Derived | Latest accepted call |
| Re-check / monitor | Derived | Proofs in use × expiry policy |
| Wind-down | Derived | Findings over what's still live |
| Sibling | Derived | Audience similarity |
| Alternative | Value object | On offer or audience |
| Stop rule | Value object | Test on bet |
| Category | Attribute | On offer |
| Business model | Attribute | On offer |
| Package / tier | Attribute | On price claim |
| Cost, minutes | Attributes | Cost on run; minutes from change timestamps |
| Product lifecycle (idea, ended) | Extension | States on product |
| Business boundary | **New primitive** | Partition for parties and observations |

41 concepts: 33 collapse into existing primitives, views or derived values; 6 become attributes or value
objects; 1 extends an existing primitive; 1 is new.

### 8.2 Which of round one's 13 are redundant

| Round-one object | Verdict | Why |
|---|---|---|
| Evidence item | Merge into observation | Same invariants (dated, sourced, immutable) |
| Outcome | Merge into observation | An outcome is an observation with a ref. Separate storage duplicates provenance and splits the strength ladder in two |
| Decision | Merge into change | Every decision is a verdict on a proposed or direct change; a separate object re-creates the "four shapes" problem one level up |
| Rule | Keep, widen to policy | Same nature (deterministic, versioned, scoped), wider reach |
| Surface | Keep | Rival pages need an owner and a place, distinct from a party |
| Offer, bet | Keep both | A bet spans several offers; an offer outlives a bet |
| Copy, run, claim, audience, product, person/company | Keep | Distinct invariants |

The risk in merging outcome into observation: tallies must be people-free in git, while observations can
name parties. That's a storage rule, not a type difference. Observations stay in SQLite; a people-free
tally per ref is a projection written where needed (assumption: cheap enough to recompute).

### 8.3 The proposed kernel: twelve plus policy

| # | Primitive | Absorbs | Lives in |
|---|---|---|---|
| 1 | Business | entity sharing, `you.tract` split per business | portfolio file |
| 2 | Product | lifecycle incl. idea and ended | `.tract` + products table |
| 3 | Audience | buyer line, `Offer.audiences`, audience cards, JTBD job | portfolio file |
| 4 | Offer | promise, pillars, price list, disqualifiers, category, a GTM page's strategy | `.tract`, per arm |
| 5 | Claim | fact, belief, price, open question, positioning parts | `.tract` |
| 6 | Observation | signal, evidence, reading, snapshot, quote, outcome | SQLite (people-free projections in git) |
| 7 | Party | person, company | SQLite, per business |
| 8 | Surface | surface entity, surface card, rival pages | `.tract` (own), SQLite (others') |
| 9 | Copy | asset with delivery | `.tract` |
| 10 | Bet | test, arms, must-be-true, stage via calls | `.tract` |
| 11 | Change | decision, proposal, suggestion, advice, board change, call, dismissal | `.tract` history, SQLite |
| 12 | Run | both run tables, requests, cost | SQLite |

Policy is the one cross-cutting deterministic object (copy rules, caps, hurdles, expiry, approval kinds).
Counted honestly that's 13, but it replaces round one's rule one for one and has no lifecycle beyond
versions. Channel stays code (AGENTS.md).

Business could stay a partition key until a second business exists. Speculation: one implicit business
costs nothing now and avoids migrating people data later, which portfolio-and-overview.md named as the
expensive break.

### 8.4 What the kernel can't yet express

- Commitments to people: a refund promised, an annual plan that outlives a kill. Modeled here as findings
  derived from paid observations, which works only if Stripe is readable (the name filter blocks much of
  it today, verified in synthesis). Without it, a wind-down can't prove it's complete. Open.
- Category as a contested choice. Dunford treats category as strategy; the model has it as an attribute
  with no proof. It may need claims about the words buyers search for. Open.
- Causality. Observations attributed by ref give correlation per piece, not cause. "Within noise" has to
  be a first-class result.

## 9. Composition opportunities

Each uses only kernel objects.

| Composition | Objects | Result |
|---|---|---|
| Positioning that checks itself | Offer + code claims + rival snapshots + alternatives | An attribute loses "unique" when a rival's snapshot gains it |
| Research spends only on dependent questions | Claim with no proof + bet dependency + cap policy | Re-checks with a reason and a budget; nothing else runs |
| Price test end to end | Bet with two offer arms + price claims + refs + paid observations | A price settled by money, not surveys |
| Kill as one step | Bet call + wind-down findings + changes for withdrawal and notices | Killing is cheap enough to happen on time, and leaves a reason |
| Start from a sibling | Audience match + passed or ended bets + fork | Product N+1 starts with offers that passed for the same audience |
| Hurdles as policy | Policy + bet counts + run cost | Constellation's head-office rule, enforced by code for one founder |

## 10. Questions this round raises

Calls for Jacob, new or sharpened by the model:
1. Merge outcome into observation, and decision into change? Both are data-shape changes.
2. Freeze a running test (§4.3, invariant 5)? It changes how editing a bet works.
3. Is generated text ever proof? The model says never, which means agent-only research can't verify
   anything on its own.
4. Is business a first-class boundary now, or a key added when a second business exists?
5. Does `ended` require clear wind-down findings, or is it a checklist the person can skip?

Questions only evidence can answer:
- Does the strength ladder change calls, or do founders weigh all evidence the same?
- How often do running tests get edited? Read `Bet.log` across real files once bets exist; the three real
  products have none (verified in round one).
- Can people-free tallies be recomputed cheaply enough to stay out of git until needed?
