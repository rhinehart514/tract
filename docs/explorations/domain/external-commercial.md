# External capabilities for the commercial domains

Round two, one of seven parallel explorations. Scope: what outside services, libraries and MCP servers
can do for research, distribution, creative, revenue, analytics and outside execution, checked against
current docs, and what that means for Tract's objects and for what Tract should stop planning to build.
It doesn't repeat [synthesis.md](../synthesis.md) section 7 (Stripe `client_reference_id`, Satori,
Remotion, IndexNow, HTTP Archive, PostHog Workflows, Lovable Grow). It goes under and around them.

Claims are marked **verified** (Context7 library ID or URL given, read this session), **assumption**
(reasoned, or from a secondary source) or **speculation**. Nothing here is a plan.

## 1. The finding, in short

Round one said "integrate through the person's own accounts, let agents find the rest". This round
checked whether the accounts actually allow that. Mostly they do, and better than expected, but the
choke point is in Tract's own code:

1. **The read-only filter is the real integration layer, and it's blocking the wrong things.**
   `isReadOnly` in `src/signal/connectors.ts` judges a tool by words in its name. PostHog's MCP now
   has a server-enforced read-only mode, Stripe now issues per-resource "agent API keys", and the MCP
   spec gives tools a `readOnlyHint`. The name filter lets through Stripe's broad `stripe_api_read`
   but blocks PostHog's `execute-sql` and Stripe's `stripe_analytics`, the two tools that would answer
   "what did this copy earn". Fixing how a connector is trusted unlocks more than any new adapter.
2. **Every checkout and form Tract's founders use can carry the ref already.** Stripe, Polar, Lemon
   Squeezy, Paddle, Tally and Cal.com each have a field that survives into the webhook or the record.
   They're spelled differently. One small table in `src/core/ref.ts` covers them all.
3. **Statistics don't need writing.** GrowthBook's engine is MIT and works from sums and sums of
   squares, which Tract can compute from any outcome counts. PostHog exposes a pure running-time
   calculator. The interesting part Tract owns is the prior: each founder's own past bets.
4. **Drafts can land in the person's own tools, not just Gmail.** Resend broadcasts default to draft,
   Typefully and Buffer have draft endpoints. Posting APIs (X, LinkedIn) are expensive or gated and
   aren't needed, because a draft in the person's queue is the ADR 0001 shape.
5. **Url-backed proof can go stale for a cost near zero.** The page fetch already exists
   (`src/signal/previews.ts`); a selected-region hash covers most claims, and Firecrawl's JSON change
   tracking covers the hard ones with a previous and current value per field.
6. **One date matters soon.** From 11 January 2027 Stripe's MCP stops accepting full secret keys and
   ordinary restricted keys. Any setup Tract documents has to use OAuth or an agent API key.

## 2. Ranked by reach across domains

Reach means how many Tract sections it moves and how much Tract no longer builds.

| # | Capability | Sections it moves | Tract stops building | Kind |
|---|---|---|---|---|
| 1 | Trusted read-only connections (PostHog `readonly`, Stripe agent keys, MCP `readOnlyHint`) | Revenue, experiments, distribution, research, portfolio | Its own Stripe and PostHog adapters | Change to the connector grant, no new dependency |
| 2 | Ref passthrough table for checkouts, forms and bookings | Revenue, experiments, creative, distribution | Attribution plumbing, a results ingest per vendor | Pure function in `src/core` |
| 3 | Url claims that go stale (region hash, Firecrawl JSON tracking) | Research, strategy, creative, coherence | A crawler, a diff engine | Existing fetch, optional external service |
| 4 | Statistics from GrowthBook's engine, priors from the founder's history | Experiments, portfolio, bets | A stats library | Ported formulas with golden tests |
| 5 | Drafts in the person's own tools (Gmail threads, Resend, Typefully, Buffer) | Distribution, revenue (lifecycle), creative | Sending, scheduling, queues | Agent-discovered MCP, one write per tool, named |
| 6 | AI-answer visibility readings (DataForSEO LLM responses, GSC, Bing) | Distribution, research | A rank tracker | External service, agent-run |
| 7 | Demand monitors (Exa Monitors, HN Algolia, GitHub search) | Research, signals | Scheduled scraping | Agent-discovered, results land as signals |
| 8 | Rendering in the person's design tools (Canva autofill, Figma) plus Satori/Remotion | Creative | A template editor | Agent-discovered MCP |
| 9 | Conversion surfaces (Tally hidden fields, Cal.com metadata) | Revenue, experiments | Forms, booking | External service the person already uses |

The rest of this file takes each in turn, then lists what was rejected.

## 3. Trusted read-only connections

**What's true now.** `isReadOnly` needs a read verb in the tool name and no word from a long unsafe
list (`src/signal/connectors.ts`, verified). Against the real tool names:

| Server | Tool | Passes the name filter? | What it reads | Source |
|---|---|---|---|---|
| Stripe | `stripe_api_read` | Yes | Any `GET` in the Stripe API | [docs.stripe.com/mcp](https://docs.stripe.com/mcp), verified |
| Stripe | `stripe_analytics` | No (no read verb) | Metrics, reporting tables, subscription analysis, SQL from plain language (public preview) | same, verified |
| Stripe | `stripe_api_search`, `get_stripe_account_info` | Yes | Method lookup, account | same, verified |
| PostHog | `query-trends`, `query-funnel`, `query-retention`, `insight-query`, `read-data-schema` | Yes | Insights, funnels, persons behind a point | [posthog.com/docs/product-analytics/surfaces/mcp](https://posthog.com/docs/product-analytics/surfaces/mcp) via `/websites/posthog`, verified |
| PostHog | `execute-sql` | No ("execute") | Any HogQL, including Stripe revenue tables synced into PostHog | [posthog.com/docs/revenue-analytics/query-revenue-mcp](https://posthog.com/docs/revenue-analytics/query-revenue-mcp), verified |
| PostHog (claude.ai connector) | `exec` | No | Everything | This session's tool list, verified; round one found the same |
| Google Search Console (community `mcp-server-gsc`) | `search_analytics`, `index_inspect`, `list_sitemaps` | Yes; `submit_sitemap` and `detect_quick_wins` no | Queries, pages, index status | `/ahonn/mcp-server-gsc`, verified |
| Vercel | `aggregate_pageviews`, `count_events`, `count_pageviews` | Yes | Web Analytics for the founder's deploys | This session's tool list, verified |

**Better trust signals exist than names:**

- PostHog's MCP takes `?readonly=true` or an `x-posthog-read-only: true` header and then leaves out
  every write tool (`/websites/posthog`, [MCP FAQ](https://posthog.com/docs/model-context-protocol/faq),
  verified). That's enforced by the server, so `execute-sql` becomes safe to hand over.
- Stripe's MCP accepts OAuth or an "agent API key" with only the permissions the client needs; restricted
  keys set Read, Write or None per resource (`/websites/stripe`,
  [restricted keys](https://docs.stripe.com/keys/restricted-api-keys), verified). A read-only agent key
  makes `stripe_api_write` fail at Stripe, whatever the agent tries.
- Stripe adds its own approval: some writes (refunds, Treasury `send_money`) need a person to approve in
  the Dashboard before they run ([docs.stripe.com/mcp](https://docs.stripe.com/mcp), verified). That's
  ADR 0001's shape, run by the vendor.
- MCP tools carry `readOnlyHint`, but the spec says clients must treat annotations as untrusted unless
  the server is trusted (`/websites/modelcontextprotocol_io_specification_2026-07-28`, verified).

**Constraints, verified:** Stripe OAuth sessions end 14 days after authorization and refreshing doesn't
extend them; from 11 January 2027 Stripe MCP rejects full secret keys and non-agent restricted keys
([docs.stripe.com/mcp](https://docs.stripe.com/mcp)). PostHog's query API allows 2,400 requests an hour,
3 concurrent queries, 10 seconds of execution, and draws from an hourly byte budget per project
([posthog.com/docs/api/queries](https://posthog.com/docs/api/queries)). Analytics endpoints: 240 a
minute, 1,200 an hour.

**What it unlocks.** A grant becomes "this connection is read-only, and here is why": a vendor read-only
mode, a key the person scoped, or a name that reads. The name check stays as defence in depth. The
person sees the reason next to each connector in the Connections view.

- Commercial capability: revenue, funnels and search data reachable by every agent run, today.
- Objects: outcome, offer (price checked against Stripe), person/company (Stripe customer, PostHog
  person), bet.
- ADR 0001 fit: strong. Reading is the only thing granted, and the vendor enforces it.
- Composition: this is the floor under sections 4, 6 and 7. Without it, refs come back to nothing.
- Unattended runs: Stripe's 14-day OAuth limit means a weekly run needs an agent key, not OAuth.
- **Speculation:** Tract could ship a "read profile" per known server (PostHog: add the header; Stripe:
  "create an agent key with these Read permissions", with a link to the Dashboard page). A handful of
  rows, not an adapter.

## 4. The ref, carried through every checkout and form

Round one found Stripe's `client_reference_id`. Every money and lead surface solo founders use has an
equivalent, and they differ only in spelling:

| Surface | How a link carries the ref | Where it comes back | Survives to the recurring record? | Source |
|---|---|---|---|---|
| Stripe Payment Link | `?client_reference_id=` (round one) | Checkout Session | Not by itself (assumption) | synthesis.md |
| Stripe Payment Link | `metadata` and `subscription_data.metadata` set on the link | Copied to every Checkout Session, PaymentIntent and Subscription it creates | Yes | `/websites/stripe`, [metadata](https://docs.stripe.com/metadata), verified |
| Polar Checkout Link | `?reference_id=` plus `utm_source` … `utm_content` | Checkout Session `metadata`; `metadata.referenceId` on order and subscription | Yes | `/websites/polar_sh`, [checkout links](https://polar.sh/docs/features/checkout/links), verified |
| Lemon Squeezy | `?checkout[custom][ref]=` | `meta.custom_data` on every Order, Subscription and License Key webhook | Yes | `/websites/lemonsqueezy`, verified |
| Paddle | `customData` in `Paddle.Checkout.open()` or `custom_data` on a transaction | Transaction and created subscription | Yes | `/websites/developer_paddle`, verified; a URL parameter for hosted links not found |
| Tally | Hidden field named `ref`; the embed forwards the host page's query string | Each submission; `FORM_RESPONSE` webhook | n/a | `/llmstxt/developers_tally_so_llms_txt`, verified |
| Cal.com | `metadata` (≤50 keys, values ≤500 chars) on a booking; `BOOKING_CREATED` webhook | Booking record | n/a | `/websites/cal_api-reference_v2`, verified for API and the Booker embed; hosted-link query parameter **unverified** |
| PostHog | `utm_content` in the URL | `$initial_utm_content` on the person (first touch) and `utm_content` (last touch) | Joins anything keyed by person | `/websites/posthog`, [person properties](https://posthog.com/docs/product-analytics/person-properties), verified |

**Two things change because of this:**

1. `tagLinks` today adds `?ref=` to every link (`src/core/ref.ts`, verified). Writing the ref also as
   `utm_content` costs nothing and makes it land as a first-touch person property in PostHog with no
   setup. Polar reads `utm_content` natively. A small host-to-parameter table (stripe link → also
   `client_reference_id`, lemonsqueezy → `checkout[custom][ref]`, tally → `ref`) covers the rest.
   *Assumption* that `utm_content` doesn't collide with founders' own UTM use; it would need a check.
2. Stripe and Polar copy link metadata onto the subscription. So "what did this copy earn" becomes
   "what is it still earning": retention per piece of copy, read later from the subscription, not
   just the first payment. Nobody in the solo-founder tool space reports that (*assumption*).

**The join can happen in the founder's PostHog, not in Tract.** PostHog revenue analytics syncs Stripe
and its MCP's `execute-sql` queries it alongside events (verified, link above). One HogQL query per
product groups revenue by `$initial_utm_content`. Tract stores the answer as an outcome row by ref.

- Objects: copy, surface, offer, outcome, person/company.
- Tract no longer builds: webhooks, a results ingest per vendor, an attribution model.
- ADR 0001: untouched; links are text the person sends.
- Constraint: a Stripe payment link's metadata is fixed per link, so per-copy metadata means a link per
  copy. `client_reference_id` in the URL avoids that; metadata suits the few links that matter (an offer
  per GTM). *Assumption.*

## 5. Url claims that can go stale

**What's true now:** `readAnchor` returns `sha(a.url)` for a url anchor, so the fingerprint never
changes (`src/truth/anchors.ts`, verified). It's synchronous and local; a page read is neither.

**Ways to read a page, by cost:**

| Option | What it gives | Cost and limits | Source |
|---|---|---|---|
| Plain fetch (already in `previews.ts`) plus a CSS selector or phrase, hash the region | Stale when the quoted part changes | Free; fails on pages built in the browser | Code, verified |
| Jina Reader `r.jina.ai` with `X-Target-Selector`, `X-No-Cache` | Rendered page as markdown, one region | 20 requests a minute with no key, 500 with a free key | `/websites/r_jina_ai`, [jina.ai/reader](https://jina.ai/reader), verified |
| Firecrawl `changeTracking`, `json` mode with a schema | `previous` and `current` per field, `changeStatus` new/same/changed/removed, `visibility` hidden when unlinked; `tag` keeps a separate history per use | Normal scrape credits | `/websites/firecrawl_dev`, [change tracking](https://docs.firecrawl.dev/features/change-tracking), verified |
| changedetection.io, self-hosted | Watches with filters, history snapshots via API, LLM intent filter | Another service to run | `/dgtlmoon/changedetection.io`, verified |

**What it unlocks.** A url anchor carries what it quotes: a phrase, a selector, or a field name (for
example `price` on a rival's pricing page). The check reads it, stores the hash and excerpt, and the
claim goes stale when the quoted part changes. Firecrawl's JSON mode is the natural fit for the claims
founders actually write ("Acme charges $49"), because it returns the old and new value, which is the
whole message the person needs: "Acme now charges $59. Two pieces of copy say $49."

- Firecrawl's `visibility: hidden` also catches a rival quietly unlinking a page. *Verified field;
  usefulness is speculation.*
- Objects: claim, evidence, copy (stale-copy alert already exists in `src/canvas/coherence.ts`).
- Where the readings live: the hash and fetched time are machine-side readings, so SQLite (ADR 0002);
  the anchor's quote lives in `.tract`. *Assumption about the right split.*
- Tract no longer builds: a crawler, a diff, a scheduler (the readings run when `tract check` or a run
  asks).
- ADR 0001: reading only.
- Composition: Stripe Prices read through section 3 are the same idea for the founder's own price.
  Stripe Entitlements add a third: a "Pro includes X" claim anchored to the product's features, with
  `entitlements.active_entitlement_summary.updated` firing when they change (`/websites/stripe`, verified
  event; anchoring is speculation).

## 6. Statistics without writing statistics

Round one found that every test starts from zero and that GrowthBook's priors come from its customers'
data (experiments-and-performance.md). This round checked whether Tract can reuse the engine.

**Verified (`/growthbook/growthbook`, [statistics overview](https://docs.growthbook.io/statistics/overview)):**

- The engine is `gbstats`, open source under MIT, Python only. No JavaScript port was found
  (web search, assumption that none exists).
- It works entirely from aggregates: users, sum, sum of squares per variation (plus cross products for
  ratio metrics). Counts of outcomes by ref are exactly that shape.
- The Bayesian test is a normal approximation: posterior precision is data precision plus prior
  precision, chance to win comes from the normal CDF. With a proper prior it's a few dozen lines
  (`gbstats/bayesian/tests.py`, read via Context7).
- Priors are on lift; the proper default when turned on is N(0, 0.3²). The docs recommend setting the
  prior from past experiments on the same metric.
- A sequential test (Waudby-Smith et al.) gives intervals that stay valid when you peek every day.

**PostHog adds a free calculator:** `POST /experiments/calculate_running_time` returns a recommended
sample size and days from a baseline and minimum effect, and is "a pure statistical calculation that
does not read or write any experiment data" (`/websites/posthog`,
[experiments API](https://posthog.com/docs/api/experiments-2), verified).

**What it unlocks.** Port the normal-approximation Bayesian test into `src/core` with the MIT notice,
and test it against numbers produced by `pip install gbstats` (golden tests, generated once). Then the
part only Tract can do: the prior comes from the founder's own killed and kept bets on the same kind of
card. "Your last six email tests moved replies by +4% on average, so a +40% claim after 30 sends is
probably noise." Each founder's track record becomes their prior.

- Objects: bet, outcome, reading.
- Tract no longer builds: a stats engine; a sample-size calculator (PostHog's, or the same formulas).
- ADR 0001: no effect.
- Constraint: sums of squares need per-unit values; for counts (conversions out of sends) the binomial
  case is enough. *Assumption that most solo-founder tests are binomial.*
- Rejected alternative: calling Python from Node. A second runtime for one founder to maintain.

## 7. Drafts in the person's own tools

Today one write is ever requested: Gmail's `create_draft`, by exact name (`src/signal/connectors.ts`,
verified). The same shape exists across the tools founders send from:

| Tool | The draft call | What makes it send | ADR 0001 fit | Source |
|---|---|---|---|---|
| Gmail API | `drafts.create`; a draft joins a thread when `threadId` is set and `In-Reply-To`, `References` and subject match | `drafts.send`, which Tract never names | Strong | `/websites/developers_google_workspace_gmail_api`, verified |
| Resend Broadcasts | `POST /broadcasts` with no `send` creates a draft for a segment | `send: true`, or a person in the dashboard | Strong if the adapter never passes `send` | `/websites/resend`, verified |
| Typefully v2 | `POST /v2/social-sets/{id}/drafts`, key needs write access | Scheduling or publishing in Typefully | Strong if no publish time is set (assumption) | [typefully.com/docs/api](https://typefully.com/docs/api), secondary, partly verified |
| Buffer (GraphQL, public beta, personal keys) | `createPost` with `saveToDraft: true`; `createIdea` | Scheduling mode `customScheduled` | Strong for drafts and ideas | [developers.buffer.com](https://developers.buffer.com/guides/posts-and-scheduling.html), secondary |

**What it unlocks.**

- Replies to people who asked for a feature land threaded in Gmail, under their own message, not as a
  new email. Today's compose URL can't do that. *Verified mechanism.*
- A changelog email to a product's list sits as a Resend draft addressed to the right segment, with
  the unsubscribe link Resend requires. The person opens Resend and presses send. Lifecycle email,
  which round one said had no place in Tract, gets a delivery path without Tract sending.
- Launch posts land in the person's Typefully or Buffer drafts, already split per platform.

**Constraint and risk.** Resend's and Typefully's create calls can also send or schedule with one flag.
The name filter can't see a flag. Two options: Tract calls these through its own one-line adapter that
never sets the flag (custom code, small), or it asks the agent to and trusts the tool name (weaker).
The first matches how Gmail is handled now. *Assumption.* Buffer has no engagement metrics in its API,
so drafts go out but results come back through refs (section 4), not Buffer.

- Objects: copy, surface, person/company.
- Tract no longer builds: an email sender, a social scheduler, a queue.

## 8. AI-answer and search visibility

| Source | What it reads | Cost and limits | Source |
|---|---|---|---|
| Google Search Console API | Queries, pages, clicks, impressions; 25,000 rows a request, paged | Load quotas by 10 minutes and by day; page plus query grouping is the costliest; URL inspection 2,000 a day per site | `/websites/developers_google_webmaster-tools`, [limits](https://developers.google.com/webmaster-tools/limits), verified |
| Bing Webmaster AI Performance | Citations in Copilot and Bing AI answers, grounding queries, cited pages | Public preview since Feb 2026; reported **not in the API** | [Bing blog](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview), [SER](https://www.seroundtable.com/bing-webmaster-tools-ai-performance-report-40911.html), secondary |
| DataForSEO ChatGPT LLM Responses | A live ChatGPT answer, with web search on, for a question you choose, by country and city | Example response cost $0.0296 a call | `/websites/dataforseo_v3`, verified |
| DataForSEO LLM Mentions | Brand and domain mentions in AI answers, fan-out queries, AI search volume | $0.10 per request plus $0.001 per row, or $0.02 and $0.00003; sources disagree; $50–100 minimum top-up | [pricing](https://dataforseo.com/pricing/ai-optimization/llm-mentions), secondary |

**What it unlocks.** A reading Tract doesn't have: "when buyers ask ChatGPT the question this page
answers, are we in the answer?" Twenty buyer questions a week, asked through LLM Responses, cost about
$0.60 (*verified per-call figure, extrapolated*). Each question is a card's number. Paired with a page
shipped by PR, it's the only honest test of whether an answer page did anything for AI answers.

- Objects: claim ("AI answers mention us for X" as a reading, never a fact), surface, outcome, bet.
- Tract no longer builds: rank tracking.
- Kind: agent-run external service, results recorded with `record_reading`. Not a Tract dependency.
- ADR 0001: reading only. Cost goes through the person's own DataForSEO account.
- Constraint: an LLM answer varies run to run, so one call is noise; it needs repeat sampling and the
  stats in section 6. *Assumption.*

## 9. Demand and community sources

| Source | Use | Terms and limits | Verdict |
|---|---|---|---|
| Exa Monitors | A search on a cron, new results appended, webhook out | $2 per 1,000 monitor requests; search from $4 per 1,000; Websets $0.10 per ACU plus $5 per 1,000 searches | Strong: "people asking for a tool that does X", weekly, as signals. `/websites/exa_ai`, verified |
| Tavily | Search and extract for agents | 1,000 free credits a month; basic search 1 credit, extract 5 URLs per credit | Fine as an agent's tool; nothing for Tract to own. `/websites/tavily`, verified |
| HN Algolia | Buyers' words, dated | Free (round one) | Keep |
| GitHub search | Issues asking for features, repos in a category | 30 requests a minute authenticated, code search 9–10 a minute | Good for developer products. [docs.github.com](https://docs.github.com/en/rest/search/search), verified via search |
| Reddit Data API | Threads and comments | Free tier non-commercial; commercial needs an agreement and App Review | Rejected for Tract; see section 13. Secondary sources |
| Product Hunt API | Launches | No commercial use by default; writes need approval | Rejected. [v2 docs](https://www.producthunt.com/v2/docs), verified |

**What it unlocks.** Exa Monitors is a scheduled demand watch that Tract doesn't run: the founder's
monitor posts to a webhook or an agent reads it, and each new result becomes a signal with its URL as
evidence. Round one's "nothing runs on a schedule" stays true for Tract and stops mattering.

- Objects: signal, evidence, person/company (Websets return companies and people matching criteria).
- Constraint: Exa results that are Reddit pages still raise Reddit's terms if quoted at scale.
  *Assumption.*

## 10. Creative rendering

Round one covered Satori and Remotion. New this round:

- **Remotion's license, exactly:** free for individuals and organizations of up to three people,
  including automation and SaaS; larger companies need a Company License, priced as "Creators" for
  manual renders and "Automators" when anything automated triggers them (`/websites/remotion_dev`,
  [license FAQ](https://www.remotion.dev/docs/license/faq), verified). Tract's founders are mostly one
  person, so free. If Tract bundled Remotion and a 10-person company used Tract, that company would
  need its own license. *Assumption about how the license follows the user.* Safer: Remotion stays an
  agent's tool in the founder's repo, not a Tract dependency.
- **The person's design tools are already connected.** This session exposes Canva
  (`create-design-from-brand-template`, `get-brand-template-dataset`, `export-design`) and Figma
  (`generate_image`, `use_figma`) (tool list, verified). Canva's Connect docs put autofill on Pro, Teams
  and Enterprise, while its Apps docs still say Enterprise; the two disagree
  ([canva.dev](https://www.canva.dev/docs/connect/autofill-guide/), secondary). An agent can fill the
  founder's own brand template with approved words, and the person exports. Tract never holds a
  template engine.
- **Text in images stays rendered, never generated** (round one). Image generation is fine for
  backgrounds and photos, through whatever the founder has connected (Figma, Canva, Vercel's AI gateway
  all appear in this session's tools).

- Objects: copy (approved words are the only input), surface, asset.
- Tract no longer builds: a design editor, a renderer, brand template storage.
- ADR 0001: an exported design is an asset; publishing it is the person's.

## 11. Conversion surfaces

- **Tally:** the embed forwards the host page's path and query to hidden fields, so `?ref=` on a page
  arrives on each submission; webhooks for `FORM_RESPONSE`; API capped at 100 requests a minute; forms
  can be created by API with blocks and settings (`/llmstxt/developers_tally_so_llms_txt`, verified).
  An agent could draft a waitlist or a "what would you pay" form for a bet. Whether a form can be created
  unpublished is **unverified** (the example uses `status: "PUBLISHED"`); if not, creating one is
  publishing and needs the person.
- **Cal.com:** bookings carry metadata (≤50 keys) and `BOOKING_CREATED` webhooks
  (`/websites/cal_api-reference_v2`, verified). For service products a booked call is the conversion;
  the ref rides in metadata through the Booker embed.
- Objects: surface, outcome, person/company.
- Tract no longer builds: forms, booking.

## 12. Outside execution

- **Playwright (local)** stays the default for signing up to a rival's product or recording a demo
  (round one). Free, runs on the founder's machine.
- **Stagehand** adds `extract` with a schema and `observe`, with a trace id on each call. Its v4
  caching works only with Browserbase's hosted browsers; local runs re-run inference every time
  (`/browserbase/stagehand`, verified). For a founder, that's a hosted dependency for a cache.
  Rejected as default, fine as an agent's choice.
- **GitHub PRs** remain the one delivery vehicle Tract owns for anything that lives in a repo (site
  copy, `llms.txt`, structured data, registry metadata). A merge is the approval. A PR to somebody
  else's repo (an awesome-list, a directory) is outbound: the agent prepares the branch, the person
  opens the PR.

## 13. Rejected, with reasons

| Option | Why not |
|---|---|
| X API posting | $0.015 a post and $0.20 a post with a URL (pay-per-use, docs disagree on the first figure) ([docs.x.com](https://docs.x.com/x-api/getting-started/pricing)); the intent URL already opens a ready post for free, and posting would break ADR 0001 |
| LinkedIn posting API | Needs the Share on LinkedIn product and `w_member_social`, per app ([Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api)); the share URL does the job and keeps the person posting |
| Reddit Data API from Tract | Free tier non-commercial; Tract is commercial; App Review for anything else (secondary sources). The submit prefill (round one, unverified) is enough |
| Product Hunt API | No commercial use by default; no post creation (round one, verified again) |
| Bing AI Performance as an automated reading | Not in the API as far as found; a person can paste the number |
| `gbstats` through Python | A second runtime to maintain; the formulas are small and MIT |
| Stagehand caching, Browserbase | Hosted dependency for a cost local Playwright doesn't have |
| Resend or Typefully with `send` or a publish time | Sending; only the draft form fits |
| Building a rank tracker or crawler | GSC, DataForSEO and Firecrawl exist; Tract would maintain all three badly |
| changedetection.io as default | Another service to host; Firecrawl or a plain fetch covers the same claims. Fine as an agent's choice |
| Canva as the default renderer | Plan requirements are unclear; Satori from code works for everyone |
| Paid AI-visibility suites (Profound, Peec) | Not checked this round; DataForSEO gives the raw answers for cents. Worth a look only if sampling proves too noisy |

## 14. How the pieces compose

One loop, with each step owned by someone else except the parts in bold:

1. Exa Monitors and HN find people asking; they arrive as signals with URLs. **Tract ties them to a bet.**
2. An agent writes copy; **Tract checks it against facts, including url claims that can now go stale.**
3. Canva or Satori renders it from the approved words; **Tract holds the approval.**
4. It lands as a Gmail thread draft, a Resend draft or a Typefully draft. **The person sends.**
5. Links carry the ref as `ref`, `utm_content`, `client_reference_id`, `reference_id` or
   `checkout[custom][ref]`. **Tract's ref table picks the spelling.**
6. Revenue and retention come back through Stripe or Polar metadata, or one HogQL query in the
   founder's PostHog, read over a **trusted read-only connection.**
7. **Tract records the outcome by ref and judges it with GrowthBook's formulas and the founder's own
   prior.**

What Tract owns at the end: the ref table, the read-only grant, the url anchor's quote and hash, the
ported test with the founder's prior, and the outcome record. That matches round one's "own only
verification, the outcome record, the decision record and context delivery" and puts concrete pieces
under it.

## 15. Open questions

1. Should a connector grant trust a vendor read-only mode (PostHog header, Stripe agent key) over the
   name filter, and how does the person see the difference?
2. Does writing the ref as `utm_content` break founders who already use UTM parameters?
3. Do drafts in Resend and Typefully go through a Tract adapter that can't set the send flag, or through
   the agent with the name filter only?
4. Where do url-claim readings live: SQLite by machine (ADR 0002), with only the quote in `.tract`?
5. What's the smallest sample of AI answers that gives a stable reading, and is that affordable per
   product per week?
6. Before 11 January 2027: what does Tract tell founders whose Stripe connection uses a restricted key?

## Sources checked this session

Context7: `/websites/stripe`, `/websites/posthog`, `/growthbook/growthbook`, `/websites/firecrawl_dev`,
`/websites/exa_ai`, `/websites/remotion_dev`, `/vercel/satori`, `/websites/developers_google_webmaster-tools`,
`/ahonn/mcp-server-gsc`, `/websites/dataforseo_v3`, `/websites/polar_sh`, `/websites/lemonsqueezy`,
`/websites/developer_paddle`, `/websites/resend`, `/websites/cal_api-reference_v2`, `/websites/cal`,
`/plausible/docs`, `/llmstxt/developers_tally_so_llms_txt`, `/browserbase/stagehand`, `/websites/r_jina_ai`,
`/websites/tavily`, `/websites/developers_google_workspace_gmail_api`, `/dgtlmoon/changedetection.io`,
`/websites/modelcontextprotocol_io_specification_2026-07-28`.

Pages: [docs.stripe.com/mcp](https://docs.stripe.com/mcp) (full tool list, read directly). Web search
(secondary, marked where used): Typefully, Buffer, Reddit terms, X pricing, LinkedIn Posts API, Bing AI
Performance, Jina rate limits, GitHub search limits, DataForSEO pricing, Canva autofill plans, Product
Hunt terms, gbstats ports.

Not checked: Umami's API, Plausible's UTM dimensions (Plausible's Stats API v2 itself is verified: 600
requests an hour), Browserbase pricing, Paddle hosted-link parameters, Cal.com hosted-link metadata,
whether Tally forms can be created as drafts, Typefully's publish fields.
