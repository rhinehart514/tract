# Exploration: creative

Explored with [the method](../exploration.md). Section 4 of [the product map](../product-map.md). Builds on
[research.md](./research.md) and [research-opportunity.md](./research-opportunity.md). This is one explorer's
view, written in parallel with eight others. It proposes no roadmap.

Claims are marked **verified** (with a file or URL), **assumption**, or **speculation**.

## The short version

Tract's creative capability today is a text editor with an unusually strict proofreader: every word that goes out
is checked against facts the code proves, and nothing leaves without a person's yes. That proofreader is the
rare part. Most of the creative domain (pages, images, video, variants, collateral) is now cheap to generate,
and what stays scarce is three things: whether it's true, whether it's good, and whether anyone sees it.

The strongest direction I found: treat every market-facing asset as something rendered from approved words and
verified facts, so the truth check covers images, pages and video, not just text. The strongest risk: the
person's yes becomes the bottleneck the moment generation gets cheap, and Tract has no measure of quality,
only of truth.

## Present reality

What exists, read in the code:

- **Six kinds of copy**: hero, pricing, page, post, email, changelog (`ASSET_KINDS`, `src/core/types.ts`,
  verified). Each maps to a channel with hard limits and soft craft checks (`src/core/channels.ts`, verified).
  The `listing` channel exists, but no copy kind uses it, so a directory listing can't be kept as copy
  (verified: `ASSET_CHANNEL` in `src/core/types.ts`).
- **One check function** for everything that goes out: channel limits, facts used, numbers backed, names known,
  buyers' words, possible contradictions, strategy rules, craft (`checkCopy`, `src/core/checks.ts`, verified).
  It's pure, so the app shows the same verdict while typing that the server enforces.
- **Facts are found in text by citation, by figure, word for word, or by paraphrase** (40% of a fact's words in
  one sentence) (`claimsUsed`, `src/core/claimtext.ts`, verified). Contradiction is a negation heuristic that
  only asks a person to look.
- **An agent only suggests** (`suggestAsset`); a person accepts, edits and approves; approval binds to a hash of
  the exact words and recipient (`src/truth/assets.ts`, verified). A fact the code doesn't back can't be
  overridden; a length limit can, with a reason.
- **Publishing writes markdown** (`# title` plus body) to one file in the repo and refuses to overwrite words
  Tract didn't write (`publishAsset`, verified). Nothing confirms the site actually reads that file or that
  the words are live. **Posts and emails** are delivered by the person through compose links
  (`src/core/compose.ts`, verified).
- **Copy that's out and states a stale fact** becomes a blocking alert (`src/canvas/coherence.ts`, verified)
  and a red in `tract ci` (`src/canvas/gtmchecks.ts`, verified).
- **Shipped work becomes announcements**: unannounced commits are read from git (`src/truth/shipped.ts`), and
  the `ship` prompt drafts a changelog entry, a launch post and hero or pricing edits (`src/mcp/prompts.ts`,
  verified).
- **Links carry the copy's id as `?ref=`** (`src/core/ref.ts`, verified), but results by ref have nowhere to
  land since the `results` table was dropped (research.md, verified there).
- **No images, video, design tokens, variants or tests exist** for copy. "Pages" in `src/truth/pages.ts` are
  GTM alternatives in the `.tract` file, not web pages (verified).

## The problem space

What founders want from creative work, stated as outcomes rather than tasks (assumption, from the method's
first-principles lens and the products in this portfolio):

1. A buyer who lands anywhere understands in seconds what this is, that it's for them, and what to do next.
2. Everything said in public is true today, not true when it was written.
3. Every place the product appears looks and sounds like the same product.
4. A shipped feature gets seen, by the people who asked for it, without a day of production work.
5. The words improve over time from what buyers did, not from the founder's guesses.
6. None of it takes the founder's week.

The asset types underneath: homepage, pricing, landing pages per audience or use case, comparison pages,
docs and changelog, social and community posts, launch posts, emails, directory and marketplace listings,
app store pages, ads, social cards (OG images), screenshots, product demo video, short clips, one-pagers,
decks, case studies, and text written for AI assistants and crawlers (llms.txt, structured data).

## What conventional practice gets wrong

- **Copy lives apart from the product.** Website builders, CMSs and docs tools store words that nobody checks
  against what the product does. Pricing pages and feature lists drift. Tract's fact checks already fix this
  for text inside the `.tract` file; nothing else on the market does it, as far as I found (assumption).
- **Brand guidelines are PDFs.** They describe rules a person must remember. Tract's strategy rules are
  already checkable (`src/core/rulecheck.ts`, verified), which is the right shape; visual brand has no
  equivalent yet.
- **Production is the expensive step, so teams make few assets and reuse them everywhere.** One hero for every
  audience, one demo video for every channel. With generation cheap, the constraint moved to review and to
  traffic.
- **A/B testing is sold to everyone.** Detecting a 20% lift from a 5% baseline takes about 7,500 visitors per
  variant; many sources say small sites shouldn't run them at all
  ([Convert](https://convert.com/blog/a-b-testing/i-dont-have-enough-traffic-to-a-b-test-now-what/),
  [Optimizely](https://support.optimizely.com/hc/en-us/articles/4410283325325)). Most of a solo founder's
  products will never have that traffic (assumption). Tools that offer ten variants to a page with 300 visits a
  month produce noise that looks like learning.
- **Volume is treated as a strategy.** Google's scaled content abuse policy targets many low-value pages made
  to rank, regardless of whether a person, a template or AI made them
  ([Google Search Central guidance](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)).
  Cheap generation makes this failure easier, not harder.

**What the founder should stop doing:** writing from a blank page; hand-editing the site when a price or
feature changes; making social cards by hand; keeping a brand document nobody checks; announcing ships from
memory; running tests without the traffic to read them.

## Ideas by horizon

### H1: make the current copy loop exceptional

| Idea | Level | Where it stands |
|---|---|---|
| **Copy as data the site imports.** Publish JSON or frontmatter (headline, sub, bullets, facts used, ref) next to the markdown, so a site component renders the hero's fields instead of parsing a markdown file. | Functional | Near-term: `publishAsset` in `src/truth/assets.ts` |
| **Check that published words are live.** After publish and deploy, fetch the production page and confirm the approved text appears. Today "published" means "written to a file", not "on the site". | Functional | Near-term: the website card already holds the real URL (`startSteps`, `src/mcp/prompts.ts`); link checks exist in `tract ci` |
| **Record the facts each piece used, with its ref, at approval.** `claimsUsed` is computed on every check but not stored. Storing it is the first row of the outcome record research.md asks for. | Economic | Near-term: `approveAsset`, `claimsUsed` |
| **Social cards rendered from approved words.** An OG image per page and post, built with Satori from the approved headline and the product's fonts. Because the image is drawn from text that already passed the checks, the image inherits the yes and needs no second review. | Experiential | Near-term: Satori renders JSX to SVG with flexbox and the fonts you pass it; it ignores fonts you don't pass (Context7, `/vercel/satori`) |
| **Listing as a copy kind.** Directory, marketplace and app store text gets the same checks and approval as the hero. | Functional | Near-term: add `listing` to `ASSET_KINDS`; the channel exists |
| **The ship prompt makes the whole pack.** Changelog, post, social card, and the reply to each person who asked for the feature (signals with that theme), offered as one group to approve. | Experiential | Near-term: `SHIP_STEPS`, `suggest_asset` with `replies` (`src/mcp/server.ts`, verified) |

### H2: change how creative work is experienced

**1. Every asset is rendered from facts and approved words (the truth check reaches beyond text).**
- *User experiences:* they approve words once. The page, the social card, the listing, the one-pager and the
  video captions all show those words. When a price changes in code, every asset that states it goes red in one
  place, with the fix drafted.
- *Agent does:* writes words through `suggest_asset`, then renders each format from templates in the repo.
  It never puts text into an image by generation, because generated text can't be checked and image models
  still misspell body text ([invideo, 2026](https://invideo.io/blog/best-ai-model-text-in-images/)).
- *Objects:* copy, facts, rules, channels, a new rendered output that records which copy hash it came from.
- *Value:* one review covers N formats. Human minutes per asset fall roughly by the number of formats
  (speculation).
- *Afterward:* any new format (a slide, a store screenshot, a video frame) is a template, not a new review flow.
- *Stands:* near-term. Pieces: Satori for images, Remotion for video, the existing `checkCopy`.

**2. Approval by pull request with a preview deploy.** The method already allows the yes to be given "by
merging a PR" (`docs/exploration.md`, verified). An agent opens a PR that changes copy in the `.tract` file and
the site; `tract ci` posts the checks; the Vercel preview shows the real page. Merging is the approval.
- *User experiences:* they review the page as buyers will see it, not a text box. One click, in a tool they
  already use.
- *Value:* removes the gap between "approved text" and "what the site shows" (idea H1-2 disappears).
- *Risk:* a merge is a coarser yes than the hash-bound approval in `approveAsset`. ADR 0001 holds if merging
  stays a person's act; it needs the founder's call whether a merge can count as approving copy.
- *Stands:* near-term. Pieces: `tract ci` with GitHub annotations (README, verified), Vercel preview deploys.

**3. A page per audience, matched to where they came from.** Each audience card gets a landing page whose
headline uses that audience's own quotes, and every post or email that links to it carries a ref, so the
words they clicked match the words they land on.
- *Agent does:* drafts the page from quotes pinned to the audience card (`buyerWords` in `CheckContext`,
  verified) and verified facts only.
- *Value:* email traffic converts far better than paid traffic on SaaS pages (16.9% vs 2.9–4.1% medians,
  [Unbounce](https://unbounce.com/conversion-benchmark-report/saas-conversion-rate/)), which suggests the
  match between sender and page matters. That's a correlation, not proof that per-audience pages lift
  conversion (assumption).
- *Stands:* near-term. Pieces: board audiences, quotes, the page channel.

**4. Tests sized to traffic.** Before an agent drafts variants, it reads the page's visits (readings) and says
what's detectable: "300 visits a month; a two-way test can't see less than a doubling in 90 days. Change the
hero and compare with the last 30 days instead, labeled as a before-and-after." When traffic allows, variants
run with Vercel's Flags SDK precompute, which serves static variants from middleware without client-side
flicker ([Vercel docs](https://vercel.com/docs/flags/vercel-flags)).
- *Value:* stops false learning, which is worse than none because it gets reused across products.
- *Stands:* near-term for the sizing (readings exist); the variant serving needs the site to adopt flags.

**5. Shipped work becomes a demo clip.** On merge, Playwright records the feature on the preview deploy, and
Remotion assembles a 20-second clip with captions taken from the approved changelog line.
- *Value:* video is the asset founders skip most (assumption). Here it costs a render.
- *Constraint:* Remotion is free for individuals and companies of up to three people; larger companies need a
  paid license, and automated rendering is priced per render
  ([Remotion pricing](https://www.remotion.dev/docs/license/pricing)). Fine for the founder; a cost question if
  Tract is sold to teams.
- *Stands:* near-term, but the founder still has to watch it; a video is harder to review than a sentence.

**6. Comparison pages with dated proof.** Research proposed that copy saying "cheaper than" or "only" needs a
dated snapshot of the rival's page (research.md). Creative is where that rule bites: a comparison page is the
highest-converting and highest-risk page a small product can have (assumption).

### H3: new capabilities and sources of value

**1. The site is generated from the `.tract` file.** For a portfolio, each product's marketing site is one shared
template plus that product's file: promise, audiences, facts, pricing, changelog, quotes. Launching product 101's
site means filling the file.
- *First step (H1):* one template that renders hero, pricing and changelog from the published JSON for two
  existing products. Measure minutes from `start_product` to a live page against a hand-built site.
- *Evidence against:* sites from one template look alike, which is the opposite of "screenshot and send to a
  friend". Founders who code tend to want to own their site. And it is a site builder, which cuts against "one
  small system" (assumption).

**2. A brand system that checks itself.** Brand as design tokens in the repo (DTCG format, built to CSS
variables by Style Dictionary, Context7 `/style-dictionary/style-dictionary`) plus voice rules. Rendered
assets are checked for contrast, fonts and colors outside the tokens, the same way copy is checked for words
outside the rules. Across products, a shared "you" brand with per-product overrides, mirroring
`~/.tract/you.tract`.
- *First step:* add a tokens path to the product's file and use it in the Satori card template.

**3. Words written for agents and crawlers.** A machine-readable facts page (llms.txt plus structured data)
generated from verified claims only, re-published when a fact changes. AI assistants that answer "what does X
cost" would read facts that are re-checked on every commit. This is a distribution surface, not a creative
one; see Distribution.
- *First step:* publish `llms.txt` as a copy kind from confirmed facts.

**4. Copy patterns learned across the portfolio.** Which hero structures, proofs and quotes earned sign-ups per
buyer type and channel, offered as starting drafts for the next product. Needs the outcome record and enough
scored rows; research.md deferred predictions for the same reason.
- *First step:* the H1 idea that stores facts used and ref at approval.

**5. Public proof as a product.** An opt-in page per product: every claim on the site, its proof in the code,
when it was last checked. Other businesses could adopt the same badge. Builds on research-opportunity's "public
proof" direction (verified there).

## Across scales

| Scale | What matters | What breaks |
|---|---|---|
| 1 person, 1 product | One great homepage, honest pricing, ship announcements, a social card | Nothing much; review fits in minutes |
| 1 person, 10 products | Shared template and brand, ship packs, facts kept true without watching each site | The person's yes: 10 products × 6 kinds × a few channels is hundreds of approvals. Approval has to move to templates and batches |
| Small team, 100 products | Rendered assets from facts, review by PR, tests only where traffic allows | Taste. Checks catch false and long, not bland or ugly. Someone has to own quality, and Tract gives them no signal for it |
| An ecosystem | Public proof pages, shared copy patterns by buyer type, a common template market | Sameness across businesses; any shared pattern gets copied until it stops working |

## Interactions with other domains

- **Portfolio:** shared voice and buyer already live in `you.tract` (verified). A shared brand, template and
  copy-pattern library would live there too. Creative is where portfolio reuse is most visible to buyers.
- **Overview:** the gate already lists copy to read, publish or send (canvas glossary, verified). Grouped
  approvals ("the ship pack for X") belong here.
- **Research:** quotes are the raw material of copy (`buyerWords`). Dated rival snapshots back comparison copy.
  Research's `get_context` would hand the drafting agent the right quotes and facts.
- **Strategy:** the primary promise and strategy rules are the constraints every asset is checked against.
  A positioning change should show every asset it makes out of date, the way a stale fact does.
- **Distribution:** channels define formats and limits; per-audience pages and agent-readable facts are
  distribution surfaces made of creative. The scaled-content risk sits on the border.
- **Revenue:** sales one-pagers and per-prospect pages are copy with a recipient; the hash binding to the
  recipient in `assetHash` already covers one-to-one assets (verified).
- **Customers:** onboarding emails and in-product announcements are copy kinds not yet modeled. "You asked, we
  shipped" replies close the loop from feedback.
- **Experiments:** variants are experiments; the traffic sizing above is the honest version. The bet's test is
  often a creative test in disguise (a new hero for a new audience).
- **Performance:** refs tie results to the exact words; without the `results` table, creative can't learn.
  This is the single biggest dependency.

## External capabilities found

- **Satori / `next/og`:** JSX to SVG, flexbox layout, explicit fonts per weight (Context7, `/vercel/satori`).
  Good fit: deterministic, cheap, text stays checkable.
- **Remotion:** React video, free for up to three-person companies, per-render pricing for automated use at
  larger companies; still images don't count as renders
  ([Remotion pricing](https://www.remotion.dev/docs/license/pricing)).
- **Image generation APIs:** GPT Image and Ideogram lead on in-image text; around $0.02–0.08 an image; none
  reliably renders body copy or custom brand fonts
  ([invideo](https://invideo.io/blog/best-ai-model-text-in-images/),
  [img.ly benchmarks](https://img.ly/ai-benchmarks/findings/text-reliability.md)). Use for backgrounds and
  illustration, never for claims.
- **Vercel Flags SDK precompute:** static page variants chosen in middleware; results measured in Web
  Analytics or your own analytics ([Vercel](https://vercel.com/docs/flags/vercel-flags)).
- **Style Dictionary:** DTCG tokens to CSS variables (Context7).
- **Design tool connectors** (Figma, Canva) are available to agents in this environment (observed in this
  session's tool list, not in Tract's code). They could hold rendered assets, but a design file is a second place
  where words live unchecked.

## Contradictions and risks

- **Cheap generation against a scarce yes.** ADR 0001 is right that a sent post can't be taken back. But at 10
  products the per-item yes turns into the job. Rendering many formats from one approved text helps; approving a
  template once and letting it fill from facts helps more. Both change what "approved" binds to.
- **Truth is checked; quality isn't.** `checkCopy` measures length, facts, names and rules. It says nothing about
  whether a page is clear or good-looking. The founder's bar ("a user screenshots it") is a taste bar Tract can't
  see. Generating more assets without a quality signal produces more mediocre assets.
- **Where copy lives.** Copy is stored in the `.tract` file and published into the repo, but the founder's coding
  agent also edits the site directly. The two drift. One answer is the reverse of today's design: let the site's
  source be the copy, and have `tract ci` check the rendered site text against facts and rules. That would delete
  the copy store, suggestions and publish, and keep only the checks. The evidence against: suggestions and
  hash-bound approval are what make agent-written copy safe today, and posts and emails have no site to live in.
- **Images and video can carry claims nobody checked.** A generated image with a wrong number in it bypasses every
  rule Tract has. The safe line is that claims only enter images through rendered text.
- **Scaled pages.** Per-audience and per-use-case pages at volume are exactly what Google's policy targets when
  they add little value. Facts and real quotes per page are the defense, but a thin page with true facts is still
  thin.
- **Testimonials.** The FTC rule bans fake or AI-generated reviews and testimonials, with civil penalties per
  violation ([FTC, 2024](https://www.ftc.gov/news-events/news/press-releases/2024/08/federal-trade-commission-announces-final-rule-banning-fake-reviews-testimonials)).
  Quotes used as social proof need their source and the person's consent; Tract stores the source but not
  consent (assumption about consent).
- **Tests on small traffic** teach the portfolio false lessons that then get reused (see H2-4).
- **Search for evidence against my favorite idea (render everything from approved words):** templated rendering
  limits design range; the best launch videos and pages are made by hand with judgment; and the product the
  founder screenshots is rarely the one a template made. It may be right for social cards, listings and
  changelog clips, and wrong for the homepage.

## Questions

1. Can merging a PR count as approving copy, or must approval stay bound to an exact text hash in the app?
2. Should copy keep living in the `.tract` file, or should the site's own source be the copy and Tract only check
   it? This decides whether Tract builds rendering at all.
3. Does Tract render assets (images, clips, pages), or only check what other tools and agents render?
4. Is a shared site template for the portfolio wanted, given the sameness risk?
5. Do quotes need a consent field before they can appear as public testimonials?
6. What's the minimum signal of quality Tract could measure without a person (readability, a rendered screenshot
   reviewed by a second agent, conversion by ref)?

## What I'd test first

Take one product. Ship H1's copy-as-JSON, live check and Satori social card, plus the stored facts-used and ref.
Time the founder's minutes from merge to everything announced, for three ships, against the current loop. *Changes
my mind if:* the rendered assets get edited by hand most of the time, which would mean templates can't carry
taste and Tract should stay a checker, not a renderer.
