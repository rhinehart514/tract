# Exploring what Cofork becomes

This document is for any agent or person deciding what Cofork should do next. The README, the glossaries
and the ADRs describe what Cofork is. This document is about how to find what it could be. It gives you
ways to look, not answers. If you finish an ideation session having only improved features that already
exist, go back and use it again.

## Start from three facts

1. **Intelligence is abundant.** Any agent can read, write, research, compare and decide at near-zero cost.
2. **Execution is cheap.** Code, pages, drafts, listings and experiments cost minutes, not weeks.
3. **Human attention is the scarce resource.** The founder has a few hours a week per product, and the
   buyer has seconds per message.

Most GTM software was designed for the opposite world, where analysis was expensive, execution was
manual, and attention was spent on operating the software. When you look at any feature, workflow or
screen, ask which world it was designed for.

The measure that follows from this: **human minutes per outcome.** That means the person's time spent per
user gained, per dollar earned, or per product launched. A good change lowers it. A great change lowers
it for every product at once, and lowers it further each time Cofork is used.

## Where Cofork is today

Cofork is GTM as code. Each product's promise, facts, goal, rules, board and copy live in a `.tract` file
in its repo. Facts are tied to the code that proves them and are re-checked on every commit. Agents work
it through MCP. A person approves anything that leaves. See [README](../README.md),
[GLOSSARY-MAP](../GLOSSARY-MAP.md) and [docs/adr](./adr).

That description is a starting point, not a boundary. One possible path, treated as a hypothesis:

1. Software to manage GTM
2. An environment where GTM gets executed
3. Infrastructure that keeps a business growing without being run by hand
4. Shared intelligence and execution infrastructure for many businesses

**The test for that path:** launching your 101st product, Cofork already knows the market, the audiences,
the channels, the experiments run before and what worked across the previous 100. The effort to launch
and grow each new business should keep falling. Use this test to judge ideas, not to pick them.

## Explore at five levels

Most product work stays at the first two levels. Every serious exploration of Cofork covers all five.

| Level | Question |
|---|---|
| Functional | How can existing GTM activities work better? |
| Experiential | How can the experience of doing GTM change fundamentally? |
| Systemic | Which activities, workflows and boundaries can disappear entirely? |
| Economic | How does abundant intelligence change the cost of growing a business, and who captures that? |
| Paradigm | What becomes possible that could not exist before? |

## Assumptions to challenge

These are hypotheses to test, not decisions already made. Each one replaces a habit inherited from
software built for scarce intelligence.

| Common assumption | Hypothesis to test |
|---|---|
| Users do research | Intelligence is gathered continuously |
| Users write strategies | Strategy changes as the market changes |
| Users manage campaigns | Execution adjusts to the results it sees |
| Users pick tools | Capabilities are found and combined as needed |
| Each product runs its own GTM | What's learned compounds across the portfolio |
| Users go to the information | Relevant information comes to the work |
| Research comes before execution | Research and execution feed each other continuously |
| Software waits for instructions | Software spots opportunities on its own |
| Integrations are decided in advance | Agents find new ways to execute |
| More growth means more management | Management effort approaches zero as execution scales |

## Lenses

Use several lenses in every session. Each one has a question to start from.

- **First principles:** What is the buyer actually deciding, and what is the least that has to happen
  for them to decide yes?
- **Decompose and recompose:** Break GTM into its smallest jobs, such as knowing, deciding, making,
  delivering, hearing back and remembering. Which jobs can merge, move, or vanish?
- **New technical capabilities:** What became possible in the last six months? Check current docs through
  Context7 before you assume a limit exists.
- **Latent needs:** What do founders do by hand, or not at all, because nothing made it easy?
- **Non-consumption:** Who does no GTM at all, and what stops them?
- **Cost and effort:** Where does one unit of the person's attention produce the most outcome? Where can
  cost per outcome drop by 10x?
- **Agent-native interaction:** If the main user of a feature is an agent, what does it need? If the
  person only reviews, what is the smallest thing they have to see?
- **External infrastructure:** What do MCP servers, registries, data providers and platforms already offer
  that Cofork could combine instead of build?
- **Cross-product network effects:** What does product B gain because product A ran first? What do 100
  businesses gain from each other?
- **Compounding intelligence:** What does each action leave behind that makes the next one cheaper or
  better?
- **Desirability:** Would someone screenshot it and send it to a friend? Would they miss it a week after
  it's gone?
- **Category evolution:** What category is this in, what replaces that category, and what new one could
  exist?

## Separate real limits from inherited ones

For every limit you run into, say which kind it is.

**Limits of the domain.** Work within these or reframe them openly. Never ignore them.
- Buyers' attention and trust are finite, and spam costs both.
- A sent email or a published post can't be taken back. This is why a person approves anything that
  leaves (ADR 0001).
- A founder's reputation and domain are the assets at risk.
- Consent, privacy and platform rules apply to people's data and to every channel.
- Markets change and evidence goes stale.

**Inherited limits.** Question these freely.
- Software surfaces: screens, tabs, forms, dashboards, navigation.
- Human labor: steps that exist because a person used to do them.
- Current architecture: how Cofork happens to be built today.
- Conventional practice: funnels, campaigns, quarterly plans, separate teams for marketing and sales.

An ADR records a decision and why it was made, not a law. You can propose overturning one. Name the ADR,
say what changed, and say what replaces its reasoning.

## Moves

For each part of GTM you look at, ask whether it can be:

- **eliminated**: the need disappears
- **automated**: it happens with no one involved
- **consolidated**: several things become one
- **abstracted**: one mechanism serves every product and user type
- **distributed**: it's shared across products, businesses or agents
- **continuously operated**: it runs all the time instead of in projects
- **made possible for the first time**: it couldn't exist before

## Three horizons in every session

Explore all three in every session. H1 alone produces increments. H3 alone produces things nobody can
build.

| Horizon | Goal |
|---|---|
| H1: Evolution | Make the current product exceptionally good |
| H2: Transformation | Fundamentally change how the domain is experienced |
| H3: Expansion | Find new capabilities, markets and sources of value |

Label every idea with where it stands:

- **Exists:** in the code today. Cite the file.
- **Near-term:** buildable now with known pieces. Name the pieces.
- **Longer-term:** depends on something unproven. Name what has to become true first.

Every H3 idea needs a first step that can ship in H1 or H2 and teaches us whether the larger idea holds.

## Running a session

1. **Ground yourself.** Read the code for the area, not just the docs. Check current external
   capabilities through Context7 and look at real products. Say what you checked.
2. **Diverge.** Cover the five levels and use at least four lenses. Run several independent agents with
   different perspectives when the question is large.
3. **Classify every limit** you run into as domain or inherited.
4. **Converge.** Pick the strongest ideas across H1, H2 and H3, label each, and give each H3 idea its
   first step.
5. **Check coherence.** Does the product get simpler to understand as it gets more powerful? An idea that
   adds a new concept must remove at least as much as it adds, or explain why it can't.
6. **Say what you'd test first** and what result would change your mind.

## What stays true however far you go

- Plain words. Use established industry vocabulary. Don't coin terms to describe things.
- Nothing reaches a buyer without a person's yes. How that yes is given can change: per item, per batch,
  per template, or by merging a PR.
- People's data stays on their machine unless they choose otherwise.
- One small system that one person can maintain. Ambition goes into outcomes, not surface area.

The sections being explored, and in what order, are in [the product map](./product-map.md). Each
exploration's result lives in [docs/explorations](./explorations).
