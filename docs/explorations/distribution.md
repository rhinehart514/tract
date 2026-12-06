# Exploration: distribution

Explored with [the method](../exploration.md). Section 3 of [the product map](../product-map.md), done as
one of nine parallel explorations. It builds on [research.md](./research.md) and
[research-opportunity.md](./research-opportunity.md) and doesn't repeat them. Nothing here is a roadmap.

Claims are marked **verified** (file or source), **assumption** or **speculation**.

## The finding, in short

Distribution for a small software business is mostly not a sending problem. It's a problem of being
present, accurately, in the places buyers and their agents already look: search results, AI answers,
directories, registries, communities and partners' pages. Most of those places are reached by files a
person deploys (pages, structured data, a registry manifest, a listing) or by one post a person makes in
a thread where someone asked. ADR 0001 already allows the first kind: "every outbound adapter ends in the
person's hands … or writes to the repo." So the main way distribution scales inside ADR 0001 is
**distribution as files in the repo, shipped when the person merges**, with every sentence backed by a
checked fact. Sending more messages is the weakest path, the one with the most evidence against it, and
the one ADR 0001 rightly blocks.

## Present reality

Checked in the code this session:

- **Six channels, each with hard limits and delivery links:** email, post, page, listing, hero, note
  (`src/core/channels.ts`). *Verified.* Email opens a Gmail compose URL; a post opens the source thread,
  X's intent URL or Bluesky's compose URL; a listing opens the directory's URL; page and hero have no
  delivery link because they publish into the repo (`publishAsset`, `src/truth/assets.ts`). *Verified.*
- **The post limit says Bluesky stops at 280.** Bluesky's limit is 300 graphemes
  ([bsky-docs intent links](https://github.com/bluesky-social/bsky-docs/blob/main/docs/advanced-guides/intent-links.md),
  via Context7). Small, but the comment in `channels.ts` is wrong. *Verified.*
- **Refs are per piece of copy, added to every link** (`tagLinks`, `src/core/ref.ts`). Nothing stores a
  result against a ref; the `results` table is gone (research-opportunity.md). *Verified.* So Tract can't
  say which channel or surface produced a signup.
- **Surfaces are typed on the board:** owned, programmatic, external, machine, embedded, generated,
  human, emergent, with an `agentReadable` flag (`src/core/types.ts`). The "Where" lane holds surfaces and
  partners; partners have three states, "Not contacted / Talking / Working together"
  (`web/src/views/story/plain.tsx`). *Verified.* These are descriptions. Nothing builds, checks or measures
  a surface except a reading an agent records by hand.
- **`~/.tract/you.tract` lists the channels and communities you post in** (`src/truth/portfolio.ts`), and
  the `ship` prompt suggests one launch post per change (`src/mcp/prompts.ts`). *Verified.*
- **No cadence or frequency limit exists.** ADR 0001 mentions "override a cooldown", but no cooldown is in
  the code. *Verified* (searched `src`).
- **Nothing runs on a schedule and nothing writes `llms.txt`, a sitemap or structured data.** *Verified*
  (searched `src` and `web/src`).

## The problem space

What founders want from distribution, from first principles: the right buyer meets the product at the
moment they're deciding, sees something true, and has one easy next step. Everything else is a means.

The jobs underneath:

1. **Know where buyers look.** Which searches, AI questions, communities, directories, marketplaces and
   partners' audiences. Research covers part of this.
2. **Be present there.** Pages, listings, registry entries, a profile, a post, an integration.
3. **Stay accurate there.** Prices, features and comparisons change; listings and pages drift.
4. **Earn the right to be there.** Communities and platforms punish self-promotion; search punishes
   pages made for ranking.
5. **Know what worked.** Attribution by surface and channel, not only by piece of copy.
6. **Keep it going without the founder.** Most small products lose distribution because the founder
   stops posting, not because a channel failed (assumption).

The channel landscape, by what Tract could do within ADR 0001:

| Channel | How it's reached | Fit with "Tract never sends" |
|---|---|---|
| Own site, SEO pages, structured data | Files in the repo, deployed by the person's CI | Native: writes to the repo |
| AI answers (ChatGPT, Perplexity, Gemini, Claude) | Indirect: own pages, third-party mentions, Bing's index | Native for own pages; checking answers is a read |
| Agent and MCP registries, Claude and ChatGPT directories | A manifest in the repo, a CLI or portal submission | Manifest native; submission is a person's step |
| Directories and marketplaces | Mostly web forms, few APIs | A prepared listing plus "Open the directory" (exists) |
| Communities (Reddit, HN, Discord, Slack) | A person posts or replies | A compose link or the thread (partly exists) |
| Social posts | Intent URLs | Exists for X and Bluesky |
| Outbound email | Gmail drafts, one at a time | Exists; volume capped by design |
| Partners and affiliates | Agreements, partner links | Partner links are files or API reads; asks are drafts |
| Referrals inside the product | Code in the product | Native: a coding agent builds it |
| Paid ads | Ad platform accounts | Read via connectors; launching spend is a person's step |

## What conventional practice gets wrong

- **Channels as campaigns.** A launch is a burst, then the listing and the page rot. In an abundant-
  execution world the work is keeping hundreds of small surfaces accurate, continuously.
- **Volume as the lever.** Cold email tools and social schedulers sell more sends. The scarce thing is the
  buyer's trust and the founder's domain, which is what ADR 0001 protects. Sending tools were built for
  the world where writing was expensive; now writing is free and attention is the constraint.
- **SEO and AI visibility as separate disciplines with separate tools.** Both reward the same thing: a
  page that answers a real question with checkable facts, and other sites saying the same. Tract already
  has the checkable facts.
- **Directories as a one-off checklist** bought from a listing service. They're actually a set of
  external claims about the product that go stale.
- **Attribution by vendor dashboard.** Each channel reports itself; nobody joins a surface to its
  results.
- **Distribution decided apart from the product.** In-product referral loops, integration pages and
  public changelogs are the cheapest channels for a technical founder, and they live in code, where a
  coding agent can build them in the same PR as the feature.

## Ideas by horizon

Each idea: what the person experiences, what the agent does, what participates, the value, and what it
opens up.

### H1: make what exists good

**1. Delivery links for every community channel.** *Near-term:* `channels.ts`. Add Hacker News
(`news.ycombinator.com/submitlink?u=&t=`, assumption: widely used, not checked this session), Reddit per
subreddit (`reddit.com/r/<name>/submit?title=&url=`, an old Stack Overflow answer and a 2025 help post
show it works; [source](https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/32410196/is-there-a-way-to-submit-a-text-post-on-reddit-via-a-url),
unverified against Reddit docs), LinkedIn's share URL, and fix Bluesky to 300. The person sees "Open in
r/SaaS, ready to post" under approved copy. Each subreddit becomes an entity with its own rules
(self-promotion allowed? which day?) kept as a strategy rule scoped to that channel. Value: fewer minutes
per post and fewer bans. Opens: per-community rules that carry across products.

**2. A ref per surface, not only per piece of copy.** *Near-term:* `ref.ts`, board node ids, readings.
Today a ref is the copy's id. If every surface card also gets a short ref (a directory listing, a partner
page, a registry entry), its links carry it, and a reading can be filed against the surface. The person
sees visits and signups on each "Where" card. Value: the first real answer to "which places work". This
needs somewhere for results to land, the same gap research-opportunity.md found.

**3. Cadence limits per channel and community.** *Near-term:* the copy checks. "You posted in r/SaaS 6
days ago; its rule is once a month" becomes a hard check on approval, overridable with a reason like the
existing word limits. Value: protects the founder's reputation, the asset ADR 0001 names. This is the
"cooldown" ADR 0001 already describes but the code never built.

**4. Listings that stay true.** *Near-term:* the listing channel, `claimsUsed`, the verification engine
from research-opportunity.md. A listing is copy with facts in it. When a fact goes stale (price changed in
`pricing.ts`), every published listing using it is flagged with the directory link and the corrected text.
The person sees "4 listings still say $19". Value: no other listing tool can see the code. Opens: the
same mechanism for partner pages and AI answers.

### H2: change how distribution is experienced

**5. Distribution as files, shipped by merge.** *Near-term:* `publishAsset`, the page channel, a
coding agent, the person's CI. The agent writes, as files in the product repo: answer pages for the
questions buyers ask (from signals), comparison and alternative pages backed by dated snapshots of the
rival's page, integration pages, a public changelog linking each line to the ask it answers, structured
data, `llms.txt`, and an IndexNow ping in the deploy step. The person reviews one PR and merges. Every
sentence on every page carries a fact or a quote; unbacked sentences fail `tract ci`. Value: dozens of
surfaces kept current with one decision a week. Opens: the same PR flow for registry manifests and
directory listings. Evidence for: IndexNow accepts up to 10,000 URLs per POST and Microsoft recommends it
for Bing ([indexnow.org FAQ](https://indexnow.org/faq)). Evidence against is in the risks section.

**6. Products as things agents can find.** *Near-term:* the `machine` surface type, `agentReadable`, a
coding agent. For a product with an API or MCP server, the agent writes the `server.json` and the npm
`mcpName` field, and the person's CI runs `mcp-publisher publish`
([official quickstart](https://modelcontextprotocol.io/registry/quickstart)). Namespace ownership is proven
by GitHub login or a DNS TXT record; no human review is documented
([apitracker guide](https://apitracker.io/guides/official-mcp-registry-publishing), secondary). Claude's
connectors directory and ChatGPT's app directory take separate submissions with review
([claude.com submission docs](https://claude.com/docs/connectors/building/submission),
[OpenAI](https://openai.com/index/developers-can-now-submit-apps-to-chatgpt/)). Tract prepares both
listings from checked facts and opens each portal. The person sees one card per registry with its status.
Value: a channel that barely existed two years ago, where small products aren't yet outspent. Opens:
"agents recommending agents" as a measurable surface.

**7. AI answers checked for truth, not only mentions.** *Near-term for the check, speculation on
terms:* a scheduled read, the facts, the board. The agent asks answer engines the questions buyers ask,
records whether the product is named, which pages were cited, and whether what's said matches the facts.
Wrong claims become page fixes in the next PR. The person sees "Perplexity says you have no free plan;
you do. Fix ready." Value: AI referrals are small (about 1% of visits in Conductor's 2026 benchmark,
[Search Engine Land](https://searchengineland.com/ai-1-traffic-mostly-chatgpt-464653)) but convert
better in most studies, and wrong answers cost trust invisibly. Opens: a dated public record of what AI
says about the product, a distribution surface in itself.

**8. Replies where people asked.** *Partly exists:* post delivery already opens the source thread
(`channels.ts`). Extend it: when a commit closes a grouped ask (research.md), the agent drafts one reply
per thread, filters by recency and each community's rules, and the person walks them in catch-up, one
Enter per thread opening the thread with the reply on the clipboard. Value: the highest-intent channel a
small product has, and the one where automation is most resented, so the person's hand on each post is a
feature.

**9. Partners as cards that work.** *Near-term:* partner nodes, Dub's partner API (Advanced plan and
up, [docs](https://dub.co/docs/api-reference/partners/create-link.md)) or any link tool read via a
connector. Each partner card holds the partner's link, its readings and the partner page about you (a
listing that stays true, idea 4). The agent drafts the ask, the integration page and the co-marketing
post. Value: partners and integrations are how many small B2B tools get their first hundred users
(assumption). Opens: partners across a portfolio, idea 12.

### H3: expansion

**10. A channel record across the portfolio.** *Longer-term.* Needs the outcome record from
research-opportunity.md, keyed by surface and channel as well as by copy. Product 101 starts with a
proposed "Where" lane: the directories, communities, registries and page types that worked for its
nearest sibling, with what each cost in founder minutes. First step: idea 2.

**11. Shared knowledge of channels across founders, without people.** *Longer-term, speculation.*
Per-directory and per-community rows: acceptance, rules, typical results in bands, last checked. Directory
rules and registry requirements are the same for everyone, so this is the least sensitive data to share.
Needs a hosted layer and opt-in. First step: keep channel rules as data in `you.tract`, shaped so they
could be shared.

**12. Portfolio cross-distribution.** *Longer-term.* Product A's changelog, onboarding or docs
mentions product B where the buyer overlaps; one partner deal covers several products. Needs structured
audiences (research-opportunity.md) and care with consent: "shared relationships" in the product map
means legitimate overlap, not mailing one product's users about another. First step: the agent proposes
cross-links as page edits in a PR, nothing more.

**13. Tract's public pages as a distribution channel for its users.** *Longer-term, speculation.* The
opt-in "facts checked against code" page from research-opportunity.md, plus each product's verified
registry and directory status, could form an index of small products whose claims are checked. That is
a directory, and a reason for an AI answer engine to cite a product. Needs many products and a hosted
layer. First step: one product's public facts page, measured for citations.

## Across scales

| Scale | What distribution needs | What Tract does |
|---|---|---|
| 1 person, 1 product | First 100 users; communities and replies; a site that answers | Ideas 1, 3, 8: fewer minutes per post, no bans |
| 1 person, 10 products | Surfaces kept true without attention; which channels to keep | Ideas 4, 5, 2: one PR a week per product, a ref per surface |
| Small team, 100 products | Channels chosen from evidence; batch approval | Ideas 10, 6, 12; approval per template and per batch |
| Ecosystem | Shared channel knowledge; being cited by agents | Ideas 11, 13 |

At 100 products the person's yes can't be per item. The method already allows a yes "per item, per
batch, per template, or by merging a PR". The distribution answer is: page templates approved once,
facts checked on every render, and a merged PR as the yes for that batch. Community posts stay per item
at every scale.

Beyond software repos (`checkStartable` requires code, `src/truth/start.ts`): a local service, a course
or a physical product distributes through Google Business Profile, marketplaces (Etsy, Amazon, app
stores) and reviews. Their "repo" could be a site repo or a `.tract` with no code. Most marketplace
listings have APIs (assumption), which would make "listings that stay true" stronger there than for
software.

## Interactions with other domains

- **Portfolio:** owns the channel record (idea 10) and cross-distribution (12). Distribution's best
  data is portfolio data.
- **Overview:** shows only what moved: a surface that stopped producing, a listing gone stale, a
  community rule about to be broken.
- **Research:** finds where buyers ask and what they ask; Distribution answers there. Research's
  grouped asks are Distribution's highest-intent inventory. The "rival changed" check also drives
  comparison pages.
- **Strategy:** the audience decides the channel. A bet's stop rule should name the channel it depends
  on, so a dead channel reopens the bet.
- **Creative:** writes the words; Distribution adds the limits, cadence and delivery link per place.
  The split already exists as channel versus copy.
- **Revenue:** outbound is a Revenue motion here, capped to drafts. Partners and affiliates sit between
  the two.
- **Customers:** referrals, reviews and in-product sharing are distribution built in code. Happy
  customers asked for a review on G2 or a directory is a Customers action with a Distribution result.
- **Experiments:** channel tests are the cheapest experiments (two directory blurbs, two page titles),
  but samples are tiny. Forks (ADR 0008) can hold different "Where" lanes.
- **Performance:** needs results per surface. Without a store for results by ref, Distribution can't be
  judged at all. This is the most important dependency.

## External capabilities found

| Capability | What it gives | Source |
|---|---|---|
| MCP Registry, `mcp-publisher` | Publish from CI with GitHub or DNS ownership proof; metadata only | [modelcontextprotocol.io](https://modelcontextprotocol.io/registry/quickstart), verified |
| Claude connectors directory | Automated policy scan, Community listing, optional Verified review | [claude.com](https://claude.com/docs/connectors/building/submission), verified |
| ChatGPT app directory | Submission with review | [openai.com](https://openai.com/index/developers-can-now-submit-apps-to-chatgpt/), verified |
| IndexNow | Up to 10,000 URLs per POST; Bing, Yandex, Naver, Seznam, Yep | [indexnow.org](https://indexnow.org/faq), verified; ChatGPT's use of it unverified |
| Bluesky intent | `bsky.app/intent/compose?text=`, 300 graphemes, person confirms | bsky-docs via Context7, verified |
| Reddit submit prefill | Title and URL per subreddit | Old Stack Overflow answer, unverified |
| Product Hunt API | No post creation; no commercial use | [Product Hunt forum](https://www.producthunt.com/discussions/399-api-support), [v2 docs](https://www.producthunt.com/v2/docs), verified |
| Dub Partners API | Partner links and enrollment; Advanced plan; Dub has an MCP server | [dub.co docs](https://dub.co/docs/api-reference/partners/create-link.md), verified |

## Contradictions and risks

**Evidence against my favorite idea (distribution as files, idea 5):**
- Google's scaled content abuse policy targets many pages generated "for the primary purpose of
  manipulating Search rankings", whether made by people or AI, enforced by algorithm and manual action
  ([Google, March 2024](https://developers.google.com/search/blog/2024/03/core-update-spam-policies)).
  Pages from templates across 100 products under one owner look like exactly that, whatever their facts.
  Reports that Google now judges networks of sites, not pages, are unverified
  ([CMSWire](https://www.cmswire.com/digital-experience/googles-new-ai-spam-detector-judges-networks-not-pages-high-ai-sites-are-already-slipping/)).
- `llms.txt` is mostly unread: 97% of about 38,000 valid files got no requests in a month
  ([Ahrefs](https://ahrefs.com/blog/llmstxt-study/), a vendor study). It shouldn't be sold as a feature.
- AI referrals are about 1% of visits, and Google organic still drove 27 times the conversions of all
  LLMs combined in one study (Search Engine Land, cited above). AI visibility is real but small for now.
- So the idea holds only with a cap: a page exists only when a fact and a real ask are behind it. That
  cap is also what keeps it honest.

**Other contradictions:**
- **ADR 0001's letter versus its spirit.** A merged PR that deploys 40 pages, or CI that publishes to a
  registry, does reach the world. The ADR permits "writes to the repo", and the method names merging as a
  form of yes. But a PR of 40 pages reviewed in 30 seconds is a weaker yes than one email. The risk
  ADR 0001 guards against (irreversible, reputation-bearing) is lower for pages, which can be taken down,
  than for posts and email. Pages are reversible; posts aren't. That difference should be explicit.
- **Communities are where small products find first users and where automation is least welcome.**
  The more Tract helps, the more its users' posts look alike to moderators (assumption).
- **Platforms close their write APIs.** Product Hunt has no post creation, and Reddit's API terms
  restrict commercial use (assumption, from research-opportunity.md). Intent links and the person's own
  hand are the stable interface; that happens to be what ADR 0001 asks for.
- **No measurement.** Without results by ref, every distribution idea is unjudgeable. AI answers often
  send no referrer, so even refs undercount.
- **Runs only while the laptop is awake.** AI-answer checks and listing checks want a schedule.
- **Surface and channel are two words for nearby things** (surface: where someone meets it; channel: how
  copy is delivered). Keep both; they're different. But a "listing" is both, which may confuse.
- **Blind spot: paid.** Tract has nothing for paid acquisition, and for solo founders that may be
  correct. For a studio with 100 products, budget allocation across products is a Portfolio question
  Tract can't answer without spend data.

## Questions

**Decisions for Jacob:**
1. Is a merged PR the person's yes for pages, structured data and registry manifests that CI deploys?
   If yes, ADR 0001 should say so, and say that posts and email stay per item.
2. May a yes be given per template for a batch of listings or pages, with facts re-checked on each
   render?
3. Do AI-answer checks run on a schedule, and where (the person's GitHub Actions, or a hosted layer)?
4. Do channel and community rules live in `you.tract` (git, shareable later) or in SQLite?
5. Do products without a code repo get a `.tract` (same question as research-opportunity.md)?

**Questions only evidence can answer:**
- Do pages generated from checked facts rank and get cited, or get treated as scaled content? Test on one
  product with 10 pages, against 10 hand-written ones, for 8 weeks.
- Does a ref per surface produce enough results to rank surfaces for one founder's products?
- Do registry and directory listings for MCP servers bring users, or only other developers?
- How often are AI answers wrong about a small product, and does fixing the page change the answer?
