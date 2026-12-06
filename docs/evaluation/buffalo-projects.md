# Tract on Buffalo Projects: an end-to-end evaluation

Measured on Dec 6, 2026 against Tract `main` at `cb0f1d3`. Buffalo Projects is a free product with no buyer:
a map of WNY jobs and events, open jobs data and monthly reports. Its bet: "People in WNY looking for work
come back every week", passing at 500 weekly visitors by Jan 31, 2027. It's the first product that tests
Tract on a goal with no money in it.

How it was run. Nothing real was touched:
- Buffalo Projects was cloned with `--depth 1` into a scratch folder (115 MB), with its working-tree
  `buffalo-projects.tract` copied over. That file is untracked in the real repo. The clone's git remote was
  removed, so nothing could push back.
- Tract ran from a worktree on port 4530 with its own data. `TRACT_STORE`, `TRACT_DB`, `TRACT_YOU` and
  `XDG_DATA_HOME` all pointed at scratch, and `TRACT_PULLS=off`. `tract store` confirmed the data path first.
  The real `.tract` file was compared byte for byte at the end and hadn't changed. The running app on 4317 was
  never called.
- Five real agent runs used the Agent SDK with Sonnet at Tract's own caps: four asks from the app's ask box,
  and one cold start on a second clone. Recorded spend was **$0.70**. The cold start's cost isn't recorded
  anywhere (bug 6). It's capped at $1; by duration it's about $0.15 to $0.25 [assumption].
- Vercel was read through Claude's read-only connector tools (`list_teams`, `list_projects`,
  `aggregate_pageviews`). buffaloprojects.com was read with plain GETs. Tract's page pictures loaded about seven
  public pages in headless Chromium. Nothing was posted, sent or published.
- One caveat on isolation [assumption]. Jacob's real store host restarted at 15:55 from `~/Projects/tract`.
  One of my connector probes ran `claude -p` without `--restricted`, which may have loaded Jacob's user-level
  `tract` MCP server and woken that host. No tool was called through it, and the probe was killed after its
  first event. The log shows hosts restarting every 10 to 40 minutes all afternoon, so it may also be his own
  sessions.

Labels: **[verified]** means I saw it happen or read it in code. **[assumption]** means an inference I didn't test.

## Top 10 findings, ranked by what they mean for 500 weekly visitors by Jan 31

1. **Tract can't count this bet, and it points at the wrong tools.** [verified] The time to a first counted
   number is never. buffaloprojects.com runs on Firebase App Hosting: the response has `via: 1.1 google` and
   `server: envoy`, and `docs/operations.md` says so. Its only analytics is GA4 (`gtag`). GA4 loads only after
   a visitor accepts the consent banner (`analyticsService.ts`). Its page URL keeps only `utm_*` parameters and
   drops everything else, `?ref=` included (`analyticsPolicy.ts`). A Vercel project called `buffaloprojects`
   exists in Jacob's personal team, but it has no Web Analytics: `aggregate_pageviews` answers `404 Web
   Analytics not found`. Tract's connector discovery returned **zero** connectors on this machine, so nothing
   could be granted. `tract results pull` then says "Grant Vercel or PostHog… to count visits", and neither one
   measures this site. Tract's attribution engine is `?ref=` plus Stripe `client_reference_id`. Both are
   invisible here. The only path that works is typing a number by hand each week (`tract outcomes add … visit
   120`).
2. **The bet math treats "500 a week" as "500 in total", so it would declare a pass that never happened.**
   [verified by script against `src/core/outcomes.ts` and `src/core/bet.ts`] With 100 visits recorded each week
   for five weeks, `betCountOf` gives `n = 500` and `paceOf` returns `verdict: "passed", chance: 1` on Jan 5,
   while the real rate is a fifth of the target. `targetOf` reads the 500 from "500 weekly visitors", and
   nothing reads "weekly". Any bet stated as a rate (weekly visitors, monthly active, replies a week) gets the
   same wrong verdict, and it shows on the portfolio home, `tract status` and the Keep and scale button.
3. **The bet measures something other than what it claims.** [verified, reading] The bet says "people looking
   for work come back every week". Its number is "weekly visitors", which counts everyone, including first-time
   visitors, event browsers and bots GA misses. Nothing measures coming back. Buffalo's own
   `docs/product.md` (builder section) says "Not signups, waitlist size or page views", and its outbound-click
   counter (`adapters/outboundClicks.ts`: per listing, per day, bot-filtered, no consent needed) is a better
   sign that the map is useful. `tract ci` passes the bet ("✓ Bet") because it has a date and a stop rule.
   Nothing checks that the number measures the sentence.
4. **Every run that changes something loses the agent's answer.** [verified, 3 of 3 runs that wrote] The first
   `propose_fact_change`, `propose_architecture` or `suggest_asset` called with `request_id` resolves the request
   (`src/mcp/server.ts:309,383,514`). The runner then sees it isn't `running` and drops the structured answer
   (`runner.ts`: "it resolved itself through MCP"). Progress steps stop too. Run 1 was asked "tell me which ones
   only I can vouch for"; that answer never showed, only "Suggested a fix to the fact: …" for the first of four
   proposals. Run 2 drafted its copy *after* the request read as done, so the steps list doesn't mention it.
   Run 3 was asked "tell me exactly how I'd count weekly visitors". The answer was lost, and the only trace is
   the copy's `why` line.
5. **The top bar can't be clicked.** [verified] An empty `Notifications` toast region (`fixed inset-x-4 top-4
   max-w-xl`) sits over the middle of the top bar at 1024, 1280 and 1440 px. `elementFromPoint` on the Things/Map
   switch and the "8 wait on you" pill returns the region, and a real mouse click on Map does nothing. Only a
   dispatched event switched it. History and Find, further right, still work.
6. **The agents' strategy was good and grounded, but Tract stops at the board.** [verified] Run 2 found that a
   weekly saved-search email is already built (`src/alerts/`, `discoverySavedSearchService.ts`) but offered only
   on map search results, and named putting it on job pages as the first move. Run 3 found that the site's
   analytics drops `ref` and keeps UTMs, and wrote its links with UTMs. The biggest lever for the bet is a code
   change in Buffalo's repo, and Tract's runner is read-only with no way to hand it off: no issue, no PR, no
   coding-agent request. The decision lands as an "idea" card and stays there.
7. **A fresh start beats the file Tract already holds.** [verified] A cold start on a second clone took **28 s**
   and proved 4 of 5 facts in code (`publicPage.ts`, `mcp/route.ts`, `publicJobSchema.ts`, `employerOptOuts.ts`).
   The registered file proves 0 of 6; every fact is anchored to README or `docs/product.md`. Register never
   re-proves, so six "Is this true?" decisions sit at the top of the inbox when four can be removed by reading
   code. Run 1 then spent $0.20 to propose the same four proofs as fact changes, which still need four clicks.
   It also missed `tuesday-nights`, though `docs/product.md` names `incubator/weeklyNight.ts` as its source.
8. **Money is built into the words and the defaults.** [verified] See [Where Tract assumes money](#where-tract-assumes-money).
   The worst case: the phone bet sentence reads "I'm betting people in WNY looking for work come back every
   week will pay ___ … if fewer than 500 weekly visitors pay, I stop." Getting started ticks "Count your first
   sale" on a bet that has never been counted.
9. **The distribution index doesn't have the channels a free local product lives on.** [verified] There are six
   channels (email, post, page, listing, hero, note). A post for a WNY subreddit or Facebook group is a `post`,
   checked against X's 280 characters: "Fits X 382/280". It has nothing on subreddit self-promotion rules,
   Facebook group admin approval, Nextdoor, library or workforce-center partners, or local press. The agent
   could only say "check each group's rules first".
10. **The same thing is said in too many places, and they disagree.** [verified] Days left: "56d left" in
    `tract status` and the phone bet sentence, "57 days" on the home and canvas. Waiting: the pill, the Inbox,
    the Claude panel's Next card and Activity's "Waiting on you · 2 runs". The four fact proposals from run 1
    show in the Inbox but not in Activity. Run 3 said to use UTMs because GA strips `ref`; run 4, a minute
    later, said "Add ?ref=channel tags". "An agent advises: …" is listed twice for one brief. The canvas pins the
    CC BY 4.0 fact under "Alexander Central School District 4 open roles" and "Things to Do… (Dec 4–6)" (bug 5).

## Measurements

### 1. Time to value

| Step | Time | Cost | Notes |
|---|---|---|---|
| Clone (`--depth 1`) | 0.9 s | $0 | 115 MB working tree |
| `tract register <clone>` | under 1 s | $0 | Didn't rewrite the file [verified by diff] |
| `tract status` (warm) | 0.48 s | $0 | First run 9 s: mise installed the clone's Node, not Tract |
| `tract facts` / `tract check` | 0.28 / 0.24 s | $0 | |
| `tract ci` | 7.3 s | $0 | Fetches every card's link each run |
| App home rendered | 3.3 s | $0 | Ranked decisions over the products table |
| Canvas of real things, pictures done | about 16 s | $0 | Seven live pages loaded in headless Chromium |
| Proof opened on a sentence | 1.7 s | $0 | |
| First agent answer (run 1) | 39 s | $0.20 | Four fact proposals |
| Cold start: repo to `.tract` with proven facts and a board | 28 s | not recorded (cap $1) | 4 of 5 facts proven in code |
| First counted number for the bet | never | $0 | No tool can read GA4; typing it by hand is the only path |
| First decision the bet supports (keep, test longer, kill) | never | $0 | Needs a count; with one, the rate bug gives a wrong verdict |

### 2. Manual interventions, from register to a decision

| Intervention | Count | Essential or avoidable |
|---|---|---|
| Vouch for a fact no code can prove (`refreshed-daily`, a laptop schedule) | 1 | Essential |
| Vouch for `tuesday-nights` | 1 | Avoidable: `weeklyNight.ts` proves it |
| Accept a code proof for a fact the code already proves | 4 | Avoidable: register could re-prove the way start does |
| Keep or undo each agent run | 2 | Essential (could be one batch) |
| Approve each draft | 2 | Essential (ADR 0001) |
| Fill `[Month]`, findings and `utm_source=[channel]` by hand per channel | 1 per channel | Avoidable: the template could ask for the channel and fill the UTMs |
| Post each piece yourself | 1 per community | Essential |
| Count weekly visitors: open GA4, read the number, type it | 1 per week | Avoidable with a GA4 or first-party read |
| Turn on "Check facts on every commit" | 1 | Avoidable: start installs the hook itself, register asks |
| Re-check a link that answered 200 in 0.3 s but showed "1 check failing" | 1 | Avoidable (bug 7) |
| Delete two empty "New GTM" pages | 2 | Avoidable |
| Re-ask a question whose answer was lost (runs 1 and 3) | 2 | Avoidable (bug 3) |
| Ship the actual lever (saved-search box on job pages) in the code | 1 | Essential, but Tract offers no handoff |
| **Total** | **20, plus 2 a week** | **5 essential, 15 avoidable, plus the weekly count** |

### 3. Redundancy and disagreements

| What | Where it shows | Disagreement [verified] |
|---|---|---|
| Days left | CLI status, phone bet sentence, home, canvas, bet card | 56 vs 57 |
| What waits on you | Top-bar pill, Inbox, Claude panel Next, Activity runs, portfolio row | Fact proposals missing from Activity; pill read 8, then 11 |
| The audiences | `subjects`, audience cards, canvas audience cards, the offer | After the first agent write, the canvas cards lost their descriptions and read "No buyer quote yet" |
| Whether the bet was counted | Getting started, home, bet card | "Count your first sale" ticked, while everything else says "never been counted" |
| How to tag links | Run 3's copy (UTM), run 4's answer (`?ref=`), Tract's ref engine (`?ref=`) | Only UTM survives on this site |
| Checks | `tract ci` ("✓ Links"), app pill ("1 check failing") | The same moment, read differently: ci re-fetched, the app had a cached timeout |
| Who wrote a fact | `tract facts` | Facts drafted by Claude read "by you" |
| What a run changed | Activity "Changed 8" | Five were the file moving to the subject shape on first write, not Claude's edits |
| The agent's own advice | Activity feed | "An agent advises" listed twice for one brief |

### 4. Execution coverage for Buffalo's real job

| Job | Asked | What got done | Time | Cost | Quality |
|---|---|---|---|---|---|
| The 6 unconfirmed facts | Run 1 | 4 code proofs proposed (`free-no-account`, `open-data`, `pay-from-source`, `employer-opt-out`); 2 left. The answer on which only you can vouch for was lost | 39 s | $0.20 | Good proofs; missed `tuesday-nights`; the cold start did the same work for free as part of starting |
| People come back weekly | Run 2 | 5 cards: weekly saved-search email (status `building`, with code notes), return loop, WNY subreddits and Facebook groups, libraries and workforce centers, college career offices. A community post drafted with `?ref=` | 43 s | $0.22 | Grounded in code; the first move is right [assumption]. No specific community named (r/Buffalo, Buffalo & Erie County Public Library, Buffalo Employment and Training Center, UB and Buffalo State career offices) |
| Distribution in WNY communities | Run 2 | The cards and post above. Only one draft, and the post is judged by X's limit | in run 2 | in run 2 | Generic; the index knows nothing about these places |
| Data and report pages | Run 3 | A "New this week" block card leading into the weekly email; an announcement draft with UTM links | 44 s | $0.23 | Smart, because it noticed GA strips `ref`. Can't be approved (states the unconfirmed CC BY fact, which is correct). Placeholders pass every check |
| Count the bet | Run 4 | Correct diagnosis: GA only after consent, no read access, nothing recorded. Asked for a GA export | 13 s | $0.06 | Good, but contradicts run 3 on `ref` vs UTM, and was blocked from `get_outcomes` |
| Start from a bare repo | Cold start | `.tract` with 3 audiences, 5 facts (4 proven), 4 rules, a board, a hook, an AGENTS.md line | 28 s | not recorded | Better facts than the hand-kept file; no bet, which is right since only a person sets one |
| Pull results | `tract results pull` (cap $0.10) | Didn't run: no tool granted, and none could be | 0 s | $0 | Pointed at Vercel or PostHog, wrong for this site |

Every run's first step was "Blocked begin_run: not allowed". Tract's MCP instructions tell every agent to
call `begin_run` first, and the runner's allow-list leaves it out, so each run spends a turn on it (bug 4).

### 5. Attribution

| Question | Answer |
|---|---|
| Does live traffic carry refs? | Unknown, and not visible. No Tract copy has gone out for Buffalo, and GA4 drops `ref` from the page URL before it's sent [verified in code]. |
| Could a visit be attributed? | Only through UTMs. A link Tract stamps with `?ref=<copy id>` reaches GA4 as a bare URL. If Tract wrote `utm_content=<copy id>` (or Buffalo allowed `ref`), GA4 could attribute the share of visitors who accept the consent banner [assumption]. |
| Can Vercel Analytics count weekly visitors by ref? | No. The site isn't served by Vercel, and the Vercel project has no Web Analytics (404) [verified]. Vercel's query API filters by `utmSource` and the other UTMs, not arbitrary parameters [verified in the tool schema], so it would need UTMs even on Vercel. |
| What could count? | GA4, through a read-only connector Tract doesn't have and Claude has none for. Or the site itself: it already counts outbound clicks per listing per day in Firestore, filtered for bots, with no consent needed. A small public weekly-visits endpoint like `/api/stats/weekly` would be one GET for an agent [assumption: that endpoint doesn't exist yet]. |
| What breaks | (1) Tract can't see any connector. (2) The suggested connectors don't measure this host. (3) `ref` is stripped. (4) Consent undercounts. (5) The bet is a rate and Tract adds it up as a total. (6) "Visitors" isn't "people who come back". |

### 6. Commercial outcome

What would move the number [assumption, from the code and the agents' read]:
- Put the weekly saved-search email on every job page and on the report. It's already built, and it's the only
  thing that brings a job seeker back without them having to remember.
- Answer "who's hiring" threads in WNY communities with a link to the matching job page.
- Give libraries, workforce centers and college career offices a link or handout they can give out every week.
- Turn the monthly report into a press and newsletter hook, with a "new this week" reason to come back.

What Tract contributed in this session: in about three minutes and $0.65 of agent time, a plan grounded in the
code, four fact proofs and two drafts. Visitors added to the site: **zero** [verified: nothing was delivered].
Tract can't do the main lever (a code change), can't tell whether anything worked (no count), and would call a
wrong pass if someone typed in weekly numbers.

## Where Tract assumes money

Every place found [verified in the UI or code]:

| Where | What it says | Why it doesn't fit |
|---|---|---|
| Bet sentence (`BetSentence.tsx`, phone and desktop) | "I'm betting ___ will pay ___ … if fewer than N ___ pay, I stop" | No one pays; the sentence reads as nonsense |
| Getting started (`ProductView.tsx:1393`) | "Count your first sale", ticked when `bet.primary` is set | No sales; ticked with nothing counted |
| Bet card | "+ 1" when a sale lands ("+1 more") | One visit at a time isn't how visits are counted |
| The offer | `buyer`, `price`, `offer` required in shape | Buffalo had to write "Nobody pays yet: …" into `buyer` |
| Empty board starters (`board/parts.tsx:114`) | "What they pay" | Showed up as a stray card in an empty GTM |
| Audience cards | "No buyer quote yet" | They're people looking for jobs, not buyers |
| `tract subjects` | "Groups of buyers" | Same |
| Relationships (`core/relationships.ts`) | asked, told, tried, **paid**, left | "Paid" can't happen; "came back" isn't a stage |
| Outcome kinds | visit, signup, **payment**, reply, install, cancel | No "returned" or "saved a search" |
| Attribution engine (architecture doc) | Refs plus Stripe `client_reference_id` | Free products are measured by analytics, which wants UTMs |
| `tract results pull` | Suggests Stripe, Vercel or PostHog | None of them measures this site |
| `tract people` | "…or a payment a tool ties to someone starts one" | |
| README | "Nothing reaches a buyer…", "keep, kill or scale" | Fits, but the words assume a sale |
| Math (`chance.ts`) | Poisson on a cumulative count; "no odds on money" | Rate goals (per week) need a per-window comparison |

## Bugs

| # | Severity | Bug | Evidence |
|---|---|---|---|
| 1 | Critical | Rate targets are summed: 5 × 100 weekly visits = "passed" for "500 weekly visitors" | Script against `betCountOf` and `paceOf` [verified] |
| 2 | High | An empty Notifications toast region covers the top bar; Things/Map and the waiting pill can't be clicked | `elementFromPoint` plus a real click at 1024, 1280 and 1440 px [verified] |
| 3 | High | The first `propose_*` or `suggest_asset` with `request_id` resolves the request; the agent's final answer and later steps are lost | Runs 1 to 3 [verified] |
| 4 | Medium | `begin_run` is denied in every board run although the MCP instructions say to call it first; `get_outcomes` is denied to a run asked to count | Steps of runs 1 to 4 [verified] |
| 5 | Medium | Canvas proof matches single figures: any sentence with a "4" gets the CC BY 4.0 fact | `claimSentences` script; [proof-false-match.png](./shots/buffalo-projects/proof-false-match.png) [verified] |
| 6 | Medium | A start run's cost is never recorded (`runner.start` ignores `costUsd`) | Code read and no cost anywhere [verified] |
| 7 | Medium | One 6-second timeout with no retry marks a link failing for 10 minutes ("1 check failing"), while the page answers 200 in 0.3 s | curl three times, `gtmchecks.ts` [verified]; cold-start cause [assumption] |
| 8 | Medium | "Count your first sale" ticks when the bet has a label but no count | [map.png](./shots/buffalo-projects/map.png), `ProductView.tsx:1393` [verified] |
| 9 | Medium | With a count of 120 recorded, `tract status` still says "Count once to see the chance of passing" (no start date) | CLI [verified] |
| 10 | Medium (safety) | When a connector is granted, runs use `strictMcpConfig: false`, so the person's MCP config loads. If it has a `tract` server on the real store, its name collides with the runner's | Code read; not exercised, since no grant was possible [assumption] |
| 11 | Low | Days left disagree, 56 vs 57 | CLI and phone vs home [verified] |
| 12 | Low | Facts drafted by Claude are labeled "by you" | `tract facts` on both files [verified] |
| 13 | Low | Moving the file to the subject shape on the first agent write is reported as the agent's "Changed 8" | `.tract` diff [verified] |
| 14 | Low | Audience cards lose their description after that move ("No buyer quote yet") | [canvas.png](./shots/buffalo-projects/canvas.png) vs [canvas-after-agents.png](./shots/buffalo-projects/canvas-after-agents.png) [verified] |
| 15 | Low | Copy-check hints with an empty value: "The fact says ." and "No code shows ." | `checkCopy` output [verified] |
| 16 | Low | `[Month]`, `[channel]` and a bracketed URL pass every copy check | `checkCopy` on run 3's draft [verified] |
| 17 | Low | `tract results` alone errors ("Try: tract results pull"), while `tract outcomes` lists | CLI [verified] |
| 18 | Low | `tract outcomes add` accepts a visit for copy that was never published or delivered | CLI [verified] |
| 19 | Info | Page pictures load the live site in headless Chromium on every snapshot. GA4 waits for consent, so it's probably not counted [assumption] | Server behavior |

## Screens

| | |
|---|---|
| Home: ranked decisions over the portfolio | [home.png](./shots/buffalo-projects/home.png) |
| Canvas of real things, before agents | [canvas.png](./shots/buffalo-projects/canvas.png) |
| Proof opened on a sentence | [proof.png](./shots/buffalo-projects/proof.png) |
| False proof match ("4 open roles" gets the CC BY 4.0 fact) | [proof-false-match.png](./shots/buffalo-projects/proof-false-match.png) |
| Map, with Getting started ticking "Count your first sale" | [map.png](./shots/buffalo-projects/map.png) |
| Canvas after three runs, with two drafts waiting | [canvas-after-agents.png](./shots/buffalo-projects/canvas-after-agents.png) |
| Activity: two runs waiting, duplicate "advises" | [activity.png](./shots/buffalo-projects/activity.png) |
| Phone home | [phone-home.png](./shots/buffalo-projects/phone-home.png) |
| Phone product: the "will pay" bet sentence | [phone-product.png](./shots/buffalo-projects/phone-product.png) |

![Canvas](./shots/buffalo-projects/canvas.png)
![Phone product](./shots/buffalo-projects/phone-product.png)

## The workflows that matter, each as one reusable component

1. **Measure the bet.** One *metric binding* on the bet: where the number comes from (GA4, Vercel, PostHog,
   Stripe, a public JSON endpoint, or typed by hand), the query, and whether it's a **total** or a **rate per
   window**. Pulls fill a weekly series; the math compares each window to the target for a rate, and the sum
   for a total. This one component fixes findings 1, 2 and 3 and bugs 1 and 9, and replaces the "Count it",
   "+1" and `outcomes add` paths with one.
2. **Prove facts from code.** The proving step the cold start already does, run on start, on register and when
   a doc-only fact is found. Today it's one-off work in the start prompt and a $0.20 agent ask afterwards.
3. **An agent run.** One record that holds the ask, every change (board, facts, copy) and the final answer.
   Proposals attach to the run and never close it. That removes bug 3, makes Activity and the Inbox one list,
   and lets "keep the run" cover fact proposals too.
4. **Tag a link for this site.** One adapter that reads how the product measures (does it keep `ref`, or only
   UTMs, as `analyticsPolicy.ts` shows) and stamps each link to match, e.g. `utm_source=<channel>&utm_content=<copy id>`.
   The ref engine and the copy templates call it; the agents stop guessing.
5. **Hand a decision to the code.** When the move is a code change (the saved-search box on job pages), one
   step files it where coding agents work: an issue or a draft PR through the person's `gh`, linked to its card
   and bet. It never merges. Without it, every product's best lever dies as an "idea" card.

## What to delete or merge

- **Delete** resolve-on-propose in `src/mcp/server.ts` and the request-closing side of `resolve_agent_request`
  for local runs. The run's end is what closes a request.
- **Delete** Getting started (the audit already says so); here it's also wrong.
- **Merge** "Count it", "+1 more" and `tract outcomes add` into the metric binding's single entry.
- **Merge** the four waiting surfaces into one list where runs, fact proposals and copy are rows of the same kind.
- **Merge** `tract results` into `tract outcomes` (one command, `pull` as a flag).
- **Delete** empty GTM pages with no bet and no cards on read (this file has two).
- **Replace** the single `post` channel with entries per destination (Reddit, Facebook groups, Bluesky, X,
  LinkedIn, Nextdoor, a partner's page), each with its limit and rules, in the distribution index.
- **Rename** money words to neutral ones where the product has no price: "who it's for" instead of "buyer",
  "count it" instead of "count your first sale", a bet sentence chosen by the measure's kind.

## What agents should do on their own

- On register and every week: re-prove doc-only facts from code and propose the proof. Whether a proof that
  keeps the words can land without a click is a safety rule, so it needs Jacob's yes (ADR 0001).
- When nothing counts the bet: find how the product measures (read the analytics code, the host, the
  connectors) and propose the exact metric binding, or say "this needs a GA4 read or a stats endpoint".
- Each week: pull the bet's number within the cap and say whether the latest window is on pace, judged as a rate.
- On report day (Buffalo's monthly edition): draft the announcement with the real findings filled in and links
  tagged for each channel, ready for approval.
- For each named community: draft a post that fits that place's rules from the index. The person posts it.
- For a code lever: file the issue or draft PR in the product repo. Never merge or deploy.

## Not verified

- Whether a GA4 read through any connector would return weekly users by UTM for this property. There's no GA4
  connector to try.
- Real weekly visitor numbers for buffaloprojects.com. There was no access, so no baseline.
- Whether the strategy (saved-search email on job pages first) would actually move visits.
- What the cold-start run cost.
- The phone home screenshot was taken but not checked against the phone design frames.
- `pnpm check` wasn't run. This change is docs and screenshots only.
