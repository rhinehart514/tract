# Round two: the commercial domain, what's code and what's agents, and what's already built

History. The fourteen objects below were explored; the decided core is six, in
[architecture.md](../../architecture.md) and ADR 0012.

Round one ([synthesis.md](../synthesis.md)) explored every section at the level of product ideas and found six
missing engines. Round two asked a harder question: what is the smallest set of objects and rules that can carry
all nine commercial domains, which parts of that must be code and which can be left to agents, and which parts
someone else has already built. Nothing here is a plan. It's the ground a plan would stand on.

Seven investigators worked in parallel. Each file stands alone. This one reconciles them.

| File | Covers |
|---|---|
| [brownfield.md](./brownfield.md) | The code as it is: primitives, every MCP tool, the agent's real contract, where invariants leak |
| [research-strategy-portfolio.md](./research-strategy-portfolio.md) | Formal model of Research, Strategy, Portfolio and Overview, plus starting and ending products |
| [distribution-creative.md](./distribution-creative.md) | Formal model of Distribution and Creative, venue rules, legal duties, the channel line |
| [revenue-customers-experiments-performance.md](./revenue-customers-experiments-performance.md) | Formal model of the money and learning loop, statistics that must be code |
| [external-ai-and-agents.md](./external-ai-and-agents.md) | MCP spec, Claude runtime, retrieval, provenance, observability, evals, schedules |
| [external-commercial.md](./external-commercial.md) | Research data, distribution, rendering, drafts, Stripe and billing, analytics and statistics |
| [external-persistence-and-interaction.md](./external-persistence-and-interaction.md) | History and sync, canvas engines, tracked changes, generative UI, charts, pen.dev's model |

External claims were checked through Context7 (library IDs are cited in each file) or vendor pages. Claims are
marked verified, assumption or speculation in the source files; this file carries the marks forward where they
matter.

## 1. The finding, in short

1. **The commercial domain fits in fourteen objects, and three investigators found the same core on their own.**
   Research, revenue and distribution each independently merged signals, evidence, readings and outcomes into one
   immutable *observation*. Two merged decisions and the four "waiting for a yes" shapes into one *change*. Of
   about 90 concepts named across nine domains, roughly three quarters turned out to be views, compositions or
   derived values over that core.
2. **Tract's real limit today is not missing objects. It's that its rules are enforced at one door.** The approval
   gate holds only for agents that use MCP. The local HTTP API has no token or origin check, the YAML can be
   edited by hand, `tract facts confirm --all` exists, agent-drafted facts verify themselves, and an agent can
   launder a number into approvable copy in two calls (brownfield §4e). Every proposal in round one widens what
   agents do. None of it is safe until the invariants live in the kernel instead of at the MCP boundary.
3. **The line between code and model is one sentence: a model may flag anything and clear nothing.** Truth status,
   money, permissions, provenance, consent, metric definitions, frozen tests, statistics and anything that leaves
   are code. Everything else, including which questions matter, drafts, explanations, rankings and which sources
   to try, is reasoned at runtime.
4. **Most of the missing engines already exist outside Tract, and some already arrive in data Tract throws away.**
   The yes can be a protocol feature (MCP URL elicitation). Run cost arrives on every `claude -p` result event and
   `runner.ts` drops it. Statistics can be ported from GrowthBook's MIT engine. History can be a server-side Loro
   journal. Search is FTS5, already in `node:sqlite`. Revenue per piece of copy is one HogQL query in the founder's
   own PostHog, once Tract's name filter stops blocking it.
5. **What Tract should own shrinks to five things:** the kernel and its invariants, verification, the change and
   decision record, the observation record with its provenance, and the representation catalog. Everything else
   is a dependency, an adapter, or a capability an agent discovers.

## 2. Existing architecture and its limits

Full detail with file and line citations in [brownfield.md](./brownfield.md). The parts that matter for what
follows:

**Strong, and worth protecting.** Person-card protection in `applyByAgent`. Approval bound to a hash of the exact
words and recipient, so any edit revokes by construction. Publishing that can only write approved text inside the
repo. Gmail delivery confirmed from the CLI's tool result stream, not the model's text. Copy checks as pure
functions shared by server and web. Schema-validated reads and atomic writes of the `.tract` file. Human-only
switches with no MCP path, enforced by test.

**Where invariants depend on model behaviour.** Ten cases in brownfield §4e. The four that matter most:

| Leak | Where | Consequence |
|---|---|---|
| HTTP API has no auth or origin check and accepts any body as JSON | `src/server/http.ts:73-81` | Any local process, including a coding agent with a shell, can approve, confirm or keep |
| Code and url anchors auto-verify with no person | `src/truth/index.ts:132-142`, `claimtext.ts:65` | A product can start with every fact "verified" and no code; `start_product`'s description says the opposite |
| Buyer quotes back any number in copy | `src/core/checks.ts:53` | `add_signal` + `link_evidence` turns an invented figure into an approvable one |
| Readings are unverified and matched to the bet by substring | `src/core/bet.ts:20-24` | An agent's number can become the count a person's keep or kill call is stamped with |

**Hardcoded where agents could compose.** Nine node kinds and four lanes; seven GTM check families fixed in
`gtmchecks.ts`; gate kinds and order; channel definitions, including one real platform limit (X's 280) set soft
while taste rules (a 35-character subject) are hard.

**Thin.** Rules: `note` rules enforce nothing, `version` never moves, and the one learning loop ends in a note no
code reads. Four events, one unhandled, no transactions anywhere despite ADR 0006. Entities with no history. Edges
with no author. Checkpoints that cover the board only.

**Duplicated.** Four run records, two event logs, five finding shapes, "bet is due" in four places.

**Corrections to round one.** A product can start in any empty folder, not only one with code. Rules scoped to
`audience:default` do fire. Unkept board changes are not gate items. Keep is after the fact: the change is already
live. The commit check runs only once the hook is installed. ADR 0006 still describes four contexts; the code has
three.

## 3. The commercial domain, understood

Each domain file models entities, value objects, relationships, invariants, lifecycles, events, provenance,
affordances and external needs. Here is what each domain turned out to *be* once modeled.

| Domain | What it really is | The invariant that defines it | What it needs from outside |
|---|---|---|---|
| Research | Observations with a source, time and producer, and claims with no proof yet. An open question *is* a claim without proof | Generated text is never proof. Proof strength runs paid > committed > behaved > stated > inferred | Page diffs, search, demand monitors, public APIs |
| Strategy | Offers per GTM arm, claims about price and position, and bets whose tests freeze once running | A running test can't change; changing target, date or metric ends that run and starts another | Stripe price reads; category language from search |
| Portfolio and Overview | A ranked view over every product's waiting changes, bets and costs, plus a product lifecycle that starts before code and ends deliberately | A product can't reach `ended` with copy live, a bet running or a paying customer un-notified | None beyond what products already read |
| Distribution | Placements: approved words put on a surface through a delivery path, carrying a ref | Nothing leaves without a person; venue limits only loosen with a person | Venue rules (discovered), delivery into the person's accounts |
| Creative | Approved words and the renditions derived from them | Approval belongs to exact words. A deterministic rendition inherits approval; a generated one needs its own yes | Satori, Remotion, Canva or Figma via MCP |
| Revenue | Money observations joined to refs through a named attribution model | Money is integer minor units with a currency. Stripe events live 30 days, so Tract keeps its own copy | Stripe, Polar, Lemon Squeezy, Paddle; ref fields on each |
| Customers | A relationship stage derived from observations about one party and one product | Stage is computed, never typed. Consent and suppression are code | Stripe customer, PostHog person, Gmail threads |
| Experiments | A bet's pre-registered test over arms, judged by deterministic statistics | Metric and stop rule fixed before results. No chance-to-win below n=50, k=5 per arm | Feature flags and assignment (PostHog), GrowthBook formulas |
| Performance | Readings: totals over observations under a versioned metric; forecasts scored when their period closes | Every reading names its metric version and n. Attribution always names its model; weights sum to 1 with an explicit unattributed bucket. MRR movements must add up | PostHog HogQL, Stripe |

Three practices ground these models (cited in the files): April Dunford's five positioning components as a view
over offer and claims; Annie Duke's "a state and a date" as the frozen kill criterion; jobs-to-be-done forces as
attributes of audience, not new objects.

## 4. Shared primitives: fourteen objects

The three domain models proposed kernels of 12+1, 13 and 13+2. Reconciled:

**Ten nouns of the business, held as truth in the `.tract` file:**

| # | Object | Absorbs | New in round two |
|---|---|---|---|
| 1 | Product | Lifecycle: idea (no repo), live, winding down, ended (killed, sold, archived) | `idea` and ending states |
| 2 | Audience | The buyer line, `Offer.audiences`, audience cards, JTBD job; gains its venues | Becomes one object, five representations removed |
| 3 | Offer | Promise, pillars, price list, disqualifiers, a GTM arm's strategy | Per GTM arm, not per file |
| 4 | Claim | Fact, belief, price, open question, venue rule, positioning part | Typed proof that can point at an observation; status computed, never set |
| 5 | Copy | Words, statements, approval by hash | Loses delivery fields to placement |
| 6 | Surface | Own pages, rivals' pages, venues (a surface that contains surfaces) | |
| 7 | **Placement** | `Asset.file/.to/.delivered/.published/.replies`, `ASSET_CHANNEL`, the listing gap | New. Copy on a surface through a delivery path, with a ref and a rendition record |
| 8 | Bet | Test, arms, must-be-true claims, calls | Test frozen when registered; changes version it |
| 9 | **Metric** | The bet's `primary`, cohorts, reading labels | New. A versioned definition; replaces substring matching |
| 10 | Policy | Copy rules, spend caps, hurdles, evidence expiry, venue profiles, which kinds an agent may edit vs propose | Widens `rule` |

**Four records of what happened, mostly in SQLite:**

| # | Object | Absorbs | Invariant |
|---|---|---|---|
| 11 | **Observation** | Signal, evidence item, reading row, page snapshot, quote, payment, AI answer, outcome | Immutable, provenance required (source, source id, producer, occurred and observed times), closed `kind` union with per-kind rules |
| 12 | Party | Person, company | People data stays local and per business |
| 13 | **Change** | Proposal, suggestion, brief advice, unkept board change, bet call, dismissal, decision | A target ref, before, after, why, by, run; a verdict by a person carries a snapshot of what was known |
| 14 | Run | `runs`, `agent_runs`, requests, `history[].run` | Carries cost, turns, denials and the person's review minutes |

**Not objects:** outcome (an observation plus an attribution), reading (a total over observations under a metric),
relationship (a projection), cohort and attribution (value objects), ledger (a property of money observations),
rendition (a value object on placement: format, recipe, source hash), business (a partition key until a second
business exists), channel (split three ways, section 5), campaign, launch, listing, ad, testimonial, messaging
framework, wind-down checklist, AI visibility report (all views).

**Shared value objects:** `Money`, `Instant` (occurred and observed), `Period`, `Ref` (must match
`^[A-Za-z0-9_-]{1,200}$` because Stripe silently drops anything else), `Provenance`, `Count {k, n}`, `Estimate`
(produced only by code, with method and version), `MetricRef`, `Snapshot`.

**The open risk in this kernel.** Observation merges a payment and a quote, whose invariants differ. It holds only
if `kind` is a closed, typed union with per-kind rules, never a JSON payload. If per-kind rules diverge more than
they share, evidence stays separate and the count is fifteen. Round one's warning against a generic node table
stands.

**How cards relate.** A board card is a representation that points at a ref. Deleting a card doesn't delete the
object. The same audience appears on many pages without copies.

## 5. Deterministic versus AI responsibilities

The sorting rule, agreed by every domain file: *anything that decides truth, money, permission, provenance,
verification or whether something leaves is code. A model may flag any of these and clear none.*

| Responsibility | Form | Examples |
|---|---|---|
| Deterministically modeled | Types in `src/core` | The fourteen objects, value objects, lifecycles |
| Deterministically enforced | Code with tests, at the kernel, not the transport | Approval by hash; claim status; proof strength; frozen tests; money arithmetic; consent and suppression; legal email fields; disclosures; venue limits; policy on edit vs propose; ending conditions |
| Computed deterministically | Pure functions, versioned | Beta-binomial rates, chance B beats A, gamma-Poisson pace, noise bands, always-valid intervals when registered, empirical-Bayes priors across five or more products, MDE at registration, forecast scoring, relationship stage, attribution per named model, MRR movements |
| Reasoned at runtime | Agents | Which question matters; positioning weak links; which arm next; queue ranking by value per minute; whether copy serves the promise; paraphrase and contradiction (soft only) |
| Discovered at runtime | Agents, governed by trust policy | Data sources, MCP servers, venue rules, which events exist in PostHog, rivals' prices |
| Generated in context | Agents, always as a change | Copy, variants, bets, tests, metrics, forecasts, catch-ups, wind-down drafts, explanations of results |
| Executed externally | The person's own accounts | Stripe drafts and payment links, Gmail and Resend drafts, PRs, renders, ad drafts created paused |
| Observed continuously | Schedules and subscriptions | Proofs used by live copy or running bets, prices in code vs Stripe, live text on placements, counts, cost |
| Learned from outcomes | Decision and observation records | Which sources gave proof that held; which offers passed per audience; which kinds of agent work get kept; priors |

Two worked numbers from [revenue-customers-experiments-performance.md](./revenue-customers-experiments-performance.md)
show why statistics can't be prose. A bet at 4 of 10 halfway through reads "on pace for 8" on today's straight line;
the gamma-Poisson predictive gives about a 31% chance of reaching 10. Three of 40 against 7 of 38 gives about a 92%
chance B is better, and the honesty rule withholds it because both arms are under 50.

**The channel line**, the hardest case ([distribution-creative.md](./distribution-creative.md) §11). Today a
channel is a TypeScript entry. It splits by what happens when it's wrong:

| Layer | Form | Who changes it |
|---|---|---|
| Invariants (approval, facts, consent, suppression, legal fields, disclosure, no spend, no send) | Code | Engineers, never discovered |
| Delivery paths: repo merge, compose link, draft in account, form packet, log | Code, one adapter each | Engineers, never discovered |
| Venue profiles: limits with counting method, field schema, compose template, cadence, conduct | Policy data, each rule a claim with a url proof that goes stale | Agents propose; tightening applies at once, loosening waits for a person; templates may only point at the venue's confirmed host; unknown venues get the strictest defaults |

`Check.hard` becomes a tier: law, invariant, venue (never overridden), rule (overridable with a reason), craft
(advice). This changes AGENTS.md's "new channels go in `channels.ts`", so it's listed as a decision.

## 6. Horizontal capabilities, rebuilt on the kernel

Round one listed fifteen horizontals. On the fourteen objects, they reduce to eight engines. Each is either a
behavior of the kernel or a thin adapter over something external.

| Engine | Kernel object | What Tract owns | What it leans on |
|---|---|---|---|
| Saying yes | Change | Verdict, snapshot, policy per kind | MCP URL-mode elicitation into Tract's app; ProseMirror suggest-changes for sentences |
| Verification | Claim, observation | Status, strength, expiry, fingerprints | Region hash on existing fetch; Firecrawl JSON change tracking for hard cases; Sigstore attestations for public facts |
| Outcomes | Observation, metric | Ref table, provenance, attribution models | Stripe, Polar, Lemon Squeezy, Paddle, Tally, Cal.com ref fields; HogQL in the person's PostHog |
| Judging | Bet, metric | Registration, honesty thresholds, the founder's prior | GrowthBook `gbstats` formulas, ported with golden tests |
| History | Change, run | Selective undo of one run (domain code) | Loro journal in the server, never committed; the `.tract` file stays truth |
| Context | All refs | What matters for a file, card or task | MCP resource templates, `resource_link`, subscriptions, `outputSchema`; FTS5 in `node:sqlite` |
| Time | Policy, claim, bet | Which re-checks a decision depends on | croner plus a schedules table with catch-up; GitHub Actions cron for repo-only checks |
| Cost and attention | Run | Minutes per outcome | `total_cost_usd`, `num_turns`, `permission_denials`, `maxBudgetUsd` from the CLI; OTel GenAI names |

Governance and connectivity become one table: a per-server trust level (off, read, draft, never) built from the
person's grant, the vendor's own read-only mode (PostHog `?readonly=true`, Stripe agent keys), MCP tool
annotations, and the name filter as a floor. Representation is section 9.

## 7. External infrastructure, ranked by reach

Everything below is cited in the external files. "Form" is dependency, adapter, discovered tool or external service.

| # | Capability | Domains it moves | Tract stops building | Form | Constraint |
|---|---|---|---|---|---|
| 1 | MCP URL-mode elicitation (spec 2026-07-28) | All: it is the yes | Polling `get_activity` for the person's answer; "give the person the link" | Protocol feature of the SDK in use | Client support unverified per harness; form-mode can never count as a yes |
| 2 | Trusted read-only connections | Revenue, experiments, distribution, research, portfolio | Stripe and PostHog adapters | Change to the connector grant | Stripe MCP rejects full secret and ordinary restricted keys from 11 January 2027; OAuth sessions last 14 days |
| 3 | Ref passthrough table | Revenue, experiments, creative, distribution | Attribution plumbing and per-vendor ingest | Pure function in `src/core/ref.ts` | Ref charset; `utm_content` may clash with founders' own UTMs |
| 4 | Run cost and budget from the CLI result event | Portfolio, observability, every agent run | A cost tracker | Already-present dependency | Exact flags for budget cap unverified |
| 5 | Loro journal, server side | Every object's history, replay, compare, undo | Most of `activity.ts`, history in `architecture.ts`, `rebase`, client undo stacks, checkpoint boards, replay snapshots | Adapter, one import site | Selective run undo is still Tract code and unproven; 1.5 MB wasm in Node only |
| 6 | MCP resources, templates, subscriptions, structured output, annotations | Context everywhere | 29 stringified tool results | Protocol features | Subscription support per client unverified |
| 7 | GrowthBook `gbstats` formulas | Experiments, portfolio | A statistics library | Port with golden tests | PostHog's Bayesian uses a normal approximation, poor at small n; show both, labeled |
| 8 | Url claims that go stale | Research, strategy, creative | A crawler and diff engine | Existing fetch; Firecrawl optional | Firecrawl cost per check |
| 9 | Drafts in the person's tools (Gmail threads, Resend broadcasts, Typefully, Buffer) | Distribution, revenue, customers | Sending, scheduling, queues | Discovered MCP or a one-line adapter | Resend and Typefully send with one flag a name filter can't see; adapter must never set it |
| 10 | MCP Apps | Decide where agents work; distribution through hosts | Some app round trips | Extension of the same SDK | Whether an app click can be person-only is unverified |
| 11 | FTS5 now, sqlite-vec later | Context, evidence search, nearest sibling | Embeddings pipeline | Built in | sqlite-vec waits for 10+ products |
| 12 | croner and GitHub Actions cron | Verification, observation | A scheduler or workflow engine | Dependency and external | Laptop asleep; Actions only for repo-only checks |
| 13 | DataForSEO LLM responses, Search Console MCP | Distribution, research | A rank tracker | Discovered service | About $0.03 per answer; stable sample size unknown |
| 14 | Exa Monitors, HN Algolia, GitHub search | Research | Scheduled scraping | Discovered | $2 per 1,000 requests |
| 15 | Satori, Remotion, Canva or Figma via MCP | Creative | A template editor | Discovered in the founder's repo | Remotion free up to three people; bundling it would pass license duty to Tract's customers |
| 16 | Observable Plot, ProseMirror suggest-changes, cmdk | Experience | Sparkline, per-kind accept UIs, palette code | Dependencies | Bundle cost unmeasured; suggest-changes is pre-1.0 |
| 17 | promptfoo `llm-rubric` against decision labels | Quality of agent output | An eval harness | Dev dependency | Labels need volume |
| 18 | Sigstore attestations on a generated facts file | Public proof | A proof server | GitHub Actions | Only useful once a public facts file exists |

**Rejected**, with reasons in the files: A2A (no peers), agents adding MCP servers to themselves, sampling as model
access, form-mode elicitation as approval, Langfuse and Braintrust, Inngest, Trigger.dev and Temporal, a graph
database, embeddings now, the memory tool, Managed Agents for now, Zero, Electric and PowerSync (need Postgres),
tldraw (license and its own store), Vega-Lite as agent output, Tiptap tracked changes (paid), BlockNote AI
(copyleft), posting through the X or LinkedIn APIs, Reddit and Product Hunt APIs for commercial use, running
`gbstats` in Python.

## 8. Multiplicative capability

The combinations below use only the kernel and the engines above. None adds a destination.

| Combination | First order | Second order | Third order |
|---|---|---|---|
| Placement + ref table + trusted PostHog read + gbstats | Revenue and retention per placement, not per copy | Every bet arm judged on money with honest intervals | Priors per audience and venue that make product 101's first bet cheaper |
| URL elicitation + change + run cost | Every agent run ends with the person's verdict, dollars and seconds attached | Keep rate and cost per kept change, by kind of work and agent | The queue ranks by value per founder-minute with real numbers; template approval can cite a measured keep rate |
| Claim with typed proof + observation + schedules | Any proof (code, Stripe price, rival page, venue rule) goes stale on time | A price commit or a rival's price change lists every sentence and placement it made false | Strategy reopens on evidence, not the calendar |
| Venue profiles as claims + policy tiers | Adding a venue is data, not code | Agents keep rules fresh; safety only tightens without a person | Distribution reach grows with no engineering |
| Rendition inherits approval + Satori/Remotion + C2PA | One yes covers post, card, caption, listing, video | Proof reaches images and video | New formats cost zero approvals |
| Loro journal + representation catalog + MCP Apps | Any object's history, compare and go-back in one component set | The same views render in the app, inside Claude and on share pages | A public, read-only bet or proof page is a view, not a feature |
| Decision labels + promptfoo | Tract's own prompts tested against what the person kept | Quality gets a number beside truth | The yes can scale from per item to per template with evidence |
| Product `idea` state + observation + nearest sibling (FTS5) | Bets on products that have no code | Kill before building | Product 101 starts from the closest failure and success |
| Signed facts file + MCP resources | Buyers' agents and AI answers can read verified facts | "Verified" is checkable by strangers | The verified-claims layer from business.md, without Tract hosting |

**The capability we didn't ask for.** The change record plus the observation record is a complete, honest history of
how a business was grown: every proposal, every yes and no with what was known at the time, every result with its
source. That is the dataset learning needs. Exported people-free, it's also the most credible thing a portfolio
operator could show a buyer when selling a product.

**Distribution surfaces this creates.** A signed public facts file per product. A read-only bet or proof page as a
view. MCP Apps that render Tract inside other agents' hosts. A venue profile library agents keep fresh.

## 9. Product experience

The pen.dev philosophy holds with one adjustment ([external-persistence-and-interaction.md](./external-persistence-and-interaction.md) §9):
everything is an object, but not everything belongs on a canvas. Objects exist once; the canvas is one
representation among several.

- **One address.** Everything is `kind:id`. The person never sees it.
- **Many representations, a fixed catalog.** Each kind declares its views (card, row, sentence, pace, timeline,
  compare, page). Context picks the default. Agents may call `show(ref, as)` from the catalog and never send
  markup. One catalog renders in the app, in MCP Apps and on share pages.
- **Five verbs.** Select, ask, decide, history, compare. Open, edit, connect, make, check, watch, fork and publish
  fold into these.
- **One editable surface per deep object.** You retype the bet sentence or drag its target; everything else is
  derived. You can't drag a conversion rate.
- **Depth is a why-chain, not a tree.** Under any sentence: the claim, its proof, the observation, its source.
- **Properties show only what differs from the default and what waits on you.**
- **Honesty is visible.** Pace drawn with a noise band; "can't tell yet" before enough data; no agent named as the
  cause of a drop within noise.

**Architecture implications.** Invariants move into the kernel so every door (MCP, HTTP, CLI, file edit) passes the
same checks. History leaves the `.tract` file for a local journal (a decision). Five finding shapes become one.
Four run records become one. Two event logs become one.

**Business implications.** The moat is the kernel's invariants plus the records it accumulates, not features. The
cost to serve stays near zero because external capabilities run in the person's own accounts. Per-product pricing
from business.md is unchanged. The verified-claims layer gets a cheap first form (a signed facts file) that needs
no hosting.

## 10. What Tract stops building

| Today, or planned | Replaced by |
|---|---|
| Four "waiting for a yes" shapes and their accept paths | One change with a verdict; URL elicitation as the yes channel |
| Six history and undo paths, checkpoint boards, replay snapshots | Loro journal, server side |
| Five finding shapes and `GateItem` projections | One finding on a ref with a tier |
| Four run records; a cost tracker | One run record filled from the CLI result event |
| Stripe and PostHog adapters | Trusted read-only grants on vendor MCPs |
| Per-vendor result ingest | A ref passthrough table |
| A statistics library | Ported GrowthBook formulas plus Tract's prior |
| A crawler and diff engine | Region hash on existing fetch; Firecrawl for structured fields |
| A scheduler or workflow builder | croner and Actions cron; triggers as policy on objects |
| An eval harness | promptfoo against decision labels |
| Per-surface rendering forks | A representation catalog |
| Custom tracked-change UIs per object kind | ProseMirror suggest-changes |
| New TypeScript per channel | Venue profiles as data |
| Embeddings and a vector store | FTS5 |

## 11. Missing capabilities, contradictions and blind spots

**Contradictions between investigators, resolved here:**
- Research merges decision into change; revenue keeps decision with a snapshot. Resolved: a person's verdict on a
  change *is* the decision, and the verdict carries the snapshot.
- Distribution says outcomes land on placement; revenue says outcome is observation plus attribution. Compatible:
  attribution joins observations to placement refs.
- Distribution adds placement and rendition; research found one new primitive. Resolved: placement is an object,
  rendition is a value object on it.

**Contradictions with existing decisions:**
- AGENTS.md says new channels go in `channels.ts`. The venue layer moves most of that to data.
- ADR 0008's history lives in the file; the journal moves it out.
- ADR 0006 describes events as transactional and four contexts; the code has neither.
- MCP Apps put a Keep button inside another vendor's iframe; ADR 0001 needs a person-only path.
- `start_product` says agent-drafted facts wait for a person; the code verifies them.

**Unverified and load-bearing:**
- Which harnesses support URL elicitation, resource subscriptions, tasks and MCP Apps. Findings 1, 6 and 10 in
  section 7 depend on it.
- Selective undo of one agent's run in Loro while keeping later human edits. Spike first.
- Whether the installed `@modelcontextprotocol/server` 2.4.0 implements the 2026-07-28 protocol.
- The probable live-feed bug: `live.ts` sends `activity` events the web schema rejects
  (`web/src/hooks/useLiveEvents.ts`). Found by reading, not run.

**Blind spots this round didn't close:**
- Security beyond the HTTP gate: agents with write access to Stripe, GitHub and the site.
- Commitments to people (refunds promised, annual plans that outlive a kill) need Stripe to be readable.
- Causality. Attribution by ref gives correlation; "within noise" must be a first-class result.
- Quality of words, beyond truth. promptfoo helps only once labels accumulate.
- Non-English markets, app stores as a primary channel, paid acquisition beyond drafts.
- The real portfolio is still empty. Three products, no bets. Every learning idea here waits on that.

## 12. Decisions only Jacob can make

Deduplicated across the seven files, most consequential first.

1. **Move the gate into the kernel before widening agents.** A per-launch token and origin check on the HTTP API;
   agent-drafted facts wait like doc facts; provenance required before a number or quote can back copy or count a
   bet; a base board on `propose_architecture`. This tightens security rules people depend on, so it's yours.
2. **Is a URL-mode elicitation into Tract's app the canonical yes?** And may an MCP App button ever count, for
   which kinds?
3. **The kernel:** observation absorbs evidence, outcome, reading and signal; change absorbs decision and the four
   proposal shapes; placement and metric are new. Fourteen objects, or fifteen with evidence kept apart.
4. **Do people records and outcomes come back into SQLite,** partly reversing v3?
5. **Running tests freeze.** Changing target, date or metric starts a new version.
6. **Venue rules become data,** changing AGENTS.md's channel rule; `Check.hard` becomes tiers.
7. **Does a deterministic rendition inherit approval?**
8. **May history leave the `.tract` file** for a local journal?
9. **Trust a vendor's read-only mode over the name filter,** and what to tell founders about Stripe keys before
   11 January 2027.
10. **Do agents choose representations** from a fixed catalog?
11. **Products before code, and `ended` requiring a finished wind-down.**
12. **Does any agent telemetry leave the machine,** even to the person's own PostHog?

## 13. If this were sequenced

Not a roadmap, only the order the dependencies impose.

1. Close the leaks (decision 1). Every later step widens what agents can do.
2. Fill the portfolio: an agent drafts a bet for each of the three products, the person accepts.
3. Change and observation as the two records, with run cost captured. Removes the most duplication.
4. Ref table, trusted reads, ported statistics. Outcomes start landing and get judged honestly.
5. Placement, venue profiles, schedules. Distribution and verification widen without code per venue.
6. Journal, representation catalog, MCP Apps. The experience consolidates.
