# Market & Pattern Scout: Tract (researched 2026-12-08)

Caveats: Reddit cannot be fetched by this agent's tools (blocked), and Indie Hackers returned 403, so quotes come from HN (Algolia API), search snippets of IH threads, and Substack. Prices come from vendor pages where fetched, otherwise aggregators (marked).

## 1. Closest alternatives

| Tool | What it does | Price | Shortest path to a first real result | What it doesn't do that Tract does |
|---|---|---|---|---|
| **coreyhaines31/marketingskills** (github.com/coreyhaines31/marketingskills) | 53 markdown skills for Claude Code/Codex/Cursor: copywriting, cro, ab-testing, launch, pricing, free-tools, analytics, etc. 65.1k stars (fetched 2026-12-08). | Free, MIT | `npx skills add coreyhaines31/marketingskills` or `/plugin marketplace add`; then ask Claude for copy. First result is a draft, not a number. | No state, no file of truth, no facts tied to code, no previews, no results loop. It's advice. It's the default thing a Claude Code solo dev already has installed. |
| **Lovable Grow** (lovable.dev/grow; launched 2026-10-14, SEO tab 2026-05-18) | "Set a goal and Lovable does the work with you": ordered growth plan, SEO/AI-search review with one-click fixes, community posts, Google Maps, Google/Meta ads. Analytics tab shows "visitors by channel". Memory of "what you've tried, and what you've learned". | Lovable credits; ad spend billed by Google/Meta. Plan gating unstated on page. | Inside the builder: state a goal, approve a card, campaign launches. Fastest path to a moving number of anything here, because the site, hosting and analytics are already the same product. | Only for apps built on Lovable. Approval model is the same as Tract's ("Every campaign and every change opens a card ... before you approve", "Campaigns are created paused"). No A/B testing mentioned. No multi-product portfolio, no claims proven against code. |
| **Okara AI CMO** (okara.ai; launched beta Dec 2025) | 10+ agents draft SEO, GEO, content, social, Reddit/HN replies "for you to review before publishing". | Free tier; paid quoted variously $20, $66, $99/mo (aggregators disagree). | Sign up, paste URL, get drafts. No documented indie case study with measured traffic/sign-ups/revenue. | No code awareness, no results tied to links, "no public API and no MCP server" (thatmarketingbuddy review). PH reviewer: "appears to be an Anthropic wrapper using an outdated model. You'll get better results with Claude Pro". |
| **DataFast** (datafa.st, Marc Lou) | Web analytics with Stripe revenue attribution: revenue per channel, per referrer, per X post. Has guides for Lovable, Bolt, v0, Replit. | From $9/mo, 14-day trial (SourceForge listing; not verified on vendor page) | Add script, connect Stripe, pass cookies to checkout metadata (or redirect for Payment Links). A PH commenter: setup "literally takes only 5 minutes". Then "Each tweet shows its attributed Stripe revenue." | Measures only. No copy, no proposals, no approvals, no experiments, no fact-checking. This is the bar for "see a number move". |
| **PostHog Experiments / Vercel Web Analytics / Plausible** | Measurement + A/B infra | PostHog: flags+experiments free to 1M requests/mo. Vercel Hobby: 50k events/mo, custom events Pro-only, Hobby non-commercial. Plausible: $9/mo for 10k pageviews, no free plan. | Script tag, minutes. | No idea what to change; no copy; no tie between a copy change and its result unless you wire it. |
| Also in the space | Typefully (X/LinkedIn scheduling, free 10 posts/mo, Creator ~$99/yr, Business ~$20/mo per set, aggregator data); Claude Code GTM plugins (manojbajaj95/claude-gtm-plugin ~200-400 installs, gtm-cofounder, Plugin GTM with 29 MCP tools, craft-gtm-mcp). None show traction. | | | |

## 2. Complaints (quotes, no names)

Solo dev marketing:
- "A business needs distribution and that's a completely different skill that most of us never learned." HN 2026-04-17 https://news.ycombinator.com/item?id=47807956
- "getting it in front of people who need it, is very difficult especially when you are not spending money on it." HN 2026-12-05 https://news.ycombinator.com/item?id=50772504
- "My own startup attempt failed in part because we couldn't play the marketing game." HN 2026-12-05 https://news.ycombinator.com/item?id=50774130
- "What nobody seems to be addressing is the distribution problem that creates." (on AI making building cheap) HN 2026-02-24 https://news.ycombinator.com/item?id=47138514
- "all of this in addition to the marketing, running a business, and developing the product" HN 2025-05-20 https://news.ycombinator.com/item?id=44039152
- "Sales/marketing is a difficult challenge for solo developers since there's no leverage." HN 2023-03-07 https://news.ycombinator.com/item?id=35052104
- IH "Solo dev here, nobody using my app": building part is fine, marketing is the problem; tried HN, PH, IH, Reddit: "some karma, some upvotes, almost no downloads" (via search snippet) https://www.indiehackers.com/post/solo-dev-here-nobody-using-my-app-how-do-you-actually-do-marketing-4e4bfad079
- IH: "0 MRR, 3 users, months of building" https://www.indiehackers.com/post/0-mrr-3-users-months-of-building-heres-what-happens-when-you-build-a-saas-and-forget-to-market-it-5528a64f97
- What worked for one founder: "crickets until I started cold DMing people venting about marketing overload on X and Reddit" (IH snippet)

AI marketing tools:
- "driving zero revenue or new users"; "most of these tools aren't doing anything magical"; "It doesn't have context. It doesn't have judgement."; would "make you bang average and amplify your newfound average-ness." Substack "AI CMOs are a scam", 2026-05-05 https://hypepartners.substack.com/p/ai-cmos-are-a-scam
- "Okara appears to be an Anthropic wrapper using an outdated model." PH review https://www.producthunt.com/@davidgstr/reviews
- HN skeptic: having seen many AI-generated ads, skeptical "AI is actually improving marketing metrics" https://news.ycombinator.com/item?id=46290932

A/B on low traffic:
- "with low traffic of a B2B SaaS it takes months to reach conclusions." HN 2022-03-17 https://news.ycombinator.com/item?id=30713936
- "Instead of A/B testing, why not try and figure out why the traffic is so low on the landing page?" HN 2021-01-01 https://news.ycombinator.com/item?id=25605148
- "foolish to even bother A/B testing such minor elements at 100 hits/day." HN 2014 https://news.ycombinator.com/item?id=7289094
- IH: "You don't have the traffic to get meaningful or significant results in a reasonable amount of time. You're better off doing Qual research most of the time." https://www.indiehackers.com/post/how-important-is-a-b-testing-32b713b96c
- Tunguz (2016-05-16): 3% baseline, detect 20% change at 90% confidence = 12,000 visitors per arm, 24,000 total; early SaaS takes "months or even quarters". https://tomtunguz.com/ab-testing-saas/

## 3. Shortest shipped path install -> real number moved

- DataFast: script + Stripe connect, ~5 min (user claim), then revenue per channel and per X post. Shows the number, not the change that caused it.
- Lovable Grow: zero install for Lovable users; approve a paused campaign, see visitors by channel in the same app. Paid ads move a number in hours, which is why it's the fastest "moved" path, but it costs ad spend.
- Stripe Payment Links natively accept utm_* and client_reference_id (returned on redirect / in checkout.session.completed). https://docs.stripe.com/payment-links/url-parameters
- Nobody found ties "this specific copy change I approved" -> "this number". DataFast is per-referrer/post; Lovable is per-channel. The per-change link (ref per copy) is Tract's unique piece, but only if a number shows up at all.

## 4. Low-traffic reality

Traffic (bigideasdb, 740 SaaS, via search snippet; methodology unpublished, page rate-limited on fetch):
- < $100 MRR: median ~280 visitors/month
- $100-1k MRR: ~1,348/month
- $1k-5k: ~5,742; $10k-50k: ~10,800
https://bigideasdb.com/how-much-traffic-does-a-saas-need
Databox: median SaaS site ~4,120 sessions/mo (bigger, not indie).

Sample size (my calc, two-sided 95%, 80% power, n/arm = 7.84*(p1q1+p2q2)/(p2-p1)^2):
| Baseline -> variant | per arm | total | months @280/mo | months @1,348/mo |
|---|---|---|---|---|
| 2% -> 2.4% sign-up (+20%) | ~21,100 | ~42,200 | ~150 | ~31 |
| 2% -> 3% (+50%) | ~3,800 | ~7,600 | ~27 | ~5.7 |
| 2% -> 4% (+100%) | ~1,140 | ~2,300 | ~8 | ~1.7 |
| 0.5% -> 1% paid (+100%) | ~4,700 | ~9,300 | ~33 | ~7 |

Verdict: for Tract's buyer (0 results, likely < $100 MRR), a 95% A/B on sign-ups or payments is not reachable in weeks; on payments it isn't reachable before the 2027-02-01 deadline at all. Only doubling-size changes, at >1k visits/mo, finish in ~2 months. "Race two versions" should not be framed as statistics. Useful reframes: sequential before/after with a stated rule, bandit to the leader, or racing *channels/posts* (which differ 10x, not 20%) rather than headline variants.

## 5. Distribution

- Claude Code official plugin marketplace (anthropics/claude-plugins-official) is pre-registered in /plugin > Discover: "default distribution". ~222 entries June 2026, ~315 Oct 2026. https://code.claude.com/docs/en/discover-plugins ; https://claudemarketplaces.com/plugins/anthropics-claude-plugins-official
- marketingskills spread as a plugin/skills repo to 65k stars: the format that wins for this buyer is a repo you `/plugin marketplace add`, not a SaaS.
- claudemarketplaces.com (independent, 12.5k+ MCP servers), skills.sh, claudeskills.info, tessl registry all mirror GitHub skills automatically.
- Official MCP registry: 39k-53k entries by Oct-Nov 2026 (third-party counts). Saturated; listing alone ≠ discovery. https://apitracker.io/mcp-statistics/2026-11-01
- Awesome lists: hesreallyhim/awesome-claude-code; subinium/awesome-claude-code requires 1,000+ stars.
- What spreads: public proof pages. TrustMRR (Stripe-verified revenue pages) + Unicorne leaderboard (fastest growing, re-ranked hourly) by Marc Lou spread on X/PH because every listed founder shares their own page. Free tools: Clearbit says free tools were "single largest source of inbound leads"; one founder 60-70% of traffic from free tools via Google.
- Tract's natural share surface: a public "proof" page per product (claims verified against code + numbers by link), the same mechanic as TrustMRR.
