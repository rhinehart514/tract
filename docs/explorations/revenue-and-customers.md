# Exploration: revenue and customers

Explored with [the method](../exploration.md). Sections 5 (Customers) and Revenue of
[the product map](../product-map.md), taken together on purpose. It builds on
[research.md](./research.md) and [research-opportunity.md](./research-opportunity.md), which found that
what compounds is the outcome record and evidence delivered into the work. This is exploration, not a
roadmap. Claims are marked **verified** (file or source), **assumption** or **speculation**.

## Present reality

Checked in the code this session.

- **No pipeline, no customer, no outcome.** The v3 migration dropped `touches`, `accounts`, `batches`,
  `batch_items`, `exclusions`, `buyer_signals` and `results` with the comment "Tract never sends"
  (`src/shared/db.ts`). ADR 0005 still describes results coming back by ref; nothing stores them.
  *Verified.*
- **Refs still go out.** `outgoing()` tags every link with `?ref=<copy id>` (`src/core/channels.ts`,
  `src/core/ref.ts`). The visit can be traced in the founder's analytics; Tract never learns the result.
  *Verified.*
- **Entities are already shared across products.** "Shared by every product so history follows the
  person, not the product" (`src/signal/entities.ts`). Same email or same profile URL is the same entity.
  An entity has no state: no stage, no Stripe id, no product it bought. *Verified.*
- **The only revenue number is a manual one.** The bet card has "+ 1 when a sale lands", and a bet's
  count can come from a reading whose label matches the pass line (`primaryOf` in `src/core/bet.ts`).
  Readings are numbers per board node with no ref and no customer (`src/signal/readings.ts`). *Verified.*
- **Prices are claims.** `Offer.pricingTiers` is a list of `Claim` (`src/core/types.ts`), so a price can
  be anchored to the line in the code that defines it. Nothing compares it with the price in Stripe.
  *Verified.*
- **Email is one-to-one and hand-sent.** An approved email goes to Gmail drafts through one constrained
  Claude run ("Create exactly ONE Gmail draft... Never send it", `src/app.ts`), and `deliverAsset` records
  that it went (`src/truth/assets.ts`). *Verified.*
- **An onboarding email can't live in the repo.** The glossary lists "an onboarding email" as copy, but
  `DELIVERED = {post, email}` and `publishAsset` refuses those kinds (`src/truth/assets.ts`). So the
  emails a product's own code sends (welcome, trial ending, receipt) have no place in Tract. *Verified.*
- **Stripe's read tool would pass the filter; PostHog's wouldn't.** `isReadOnly` needs a read verb and
  no unsafe word in the tool name (`src/signal/connectors.ts`). Stripe's official `stripe_api_read`
  passes; PostHog's single `exec` is blocked. *Verified for the filter logic; Stripe's tool name from
  [docs.stripe.com/mcp](https://docs.stripe.com/mcp).*
- **Card areas already name both.** `AREAS` includes `revenue` and `customer` (`src/core/types.ts`).
  They are board dots, not objects. *Verified.*

## The problem space

What a founder wants underneath both sections is one thing: **more people paying, for longer, for less
of my time.** Everything else is a means. Split by job:

| Job | What the founder does today (assumption) | What they actually want |
|---|---|---|
| Know who's close to buying | Scans inbox, Stripe, PostHog by memory | Told "these three are ready, here's what to say" |
| Convert | Writes the same reply to every "how much / does it do X" | Answers that are true, sent fast |
| Onboard | Writes a welcome email once, never revisits it | People reach the moment the product works |
| Keep | Notices churn in the Stripe dashboard after it happened | Hears before, with the reason |
| Expand | Rarely does it | Upgrades offered when the usage says so |
| Hear back | Reads support mail one by one | The asks grouped, tied to what shipped |
| Advocacy | Asks for reviews never, or all at once | Asks the right person at the right moment |
| Price | Picks a number once | Knows whether the price is wrong, and what changing it costs |

For a service or local business the jobs are the same with different tools: bookings (Cal.com, Square),
reviews (Google Business Profile), invoices, repeat visits, referrals. *Assumption.*

## What conventional software gets wrong

- **The CRM is a data-entry job.** Pipelines need someone to type stages and log calls. Vendor-cited
  figures say a large share of sales data is never entered and that fewer than half of companies use
  their CRM fully ([Nutshell](https://www.nutshell.com/blog/reasons-why-sales-reps-quit-their-crms),
  [G2](https://learn.g2.com/crm-adoption); secondhand, original studies not traced). Built for a world
  where a manager needed reps to report.
- **Revenue and customers are split by department.** Sales owns the deal until signature, CS owns the
  account after. One person running a product has no such boundary. The handoff is an inherited limit.
- **Stages are typed, not observed.** "Qualified", "Activated", "At risk" are labels someone sets. Every
  one of them can be read from what happened: they replied, they paid, they did the key action, they
  stopped.
- **Lifecycle tools don't know what's true.** Onboarding and win-back emails promise features and prices
  nobody re-checks when the code changes. Tract's whole core (facts that go stale on commit) is missing
  from every email tool. *Assumption, consistent with what Loops, Resend and PostHog Workflows document.*
- **Churn tools act after the fact.** Cancellation reasons sit in Stripe; support mail sits in another
  inbox; neither connects to what shipped.
- **Small businesses buy nothing.** HubSpot and Gainsight are priced and built for teams. A founder with
  40 customers keeps them in their head and their inbox. *Assumption.*

## Should these be one domain?

Yes, as one relationship lifecycle, and the product map's consolidated shape already hints at it
("revenue spans Customers and Performance"). Arguments:

- **The person is the same object throughout.** A signal becomes a reply becomes a trial becomes a paying
  customer becomes a reference. The shared entity in `src/signal/entities.ts` already follows the person
  across products. Splitting them doubles the concept count.
- **Stages are derived, so there's no pipeline to maintain.** A relationship's state is a query over its
  timeline: signals about them, copy that went to them, refs they arrived with, their Stripe customer and
  subscription, their PostHog person. Nothing to type. "Pipeline" becomes a sort order.
- **Pricing in practice belongs to Strategy, transactions belong to Stripe.** What's left for this
  domain is the relationship, and the words said to it.

**Evidence against merging.** For sales-led products with large deals (several people on the buyer's
side, months to close), explicit stages carry information that can't be observed: verbal commitments,
procurement steps. That is a real domain need, but it's rare in Tract's likely users (one founder, small
prices). Keep one optional typed note ("they said yes on the call") rather than a stage model.
*Assumption.*

## Ideas by horizon

### H1: evolution

**1. Close the money loop with the ref.** Stripe Payment Links accept `client_reference_id` as a URL
parameter, and it arrives on `checkout.session.completed`
([docs.stripe.com/payment-links/url-parameters](https://docs.stripe.com/payment-links/url-parameters),
via Context7). Tract already tags links with `?ref=`; for Stripe payment links it also sets
`client_reference_id=<ref>`. An agent with Stripe's read tool then counts revenue per piece of copy and
records it. *User sees:* "Launch post: 3 paid, $87 MRR." *Agent does:* reads Checkout sessions by
reference id, writes outcome rows. *Objects:* copy ref, reading, the dropped outcome store. *Value:*
human minutes per dollar becomes measurable, which research.md said is the asset that compounds.
*Near-term:* `tagLinks` in `src/core/ref.ts`, Stripe's `stripe_api_read`, a new outcome store
(see questions). *Afterwards:* the bet counts itself in dollars, not clicks.

**2. Prices checked against Stripe, not only code.** A price claim gets a second proof: the Stripe Price
object. If the pricing page says $29, `pricing.ts` says $29 and Stripe charges $39, the claim goes stale
and the pricing copy can't be approved. *Near-term:* `pricingTiers` are claims; needs a proof kind that
fingerprints an API read (the same generalization research-opportunity.md proposed for pages). *Value:*
removes the most embarrassing class of pricing error. Small but screenshot-worthy.

**3. Lifecycle copy becomes publishable.** Welcome, trial-ending, payment-failed and win-back emails are
template files in the product repo (or in Loops/Resend templates the code references). Let `email`
copy publish to a template file like a page does. Approval is per template, which the method already
allows ("per item, per batch, per template"). The product's code sends; Tract never does. Facts in those
templates go stale on commit like any other copy. *User sees:* "Your trial email still says 'unlimited
projects'. You capped it at 5 on Tuesday. Edit ready." *Near-term:* `publishAsset`, `DELIVERED` in
`src/truth/assets.ts`, claim checks. *Value:* the words customers read most are the ones nobody
re-checks today.

**4. Call briefs from the calendar.** A Cal.com booking (Cal.com's MCP has 34 tools and webhook-backed
events, [cal.com/docs/mcp-server](https://cal.com/docs/mcp-server)) or a Google Calendar event with a
known entity triggers a brief: who they are, what they said, which facts are true today, current price.
After the call, the person's note becomes quotes and signals. *Near-term:* `write_brief`, entities,
`note` channel. Read-only on the calendar.

### H2: transformation

**5. The relationship timeline replaces the CRM.** Each entity gets a derived timeline and a derived
state across the lifecycle (aware, talking, trial, paying, quiet, left, advocate). Sources: signals,
delivered copy, refs, Stripe customer, PostHog person. *User sees:* no pipeline screen. The gate shows
"4 trials went quiet after day 2; all stopped at the import step. Here's the fix and four check-ins."
*Agent does:* joins sources on email, never writes to them. *Objects:* entity (extended), signal, copy,
reading. Nothing new except state as a computed field. *Value:* a CRM's benefit with none of its data
entry. *Near-term,* but it needs people data back in SQLite (reopens part of v3), and it needs a
read path into PostHog that the filter allows.

**6. Activation defined in the code.** The agent reads the onboarding code, proposes the activation
event as a fact anchored to the line that fires it (`posthog.capture("first_report")`), and the
activation rate becomes a reading on the sign-up card. Rename the event and the reading goes stale,
because its proof moved. *Value:* activation metrics that can't silently break. *Near-term:* phrase
anchors exist (`src/core/types.ts`), PostHog's read-only mode via `?readonly=true` or a header
([PostHog MCP FAQ](https://posthog.com/docs/model-context-protocol/faq.md), third-party guide; not
checked against our filter, which judges by tool name).

**7. Churn reasons meet the commit log.** Stripe's portal collects a cancellation reason from a fixed
list plus free text, and can show lost benefits and a retention coupon
([docs.stripe.com/customer-management/cancellation-page](https://docs.stripe.com/customer-management/cancellation-page),
via Context7). Those reasons, plus support mail, become signals grouped by theme. When a fix ships, the
gate shows "6 left over missing CSV export. It shipped today. Win-back drafts ready." This is
research.md's "you asked, we shipped", applied to people who already paid. *Near-term.* *Note:* the
"lost benefits" copy on Stripe's cancel page is product copy that should be checked against facts too.

**8. Expansion and advocacy asks at the moment they're earned.** When a customer's usage reading crosses
the plan limit, draft the upgrade note. When an outcome milestone lands (their 10th report), draft the
review or referral ask. One ask per person per period, enforced as a rule. Quotes used as proof on the
site carry a recorded consent. *Near-term:* rules, readings, quotes. *Domain limit:* asking too often
burns goodwill.

**9. Price changes as a bet.** A price change gets a test, a stop rule and a cohort: new signups only,
existing customers kept on their price. The pass line is revenue per visitor, not conversion. *Near-term:*
the bet model in `src/core/bet.ts`; Stripe reads. *Domain limit:* existing customers notice, and a price
can't be untold.

### H3: expansion

**10. One founder's customers across ten products.** Entities are already shared. A customer of product A
who fits product B shows up on B's board. Cross-selling needs marketing consent for that product, so the
default is a suggestion the person must justify, not a list. *Longer-term:* needs consent recorded per
entity per product. *First step:* show the overlap count only ("31 of B's buyers already pay for A").

**11. Revenue per founder minute, across the portfolio.** Keep, kill or scale ranked on MRR, churn and
the person's minutes, not on signups. *Longer-term:* needs the outcome store and minute tracking from
research.md. *First step:* idea 1 on one product.

**12. Products that aren't software.** A local service has no repo, but it has a booking page, a Google
Business Profile and an invoice tool. Facts anchor to URLs (the hours, the price list), reviews become
signals, review replies become copy the owner posts. Google's reviews API needs an access request and
per-profile access ([developers.google.com/my-business](https://developers.google.com/my-business/content/latest-updates)).
*Longer-term:* needs `.tract` without a repo (research call 1) and url proof that fingerprints content.
*First step:* one service business run by hand in a `.tract` file, counting minutes.

**13. A buyer's agent can buy.** A public, agent-readable offer: facts with proof, prices checked against
Stripe, a payment link with a ref. When buying agents compare products, the one whose claims are checked
against code is easier to trust. *Speculation;* agentic checkout protocols exist but weren't checked this
session. *First step:* the public "facts checked against code" page from research-opportunity.md, plus
the live Stripe price.

## Across scales

| Scale | What matters | What Tract is |
|---|---|---|
| 1 person, 1 product, 20 customers | Knowing each by name already; the win is true lifecycle copy and the money loop | A checker for the words customers read |
| 1 person, 10 products | Which product earns per minute; shared customers; one inbox of asks across products | The operator's revenue view |
| Small team, 100 products | Lifecycle templates forked from the best-performing sibling; churn reasons pooled by buyer type | Retention infrastructure |
| Ecosystem | Opt-in benchmark bands (trial-to-paid, churn by price point) with no people in them | A benchmark network, only past a threshold |

At one product, the honest finding is that a relationship view adds little; the founder knows everyone.
The value starts at a few hundred customers or several products. *Assumption.*

## Interactions with other domains

- **Research:** churn reasons and support asks are first-party evidence, the scarcest kind. Revenue gives
  research its result column.
- **Strategy:** prices, offers and disqualifiers get tested by who pays and who leaves. A disqualifier
  becomes evidence when a churned customer matches it.
- **Distribution:** refs tie channels to dollars, not visits. Referral is a channel customers create.
- **Creative:** lifecycle emails, upgrade prompts, empty states and the cancel page are copy. In-product
  copy is the largest body of words nobody checks.
- **Experiments:** price bets and onboarding changes need cohorts by signup date.
- **Performance:** MRR, churn and activation become readings with proof; the outcome store is shared.
- **Product truth:** the code that onboards and bills is where activation and price facts are proven.
- **Portfolio:** shared entities, cross-product overlap, revenue per minute.

## External capabilities found

| Capability | What it gives | Fit |
|---|---|---|
| Stripe MCP, `stripe_api_read` | Read any GET endpoint; agent keys with only needed permissions; Stripe says MCP stops accepting untagged keys from December ([docs.stripe.com/mcp](https://docs.stripe.com/mcp)) | Passes our filter by name. Good |
| Stripe `client_reference_id` on payment links | Ref arrives with the payment | Closes ADR 0005 without an adapter |
| Stripe portal cancellation reasons and feedback options | Structured churn reasons | Signals source |
| Stripe Smart Retries | Failed payment retries handled by Stripe ([docs](https://docs.stripe.com/billing/revenue-recovery/smart-retries)) | Don't build dunning |
| PostHog MCP | Actors per query, SQL, read-only mode; Workflows (email, broadcasts) is out, Support is in private alpha ([posthog.com/blog/workflows-ga](https://posthog.com/blog/workflows-ga), [support email](https://posthog.com/docs/support/email)) | Blocked by our filter today; also a competitor |
| Attio MCP | Hosted, read and write CRM access ([docs.attio.com/mcp](https://docs.attio.com/mcp/overview)) | Read only, if the founder already uses it |
| Loops, Resend MCP | Events trigger lifecycle email; templates, inbound mail ([loops.so/agents.md](https://loops.so/agents.md), [resend.com/docs/mcp-server](https://resend.com/docs/mcp-server)) | The product's code sends; Tract owns the words |
| Cal.com MCP | Bookings, routing forms, event subscriptions | Call briefs |
| Google Business Profile API | Reviews and replies, by approved access | Local businesses |

Tract should build none of these. Every one is a read through the founder's own connector.

## Contradictions and risks

- **v3 deleted what this domain needs.** "Tract never sends" was used to drop results and accounts, but
  storing outcomes and customers isn't sending. Rebuilding them reopens a decision. The people part
  belongs in SQLite (ADR 0002); people-free aggregates per ref could live in git.
- **"Tract never sends" versus lifecycle email that must send automatically.** Resolved if Tract only
  publishes templates and the product's code sends, with approval per template. But an approved template
  then reaches thousands of people without a per-message yes. That's a weaker yes than ADR 0001 imagined,
  and it should be said out loud.
- **The filter decides the domain.** Stripe passes by luck of naming; PostHog's `exec` doesn't. The
  per-server trust policy from research call 2 matters more here than anywhere.
- **The incumbents are moving in.** PostHog now has product data, lifecycle email, support and AI drafting
  in one place, and Attio is going agent-native. If Tract becomes "a CRM view", it loses. Its only distinct
  footing is code-checked truth, the approval gate, and the portfolio. *Assumption.*
- **Evidence against my favorite idea (the derived timeline):** joining people across Stripe, PostHog and
  email requires reading the founder's inbox and customer records into a local file. Some founders will
  not want an agent near their customers at all. And with 20 customers, a timeline duplicates their memory.
- **Small samples.** Churn rates on 30 customers are noise. Show counts and names, not percentages, until
  the numbers mean something.
- **Consent.** Testimonials, cross-product offers and review asks each need recorded permission.
  Marketing consent for product A doesn't cover product B.
- **Blind spot:** refunds, chargebacks, taxes and invoices for services were not explored.

## Questions

**For Jacob:**
1. Do outcomes and customers come back after the v3 drop: per-customer state in SQLite, people-free
   per-ref aggregates in git?
2. Can `email` copy publish to a template file the product's code sends, with approval per template?
3. Do Revenue and Customers merge into one section in the product map?
4. May Tract add `client_reference_id` to Stripe payment links in copy?
5. Is a customer of one product ever shown to another product, and under what consent rule?

**For evidence:**
- On one product, does revenue per piece of copy change what the founder writes next?
- Do founders with under 50 customers use a relationship view at all?
- Does checking lifecycle emails against facts catch real errors in practice? Audit three live products'
  onboarding emails against their code.
