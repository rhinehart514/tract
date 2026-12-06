# Exploration: primitives, horizontal capabilities and the capability matrix

One of nine parallel explorations. It asks which commercial objects Tract should understand, which
capabilities should work the same way across every section, and where sections combine into something
worth more than either alone. It builds on [research.md](./research.md) and
[research-opportunity.md](./research-opportunity.md), which already named six build-once engines
(verification, outcome record, context delivery, observability, connector trust policy, events) and eight
combinations. This document extends those; it doesn't repeat them. Nothing here is a roadmap.

Claims are marked **verified** (with a file), **assumption** or **speculation**.

## Present primitives

What the code already models, read from `src/core/types.ts`, `src/truth/files.ts`, `src/shared/db.ts` and
the contexts.

| Primitive | Where it lives | Shape and lifecycle | Notes |
|---|---|---|---|
| Product | `products` table, `.tract` `product`/`name` | Registered folder with code (`checkStartable` in `src/truth/start.ts`) | Can't exist without a repo (verified) |
| Offer | `Offer` in `types.ts`; `promise`, `buyer`, `offer`, `pillars`, `disqualifiers` in the file | One per file, one promise (invariant) | Not per GTM page (verified: `pages` schema holds only `board`, `history`, `bet`) |
| Audience | `Offer.audiences` `{id, who}`; `RuleScope` `audience:<id>` | Free text with a slug | See duplications |
| Claim (fact) | `Claim`, `facts` in file, `truth_claims_seen` | unverified, verified, stale, removed; lock by fingerprint | Price is a claim by id prefix `price.` (verified, `src/truth/index.ts:155`) |
| Anchor (proof) | `Anchor` union, `src/truth/anchors.ts` | file, lines, phrase, url | url fingerprints the address, not the page (verified) |
| Rule | `StrategyRule` | Versioned, scoped (global, audience, channel); human or signal source | Only governs copy (verified, `src/core/rulecheck.ts`) |
| Bet | `Bet` | testing, holding, scaling, killed; `tally`, `log` of calls with reasons | Per GTM page. Holds hypothesis, test, metric and decision log in one object |
| Copy (asset) | `Asset`, `assets` in file | empty, suggested, approved (by hash), published or delivered; any edit revokes | Carries `card`, `replies`, `to`; no record of what it produced |
| Channel | `src/core/channels.ts` | Static definitions with hard limits and delivery links | Not data; code |
| Board card | `ArchNode` | kind, status (idea, building, live), `by`, shape, area, position | Mixes domain and visual fields |
| Edge | `ArchEdge` | from, to, label (finds, tries, pays) | |
| Frame | `BoardFrame` | Named region; membership by corner position | Purely visual grouping, with an optional area |
| GTM page | `pages` in file (ADR 0008) | One open, others stored | Works as an experiment arm |
| Signal (find) | `signals` table | open, answered, dismissed; strength; themes | Unique per product plus link |
| Entity | `entities` table | person, company, surface, query; shared by every product | No history or relationship state |
| Evidence link | `arch_evidence` | signal id pinned to a card | Quotes are derived from this (`saidOf` in `src/app.ts`) |
| Reading | `signal_readings` | Number per card, label and period | No record of what produced it |
| Proposal | `truth_proposals` | open, accepted, rejected; kinds rule, offer, fact | |
| Suggestion | `Asset.suggested` | Stale when the copy changed | A proposal under another name |
| Brief and advice | `briefs` in file | `next` waits until `adopted` | A proposal under a third name |
| Board change | `BoardChange`, `history` | Unsettled until kept | A proposal under a fourth name |
| Request | `agent_requests` | open, running, done, failed | A person's ask to an agent |
| Run | `agent_runs` + `activity` (`src/canvas/activity.ts`), and separately `runs` (`logRun`) | Kept or undone as one | Two run tables (verified) |
| Checkpoint | `checkpoints` | Named board copy | Board only, not copy or facts |
| Check | `Check` (copy), `GtmCheck` (whole GTM) | pass, warn, fail | Two shapes |
| Alert | `canvas_alerts`, `CoherenceAlert` | Stored from events, or derived on read | |
| Gate item | `GateItem` | Computed in `waiting()` in `src/app.ts` | The one place that asks for a click |
| Domain event | `DomainEvent`, `domain_events` | Four types | |
| Click | `clicks` table | Only dismissals written (verified, `src/signal/index.ts:83`) | Meant as "the labels agents learn from" |
| You | `~/.tract/you.tract` | buyer, channels, communities, voice | Portfolio-level |
| Ref | `src/core/ref.ts` | `?ref=` on links | Nothing reads it back (`results` dropped in v3) |

## Missing and duplicated primitives

### Duplicated

- **Audience has five representations.** `Offer.audiences` (`{id, who}`), the file's `buyer` line,
  `You.buyer`, the board's `audience` card kind, and the free-text `ArchNode.audience` field. None
  references another (verified, `types.ts`). Rules can scope to `audience:<id>`, but the board's
  audience cards can't receive those rules, and `assets.verdict` always passes `audience: "default"`
  (verified, `src/app.ts`), so audience-scoped rules never fire on copy today.
- **Competitor is in three places.** A `competitor` card, a `company` entity and a `market` signal. They
  don't know about each other.
- **Surface is in four places.** The `surface` card with eight `SurfaceType`s, the `surface` entity kind,
  the `surface` signal kind, and the `page`/`hero`/`pricing` asset kinds. A landing page is a card, its
  copy is an asset, and its preview is a `surface_previews` row keyed by URL.
- **"Waiting for a yes" has four shapes:** `Proposal`, `Asset.suggested`, `Brief.next` with `adopted`, and
  an unsettled `BoardChange`. The gate flattens them by hand in `waiting()`. Each one has its own accept
  path, staleness rule and storage location.
- **Run has two tables.** `runs` (inputs, outputs, truth version, from `logRun`) and `agent_runs` plus
  `activity`. `AgentRequest` is a third thing that starts runs.
- **Findings have three shapes.** `Check`, `GtmCheck`, `CoherenceAlert`, plus `GateItem` as the
  presentation of all of them.
- **Decision records are scattered.** `Bet.log` (with reasons), proposal status, `Asset.approved` (with
  override reason), `clicks` (dismissals with reasons), run kept or undone. There's no single place to
  ask "what did the person decide this month, and why".

### Missing

| Missing primitive | Why it matters | Closest existing piece |
|---|---|---|
| **Outcome** (a result tied to a ref) | Without it nothing learns; already named in research-opportunity | `Ref`, `Reading`, dropped `results` |
| **Offer per GTM** | GTM pages are meant to be "Landlords at $295" vs "Pest pros in packs of 40", but price, audience and promise are file-level | `pages[].bet` |
| **Evidence item that isn't a signal** | A page snapshot, a reading past a threshold or a commit as proof; signals are "something someone said or did" | `Anchor`, `Signal` |
| **Relationship** (an entity's state with a product over time) | Revenue and Customers have nothing to hang on: asked, replied, trialed, paid, churned | `Entity`, `Signal.status`, `Asset.replies` |
| **Schedule or trigger** | Every automation idea needs "when X, do Y"; nothing runs on a timer (verified in research.md) | `DomainEvent` handlers |
| **Cost** | Human minutes and agent dollars per outcome is the stated measure; neither is recorded | `agent_runs`, `clicks` |
| **Decision** as one shape | See above | `Bet.log` |

Assumption: a **Customer** object isn't needed. A customer is an entity whose relationship reached "paid".
Adding a separate customer record duplicates the entity, the same way a market model duplicated the board
in the research round.

### A proposed core set

Thirteen, most of which exist: product, offer (per GTM), audience, entity, claim with typed proof,
evidence item, copy with its delivery, surface, bet with its arms (pages), decision, outcome, run, rule.
Channel stays code. Signal becomes one kind of evidence item. Proposal, suggestion, advice and unkept board
change become one "proposed change" behavior on any object, not four objects. Speculation that this is
the right count; the test is whether every section exploration can describe its work with only these.

## Domain objects vs visual objects

`ArchNode` holds both what a thing is (`kind`, `status`, `url`, `audience`, `agentReadable`) and how it
looks (`at`, `shape`, `area`, `image`). `shape` and `area` default from `kind` (verified,
`src/core/shapes.ts`), so the two are already partly separated in behavior but not in storage.

The consequence: a card is the domain object. An audience card on the board and an audience in
`Offer.audiences` are two different things with the same name. A competitor card can't share a page
snapshot with the competitor entity. If the same rival appears on two GTM pages, it's two cards with no
link between them.

Three patterns already in the code point the other way:

- `Asset.card` makes copy belong to a card without being the card (verified).
- `arch_evidence` pins signals to cards by id (verified).
- Refs as `kind:id` strings appear in alert refs (`claim:x`, `asset:y`), request selections
  (`asset:${id}`) and `GateItem.ref` (verified, `src/app.ts`, `src/core/types.ts`).

**The option:** a card may carry a `ref` to a domain object (`audience:landlords`, `claim:price.pro`,
`entity:42`, `asset:hero`, `page:pest-pros`). A card with a ref shows that object's live state: its
status, proof, readings, gate items. A card with no ref stays a note or idea, as now. Frames stay purely
visual. Area stays a label, not a type.

This lets one object take part in many contexts without copies: the same audience on two GTM pages, in a
rule's scope, in a portfolio match, and on a card. The `.tract` file stays readable because objects stay
in their own top-level lists (facts, audiences, assets) and cards point at them.

MCP already has a matching mechanism. Resource templates register a URI pattern such as
`tract://{product}/claim/{id}`, tools can return `resource_link` blocks that name an object without its
bytes, and clients can subscribe to `resources/updated` on a URI (verified, Context7,
`/modelcontextprotocol/typescript-sdk`, docs/servers/resources.md and tools.md). That would give agents
one way to address and watch any object instead of 29 tool-specific shapes. Assumption: harnesses act on
resource subscriptions; this wasn't checked per client.

**Risk:** a card that is only a pointer loses the "edit where it sits" feel. Double-click on an audience
card should edit the audience, not a copy. This is a UI cost to design for, not a reason to skip.

## Horizontal capabilities

| Capability | Kind | What exists | What's missing |
|---|---|---|---|
| Intelligence | Reusable | Briefs, Check it with Claude, requests | A ranked context read (research-opportunity) |
| Execution | Object behavior | Requests on a selection; publish into repo; Gmail draft | Execution on any ref, not only cards and copy |
| Automation | Object behavior | Event handlers (4 events); trust switch for board changes | Triggers and schedules attached to the object they concern |
| Experimentation | Object behavior on bet and page | Bet with test and stop rule; pages; Compare | Arms that differ in offer; outcome per arm |
| Verification | Reusable | Claim lock, copy checks, GTM checks, link checks | Typed proof beyond code (research-opportunity) |
| Monitoring | Object behavior | Readings strip; drop of a fifth names the agent change | Thresholds on any number; evidence expiry |
| Observability | Dedicated experience (already: Activity tab, `tract watch`) | Activity feed, runs, replay, heat | Cost, reads, failed runs (research-opportunity) |
| Simulation | Reusable, narrow | Pace projection (`src/core/bet.ts`) | Projection on any number with a target; reject synthetic buyers (below) |
| Composition | Reusable | Edges between cards; copy to card; evidence to card | Refs from cards to objects; one proposed-change shape |
| Collaboration | Reusable | Person and many agents on one board; `by` ownership; requests | Handoffs between agents (one agent's output as another's ask) |
| Versioning | Reusable | git for the file; board history; checkpoints; pages; approval by hash | Checkpoints that cover copy and facts, not only the board |
| Governance | Reusable | ADR 0001 names test; hard vs soft checks; overrides with reason; trust switch | One policy table: which object kinds an agent may change directly vs propose |
| Connectivity | Reusable | Connector grants; name-based read filter | Per-server policy (research-opportunity) |
| Portability | Reusable | One YAML file; `tract migrate`; any MCP client | Export of outcome rows without people; product-to-product fork |
| Learning | Reusable | Edits into rules (`src/core/edits.ts`); dismissals into rule proposals | Learning from approvals, undos, kept runs and outcomes |

Only observability has earned a dedicated experience so far, and it already has one. Everything else
should be a behavior on whatever object it concerns.

## Generalizations worth making

1. **One "proposed change" behavior on any object.** Today four shapes. One shape: target ref, before,
   after, why, by, run, stale-when-base-changed. Accepting is a person's click; a run groups them; the
   gate lists them. Removes three ad hoc accept paths and makes "agent proposes X" free for every new
   object kind (offer per GTM, audience, schedule). Near-term: `Proposal`, `Asset.suggested`,
   `Brief.next`, `BoardChange` all exist. This is also where the governance table lives: per object kind,
   "agent edits directly, undoable" (board cards today) or "agent proposes, person accepts" (copy, facts,
   rules, offer).
2. **One finding shape with severity and a ref.** `Check`, `GtmCheck`, `CoherenceAlert` and stale
   statuses become findings on a ref. The gate, the checks pill, `tract ci` and the card's pin all read
   the same list. Removes two types. The verification engine from research-opportunity produces these.
3. **One decision record.** Every person's call (bet call, approval, override, accept, reject, dismiss,
   keep run, undo run) appends `{ref, choice, why, at, count-at-the-time}`. Most of these already store a
   reason somewhere. Together they're the labels that `clicks` was meant to be, the basis for learning
   rules from every "no", and the human-minutes side of the outcome record.
4. **Typed refs everywhere, exposed as MCP resources.** Covered above.
5. **Run as the unit of cost and outcome.** Merge `runs` into `agent_runs`; attach cost and the
   person's review time. A run then has inputs (refs read), outputs (proposed changes), cost and,
   later, outcomes by ref.

## Generalizations to avoid

- **A generic "object" or "node" table** with typed JSON payloads. It reads as flexibility but loses the
  file's readability and every invariant that lives in a specific type (one promise; facts never
  overridden).
- **A workflow builder** for automation. Triggers belong on the object ("re-check this page weekly while
  a decision depends on it"), set by agents and accepted as proposed changes, not drawn as flows.
- **A simulation engine with synthetic buyers.** Its output can't be verified and it would be the first
  thing in Tract with no proof behind it (the same reason the market model lost in research.md).
- **Making channels data.** Hard limits in code are what make them trustworthy; a new channel is a code
  change on purpose (AGENTS.md).
- **Area as a type system.** Area is a color label. Using it to drive behavior would bring the section
  boundaries back as data.

## Capability interaction matrix

The strongest interaction for each pair, named by the object that carries it. Upper triangle only.
Po Portfolio, Ov Overview, Re Research, St Strategy, Di Distribution, Cr Creative, Rv Revenue,
Cu Customers, Ex Experiments, Pe Performance.

| | Ov | Re | St | Di | Cr | Rv | Cu | Ex | Pe |
|---|---|---|---|---|---|---|---|---|---|
| **Po** | keep/kill/scale ranking (bet pace) | one evidence item, many products | nearest-product fork by buyer | channel outcomes shared by buyer | voice and rules learned once | price points across products | one entity, several products, with consent | proven test moved to a sibling | minutes and cost per outcome per product |
| **Ov** | | stale evidence as gate item | bet call due | broken link, live card with no number | copy waiting for a yes | someone asked, reply drafted | churn or silence as gate item (missing) | test ended | number dropped after agent change (exists) |
| **Re** | | | belief as claim with outside proof | where the buyer talks, as surfaces with evidence | buyer's words required in copy (exists) | intent signal becomes a relationship | asks themed and tied to commits | themed asks as hypotheses | readings as evidence that ages |
| **St** | | | | audience reaches a surface (`audiencesReached`) | promise and rules check copy (exists) | price as a claim proven by code (exists) | disqualifiers decide who to serve | bet is the experiment | bet's primary number |
| **Di** | | | | | channel limits on copy (exists) | ref on links from surface to sale | referral loop card | channel tested per GTM page | readings per surface card |
| **Cr** | | | | | | email to a person citing facts | changelog to the people who asked | copy variants as pages | claims used, joined to results by ref |
| **Rv** | | | | | | | one entity across stages | price test as two pages | Stripe readings joined by ref |
| **Cu** | | | | | | | | onboarding change as a test | retention by what was promised at sale |
| **Ex** | | | | | | | | | test verdict from readings (pace) |

Two patterns stand out. First, almost every strong cell is carried by an object that already exists
(claim, ref, entity, bet, page, copy). The missing pieces are outcome, relationship and offer per GTM,
which together appear in about a third of the cells. Second, Revenue and Customers have the most cells
marked missing; they need the relationship primitive more than any new screen.

## Validated combinations

Each is checked against a concrete scenario. Labels follow the method's exists, near-term, longer-term.

### 1. A run is an experiment, and its checkpoint is the control

**Domains:** Performance, Experiments, Overview, Creative.
**Scenario:** Codex rewrites the hero and three pricing lines in one run on Tuesday. The person keeps the
run. Over the next week signups fall 30%. Today the numbers strip names "down since Codex's change"
(verified, `NumbersStrip` in COMPONENTS.md). The combination: the kept run has a checkpoint before it
and the reading history after it, so Tract can offer "go back to Monday's board and copy" as one proposed
change, and record a decision with the outcome.
**First order:** a bad agent change gets reversed in one click with a reason. **Second:** every kept run
becomes a before-and-after row in the outcome record with no extra work, so experiments happen without
anyone designing them. **Third:** across products, "agent rewrites of a hero" acquire a track record that
sets how much trust the switch should give agents on copy.
**Undesigned use:** an agent could run two runs on two pages on purpose to compare them. Plausible.
**Capability vs complexity:** no new object if checkpoints cover copy (they cover only the board now).
**Limits:** confounding and small samples (domain). A week's drop may be noise; the decision record must
say "reverted on a hunch" honestly. Near-term.

### 2. Pricing as code-proven claims, joined with a rival's page and every comparison sentence

**Domains:** Strategy, Revenue, Research, Creative.
**Scenario:** A founder changes `PRO_PRICE` in `pricing.ts` from 29 to 39. The `price.pro` claim goes
stale on commit (exists: price is a claim, verified `src/truth/index.ts:155`). The hero, the pricing
page and an approved launch email that cite it can't go out (exists). New: the "cheaper than X" sentence
also cites the rival's page proof, whose snapshot says X is at 35. At 39 the comparison is now false,
independent of whether the rival changed.
**First order:** a false public claim caught before it ships. **Second:** a price change shows every
sentence, page and offer it touches across all GTM pages. **Third:** across the portfolio, price changes
and their outcomes form the basis for pricing advice for the next product.
**Undesigned use:** a coding agent editing `pricing.ts` sees the comparison break in its context hook.
**Capability vs complexity:** needs typed page proof (already proposed) and nothing else.
Extends research-opportunity combination 1 to the founder's own price, not only the rival's. Near-term.

### 3. GTM pages as experiment arms, once each page can carry its own offer

**Domains:** Strategy, Experiments, Revenue, Portfolio.
**Scenario:** "Landlords at $295" and "Pest pros in packs of 40" are pages in one file (ADR 0008), each
with a bet. Today both share one promise, one audience list and one price, so the arms differ only in
board and bet (verified, `pages` schema). With an offer per page, the bet, the copy checks (audience
rules), the price claim and the readings all scope to the arm. Compare (exists) becomes a real
comparison.
**First order:** two offers tested side by side with honest copy for each. **Second:** the losing arm's
page is kept as a record with its decision and reason, not deleted. **Third:** a new product forks the
winning arm of the nearest product, not the whole file.
**Capability vs complexity:** removes the mismatch between what pages are said to be and what they hold.
Conflicts with the "exactly one promise" invariant unless it becomes "one promise per GTM". That's the
founder call below. Near-term.

### 4. The changelog answers the people who asked, and their relationship moves

**Domains:** Creative, Customers, Research, Revenue.
**Scenario:** Fourteen finds asked for offline mode. The commit ships. Today a changelog entry exists
and `Asset.replies` marks finds answered when a reply is delivered (verified, `src/app.ts`). Add the
relationship primitive: each of the fourteen entities moves from "asked" to "told it shipped", and
later to "trialed" or "paid" when a ref comes back.
**First order:** fourteen drafted replies, one approval each or one batch. **Second:** Revenue gets a
pipeline with no CRM: the entities that asked and then heard back are the warm list. **Third:** "asked,
shipped, paid" becomes a measured loop per product, and the strongest argument that research decides
what gets built.
**Undesigned use:** an agent filtering relationships by "asked, not told" finds every stale promise to a
buyer. Plausible and useful.
**Limits:** replying to a months-old thread reads as spam (domain); needs the recency cut from
research.md. Partially overlaps research-opportunity's "14 asked" moment; the new part is the
relationship state. Near-term.

### 5. Edits become rules once, for every product

**Domains:** Creative, Portfolio, Strategy.
**Scenario:** The person swaps "leverage" for "use" in product A. A `replace` rule is offered (exists,
`src/core/edits.ts`). Today it's scoped to product A. With the decision record, a swap made in two
products is proposed for `you.tract`, so every product's drafts and checks follow it.
**First order:** fewer edits. **Second:** voice in `you.tract` (exists, free text today) becomes enforced
checks. **Third:** human minutes per approved piece falls with each product, which is the 101st-product
test applied to writing.
**Capability vs complexity:** no new object; one scope value (`portfolio`). Near-term.

### 6. A facts page for machines, written from verified claims and kept true by staleness

**Domains:** Distribution, Creative, Research.
**Scenario:** A surface card marked `agentReadable` (exists) points at a published page whose body is
generated from verified claims, prices and disqualifiers. When a claim goes stale, the page is flagged
like any copy that's out (exists, `promise_vs_product` alert). An agent asking an answer engine about the
product compares its answer with this page.
**First order:** AI answers draw from a page that is always true. **Second:** the same page is the public
proof page from research-opportunity, at no extra cost. **Third:** speculation, it becomes the format
answer engines prefer for small software.
**Overlap:** extends research-opportunity directions 1 and 5; the new part is that it's copy generated
from claims, not a new object. Near-term for the page; longer-term for answer checking (terms not
checked).

### Rejected

- **Per-visitor price A/B tests.** Needs Tract to serve pages, small samples can't decide, and it can
  break consumer-pricing rules. Theoretical at one founder's scale.
- **Cross-product outreach to shared entities.** Entities are shared (verified, `src/signal/entities.ts`),
  but emailing product A's contact about product B without consent spends the founder's reputation.
  Kept only as "this person also fits B", shown to the person.
- **Synthetic buyer panels** to test copy. Unverifiable.
- **Referral loops run by Tract.** Requires sending (ADR 0001).

## Contradictions and risks

- **Pages are experiments, but the offer can't vary.** The biggest contradiction found. ADR 0008 sells
  pages as different ways to sell (different buyer, different price), and the invariant says one promise
  per product. Either the invariant becomes per GTM, or pages are only board variants.
- **Audience-scoped rules don't fire.** `assets.verdict` passes `audience: "default"` (verified,
  `src/app.ts`). A rule scoped to an audience is accepted into the file and never checked. Small, real.
- **Horizontal capabilities already have destinations.** The product map says horizontals never get their
  own place, yet Activity, History, Checks and Settings are destinations. That's fine for observability;
  it's a warning sign if versioning and governance each grow one.
- **Generalizing verification can flood the gate.** Every typed proof with expiry makes more ambers. If
  findings aren't ranked by whether a decision depends on them, attention per decision rises, the
  opposite of the goal (assumption).
- **Refs from cards could make the file harder to read by hand.** The test is a person reading the
  `.tract` diff in seconds. Keep objects in named lists and refs short.
- **Merging four proposal shapes touches how agents work.** The MCP tool names (`suggest_asset`,
  `propose_rule`, `write_brief`, `propose_architecture`) are depended on; they should stay as entry points
  over one internal shape.
- **The decision record holds reasons that may name people.** It must follow ADR 0002: reasons in
  SQLite, people-free summaries in git.

## Questions

**For Jacob:**
1. Does "one promise" become one promise per GTM page, so pages can carry their own offer, audience and
   price? This changes the core invariant and the file shape.
2. Do board cards get a `ref` to domain objects, making audiences, competitors and surfaces single
   objects shown on many cards? Data shape change in every `.tract` file.
3. Is a relationship (entity state per product: asked, told, trialed, paid, churned) allowed in SQLite?
   It's people data, and it's the start of a pipeline Tract said it doesn't have.
4. Do checkpoints cover copy and facts, so undoing a run can take back published words? Publishing writes
   into the repo, so this touches files the person may have edited.
5. Should Tract expose objects as MCP resources with subscriptions, in addition to tools?

**For evidence:**
- Can every section exploration describe its work with the thirteen primitives above, or does one need a
  new object?
- Do kept runs, read as before-and-after, show anything above noise at one founder's volume?
- Do agents use resource links and subscriptions, or only tools?
- After merging proposal shapes, does the gate get shorter or just more uniform?
