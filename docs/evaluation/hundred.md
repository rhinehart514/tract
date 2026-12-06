# One person, a hundred businesses

What breaks when one founder runs 100 different businesses on Tract, measured on current `main`
(cb0f1d3), 2026-12-06. Every number below comes from an isolated Tract (its own store, port 4540,
synthetic repos) built by [`scripts/hundred.ts`](../../scripts/hundred.ts). Screenshots are in
[`shots/hundred/`](shots/hundred/).

Verified means measured here or read in the code (file named). Assumption means an estimate, with
what it rests on.

## The short version

Update, same day: constraints 1, 2, 3, 5 and the access half of 6 are designed out on `build/hundred`; the numbers are in
[After](#after-what-changed-and-the-numbers).

Money is not the problem. Agent spend at 100 products is a few dollars a day under current
defaults. What breaks is everything that reads the whole portfolio at once, and the person.

1. The portfolio is recomputed from scratch on every read and every change. The home takes 6.6 s
   to compute at 100 products (52 ms at 1), `/api/state` 4.9 s, and together they send 1.1 MB.
   Any edit to any product makes every open home fetch both again: 11 s. `get_portfolio` returns
   852 KB, about 210k tokens, so an agent can't read it.
2. 972 decisions wait on the person, with no grouping. 47% are finds (things people said). 40
   sentence shapes cover all 972. Clearing them takes about 1,500 clicks and most of a working
   day. A day's new decisions take 1 to 3 hours.
3. Setup and upkeep grow by 100. Grants are per product, the commit check per repo, Tract leaves
   every repo with uncommitted `.tract` changes, and 264 facts wait for a yes. Common bet words
   (bookings, calls, donations, listings) never count, so those bets look dead.

## How it was measured

`scripts/hundred.ts generate 100` builds 100 git repos, each with a `.tract` file, and registers
them in one isolated store. Kinds of business, interleaved so the first 10 are already mixed:

| Kind | Count | Examples | Code in repo |
|---|---|---|---|
| Developer tools | 18 | log search CLI, feature flags, Postgres backups | yes |
| B2B SaaS | 18 | dental scheduling, church giving, shift scheduling | yes |
| Local services | 16 | plumber (Lyon), bakery (Bend), dog groomer (Dayton) | no |
| Physical products | 14 | soy candles, coffee roaster, camping stoves | no |
| Newsletters and media | 8 | AI-for-lawyers newsletter, Ohio local news | no |
| Marketplaces | 10 | tutors, used climbing gear, van rentals | yes |
| Nonprofit or free | 10 | food bank volunteers, open-source charting library | no |
| Consumer apps | 6 | habit tracker, meal planner | yes |

Each product has 3 to 8 facts (proven by code, by docs only, by a web page, or by nothing), a
belief or decision on some, 1 to 3 rivals, channels and audiences as subjects, a bet (92%) with a
money, count or visits number, 1 to 3 pieces of copy approved and sent or published through the
same calls the app uses, Claude's suggested copy on some, recent commits, and a commit hook on
35%. People data goes in through Tract's own calls: 15,617 results by ref (`recordOutcome`, 45
days of daily visits plus sign-ups and payments), 613 finds, 4,443 people, 216 agent requests
with cost, 1,953 pulls with cost over 30 days, and connector grants on 63 products (a stub lists
the connectors, so no real tool is touched).

`measure <n>` times every read: in process, as `tract status`, and over MCP as a separate
`tract mcp` process speaking JSON-RPC. `real` makes two capped agent runs. `hundred-shots.ts`
takes the screenshots and counts what the app fetches again after one edit. Stores of 1, 10 and
100 products were measured the same way. Machine: Apple silicon laptop, Node 26.8.

Limits of the setup: the data is synthetic (volumes are my guess at a modest real portfolio), the
1-product store was seeded with less copy than the others, and the first 10 repos were seeded
twice (the 10- and 100-product stores share them).

## 1. Performance

All verified (measured).

| | 1 product | 10 | 100 |
|---|---|---|---|
| Portfolio home, `home()` | 52 ms, 3.5 KB | 336 ms, 22 KB | 6,568 ms, 264 KB |
| `state()` (`/api/state`) | 57 ms, 2.8 KB | 308 ms, 93 KB | 4,863 ms, 843 KB |
| One product's workspace | 132 ms | 81 ms median | 113 ms median, 171 ms max |
| `tract status` (process, wall) | 271 ms, 36 lines | 584 ms, 202 lines | 6,672 ms, 2,484 lines |
| MCP `get_portfolio` | 77 ms, 12 KB | 395 ms, 70 KB | 6,515 ms, 852 KB |
| MCP `list_products` | 4 ms, 0.4 KB | 31 ms, 3.6 KB | 249 ms, 35 KB |
| Results schedule, one pass, stub agent of 20 ms | 33 ms | 209 ms | 2,217 ms, one at a time |
| Store on disk | 40 MB | 41 MB | 65 MB |

- The home is superlinear: 5 ms of work per product at 1, 34 at 10, 66 at 100. For each product,
  `homeOf` (src/app.ts) runs `waiting()` (3.9 s of the 6.6 s), reads every result for the
  product about four times (`betCount`, `everCounted`, totals, relationships), derives
  relationships twice, and runs `git log` at least once (`unannounced`). `state()` runs
  `waiting()` for every product again. Nothing is cached between calls.
- Any change refetches everything. `web/src/lib/changes.ts` invalidates both the state and the
  portfolio on every live event, from any product. Measured with the home open: 20 s idle, no
  fetch; then one edit to one product's file, and both `/api/state` and `/api/portfolio` are
  fetched again, 11 s until both answer, 1.1 MB. A daily results pass writes to 63 products, so
  the open home recomputes up to 63 times.
- First paint of the home takes 12 to 19 s in a browser (state, then portfolio, about 12 s and
  7 s). A product's own page stays fast: 0.5 s. Startup is not a problem: importing the app and
  MCP modules takes 0.18 s, and the store host answers in 4 ms once up.
- `/api/state` is mostly people. Of its 843 KB, 656 KB is every person across every business and
  242 KB every find, sent to the browser on every change.
- Store size is not a constraint: 25 MB of people data on top of PGlite's 40 MB baseline.
- The commit check takes about 0.4 s per commit per repo. Fine.

## 2. Cost

Real spend in this evaluation: $0.052 (two capped runs). Everything else ran on a stub agent.

| Run (real, verified) | Model | Time | Cost |
|---|---|---|---|
| Results pull, no tool granted, nothing to read | Haiku | 7.0 s | $0.0040 |
| Board request "What should I do next to get this bet counted?" (9 steps) | Sonnet | 15.0 s | $0.0484 |

Current defaults (verified in src/canvas/runner.ts, src/core/outcomes.ts and
src/canvas/schedule.ts): a scheduled pull is capped at $0.10, each product has a $0.25 daily
ceiling for pulls, board and start runs are capped at $1, and pulls run once a day per product
with a granted tool, one product at a time, only while the app is open.

Per day at 100 products (63 with a grant):

| What | Floor (measured run times count) | Likely (assumption) | Most the defaults allow |
|---|---|---|---|
| Scheduled pulls | 63 × $0.004 = $0.25 | $0.75–2.50 (3–10 times the empty run once real tools return data) | 63 × $0.10 = $6.30; $25 if also pulled by hand |
| Board requests | | 15–40 a day (1–3 a week per product) × $0.05–0.30 = $0.75–12 | $1 each, no daily limit |
| Starting products | | one-off, up to $1 each | $100 |

So likely $2–15 a day, $60–450 a month. Nothing stops it at the portfolio level: the ceilings
are per product and per run.

Two cost traps (verified in web/src/views/Gate.tsx and src/canvas/schedule.ts):
- The main action on a find is "Write a reply", which files a board request (Sonnet, $1 cap).
  Working through the 452 finds with Enter would spend $23–135, up to $452.
- Pulls run one product at a time. At the measured 7 s floor a pass takes 7 min; with real tools
  at 20–60 s a run (assumption), 20–60 min, plus one `claude` start per repo per process to list
  connectors.

What an agent must read per product (verified, bytes over MCP; tokens are about bytes / 4):

| Read | Size | Note |
|---|---|---|
| Tool definitions (`tools/list`) | 68 KB, about 17k tokens | The same at any size; every session pays it |
| Board run prompt | 4.3 KB | |
| Results pull prompt | 2.4 KB | |
| `get_architecture` | 20 KB at 1 product; 45 KB median and 216 KB max at 100 | Returns the whole workspace: up to 500 recent results, requests and history |
| `get_outcomes` | 0.3 KB empty; 320 KB for a busy product | Every result row, no limit |
| `get_offer`, `get_signals`, `get_assets` | 3–12 KB | Fine |
| `get_portfolio` | 852 KB, about 210k tokens | Unusable; Claude Code's default MCP output limit is 25k tokens (assumption: default settings) |

`get_architecture` is the first call of every board run (src/canvas/runner.ts). It grows with
results, not with the board, so the busiest products cost the most to think about and break
first.

## 3. Cognitive load

Counts verified (measured on the 100-product store); time and clicks are estimates.

972 decisions on the home (13 at 1 product, 73 at 10). Median 11 per product, max 17.

| Kind | Count | Needs a person? |
|---|---|---|
| find: something someone said | 452 | Rarely one by one. An agent can sort them; the person reviews the few worth a reply |
| fact: "has no proof" | 112 | Yes, but most are the same few sentences |
| fact: "Is this true?" | 101 | Yes (only a person vouches) |
| copy: read Claude's words, publish approved words | 78 | Yes |
| setup: "Check facts on every commit" | 48 | No: one switch for all |
| advice: "Post in X this week" | 39 | No: it's information |
| ship: "Tell people what you shipped" | 36 | It becomes copy to approve |
| call: test ended, keep or kill | 12 | Yes |
| call: "You killed this" | 19 | No. It's already decided, and it never leaves |
| proposal: Claude's fix to a fact | 21 | Yes |
| fact: "Still true?" (90-day reconfirm) | 18 | Yes |
| asked: people asked for what shipped | 14 | Yes |
| count: bet never counted | 14 | Often no (see the bet words below) |
| bet: write the bet | 7 | Yes |

- Duplicates. All 972 fit 40 sentence shapes once product names, quotes and numbers are removed.
  The top 10 shapes are 92% of the list. "Check facts on every commit" appears 48 times, word for
  word. Nothing groups them.
- About 380 truly need a person, one at a time (calls, bets, facts to vouch for, copy, proposals,
  asked). The other 590 or so (61%) are done states, switches, information or sorting.
- Killed bets stay forever, near the top. A killed bet's only item is "You killed this"
  (src/app.ts, `waiting`), scored 100 and ranked right after ended tests. Its button is "Bring it
  back", so working down the list with Enter revives killed products.
- Some bets can't count themselves. `measureOf` (src/core/outcomes.ts) has no rule for
  "Bookings", "Calls", "Donations" or "Listings": these bets never count, even with results by
  ref. The yoga studio shows $496 of payments and "Not counted". "Subscribers" counts payments,
  which is wrong for a free newsletter. "MRR" sums every payment ever, not monthly revenue (API
  Mocking shows "2,346 of 227 MRR").
- Clearing the backlog: one click per in-place action (vouch, dismiss, accept, switch on) and
  about four per action that opens a product (copy, ship, asked, bet, keep or kill), so about
  1,500 clicks. At 10 s to read plus up to 11 s for the home to come back after each change, that
  is 8 to 9 hours (assumption). New decisions each day at this size: 30 to 100 (finds and Claude's
  drafts arriving, tests ending, commits), so 1 to 3 hours a day (assumption).
- Readability. The home is 12,640 px tall at 1440 wide (14 screens); expanding the decisions
  makes it 86,811 px (96 screens). Each of the table's 100 rows wraps to 4–6 lines. See
  [home-top](shots/hundred/home-top.png), [home-full](shots/hundred/home-full.png),
  [table-middle](shots/hundred/table-middle.png) and [phone](shots/hundred/home-phone.png). The
  top five slots are all "Keep or kill?", and the products with the most at stake look like the
  rest.

## 4. Operational

All verified unless marked.

Setup per product, times 100: start or init (an agent run up to $1, or by hand), register, write
the bet (three fields), vouch for facts (5.6 per product, 264 still waiting across 100), grant
each connector (per product: 63 products with 1–3 grants here), turn on the commit check (per
repo: 48 of 100 still off), approve each piece of copy. Roughly 15 actions per product, about
1,500 to get 100 products set up, and none of it carries from one product to the next.

Repos left dirty. Normal use (vouching, approving, publishing) writes the `.tract` file and the
published copy. After seeding, 100 of 100 repos had uncommitted changes (82 lines in one). The
person commits in 100 repos.

Format changes. Postgres migrations run once, in the one store: fine. `.tract` files are brought
forward in memory on every read and written in the new shape on the next write
(src/truth/files.ts), so a format change becomes a diff in each of the 100 repos as each is
touched.

Failure modes, each tried on the running 100-product server:

| Failure | What happened |
|---|---|
| A repo moved | The product drops out of the portfolio (98 of 100 rows shown, the rest unaffected). `/api/state` reports it with "No .tract file in … Run `tract init` there", which is the wrong advice: the folder is gone. Its workspace answers 422 |
| A `.tract` file broken (bad YAML) | Same isolation, and a clear message with the line. Good |
| The store host killed (`kill -9`) | One request answered 500; the next started a new host and answered normally (6.8 s). Good |
| A connector revoked | Grants stay in the table; `granted()` drops connectors that aren't connected, so pulls stop quietly and "Pulled Dec 6" ages without saying why (read in code, not tried) |
| Connector discovery | `claude --restricted` reported zero MCP servers here, so the connector list was empty and nothing could be granted. Seen in this environment only; worth a check on Jacob's machine |
| Tract closed | No pulls at all: the schedule runs only inside the open app (src/canvas/schedule.ts) |
| `tract status` inside a repo with a `.tract` file | It registers that repo. Running it from the Tract repo added "Tract" to the eval portfolio |

## 5. Knowledge transfer

What carries over today (verified):
- A public page is read once for every product (evidence with product `''`). Datadog's page was
  read once for the 10 products that name Datadog.
- One person is one entity across every business, matched by email (`entities.email` is unique).
- `you.tract` holds one buyer, one voice and one set of channels for all products.

What doesn't:
- Subjects live in each file. "Facebook Groups" is a separate subject in 24 products, "Nextdoor"
  in 16, "HubSpot" in 11 and "Regulars" in 13; 567 subject entries in all. Nothing links them,
  and `likelySame` only looks inside one product.
- Results are per product and per ref. Nothing answers "Nextdoor posts brought bookings for 9 of
  my 16 local businesses; try it for the 17th." The `embeddings` table exists and nothing uses it.
- Voice rules, fact wordings, copy and bet templates are per file. The 17th local business starts
  from nothing.
- One buyer in `you.tract` can't fit a bakery and a Postgres tool at once.

Where it shouldn't (verified in code):
- An agent run for one product can read any other. The MCP server the runner gives an agent
  (src/canvas/runner.ts) isn't bound to a product, and every read tool takes any `product`
  (`get_relationships`, `get_signals`, `get_outcomes`). An agent working on the bakery can list
  the devtool's customers.
- A person known to two businesses is one entity whose `owner_product` is whichever saw them
  first, and the browser receives all 4,443 people in `/api/state`.
- Unrelated businesses (a clinic's intake forms, a tattoo studio) should never share people.
  Businesses in the same family (16 local services, 18 devtools) should share channel results and
  templates. Today it's all-or-nothing in the wrong places.

## Constraints to design out now, ranked

1. Whole-portfolio recompute on every read and every change. It sets the speed of the home,
   `tract status`, `get_portfolio` and every live update, and it grows faster than linear.
2. Decisions don't group, dedupe or expire: 972 items, 40 shapes, 61% that don't need a person
   one by one, killed bets forever near the top.
3. Agent reads are unbounded: `get_portfolio` 852 KB, `get_outcomes` 320 KB, `get_architecture`
   216 KB. The busiest products break first.
4. Setup and upkeep are per product: about 1,500 setup actions, 100 dirty repos, grants and hooks
   one by one.
5. No portfolio budget or order for agent work: per-product ceilings only, pulls one at a time
   and only while the app is open, and a find's main button spends money.
6. Learning is per file and access is per store. Nothing transfers between similar businesses,
   and nothing stops an agent on one business reading another.
7. Bet words that never count: bookings, calls, donations, listings; subscribers and MRR counted
   wrong.

## Design changes

Each with its expected effect. Effects are estimates unless they restate a measurement.

| # | Change | Expected effect |
|---|---|---|
| 1 | Keep each product's portfolio row and waiting items in a table, recomputed only for the product a change names (the live feed already knows which). The home becomes one select. Drop people and finds from `/api/state` and send counts. | Home from 6.6 s to under 100 ms; a change costs about 65 ms of work for one product instead of 11 s for all; state from 843 KB to about 30 KB. |
| 2 | Group decisions by shape across products: "Turn on the commit check in 48 repos" (one switch), "101 facts to vouch for" (a keyboard queue: J/K to move, Y to vouch, D to drop), "452 new finds in 87 products" (a cheap agent sorts them and the person sees the 10–20 worth a reply). Advice folds into its bet; "ship" becomes Claude's drafted changelog in the copy queue. | About 100 items on the home instead of 972; about 400 clicks instead of 1,500; the daily pass under an hour. |
| 3 | Settled things leave the queue. A killed bet shows in the table, never as a decision, and "Bring it back" is never the Enter action. | 19 permanent top items gone; no accidental revival. |
| 4 | Enter on a find sorts it instead of spending: pin to a card or "not for us" first, "Write a reply" second. | Removes a $23–452 trap. |
| 5 | Bound every agent read. `get_portfolio`: the top 25 decisions (grouped) and one line per product, with paging. `get_architecture`: the board, offer and briefs only; results, requests and history through their own tools. `get_outcomes`: totals by default, rows with `ref` and `limit`. | `get_portfolio` from 852 KB to about 15 KB (4k tokens); board runs start under 20 KB however busy the product. |
| 6 | A portfolio budget. One daily ceiling across all products (say $2), pulls ordered by bet urgency (ending soonest, then most results), 3–4 at a time, skipped when no copy went out in a week, run by a background job (launchd) instead of the open app. The day's spend shows on the home. | The worst day drops from $25 to $2; a pass from 20–60 min to 5–15 min; pulls happen while Tract is closed. |
| 7 | Defaults that remove setup. Turn on the commit check when a repo is registered. Grant a connector once for the portfolio (refs already say which product a result is for). Tract commits its own `.tract` changes ("Tract: vouched for 3 facts") or batches them once a day. Add bet words (bookings, calls, donations, listings; subscribers count as sign-ups when the price is free; MRR from subscriptions, not every payment). | Setup drops from about 15 actions to about 5 per product; no dirty repos; the 14 "never counted" bets count themselves. |
| 8 | Families of businesses. The person puts products in a family (local services, devtools); subjects, channel results, voice rules and fact wordings are shared inside a family and never outside it. A new product in a family starts with the family's bet template, its channels ranked by what worked, and facts to vouch for once. | The 17th local business sets up in minutes; one yes on "A person answers within one business day" covers the family. |
| 9 | Scope every agent run to its product (the runner's `tract mcp` is told the product, and other products' people and results are refused), and keep entities per family. | No cross-business reads of people, which is what a person expects. |
| 10 | Say what broke. A moved repo says "this folder is gone" and offers to find it by its product id; a revoked connector shows on the row ("Stripe disconnected, pulls stopped Dec 4"). | Fewer silent stalls across 100 rows. |

Order to build: 1 and 5 first (they unblock speed and agents, and are internal), then 2–4 (the
person's day), then 6–7, then 8–9 (a product decision: what a family is).

A distribution surface worth naming: a family's shared results ("what worked for 16 local
businesses") is the seed of a public, anonymized benchmark page per business type.

## After: what changed and the numbers

Built on `build/hundred` and measured the same way, on a fresh copy of the same generated 100-product
store, before and after, on the same machine. "Before" is current `main` (6af7a69) measured here, so it
differs a little from the tables above (the generator's dates move with the day).

| | Before | After |
|---|---|---|
| Home in a browser, until it shows | 12–19 s | 0.12 s |
| `home()`, server | 7,795 ms | 18 ms (7.4 s once, the first read with nothing kept) |
| One product changed, then the home | 7.8 s, everything again | 99 ms for that product, then 16 ms |
| What an open home fetches after one edit | `/api/state` + `/api/portfolio`, 1.1 MB, 11 s | `/api/portfolio/soy-candles`, 3.2 KB, 0.17 s |
| The menu the app reads (`/api/state`) | 5,870 ms, 906 KB with every person and find | 12 ms, 35 KB (`?lean=1`; the full answer is still there for anything else) |
| `tract status` | 16.4 s, 152 KB | 0.36 s, 41 KB |
| MCP `get_portfolio` | 8,173 ms, 919 KB | 27 ms, 20 KB of text (top 25 decisions, a line per product; paged) |
| MCP `get_architecture`, first product | 192 KB, grows with results | 25.7 KB, the same however many results |
| Decisions on the home | 1,067 rows | 15 rows holding 1,052 decisions |
| Clicks to clear, estimated | 3,485 | 3,385; 1,882 if finds are sorted with "Not for us" on the home |
| Results pass, 100 products, 20 ms stub agent | 2,673 ms, one at a time | 921 ms, four at a time |
| Agent spend for the whole portfolio | No cap above each product | $5 a day by default, every run kind |
| 15 arrow nudges | 15 saves through the store | 2 saves; the e2e test waits 5 s again |

Clicks use the model above: one for what's done in place (vouch, accept, switch on, take advice, a
group done in one step), about four for what opens a product, plus one to open a group. Finds are 501
of the 1,052 and still need a person one by one; on the home they can now be sorted in place.

What changed:
1. **Kept rows** (`src/home.ts`, table `portfolio_rows`). Each product's row, its decisions and its
   menu line are kept with a key made of what they read: the `.tract` file, the repo's HEAD, reflog and
   commit hook, the files its facts point at, its store rows (finds, results, pulls, readings, pins,
   proposals, alerts, requests, recipients, seen facts) and the day; a bet that counts across products
   also keys on every product's results, and a fact on a web page on the pages read. Working out the
   key for 100 products is file stats and one query. Only changed products are recomputed, six at a
   time; the server warms the rows on start and every 15 minutes so a new day doesn't land on the
   person. Any process (app, `tract status`, `tract mcp`) shares them.
2. **One product refetched.** The live feed already says which product changed; the app now reads
   `/api/portfolio/:product` and swaps that row and its decisions into the home (`withProduct`,
   `src/core/decide.ts`), ranked and grouped the same way. Products coming or going still read it all.
3. **Grouped and expiring decisions** (`groupDecisions`). One decision per shape across two or more
   products, in the place of its first, holding the rest. Only setup is one step for all ("49 products:
   check facts on every commit. Set it up for all?", with a tick per product); copy, facts, calls and
   finds open to be decided one by one (ADR 0001, 0010). A killed bet waits on nothing.
4. **Capped agent reads.** `get_portfolio` takes `limit`, `offset`, `product`, `kind` and `detail`, all
   optional; `get_architecture` takes `detail: ["results" | "requests" | "history"]`. Tool names kept.
5. **Portfolio-wide setup.** The commit check for the products ticked on the home in one step; a
   connector granted for other products from the product's Tools sheet ("Other products"), asking
   Claude Code for its tools once.
6. **One budget** (`src/canvas/budget.ts`, table `agent_spend`). Every run asks for its cap and gets no
   more than what's left of today's budget; runs in flight hold their cap; refused once it's spent.
   Shown and edited on the home ("$0.40 of $5.00 today") or `tract budget 5`.
7. **People stay with their business** (`src/mcp/scope.ts`). Each MCP connection is bound to one
   product: the run's (`TRACT_PRODUCT`, set by the runner), else the repo the harness runs in, else the
   first product whose people it reads. Other products' finds, relationships, recipients, evidence of
   what someone said and quoted words in the portfolio and board are refused or left out, unless the
   person grouped the products with `tract share a b`.

Not done here: bet words that never count (constraint 7, owned by the Count it work), Tract committing
its own `.tract` changes, families of businesses sharing results, a schedule that runs while the app is
closed, and `get_outcomes` still returns every row (284 KB for the busiest product). The first home of
a day or after an upgrade still takes about 7 s if the warm-up hasn't run yet.

Screenshots: [home](shots/hundred/after/home-top.png), [setup group](shots/hundred/after/setup-group.png),
[phone](shots/hundred/after/home-phone.png).

## Reproduce

```sh
export HUNDRED_ROOT=/tmp/hundred          # never ~/.local/share/tract
node scripts/hundred.ts generate 100      # repos + store-100 (about 45 s)
node scripts/hundred.ts generate 10       # store-10, sharing the first 10 repos
node scripts/hundred.ts measure 100       # writes store-100/measure.json (copy the store first: it records stub pulls)
node scripts/hundred.ts real 100          # two real capped runs, about $0.05
# start the app on store-100 (see the top of scripts/hundred-shots.ts), then
node scripts/hundred-shots.ts             # HUNDRED_SHOTS=after writes to shots/hundred/after/
```

Not verified: real connector pulls (cost and time with Stripe, PostHog or Gmail returning data),
the Claude Code MCP output limit under this machine's settings, the time a person really takes per
decision, and how the app behaves during a real 63-product pull pass.
