# Product map

Since adr 0023 the sections below are fields on main, not destinations or loops. They stay as a map of
the domain for exploration. What Tract is now is in [intent.md](./intent.md).

Tract is organized around the whole lifecycle of growing a business, not around marketing departments.
Each section is a distinct kind of work. All of them sit in one connected environment.

The sections are **exploration boundaries, not navigation**. They divide the domain so each part can be
explored in depth. Don't commit to tabs or pages before the explorations are done. Given the canvas and
the code-backed core, the final experience may be far more unified than this map suggests. Explore each
section with [the exploration method](./exploration.md).

## Sections

| Section | Purpose | Question it answers |
|---|---|---|
| Overview | Product state, priorities, opportunities and decisions | Where are we? |
| Research | Markets, competitors, audiences, demand and new opportunities | What should we know? |
| Strategy | Positioning, differentiation, offers, pricing and hypotheses | Where should we go? |
| Distribution | Channels, communities, partnerships, search and acquisition | Where can we reach people? |
| Creative | Messaging, websites, content, campaigns and other market-facing assets | What should we put into the world? |
| Revenue | Prospects, relationships, conversion, sales and monetization | How do we turn demand into revenue? |
| Customers | Activation, retention, feedback, expansion and advocacy | How do we grow existing relationships? |
| Experiments | Hypotheses, interventions, validation and accumulated learning | What actually works? |
| Performance | Outcomes, attribution, economics and history | Is it working? |

## What each section covers

Each name stands for a much larger area than it suggests.

| Section | Domains underneath |
|---|---|
| Research | Market intelligence, competitive intelligence, customer discovery, demand analysis, opportunity discovery, trend monitoring |
| Strategy | Segmentation, targeting, positioning, business models, pricing, offers, priorities |
| Distribution | SEO, AI-answer visibility (AEO), paid acquisition, organic, outbound, partnerships, referrals, marketplaces, communities |
| Creative | Copywriting, design, landing pages, video, brand, sales collateral, content production |
| Revenue | Lead generation, qualification, pipeline, sales enablement, conversion optimization, monetization |
| Customers | Onboarding, lifecycle engagement, retention, churn prevention, expansion, advocacy |
| Experiments | Forming hypotheses, testing, collecting evidence, validation, iteration |
| Performance | Analytics, attribution, unit economics, forecasting, growth accounting, portfolio comparison |

## Horizontal, not sections

These capabilities exist everywhere and never get their own destination. Giving them one would turn
Tract into software for managing Tract.

| Capability | Why it's everywhere |
|---|---|
| Agents | Agents work across the whole product |
| Execution | Work happens where the intent comes from |
| Automation | Ongoing behavior attaches to whatever object it concerns |
| Approvals | Decisions show up in context, next to what they're about |
| Integrations | Outside capabilities are available wherever they're needed |
| History | Every object shows how it changed |
| Collaboration | People and agents share the same environment |
| Product truth | Facts verified against the code back every activity |
| Learning | Every outcome informs the next piece of work |
| Observability | The state of any operation can be inspected |

## A consolidated shape to explore

One possible user-facing shape, if the sections consolidate hard. It's a starting point for exploration,
not a decision.

```
Tract
├── Portfolio
├── Product
│   ├── Overview
│   ├── Research
│   ├── Strategy        (experiments live here, in Distribution and in Creative)
│   ├── Distribution
│   ├── Creative
│   ├── Customers       (revenue spans Customers and Performance)
│   └── Performance
└── Settings
```

The domain underneath stays complete. The experience doesn't have to expose all of it through navigation.

## How the sections feed each other

They aren't stages. Each one keeps informing the others. Research doesn't stop when strategy starts, and
strategy doesn't stop when distribution starts.

```mermaid
flowchart TD
    R[Research] --> S[Strategy]
    S --> D[Distribution]
    S --> C[Creative]
    C --> D
    D --> U[Customers]
    U --> P[Performance]
    D --> P
    P --> R
    P --> S
    U --> R
    T[Product truth] --- S
    T --- C
```

## Above any one product

With many products, Tract has to understand things that belong to none of them alone.

| Portfolio capability | Value |
|---|---|
| Shared market intelligence | Research once, and several products benefit |
| Distribution intelligence | Reuse what's known about channels and audiences |
| Opportunity discovery | Spot underserved markets across the portfolio |
| Resource allocation | Decide where money, attention and compute are worth most |
| Shared relationships | Understand where audiences and customers legitimately overlap |
| Experiment transfer | Apply what was proven in one product to the products it fits |
| Portfolio performance | See which businesses deserve more investment |

## Where the code is today

Present reality, so explorations start from what exists.

| Section | What exists |
|---|---|
| Overview | The home (`web/src/now/`, `src/core/record.ts`), the ranked decisions at `#/waiting` (`src/core/decide.ts`), the gate, the morning list, `tract status` |
| Research | Signals, people and companies, page snapshots kept as evidence with what changed between them, rivals' changes (`src/signal`) |
| Strategy | One promise, audiences, offer, bet with test and stop rule, rules (`src/truth`, `src/core/bet.ts`) |
| Distribution | Surfaces and channels in the `.tract` file, the distribution index (`src/core/distribution.ts`, `src/core/channels.ts`) |
| Creative | Copy with checks, suggestions, publishing to the repo |
| Revenue | Gmail drafts, results by ref (ADR 0005). No pipeline |
| Customers | Relationships derived on read: asked, told, tried, paid, left, quiet (`src/core/relationships.ts`, `tract people`) |
| Experiments | The bet, forks and `tract branches` (ADR 0008). No per-piece tests |
| Performance | Readings, bet pace and its chance of passing (`src/core/chance.ts`) |
| Portfolio | `tract status`, the shared you file (`src/truth/portfolio.ts`) |

Horizontal capabilities that exist: agents over MCP, runs with keep or undo, history and checkpoints,
facts checked against code, read-only connectors, the activity feed, and signals, flows and wakes (ADR 0042).

## Exploration order

Each section is explored on its own, then all of them are reconciled into one product architecture.

| Order | Exploration | What it decides | Status |
|---|---|---|---|
| 1 | Research | What Tract knows | Explored, calls open: [research.md](./explorations/research.md), [research-opportunity.md](./explorations/research-opportunity.md) |
| | Research: how buyers work | Where to enter, who matters, what to ask next | Built without a screen: [adr 0031](./adr/0031-how-buyers-work.md), [research](./explorations/buyer-workflows.md) |
| | What the product becomes | What to build and sell at all | Built without a screen: [adr 0032](./adr/0032-what-the-product-becomes.md) |
| 2 | Strategy | How Tract reasons | First pass: [strategy.md](./explorations/strategy.md) |
| 3 | Distribution | How Tract reaches markets | First pass: [distribution.md](./explorations/distribution.md) |
| | Discovery to code | From buyer questions and answer evidence to a reviewed, measured product change | Proposed experiment; not selected or built: [discovery-to-code.md](./explorations/discovery-to-code.md) |
| 4 | Creative | What Tract produces | First pass: [creative.md](./explorations/creative.md) |
| 5 | Customers and Revenue | How Tract creates and keeps commercial value | First pass: [revenue-and-customers.md](./explorations/revenue-and-customers.md) |
| 6 | Experiments and Performance | How Tract learns | First pass: [experiments-and-performance.md](./explorations/experiments-and-performance.md) |
| 7 | Portfolio and Overview | How everything compounds | First pass: [portfolio-and-overview.md](./explorations/portfolio-and-overview.md) |
| 8 | Unified experience | How it all feels like one product | Explored in depth: [experience.md](./explorations/experience.md), [ux/](./explorations/ux/README.md) |
| | Across all of them | Primitives, horizontal capabilities, business, synthesis | [primitives-and-capabilities.md](./explorations/primitives-and-capabilities.md), [business.md](./explorations/business.md), [synthesis.md](./explorations/synthesis.md) |
| | Round two: domain model and external capabilities | The fourteen-object kernel, code versus agents, what's already built elsewhere | [explorations/domain](./explorations/domain/README.md) |

Each exploration writes its result to `docs/explorations/<section>.md` and updates its status here. The
synthesis suggests redrawing some boundaries: Revenue and Customers as one lifecycle, Experiments and
Performance as one loop, and a missing domain for starting and ending products. None of that is decided.
