# Exploration: portfolio and overview

One of nine parallel explorations. It covers two sections of [the product map](../product-map.md): **Overview**
("where are we?") and **Portfolio** (everything above one product: allocation, shared capabilities, transfer,
starting and killing products). It builds on [research.md](./research.md) and
[research-opportunity.md](./research-opportunity.md), which concluded that the compounding asset is a
people-free outcome record plus proof that goes stale, and that the likely paying customer runs 10 or more
products. Exploration only. Nothing here is a roadmap.

Claims are marked **verified** (file or source), **assumption** or **speculation**.

## Present reality

What exists, checked in the code on 2026-12-06:

- **Overview is the gate, per product.** `waiting()` in `src/app.ts` builds one product's list: a call on an
  ended test, a missing bet, copy to send or publish, facts without proof, Claude's fact fixes, outdated copy,
  unannounced commits, unanswered finds, proposals, the commit hook, Claude's advice. *Verified.* There is no
  list across products.
- **The portfolio is one function and one file.** `portfolio()` in `src/app.ts` returns, per product: stage,
  bet, days left, the primary reading, pace and one "due" line. `~/.tract/you.tract` holds one buyer, channels,
  communities and voice for all products (`src/truth/portfolio.ts`). *Verified.*
- **Three surfaces read it:** `tract status` (`src/cli.ts`), the `get_portfolio` MCP tool, and the weekly
  `status` prompt, which asks for keep, kill or scale per product and "never more than one next move"
  (`src/mcp/prompts.ts`). *Verified.*
- **The app has no portfolio view.** It opens "the one with the most waiting on you" (`web/src/App.tsx` line
  44); the product menu shows waiting counts. `YouView` reads the portfolio only to edit the shared buyer.
  Catch-up is per product, with "last seen" in browser storage (`web/src/views/board/CatchUp.tsx`). *Verified.*
- **Products are a flat list** from the `products` table: id, name, folder (`src/truth/index.ts`). No owner,
  no business, no group, no cost. *Verified.*
- **Entities are "shared by every product"** (`src/signal/GLOSSARY.md`). *Verified.* That is right for one
  founder and wrong the day two products belong to different businesses.

**The live portfolio, read through `get_portfolio` today:** three products (Buffalo Projects, RodentRadar,
Tract). None has a bet, a test, a date or a primary number. `you.tract` is empty. Eight facts are unchecked.
Every pace verdict is "unknown". *Verified.* The weekly keep/kill/scale review has nothing to judge, for the
person who built it.

This is the most important finding of this round. The portfolio machinery is ahead of its inputs. Any idea
below that assumes bets, numbers, costs or outcomes exist has to first explain how they come to exist without
the founder writing them.

## The problem space

What someone running several businesses fundamentally wants, in their words (assumption, from the stated
operator profile and the comparable operators below):

1. **"Tell me what needs me, across everything, in order."** Not the state of each business. The few
   decisions only they can make.
2. **"Tell me where my next hour does the most."** Attention is the scarce input (`docs/exploration.md`).
   Money and compute are secondary for a solo operator and primary for a studio.
3. **"Stop me keeping dead things alive."** Without a forcing function, a product with no stop rule stays
   "testing" forever. Today's three products are exactly that.
4. **"Make each new thing cheaper than the last."** The 101st-product test.
5. **"Don't let one business leak into another."** Customers, contacts, voice and data stay inside the
   business they belong to, unless the owner chose otherwise.

What they don't want: a dashboard, a planning cycle, a second job administering the tool.

## What conventional practice gets wrong

- **Dashboards show state, not decisions.** Published BI adoption sits around 20 to 35% of people with access
  ([TechTarget summary of BARC/Eckerson and Gartner figures, via IBM](https://www.ibm.com/think/insights/business-intelligence-adoption);
  [Tableau on the BARC survey](https://tableau.com/blog/surprise-business-intelligence-survey-adoption-rate)).
  The often-repeated "90% of dashboards unused" has no traceable primary study
  ([OWOX](https://www.owox.com/blog/articles/why-dashboards-fail)). A portfolio dashboard is the default answer
  and the wrong one: someone has to open it, read it and decide what it means.
- **OKRs assume a quarterly cadence and an organization to cascade through.** Vendor surveys put the main
  failures at too many objectives and weak check-ins
  ([OKR International 2022](https://www.prweb.com/releases/2023/01/prweb19091944.htm),
  [OKR Institute](https://okrinstitute.org/why-okrs-fail/)); the percentages are unverified. A one-person
  portfolio has no one to cascade to, and markets move faster than quarters. Tract's bet (one claim, one
  number, a date, a stop rule) is already the better unit. *Assumption.*
- **Holding companies centralize less than people think.** Constellation pushes capital allocation down to
  operating groups; head office sets rules and convenes best-practice sessions rather than mandating
  ([In Practise interview](https://inpractise.com/articles/constellation-software-manda-best-practices),
  [Eagle Point Capital](https://eaglepointcapital.substack.com/p/constellation-software-the-anti-conglomerate);
  secondary sources). Tiny says it does not consolidate finance, support or engineering into shared services
  ([tiny.com/founders](https://tiny.com/founders)). The shared layer in the best operators is **rules,
  capital and transferred knowledge**, not shared operations.
- **Venture studios are expensive and slow.** Reported studio budgets have a median around $1.4M a year for two
  to five companies a year
  ([High Alpha](https://highalpha.com/why-venture-studios-are-the-future-of-company-building/), citing GSSN;
  marketing sources). Most of that cost is people doing research, validation and launch by hand.
- **Indie portfolios have a hit rate near 5%** and no kill discipline, by one analyst's framing of Pieter
  Levels' and similar portfolios ([Trends.vc](https://trends.vc/micro-app-portfolios-report-5-hit-rate-vibe-coded-exits-portfolio-os/));
  not a published number. Dead products cost domain renewals, support and attention, and nothing records
  why they died.
- **Franchise systems already do experiment transfer, slowly.** The operations manual is the playbook; field
  teams benchmark locations and push what works
  ([Restroworks guide](https://www.restroworks.com/blog/restaurant-franchise-operations/)). A practitioner
  warning applies to us: "benchmarks don't fix anything; people do"
  ([franchising.com](https://www.franchising.com/articles/20260829_dashboard_delusion_benchmarks_dont_fix_anything_people_do.html)).

## What users should stop doing

- Opening each product to check whether anything happened.
- Writing quarterly plans or OKRs per product.
- Spreading attention evenly, or by whichever product is loudest. Today the app opens the product with the
  most waiting items (`web/src/App.tsx`), which rewards noise, not value. *Verified.*
- Keeping products alive by default. No decision should mean a dated decision is drafted, not "still testing".
- Starting a product from a blank page.

## Ideas by horizon

### H1: make overview and the weekly review work with the inputs that exist

**1. One queue across products, ranked by value per minute.** *Near-term:* `waiting()` and `portfolio()`
already exist; merge them. The person sees one list: "RodentRadar: write the bet (2 min, blocks everything
else). Tract: 3 facts. Buffalo: nothing new in 19 days, kill or hold?" The agent ranks by what each item
unblocks and how long it takes. *Business value:* the person's first minute goes to the highest-value yes.
*Afterward:* the per-product gate becomes a filter of one list, which removes a concept rather than adding one.

**2. The bet drafted for you, so no product stays unjudged.** *Near-term:* the agent reads the code, signals
and readings and proposes a bet with a test, a date and a pass line; the person accepts or edits. Today only a
person sets a bet (README invariants), and that stays true: this is a proposal, like `propose_offer_change`.
A product with no bet after 14 days shows as "unjudged", not "testing". *Value:* fixes the empty portfolio
found above. *Afterward:* every other portfolio idea gets its inputs.

**3. One Monday catch-up across the portfolio.** *Near-term:* `CatchUp.tsx` steps, fed by every product's
changes. "Since Monday, 1 of 5", across products, ending with one next move. *Value:* replaces N product
visits with one pass.

**4. Record cost and minutes per product.** *Near-term,* from research.md: run cost from the Agent SDK, the
person's minutes from approval clicks and app time. Weekly status adds "You spent 3h on Tract, 0 on Buffalo;
agents spent $11 and $0." *Value:* allocation can't be discussed without it.

### H2: allocation, transfer and killing become things Tract does

**5. An attention and compute budget, set once, spent by agents.** The person says: "4 hours and $40 a
week." The agent splits it across products by stage (scaling gets most, testing gets enough to reach its
date, holding gets upkeep only), proposes the split as one line, and runs work inside it with spend caps.
*Objects:* the bet's stage, run cost, a budget in `you.tract`. *Value:* the founder stops deciding where each
hour goes. *Evidence against:* Constellation sets hurdle rates and lets managers allocate; central
micro-allocation may be the wrong shape. A rule ("no product past its date without a call; scaling products
get first claim") may beat an optimizer. Test both.

**6. Killing as a complete act.** When a test ends below its pass line, the agent drafts the call with
evidence, and on a yes drafts the wind-down: customer notice email (to Gmail drafts, ADR 0001), a redirect
page, subscriptions to cancel, what to keep (the audience, the domain, reusable code, the outcome rows), and a
listing draft for a marketplace if it earns anything. *Value:* killing becomes cheap enough to do on time.
*Afterward:* every kill adds a "why it died" row, which is what product 101 needs most.

**7. Experiment transfer, proposed not broadcast.** When a piece of copy, a channel or a price wins in one
product, the agent finds siblings with a matching buyer and channel and drafts the adapted version into their
queue with "this worked for RodentRadar: 12 sign-ups from 300 visits". *Needs:* structured audiences and the
outcome record (both open calls from research). *Value:* the Constellation best-practice session, run
continuously for free.

**8. Starting the next product from the portfolio.** Signals that fit no product cluster into a candidate;
the agent drafts a promise, buyer and demand test, matched to the nearest existing product's record.
*Needs:* products without code (open call in research-opportunity.md). *Value:* the studio's validation
step, at agent cost.

### H3: an operating layer for many businesses

**9. Businesses above products, with boundaries.** A business owns products, people data, voice and
connectors. Rows that hold no people (bets, pace, cost, outcome bands) roll up to an owner who sees every
business; people data never crosses a business line. *Needs:* a data shape change and a decision on hosting.
*First step (H1):* add a `business` field to products and make entities unique per business instead of
"shared by every product".

**10. A head office that convenes.** At 100 products, Tract plays Constellation's head office: sets rules
(stop rules required, hurdle on cost per outcome), publishes what worked as playbooks, flags products below
the hurdle. Operators keep their decisions. *First step:* experiment transfer (idea 7) across one person's
products.

**11. Opt-in benchmarks between businesses.** People-free outcome bands across operators who choose to
share. *Needs:* enough contributors (research-opportunity.md estimates about 1,000). *First step:* the outcome
record stays people-free from day one.

## The four scales

**One person, one product.** Overview is the gate plus the bet. Portfolio means one thing: "should I start a
second, and what does this one teach it?" The risk is building portfolio features nobody at this scale needs.
Most users start here (assumption).

**One person, ten products.** The real job is attention allocation and kill discipline. One queue, one catch-up,
drafted bets, cost and minutes, killing as a complete act. This is the founder today (three products) and the
likely buyer (research-opportunity.md).

**A small team, one hundred products.** New questions appear:
- **Who may say yes.** ADR 0001's per-item yes doesn't scale to 100 products. A yes per template or per
  batch, by role (an operator approves their product's copy; the owner approves a kill or a new price), keeps
  the rule and changes how the yes is given, which `docs/exploration.md` already allows.
- **Where permissions live.** The `.tract` file is in git, so repo permissions already say who can change a
  product's truth. Using them avoids building role management. *Assumption.*
- **People data.** ADR 0002 keeps people data on one machine. A team needs a shared copy per business. This
  is the biggest architectural break at this scale.
- **Shared buyers.** Two products writing to the same person in one week is spam from the buyer's view. A
  contact frequency cap across products, per person, becomes a domain limit.
- **Owners per product,** so the queue routes to whoever owns it.

**An ecosystem of businesses, people and agents.** Separate owners, separate data. Shared value only in
people-free rows, opt-in published proof (research-opportunity.md direction 5), and playbooks. Outside agents
(an acquirer's diligence agent, a partner's agent) read only what a business published. *Speculation:* a
market for proven playbooks with their outcome bands attached.

## Beyond software

The product model assumes a repo: a product starts in a folder with code (`checkStartable` in
`src/truth/start.ts`, verified), and facts anchor to files. For other businesses:

- **Services and agencies:** facts anchor to a price list, a case study, a signed scope. The portfolio is the
  client list; experiment transfer is "this pitch worked for the dentist, try it for the vet".
- **Local businesses:** facts anchor to a Google Business Profile, a menu, opening hours. A multi-location
  owner is a franchise operator: overview is locations below their numbers, and transfer is the operations
  manual updated by what worked.
- **Physical products and hardware:** facts anchor to a spec sheet, a certification, inventory counts.
  Killing means stock to clear, not a domain to redirect.

The shared mechanism (a claim with a fingerprint that goes stale) already generalizes; research-opportunity.md
calls it the verification engine. *Assumption:* these businesses won't use a desktop app tied to a repo. Reaching
them needs products without code first.

## Interactions with other domains

| Domain | What portfolio and overview need from it | What they give back |
|---|---|---|
| Research | Signals that fit no product; evidence age | Which questions matter across products, so research is spent once |
| Strategy | Bets with tests and stop rules; structured audiences | Which bets passed elsewhere, as starting points |
| Distribution | Channel results per product | Channel knowledge reused; cross-product contact caps |
| Creative | Pieces with `claimsUsed` and refs | Winning pieces proposed to siblings |
| Revenue | Revenue per product, by ref | Where money goes next |
| Customers | Retention per product | Which products deserve upkeep after a kill call |
| Experiments | The outcome record | Transfer and starting estimates |
| Performance | Readings, cost, minutes | The kill, hold or scale call |

The strongest combinations:
1. **Bet plus outcome record plus cost and minutes:** kill or scale on value per founder hour, with every
   kill leaving a reason behind.
2. **Research's unmatched signals plus start-before-code plus nearest-product fork:** new products found,
   tested and started from the portfolio, with a passed test before any code.
3. **Creative's winning piece plus structured audiences plus the shared queue:** a win in one product
   arrives as a drafted adaptation in every product it fits.

## Contradictions and risks

- **The portfolio has no inputs.** Three products, zero bets (verified above). Portfolio intelligence on empty
  bets is theatre. Idea 2 matters more than ideas 5 to 11 combined until this changes.
- **Small samples.** Ten products give a handful of outcomes each; transfer can copy noise. Research's test 3
  (the backtest) has to pass before transfer is trusted.
- **Pace punishes slow channels.** Search and community take months. A pace-based kill call favors paid and
  launch spikes. Stop rules need a channel-aware minimum duration. *Assumption.*
- **Central allocation may be the wrong shape.** The best-known operators decentralize (sources above). An
  optimizer that tells operators where to spend time could be resented at team scale.
- **"Most waiting" is not "most valuable".** The current default product choice rewards whichever product
  generates the most items.
- **Local-first against teams.** People data on one machine (ADR 0002) blocks the 100-product team. Moving
  it changes the privacy promise.
- **Boundaries between businesses.** Entities shared by every product, and one buyer in `you.tract`, are both
  single-business assumptions. Breaking them later means migrating people data.
- **Evidence against the 101st-product test itself:** later launches do better partly because the founder's
  audience grew (research.md); falling cost per launch can't be credited to Tract without a comparison.

## Questions

**Decisions for Jacob:**
1. Can an agent propose a bet (accepted only by a person), and does a product with no bet after a set time
   show as "unjudged"? This changes the "only a person sets a bet" boundary in wording, not in authority.
2. Does Tract model a business above products, with entities and people data unique per business? Data shape
   change.
3. Does allocation become a budget agents spend inside (spend caps, hours), or stay a weekly recommendation?
4. Is the team scale in scope, and if so, do people data leave the single machine (ADR 0002)?
5. Does the app open on a portfolio queue instead of the busiest product?

**Questions only evidence can answer:**
- Does a drafted bet get accepted, or does the founder still skip it?
- Does a ranked cross-product queue change which product gets the founder's time, measured in minutes?
- Do transferred pieces beat freshly written ones, blind-rated, on outcomes?
- Does killing on time actually happen when the wind-down is drafted?
