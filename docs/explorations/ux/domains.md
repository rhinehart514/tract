# UX exploration: the ideal experience for each commercial domain

One of six parallel explorations of an agent-native Tract. This one takes each commercial domain from
[the product map](../../product-map.md) and asks what the work is, what a person touches, what agents do
alone, and which representation makes it easiest to understand. The domains are exploration scopes, not
navigation. The goal at the end is the smallest set of compositions that covers all ten.

Grounding: [synthesis.md](../synthesis.md) and each domain exploration in `docs/explorations/`,
`DESIGN.md`, `design/verdicts/log.md`, and the current views in `web/src/views/`. Claims are marked
**verified** (a file or source is cited) or **assumption**.

What exists today, briefly (verified, `web/src/views/ProductView.tsx`, `views/board/*`, `DESIGN.md`):
one product page laid out like a design tool, a canvas of cards in lanes (who, where, proof, pay), a left
panel with GTM pages and the Inbox, a right panel with the card and Claude, a bet floating top left, a
numbers strip, Compare, History, CatchUp, a replay bar and ⌘K. The portfolio is `tract status` and the
gate (`views/Gate.tsx`). Almost every domain today is a card on that canvas.

The thirteen objects used below are from [primitives-and-capabilities.md](../primitives-and-capabilities.md):
product, offer, audience, person or company, claim with proof, evidence item, copy with its delivery,
surface, bet with its arms, decision, outcome, run, rule.

---

## Portfolio

**Wants to accomplish.** Decide where the next hour, dollar and agent run go. Start, keep, scale or kill
products on evidence. Make product 101 cheaper than product 100.

**Needs to understand.** For each product: its bet, how far it is from its pass line, the chance it
passes, what it cost in money and minutes, when it was last judged. Which products share an audience or a
channel.

**Manipulates directly.** The call on each product (keep, scale, hold, kill). The weekly budget of hours
and money. Which columns exist, written as plain questions ("Is anyone paying?", "What did it cost this
week?").

**Agents do alone.** Fill every cell, re-run a column when its inputs change, draft a bet for any product
without one, draft the kill (notice email to drafts, redirect, what to keep), propose a winning piece of
work to a sibling with a matching buyer.

**Objects.** product, bet, outcome, run (cost), decision, audience (shared across rows).

**Representation: a table.** One row per product, one column per question, each cell an agent's answer
with its source on hover. Chosen because the work is comparing many things of the same kind on the same
questions, which is what tables do and boards and dashboards don't. Clay runs an AI column per row and
returns structured answers with sources ([Clay](https://www.clay.com/guides/ai-lead-enrichment),
verified); Causal writes formulas in plain words instead of cell references
([Sacra on Causal](https://sacra.com/research/taimur-abdaal-causal-financial-modelling-primitives/),
verified). Attio marks agent-filled cells apart from typed ones
([Attio](https://attio.com/help/reference/managing-your-data/enriched-data), verified). Tract would need
the same mark, so a person can tell a guess from a fact.

**Over time.** Rows age: "unjudged" after 14 days without a bet, struck through when killed, with the
reason kept. A killed row stays, because "why it died" is what the next product needs.

**Connects to.** Overview (the queue sits above the table), Experiments (each row's bet cell opens its
timeline), Research (a candidate product is a row with no code yet).

## Overview

**Wants to accomplish.** "Tell me what needs me, across everything, in order" ([portfolio-and-overview.md](../portfolio-and-overview.md)).
Spend the first minute on the highest-value yes.

**Needs to understand.** Each waiting item's consequence in one sentence, what it unblocks, how long it
takes, and whether the agent is confident. Nothing about state that needs no decision.

**Manipulates directly.** Yes, no, edit, or "every one like this". Snooze. Re-rank by dragging is not
needed if the ranking explains itself (assumption).

**Agents do alone.** Rank by value per minute, bundle like items ("12 replies to people who asked for CSV
export"), drop items that went stale, write the one-line consequence.

**Objects.** decision (pending), and a link to whatever object it concerns: copy, claim, bet, proposed
change, person.

**Representation: a ranked list.** One line per decision, Enter to accept, arrow keys to move, the object
previewed beside the selected line. Chosen because a decision is an action with an order, not a state to
look at. A dashboard shows state and leaves the person to work out what to do; a list of decisions has
already done that. The current `InboxDeck` and `Gate` already lean this way (verified,
`views/board/InboxDeck.tsx`, `views/Gate.tsx`), but per product. The terminal line (`tract status`) is the
same list printed short.

**Over time.** A list that should empty. Accepted items move into each object's history. "Every one like
this" turns a decision into a rule, so the list shrinks week by week.

**Connects to.** Every domain. Each item opens in the composition its object lives in: a sentence opens
the document, a bet call opens the timeline, a surface opens the board.

## Research

**Wants to accomplish.** Know what's true about buyers, rivals and demand at the moment a decision needs
it, and find new opportunities. Nobody wants to "do research" as a separate act.

**Needs to understand.** For any sentence they're about to rely on: what proves it, how old the proof is,
whether anything contradicts it. For a rival: what changed and which of their own sentences that breaks.

**Manipulates directly.** Drop a link or quote onto a sentence or audience to attach it. Mark a belief as
"must be true" for the bet. Ask a question in plain words.

**Agents do alone.** Watch rival pages and prices, re-check proof when it ages, group asks from signals,
answer questions as a dated note with citations, cluster signals that fit no product into a candidate.

**Objects.** evidence item, claim with proof, audience, person or company, rival (a board node today).

**Representation: citations under the sentences they support,** plus a before-and-after of a watched page
when it changes. Not a research screen ([research-opportunity.md](../research-opportunity.md) reaches the
same answer). Chosen because evidence only matters relative to a claim; shown alone it's a reading list.
Inline grounded citations are now standard in writing tools (Gemini in Docs, verified,
[Google](https://support.google.com/docs/answer/14206696)). A market question asked on demand returns a
short document with an expiry date, never a source of truth.

**Over time.** Proof ages. Underlines go from solid to amber to dotted. A rival's page change appears as a
dot on the sentence that compares you to them, with the edit drafted.

**Connects to.** Strategy and Creative (it lives under their sentences), Distribution (AI answers checked
against facts are research about a surface), Portfolio (opportunities become candidate rows).

## Strategy

**Wants to accomplish.** Decide who it's for, what it promises, what it costs and what has to be true,
then change any of that when the evidence says so, without losing the reason.

**Needs to understand.** Which sentences are proven, which are guesses, which went stale. How a second
offer (another audience, another price) differs from the first.

**Manipulates directly.** The sentences themselves: promise, buyer, offer, price, pillars, disqualifiers,
the bet's belief and pass line. Accepting or rejecting agent edits.

**Agents do alone.** Check positioning like copy (a pillar no fact backs, a rival who claims the same
thing), propose whole-offer changes from buyers' quotes, fork the GTM page when a belief goes stale and
draft the changed offer there ([strategy.md](../strategy.md)).

**Objects.** offer, audience, claim with proof, bet, rule, decision.

**Representation: a short document of sentences, each with its proof,** and agent edits shown as tracked
changes. Chosen because strategy is an argument, and arguments are read top to bottom; the bet sentence
already sits above the canvas (verified, `views/story/BetSentence.tsx`). Tracked changes are the most
widely understood way to propose an edit and accept it (Google Docs suggesting mode, verified,
[Google](https://support.google.com/docs/answer/6033474)). Two GTM pages compare as two documents side by
side, differences highlighted.

**Over time.** Each sentence keeps its history: who changed it, why, which evidence moved it. The
document is short and stays short (assumption: under a page).

**Connects to.** Creative (every claim in copy points to a sentence here), Experiments (the bet sentence
is the hypothesis), Revenue (price is a sentence with two proofs, code and Stripe).

Blocked today: a second GTM page can't hold a second offer (verified, `swap` in `src/truth/pages.ts`). Side
by side comparison of offers needs that fixed first.

## Distribution

**Wants to accomplish.** Be present, accurately, where buyers and their agents already look: search, AI
answers, directories, registries, communities, partners. Know which of those places bring people who pay.

**Needs to understand.** Every surface the product is on, whether what it says there is still true, how
many people came from it, and where they went next.

**Manipulates directly.** Add or drop a surface. Approve the pull request that ships pages, listings and
manifests. Post the reply in a thread by hand.

**Agents do alone.** Write answer pages, comparison pages, listings and registry files as one pull
request; ping IndexNow; ask answer engines buyer questions and flag wrong claims; draft one reply per
thread when a commit closes an ask ([distribution.md](../distribution.md)).

**Objects.** surface, copy with its delivery, outcome (by ref), partner (a surface with a person), claim.

**Representation: a flow diagram on the board,** surfaces on the left, the pages they lead to in the
middle, signup and payment on the right, with counts on the lines between them. Chosen because the
question is about routes: where people enter and where they're lost. A table of surfaces answers "is it
true" but hides the routes. This is the one domain where position carries meaning, so it's where the
canvas earns its place. The current lanes (who, where, proof, pay) are close to this already (verified,
`views/board/lanes.ts`). Columns stay fixed so agents adding surfaces don't scatter a person's layout.

**Over time.** Lines thicken or fade as refs bring outcomes back. A surface whose text went stale turns
amber in place.

**Connects to.** Creative (a page node opens the rendered page), Revenue (the rightmost column is
payment), Research (AI answers are a surface checked against facts).

Blocked today: counts need outcomes to land, and the `results` table was dropped (verified, `src/shared/db.ts`).

## Creative

**Wants to accomplish.** Put words and pages into the world that are true, good, and match what the
buyer clicked. Approve once and have every format follow.

**Needs to understand.** How it will look to a buyer, which sentences are proven, what changed since the
last yes, and which formats (social card, listing, clip) carry the same words.

**Manipulates directly.** The words, in place on the page. Comments pinned to a spot. One yes, by merge or
in Tract.

**Agents do alone.** Draft copy per audience from their own quotes, render each format from approved
words through templates (Satori, Remotion), record the demo clip on merge, fix copy when a fact changes
([creative.md](../creative.md)).

**Objects.** copy with its delivery, claim with proof, audience, rule, rendered output.

**Representation: the real rendered page,** a preview deploy, with the same proof underlines as the
strategy document, tracked changes shown in place, and the other formats in a strip beside it. Chosen
because the gap between approved text and what the site shows is the failure creative work has today
([creative.md](../creative.md), idea H1-2). Vercel already pins comments onto preview pages and reaches
them from the terminal ([Vercel](https://vercel.com/docs/comments), verified). Tract adds proof under
each sentence. Today copy is edited in a side panel text box (verified, `views/story/AssetPanel.tsx`).

**Over time.** Each piece carries its version, the copy hash its renders came from, and its outcomes by
ref. A price change turns every rendered format red at once.

**Connects to.** Strategy (same sentences, rendered), Distribution (each page is a node on the flow),
Experiments (a published change is a mark on the bet's timeline).

## Revenue

**Wants to accomplish.** Turn interest into payment, learn the price, and know which words and surfaces
produced revenue.

**Needs to understand.** Who is close to paying and what's in the way. Revenue per piece of copy and per
surface. Whether a price test is winning on revenue per visitor, not conversion.

**Manipulates directly.** Draft replies, price test arms (two payment links), an optional note ("they said
yes on the call").

**Agents do alone.** Derive each relationship's stage from signals, copy sent, refs, the Stripe customer
and the PostHog person; draft follow-ups to Gmail; draft prices and payment links for a person to share
([revenue-and-customers.md](../revenue-and-customers.md), [strategy.md](../strategy.md)).

**Objects.** person or company, outcome, copy, offer (price), bet (a price test is a bet).

**Representation: a table of relationships, sorted by derived stage,** with columns for last touch,
source ref and money. Not a kanban. Stages are computed, so dragging a card between columns would be a
false action. Attio offers both table and kanban views over enriched records
([Attio](https://attio.com/help/reference/managing-your-data/enriched-data), verified); for Tract the
table is the honest one. Money totals (MRR, cash) are read from Stripe when asked, as one line, not
stored.

**Over time.** Rows move by themselves as stages change. "Pipeline" is a sort order.

**Connects to.** Customers (the same rows, later stages), Distribution (the right edge of the flow),
Experiments (price tests), Portfolio (the revenue column).

Blocked today: people data was dropped in v3 (verified, [synthesis.md](../synthesis.md) section 2).

## Customers

**Wants to accomplish.** Get new users to the moment the product works, keep them, and turn the happy ones
into references. Answer what people asked for when it ships.

**Needs to understand.** For one person: everything that happened, in order. For many: where trials stall,
which asks are most common, which churn reasons a shipped fix now answers.

**Manipulates directly.** Approve check-ins, "you asked, we shipped" replies and win-back notes. Approve
the activation event as a fact tied to its line of code.

**Agents do alone.** Group asks and churn reasons, match them to commits, draft replies when a fix ships,
time expansion and review asks with one ask per person per period as a rule.

**Objects.** person or company, evidence item (asks, churn reasons), copy, claim (activation as a fact),
outcome.

**Representation: a timeline per relationship,** signals, emails, refs, payments and product events on one
line, opened from any row of the Revenue table. For the group view, the grouped asks list with each
group's matching commit. Chosen because a relationship is a sequence of events, and the question "what
happened with this person" is answered by reading in order (Attio's record timeline does the same,
[martech.zone](https://martech.zone/attio-next-gen-crm-using-ai/), secondary).

**Over time.** Timelines grow; stage moves; quiet periods show as gaps.

**Connects to.** Revenue (same table, later stages), Research (asks are evidence), Creative (lifecycle
emails are copy, which can't publish today, verified `DELIVERED` in `src/truth/assets.ts`).

## Experiments

**Wants to accomplish.** Know whether a change worked, at numbers too small for most tests to mean
anything, and not repeat false lessons across products.

**Needs to understand.** The hypothesis, what was changed and when, what was expected, what happened,
and how sure anyone can be.

**Manipulates directly.** The bet's belief, test, date and pass line. The forecast range. The call: keep,
change, stop.

**Agents do alone.** Write the forecast, pick a test design that fits the traffic (big swings, weekly
switchback, or a real split behind flags), mark every commit and publish on the timeline, compute chance
to win and intervals, say when two arms aren't comparable ([experiments-and-performance.md](../experiments-and-performance.md)).

**Objects.** bet with its arms, run, copy (as intervention), outcome, decision, forecast.

**Representation: the bet's timeline.** Time across, the number up, the pass line as a horizontal rule,
the date as a vertical one, the forecast as a band, marks for each intervention, and each arm as its own
line. Chosen because every experiment question is about before and after a change. Statsig shows a
cumulative view where intervals narrow as data arrives, next to a noisy daily view
([Statsig](https://docs.statsig.com/pulse/read-pulse), verified); Tract should default to the cumulative
view and say plainly when an interval still includes zero. Today pace is a straight-line projection
(verified, `paceOf` in `src/core/bet.ts`) and Compare ranks GTMs that didn't run at the same time
(verified, `views/board/Compare.tsx`).

**Over time.** The band narrows or doesn't. The call lands as a mark and the timeline closes; its line
joins the product's history.

**Connects to.** Performance (same timeline, longer range), Strategy (the belief is a sentence there),
Portfolio (the bet cell in each row opens this).

## Performance

**Wants to accomplish.** Know whether it's working: outcomes, where they came from, and what they cost.

**Needs to understand.** The trend in the few numbers that matter, the interventions around each change in
the trend, cost and minutes per outcome, and the accounting numbers when someone asks.

**Manipulates directly.** Which readings sit on the bet. Very little else; performance is read, not
edited.

**Agents do alone.** Record readings, mark interventions, stop naming an agent as the cause of a drop
within noise, read Stripe for accounting on demand.

**Objects.** outcome, reading, run (cost), decision, bet.

**Representation: the same timeline as Experiments, zoomed out,** across all bets for one product, with
past bets as closed segments. Across products, it's a column in the Portfolio table. Chosen because a
number without a bet is a dashboard, and the explorations agree performance is measurement plus decision
without a new hypothesis ([experiments-and-performance.md](../experiments-and-performance.md)). The
numbers strip today flags any 20% drop and blames the agent change before it (verified, `dropOf` and
`causeOf` in `views/board/Watch.tsx`); the timeline would show the interval instead.

**Over time.** It's history itself. The replay bar, History and the activity panel are three other views
of it today (verified, `views/board/Watch.tsx`, `History.tsx`).

**Connects to.** Experiments (identical representation), Portfolio (rolled up), Distribution (counts on
the flow are the same outcomes).

---

## Shared representations

| Representation | Domains it serves | What it holds |
|---|---|---|
| Document of sentences with proof | Strategy, Creative (source), Research (citations, answers) | Claims, offer, copy, the bet sentence; tracked agent edits |
| Rendered page with proof | Creative | The same sentences as a buyer sees them |
| Timeline | Experiments, Performance, Customers (one person), history of any object | Readings, interventions, calls, events |
| Table | Portfolio, Revenue, Customers (groups), Distribution (surfaces as a list) | Rows of one kind, columns as questions |
| Ranked list of decisions | Overview, and the edge of every other view | Pending decisions with consequences |
| Flow board | Distribution | Surfaces, pages, signup, payment, counts between |
| Terminal line | All | One-line summary of any of the above |

Domains that are views of the same objects:
- **Strategy, Creative and Research** all work on claims with proof. Strategy is the claims as decisions,
  Creative the claims as delivered words, Research the proof under both. One sentence object, three
  renderings.
- **Experiments and Performance** are the bet's outcomes over time at two zoom levels.
- **Revenue and Customers** are one table of relationships; a row opens into its timeline.
- **Overview and Portfolio** are the decisions and the state of the same products, in one place.
- **Distribution** is the only domain whose main object (the surface) has no other natural home, and the
  only one where position means something.

## The minimum set of compositions

Four compositions, plus the list of decisions that frames all of them.

1. **The table.** Portfolio at home (rows are products), Revenue and Customers inside a product (rows are
   relationships). Columns are questions; agents fill cells; a cell opens its source.
2. **The document.** Strategy's sentences with proof and tracked changes. A toggle renders the same
   sentences as the real page (Creative). Research appears only as citations and dated changes under
   sentences.
3. **The timeline.** One bet (Experiments), all bets (Performance), one relationship (Customers), or one
   object's history. It replaces History, replay, the activity panel and the numbers strip.
4. **The board,** narrowed to the flow of surfaces to pages to payment (Distribution), with fixed columns.

The **list of decisions** sits on top of the table at home and along the edge of the other three inside a
product, filtered to what's in view. It's a frame, not a fifth destination.

Covered: Portfolio (1), Overview (list over 1), Research (2), Strategy (2), Distribution (4), Creative (2),
Revenue (1), Customers (1 then 3), Experiments (3), Performance (3).

## How a person moves between them

- **By object, not by domain.** Every reference is a link that opens its object in the composition it
  lives in: a claim in the document, a bet in the timeline, a surface on the board, a person in the
  table then their timeline. No domain tabs.
- **A typical path (assumption).** Home: the list says "RodentRadar's 'cheaper than X' is false since
  Tuesday". Enter opens the document at that sentence with the rival's before-and-after under it and the
  edit tracked. Accept. The toggle shows the page. Back on the list, the next item is "price test: day 9
  of 14", which opens the timeline. The pages line on the board shows where the extra signups came from.
- **The same five actions everywhere** (from [experience.md](../experience.md)): select, ask, decide,
  history, compare. Compare means side by side in whatever composition is open: two documents, two
  timeline arms, two table rows.
- **⌘K finds any object** and opens it in its home composition (exists, verified,
  `views/board/CommandPalette.tsx`).
- **The terminal and the coding agent** get the decision list as lines and a link back into the right
  composition; a merged pull request can be the yes for files (open call, synthesis section 14).

## Tensions

- **The canvas verdict.** Jacob accepted the pen.dev look on 2026-12-04 (verified,
  `design/verdicts/log.md`). This exploration puts the canvas at the centre of only one domain out of ten.
  The look can carry over to tables, documents and timelines (white panels, soft shadow, pastel dots), but
  the free board stops being home. This is the biggest tension.
- **Spatial memory against agent edits.** A board where agents add and move cards breaks the reason a free
  canvas works ([synthesis.md](../synthesis.md) section 13). Fixed columns on the flow board help but make
  it less free.
- **Document or page as the place of editing.** Editing on the rendered page is what buyers see, but
  sentences reused across formats need one source. Two renderings of one object may confuse which one
  changes what (assumption).
- **Honest timelines may feel empty.** Wide intervals at small numbers, and most tests inconclusive. A
  confident straight line is more motivating and less true.
- **Derived stages against a person's knowledge.** A computed stage can't know "they said yes on the call";
  one typed note is allowed, which reopens a small amount of data entry.
- **Most compositions wait on missing data.** Counts on the flow, revenue columns, relationship timelines
  and outcome marks all need outcomes and people data back (dropped in v3, verified `src/shared/db.ts`).
  Building the compositions first would show empty shells.
- **Tables can turn into a spreadsheet to maintain.** The table only works if agents fill every cell and
  people never type into one except to override.

## Questions

1. Is the free canvas home, or one composition among four? The verdict log says keep pen.dev's look; it
   doesn't say the board must be the first screen.
2. Does the document edit the rendered page, or does the page only show the document?
3. Can people data come back locally so Revenue and Customers have rows at all?
4. Should Portfolio columns be fixed questions Tract chooses, or questions Jacob writes?
5. Is the flow board worth keeping if counts can't land, or does Distribution start as a table of surfaces
   and earn the board later?
6. Does one offer per GTM page land before Strategy's side-by-side comparison is designed?
