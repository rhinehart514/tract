# Exploration: Tract as a business

A business, category and ecosystem lens on Tract as a whole, written as one of several parallel
explorations. It builds on [research-opportunity.md](./research-opportunity.md), which covered business
models for research alone. Nothing here is a roadmap or a decision.

Claims are marked **verified** (with a file or URL), **assumption** or **speculation**. Vendor figures
are labelled as vendor claims. Web research was done on 6 December 2026, mostly through search
summaries; pages flagged as sponsored or aggregator content are treated as weak.

## What Tract is commercially today

- **No revenue, no price, no account.** `package.json` is `"private": true` at version 0.1.0, there is
  no license file, no billing code and no hosted service. *Verified.*
- **Everything runs on the person's machine.** Truth lives in the product's `.tract` file in git, people
  data in a local SQLite file (ADR 0002, ADR 0007). *Verified.*
- **Compute is paid by the person's own agent subscription.** The app starts Claude Code headless, and
  any agent on `tract mcp` can do the work (README). Tract's cost to serve a user is close to zero.
  *Verified for the architecture; the cost claim is an assumption.*
- **Tract never sends.** An approved email becomes a Gmail draft; everything else the person copies and
  posts (README, ADR 0001). *Verified.*
- **The user today is a technical founder working in a repo with a coding agent.** A product can only
  start in a folder with code (`checkStartable` in `src/truth/start.ts`, per research-opportunity.md).
  *Verified.*

So Tract creates value (true claims, a bet with a stop rule, a gate, a board agents and people share)
and captures none. That is a normal place for a 0.1 product. The question is where capture could come
from without breaking the two ADRs that make Tract trustworthy.

## The landscape

Nobody found in this round is building exactly "GTM as code inside the coding agent's loop". But six
groups are closing in on the same customer from different sides.

| Group | Examples | What they get right | What they get wrong, or leave open |
|---|---|---|---|
| App builders moving into growth | Lovable Grow, Replit, Bolt | They own the founder at the moment the product is made. Lovable runs Google and Meta ads from the build chat, creates campaigns paused and shows an approval card before any spend; it adds no fee on ad spend ([lovable.dev/grow](https://lovable.dev/grow), [docs](https://docs.lovable.dev/features/growth-tools)). Semrush data inside the builder since May 2026 ([Semrush](https://www.semrush.com/news/457747-semrush-announces-partnership-with-lovable-bringing-search-intelligence-into-the-building-experience/)) | Growth is channel execution (ads, SEO checks). No bet, no stop rule, no claims checked against code, no portfolio view (assumption, from their docs) |
| CRM and commerce suites | HubSpot Breeze, Shopify Campaign Autopilot | They own data and channels, so they can price on outcomes. HubSpot moved two agents to pay per resolution or per recommended lead in April 2026 ([HubSpot](https://www.hubspot.com/company-news/hubspots-customer-agent-and-prospecting-agent-now-you-pay-when-the-task-is-complete)). Shopify runs campaigns "within guardrails you set" with conversion-based pricing ([Shopify Spring '26](https://www.shopify.com/news/spring-26-edition-merchant)) | Built for teams already inside the suite. Each sees one business, not a portfolio |
| "AI CMO" products for founders | Okara (about $99–249 a month, figures from aggregators and sponsored posts, [toolradar](https://toolradar.com/tools/okara/pricing)) | The same buyer Tract wants, priced like a tool, approval before posting | Thin: drafting and scheduling over channels. No anchor to the product's truth (assumption) |
| AI SDRs | 11x, Artisan | Proved buyers will pay for autonomous outbound | Churn and trust problems. TechCrunch reported 70–80% churn at 11x, which 11x disputed ([TechCrunch](https://techcrunch.com/2025/03/24/a16z-and-benchmark-backed-11x-has-been-claiming-customers-it-doesnt-have)); LinkedIn restricted Artisan's accounts in late 2025 (secondary sources). Evidence for ADR 0001 |
| GTM data and workflow | Clay | Created the "GTM engineer" role and grew fast: about $100M revenue in 2025 by management expectation and third-party estimates, $7.1B valuation in 2026 ([TNW](https://thenextweb.com/news/clay-raises-115m-series-d-7-1bn-valuation-wellington), [Sacra](https://sacra.com/c/clay/)). Vendor and estimate figures | Sold to revenue teams with a specialist. Tables of prospects, not the product's own claims or bets |
| Model labs and their marketplaces | Anthropic's marketing plugin, Claude Marketplace with 2,000+ plugins and connectors ([BleepingComputer](https://www.bleepingcomputer.com/news/artificial-intelligence/anthropic-turns-claude-into-an-ai-marketplace-with-2-000-plus-plugins-and-connectors/amp/)) | A free marketing plugin already sits in the agent Tract depends on: content, campaigns, brand voice, competitor tracking (search summary of the Knowledge Work Plugins repo) | Prompts and skills without state. No record of what was tried, no verification, no gate (assumption) |

Two more facts shape the field:

- **Copy has been commoditized.** Copy.ai repositioned as a "GTM AI platform" for revenue teams and
  Jasper moved toward enterprise agents and workflows ([copy.ai](https://www.copy.ai/blog/copyai),
  comparison blogs). The writing-tool category of 2022 no longer exists as a standalone business at
  the low end. *Verified in direction; details weak.*
- **The plumbing of starting a business is becoming agent-operable.** Stripe Projects (April 2026)
  lets agents create accounts, buy domains and deploy infrastructure for a human owner, with Vercel,
  Cloudflare and Netlify as launch partners; Stripe's Agentic Commerce Suite lets businesses sell
  through AI agents ([Search Engine Journal](https://searchenginejournal.com/stripe-projects-opens-cloud-infrastructure-buying-to-ai-agents/575504/),
  [Stripe](https://stripe.com/newsroom/news/sessions-2026)). *Verified as announced.* The cost of
  setting up product number 2 to 100 is heading toward zero. What does not fall on its own is knowing
  which ones deserve to exist and keeping what they say true.

**The biggest competitive threat is Lovable** (and app builders like it), not a marketing tool. It has
the user before Tract does, it already adopted Tract's posture ("you approve before anything spends"),
it executes in paid channels, which Tract refuses to do, and it reports 60M+ projects (vendor claim).
If app builders add a weekly "keep, kill or scale" and a fact list from the code they generated, the
standalone GTM environment becomes a feature. Evidence against the threat: Lovable's growth tools are
about one app's ads and SEO, and builders are optimised for the first app, not the tenth (assumption).

## Value creation and capture

Where Tract creates value that someone could pay for:

1. **Public claims that stay true.** Facts tied to code and re-checked on every commit. No one else in
   the landscape can see the code and the copy at once (assumption, consistent with the table above).
2. **Decision discipline.** A bet with a test, a date and a stop rule; a weekly keep, kill or scale.
   This is the part solo founders skip, and the part that saves the most wasted months (assumption).
3. **Safe agent work.** Runs with keep or undo, checkpoints, forks and a gate. This lets one person
   let several agents work on GTM without fear. It is the reason the product can be agent-native at
   all.
4. **A record of what was tried and what happened**, across products. Not built yet (`results` was
   dropped, per research-opportunity.md). It is the only asset that compounds.

Where capture is blocked, by design:

- Tract doesn't send or spend, so it can't take a cut of ad spend, emails or deals.
- People data is local, so there is no hosted data asset by default.
- The `.tract` file is plain and in git, so switching away costs little.
- The model margin goes to the lab whose subscription the person already pays.

These are good choices for trust and bad ones for capture. Capture has to come from things a laptop
and an open file can't do on their own: work that runs while the laptop sleeps, work across many
products, work across many founders (opt-in), and the ecosystem around the file format.

## Who pays

| Segment | Job they'd hire Tract for | Alternatives | Willingness to pay |
|---|---|---|---|
| Solo technical founder, 1 product | Don't say false things; decide whether this is working | Free Claude plugin, Lovable Grow, nothing | Weak. Competes with free (assumption) |
| Indie portfolio operator, 3–20 products | Which product gets my next hour; launch the next one faster | Spreadsheets, memory. Public examples exist: Marc Lou reportedly passed $1M across a micro-SaaS portfolio in 2025 (secondhand, [Demand Curve](https://www.demandcurve.com/newsletters/growth-newsletter-328)) | Moderate to strong. The pain grows with each product (assumption) |
| Studios, holding companies, accelerators, 10–100+ products | Cheaper launches; evidence-based kill or scale; diligence on what worked | Partners' time, Notion, consultants | Strongest budgets; few buyers (assumption) |
| Developer-tool and open-source companies | Docs, changelogs, pricing and comparison pages that match the code | Docs tools, devrel teams | Real; the code anchor matters most here (speculation) |
| Agencies serving many clients | Per-client truth and approvals | Their own process. Agencies are under price pressure: 51% report weaker pricing power ([SoDA via Webflow](https://webflow.com/blog/soda-2026-case-study-why-productization-is-the-future-of-digital-services)) | Real, but needs multi-client features that cut against one small system |
| Non-technical small businesses | Customers, mostly | Shopify, Google, agencies, nothing | High non-consumption; Tract's code anchor doesn't apply as-is |

The strongest buyer is the operator of many products, which happens to describe Tract's own founder.
That's useful (dogfooding) and dangerous (a market of one, wrongly generalised).

## Business model options

| Model | How it would work | Fits Tract? | Evidence against |
|---|---|---|---|
| Per active product per month | First product free, paid from the second. Price rises with what the 101st-product test values | Best fit with the portfolio thesis | Operators prune products to save fees; "active" is hard to define |
| Hosted continuity | Re-checks, page watches and scheduled runs while the laptop sleeps, plus spend caps | Matches a real gap (research-opportunity.md) | Thin if it passes compute through; users could run it in their own GitHub Actions |
| Outcome-based | Charge per verified sale or signup tied to a ref | The market is moving this way: HubSpot per resolution, Shopify per conversion | Tract doesn't own the outcome and stores no results; attribution across a person's own sending is weak |
| Open format, paid environment | `.tract` and the CLI free and open; the app, portfolio and hosted parts paid | Turns the file into distribution | Open-core companies often struggle to price; labs could adopt the format |
| Marketplace take rate | Playbooks, GTM files to fork, checks, connectors from third parties. Apify takes 20% (per research-opportunity.md) | Later | Needs tens of thousands of users; a marketplace is surface area one person can't police |
| Services | Done-with-you launches for studios or developer-tool companies | Fast revenue and learning | Doesn't scale; distracts from product |
| Studio or holding company using Tract | Launch and run many small businesses with Tract; earn from the businesses | Proves the thesis directly; Tract's value shows up as profit | Capital and attention; conflicts with selling Tract to other studios |
| Revenue share or equity | Tract takes a small share of products launched through it, in exchange for low upfront cost | Aligns with "effort per launch keeps falling" | Hard to enforce on a local, open tool; founders dislike it |
| Opt-in benchmarks, give to get | Contribute people-free outcome rows, get bands back | The only network effect that fits ADR 0002 | Needs roughly 1,000 contributing businesses (assumption) |

**The strongest model, on current evidence, is per active product for portfolio operators, with an open
file format and free first product, and with Tract's own studio as the first and most demanding
customer.** It is the only one that gets more valuable exactly as the 101st-product test says Tract
should, it needs no change to ADR 0001 or 0002, and it gives a clean free tier for distribution. Hosted
continuity is its natural add-on. Outcome pricing is the most fashionable model but the weakest fit
today. *Assumption.*

## Defensibility

| Candidate | Defensible? | Why |
|---|---|---|
| Models, prompts, copy quality | No | The lab and every competitor have the same models |
| Integrations | No | Tract builds none on purpose; MCP makes them common |
| Claims checked against code | Somewhat | Unusual today; an app builder that generated the code could copy it (speculation) |
| Position in the repo and the coding agent's context | Yes, while it lasts | The coding agent reads the `.tract` file. Labs could absorb it into a plugin |
| One operator's outcome record across products | Yes, within that operator | Can't be bought or searched for later. Open format means it leaves with them, which is a trust choice |
| A standard file format | Distribution, not defense | If `.tract` becomes what `Dockerfile` or OpenAPI are, Tract is the default tool for it, but anyone can read it |
| Opt-in benchmarks | Above a threshold | Past roughly 1,000 businesses (assumption) |
| Trust brand: "never sends, never spends, your data stays home" | Yes, slowly | The AI SDR churn story shows what happens without it |

Honest summary: Tract's defensibility today is thin and mostly about being early and trusted in one
workflow. The durable parts (outcome record, benchmarks, format) all need usage Tract doesn't have yet.

## Distribution through users' own output

Classic "made with" badges work: Typeform, Webflow, Calendly and Lovable keep the badge on free plans
and charge to remove it ([Lovable FAQ](https://lovable.dev/faq/projects/settings/hide-lovable-badge),
[Founderpath](https://founderpath.com/blog/powered-by-virality); growth figures are weakly sourced).
But Tract's output is the founder's own copy, emails and posts. A Tract mark on a founder's cold email
would cost the founder trust, so that loop is wrong here. *Assumption.*

Surfaces that fit:

- **A public "claims checked against code" page**, opt-in per fact, with a dated check mark buyers can
  click. The model is a security trust page: buyers already accept a third-party badge that says
  "verified". It carries Tract's name to buyers, AI answer engines and investors. *Speculation.*
- **A facts endpoint for agents.** A buyer's agent asks the product's published, verified facts
  instead of scraping the page. As buying through agents grows (Stripe's Agentic Commerce Suite), being
  the source of verified facts for small products matters. *Speculation.*
- **The `.tract` file in public repos.** Every open-source repo that commits one shows the format to
  every visitor and every coding agent that reads it. Forkable GTM files ("start from this one") are
  templates with no marketplace needed. *Near-term.*
- **"You asked, we shipped" changelogs** that link each line to the commit and the ask.
- **PR comments** in GitHub ("this changes 3 public claims").
- **The founder's own portfolio page**: products, bets, and kill decisions in public, for operators
  who build in public.

Each needs a hosted page or a file someone else reads, which brings back the hosting question.

## Category paths

| Path | What it would make Tract | What it would require | Horizon |
|---|---|---|---|
| 1. The GTM environment inside the coding agent | A developer tool, the place coding agents get GTM context and do GTM work | Being better than the free lab plugin and the app builders' growth tabs; a context read tool; staying in every harness | H1, exists in part |
| 2. Portfolio infrastructure for people who launch many products | The operating layer for studios, holding companies and indie portfolios; the 101st-product test made literal | The outcome record, products that start before code, ranked keep, kill or scale, nearest-product starts, some hosting | H2 |
| 3. A verified-claims layer for small businesses | The place buyers, answer engines and buyers' agents check that what a business says is true | Proof beyond code (pages, prices, readings), opt-in publishing, hosted pages and an endpoint, many participating products | H2 to H3 |
| 4. A studio that uses Tract | A holding company whose product is businesses, with Tract as its internal advantage | Capital, the founder's attention, and accepting that Tract may stay internal | H2 |
| 5. The GTM layer under app builders | An API or file format that Lovable, Replit or v0 embed, or an acquisition target | A stable format and API; a partner willing to depend on an outside layer | H2 |
| 6. A network of businesses, people and agents | Shared, opt-in intelligence across thousands of businesses; third-party agents and playbooks built for the format | Benchmarks, a marketplace, a hosted service, moderation | H3 |

**Is GTM the permanent category or the entry point?** The evidence points to entry point. As Stripe,
Vercel and app builders make building and setting up a business nearly free, the scarce work moves to
two places: deciding which businesses should exist and keep existing, and keeping what each one says
true. Neither is "marketing". GTM is where both show up first because that's where a false claim or a
dead product costs money. Evidence against: "launch many businesses" tools have a history of attracting
spam and low-quality products, and the FTC and others act against misleading business-opportunity
marketing (the CRV guide mentions a March 2026 ban, [CRV](https://www.crv.com/content/ai-agents-for-marketing)).
A category built on volume of businesses has to prove it doesn't produce noise.

What happens when the marginal cost of researching, launching, distributing and growing a business
keeps falling? *Speculation:* the count of tiny businesses rises sharply, buyer attention does not, so
trust and selection become the bottleneck. Products that help choose fewer, better bets and prove what
they say should gain value; products that only increase output should lose it. That favors paths 2
and 3 over paths built on more sending.

## Beyond software

Tract's real primitive is not "code". It is **public claims tied to a system of record, approved by a
person, with a bet that decides whether to keep going.** Code is one system of record. Others:

| Kind of business | System of record | What Tract would check | Who is already there |
|---|---|---|---|
| Physical products, e-commerce | Store catalog, inventory, Stripe prices | Ads and pages match price, stock, materials | Shopify Campaign Autopilot, Sidekick |
| Local businesses | Google Business Profile, booking system, menu | Hours, prices, services across listings and posts | Google, booking tools, local agencies |
| Services and agencies | Contracts, case studies, client results | Claimed results match the record | Nobody obvious (assumption) |
| Creators | Their published work, audience numbers | Sponsor decks and media kits match real numbers | Creator platforms |
| Hardware | Spec sheets, certifications | Marketing matches specs and certifications | Compliance tools |

The pattern repeats: the platform that owns the system of record (Shopify, Google) also owns the
channel and is adding agents. Tract's advantage only holds where the system of record is something
the founder owns outright and no channel platform sees, which is code first, then Stripe and similar.
Non-technical small businesses are the biggest pool of non-consumption, but reaching them means a
different product with no repo, no terminal and no coding agent. *Assumption.*

## Across scales

| Scale | What Tract is worth | What it would need | Business model |
|---|---|---|---|
| 1 person, 1 product | Fewer false claims, a clear bet, safe agent work | Nothing new | Free; distribution |
| 1 person, 10 products | Which product gets the next hour; launches that start from the last one | Outcome record, portfolio ranking, products before code | Per active product |
| Small team, 100 products | Launch as a diff; ideas killed before code; allocation of money, attention and compute | Roles and shared approvals, hosting, spend caps | Per product plus hosted continuity; possibly revenue share |
| An ecosystem of businesses, people and agents | Opt-in benchmarks, forkable GTMs, third-party agents and checks, a verified-facts index | Hosted service, marketplace, moderation, governance | Take rate, benchmarks, verification |

The step from 10 to 100 products is where Tract stops being a tool and becomes infrastructure. It is
also where ADR 0002 and "one small system" are most strained.

## Contradictions and risks

- **ADR 0001 against the market's direction.** HubSpot, Shopify and Lovable all execute after a
  person's approval (or within set guardrails). ADR 0001 requires a person's yes, which they meet.
  Tract goes further: it never sends even after the yes. That stricter line is a product choice, not
  something ADR 0001 strictly requires, and it costs the person a copy-and-paste per piece and costs
  Tract every outcome-based model. The founder should decide whether "never sends" is the principle
  or whether "nothing leaves without a person's yes, through the person's own accounts" is enough.
  This is not an argument to overturn ADR 0001.
- **ADR 0002 against every network effect.** Benchmarks, continuity, public proof pages and a facts
  endpoint all need something hosted. Only people-free rows can leave the machine, by the person's
  choice. That is workable, but it is a different company from a local app.
- **Open file against capture.** The format is the best distribution asset and the weakest lock-in.
- **Dependence on the labs.** Tract runs on the user's Claude or Codex subscription and distributes
  through their marketplaces. The same labs ship marketing plugins. Tract is a complement until it is
  a feature.
- **App builders own the moment of creation.** If the next product is made in Lovable, its GTM starts
  in Lovable.
- **A market of one.** The founder is the ideal customer. Portfolio operators may be few, and many
  are building their own tooling.
- **Volume risk.** A tool that makes launching cheap can feed spam and low-quality products, which
  hurts buyers, platforms and eventually Tract's name.
- **Small samples.** One operator's outcome record may be too small to beat a fresh agent with web
  search (open test in research.md).
- **Studio versus vendor.** If Tract's best use is the founder's own holding company, selling it to
  other studios arms competitors.
- **One maintainer.** A marketplace, hosting, multi-client roles and non-technical users each add
  surface area that a single maintainer can't support.

## Questions

**For the founder:**
1. Is the first paying customer the portfolio operator (including your own companies) rather than the
   solo founder with one product?
2. Is Tract a product to sell, an internal advantage for a studio, or both, and in which order?
3. Does "Tract never sends" stay, or is "nothing leaves without a person's yes, through their own
   accounts" enough? This decides whether outcome pricing is ever possible.
4. Is there ever a hosted layer (continuity, proof pages, facts endpoint, benchmarks), and what may
   leave the machine?
5. Is the `.tract` format meant to become an open standard others can implement, including app
   builders and labs?
6. Does Tract stay with code-backed businesses, or does "system of record" widen to Stripe, store
   catalogs and listings?
7. Is partnering with or selling to an app builder an acceptable outcome?

**For evidence:**
- Do portfolio operators with 5+ products pay per product for ranking and nearest-product starts?
- Does a public "claims checked against code" page change buyer conversion or answer-engine mentions?
- How fast are labs' free marketing plugins and app builders' growth tabs closing the gap?
- At what product count does Tract's value clearly beat a fresh agent with no memory?
- Does a per-product price cause operators to hide products from Tract?

Sources are linked inline. Search-summary figures for Okara, Bolt, Replit, Clay revenue, badge growth
and AI SDR churn are third-party or vendor claims and were not checked against primary documents.
