# Evaluation round 2: the same three products, after the fixes

Run on 2026-12-06 against `main` at `1d0c9f4`, about six hours after round 1 (`cb0f1d3`). Eleven PRs landed
in between (#28 to #38): measure-loop fixes, the execute loop, the top bar and lost answers, code levers and
proving, Count it, and the 100-business work. Methods repeat round 1's: [RodentRadar](./rodentradar.md),
[Buffalo Projects](./buffalo-projects.md), [Tract and agents](./tract-and-agents.md) and
[100 businesses](./hundred.md). No product code changed.

Labels: **[verified]** means I saw it happen or read it in code. **[assumption]** means an inference I didn't test.

## How it was isolated

- RodentRadar and Buffalo Projects were cloned with `--filter=blob:none` into scratch (256 MB and 500 MB),
  with each working-tree `.tract` file copied over (both are still untracked in the real repos). Tract was
  cloned from this worktree. In each clone, the real repo became a remote called `real` with its push URL set
  to a path that doesn't exist, and `origin` points at a local bare repo. Every PR went to that bare repo.
- Tract ran from this worktree on port 4600 with `XDG_DATA_HOME`, `TRACT_STORE`, `TRACT_DB` and `TRACT_YOU` in
  scratch. `tract store` confirmed the scratch Postgres before anything ran. `TRACT_PULLS=off`.
- `TRACT_GH` pointed at a fake `gh`: it logs every call, prints a fake `github.com/fake-eval/...` URL for
  `pr create` and answers `pr view` from a local file. I "merged" by writing a merge commit into the bare repo
  and flipping that file to `merged`. No real GitHub call was made.
- All three products were registered in one store, so the portfolio home shows them together.
- The 100-product check used `scripts/hundred.ts` with `HUNDRED_ROOT` in scratch, and a second app on port 4601
  with no agent (`TRACT_CLAUDE=/usr/bin/false`).
- Nothing was posted, sent or published. The real repos, `~/.local/share/tract` and port 4317 were never
  touched. Connectors were listed but none was granted (the one grant I tried, PostHog, was refused).

**Agent spend: $1.42 in total**, against a $5 cap: $1.386 through the app's own budget line across 10 runs,
plus $0.029 for the two proving runs `tract register` made. Every run used Sonnet 5.5, except proving, which
used Haiku.

## The scoreboard

The table from [README.md](./README.md), with round 1 and round 2 side by side.

| Measure | Product | Round 1 | Round 2 |
|---|---|---|---|
| Time to first useful view | RodentRadar | ~25 s (canvas proof) | 23 s: `tract register` now proves facts and finds the review contradiction ($0.008). Canvas pictures and proof appeared 20 to 45 s after opening |
| | Buffalo Projects | 28 s from a cold start; register proved 0 of 6 | 75 s for `tract register`, which now proves 4 of 6 facts and finds the Tuesday-nights contradiction ($0.021) |
| | Tract | not measured | under 1 s to register (nothing to prove); home 14 ms |
| | At 100 | home 12 to 19 s | home data in 0.1 s in a browser, 24 ms server-side warm, 7.1 s cold (first read after start) |
| Time to first work done for you | RodentRadar | ~1 min, then blocked by a check | Attribution PR in about 2 minutes ($0.25: diagnosis plus the change). The reply is drafted in 31 s, then **still hard-blocked**, by a new false positive |
| | Buffalo Projects | strategy, then stuck as an idea | `ref` PR in about 75 s ($0.34). The find run found nobody |
| | Tract | 15 s, wrong in one sentence | 42 s: 3 finds grouped into one decision and one reply that **passes and was approved**. Changelog PR in 15 s plus 4 clicks |
| | At 100 | not measured | not measured (no agent runs) |
| Could it reach a buyer? | | No, on any product | **Yes on Tract**: the approved reply waits as "Send". No on RodentRadar (blocked by a check) or Buffalo (nothing to answer) |
| Manual steps (avoidable / total) | RodentRadar | 12 / 17 | 7 / 16 (my count; see below) |
| | Buffalo Projects | 15 / 20, plus 2 a week | about 8 / 15, plus 1 a week until a tool can count |
| | At 100 | ~1,500 setup actions; 3,485 clicks | 3,393 clicks to clear 1,052 decisions (15 rows) |
| Results that came back | RodentRadar | 0: ref lost before checkout | 0. The ref now survives into Stripe in the merged PR (local clone only), but there's no Stripe connector to read it |
| | Buffalo Projects | 0: nothing measures the site | 0. The `ref` PR keeps it in GA4, but nothing can read GA4 |
| | Tract | 0: discovery found no tools | 1, typed by hand. Discovery now finds 14 connectors, 9 of them connected |
| Bet can count itself | RodentRadar | no connector | Bound to Stripe payments. Blocked on a Stripe connector that doesn't exist in Claude yet. "It's 0 today" clears the decision |
| | Buffalo Projects | no; GA4 strips ref; weekly math wrong | Weekly math fixed (judged per week). Points at the wrong tool: "Add PostHog", then "Grant Vercel", and neither can count this site |
| | Tract | no; counting products impossible | **Yes**: "Products with results 1 (1 product with a result by ref)" |
| | At 100 | bookings, calls, donations, listings never count | They bind now. 16 of 100 bets still can't count; each names a step ("No connected tool can see bookings yet"), and 4 kinds still name none (sponsor replies, installs, customers) |
| Same thing shown in several places | RodentRadar | days left: 71 vs 72 | **Agrees**: 71 everywhere |
| | Buffalo Projects | money words on a free product; 56 vs 57 | Days agree. The count source disagrees: PostHog (home, before the connector list loads), Vercel (after), Plausible (the agent's read of the binding) |
| | Tract | "Checks pass" beside a 447-character post | The X post is 248 characters and passes. "Products with results 1" sits beside "Count once to see the chance" |
| | At 100 | 48 identical decisions | grouped: 1,052 decisions in 15 rows |

## What moved

1. **Connectors are found.** [verified] 14 claude.ai connectors were listed in 2.7 s (Vercel, PostHog, Gmail,
   Drive, Calendar, Figma, Canva, Mobbin and Docs connected; 5 need sign-in). Round 1 found zero.
2. **Facts are proven on register.** [verified] RodentRadar: the eight-sensor fact is proven by `about.php`,
   and one click accepted it. The "every kit vs Night 1 review" gap is now one decision that offers the code's
   words. Buffalo: 4 of 6 facts are proven, in one "Accept all", plus a real contradiction about Tuesday nights.
   Both round-1 "docs-only" RodentRadar facts are resolved or turned into the one real judgment call.
3. **Change the product works end to end.** [verified] RodentRadar: asked "can a sale be traced to its ref?",
   the agent found the break in 21 s ($0.15) and proposed the change. One click on start, and 47 s and $0.10
   later there was a 4-file PR (`rr_attr` first-touch cookie, then `checkout.php`, then `client_reference_id`
   plus `metadata.ref` on the Checkout Session, and a Ref line in the order email). It was pushed to a
   `tract/` branch on the bare repo, with `feat/cases` and the person's working copy untouched. `tract changes`
   saw the merge. Buffalo got the same in $0.34: `ref` added to the GA4 campaign parameters, kept for the
   session, with tests written. Its body says honestly that the tests couldn't run.
4. **Ship and tell works on Tract.** [verified] "Write it up" no longer hits the 2,000-character cap. The agent
   read `get_shipped` (newest first), wrote a changelog entry and a 248-character X post, and both passed
   checks. Approve, then "Publish as pull request", put `CHANGELOG.md` on a branch in the bare repo. After the
   merge, the changelog read as published and "Tell people what you shipped" cleared.
5. **Finds group, and a reply can be approved.** [verified] Tract research made 3 finds, grouped them into one
   decision ("3 people asked about builds not sells: replies drafted") with one reply. It passed every check
   and was approved. List numbering no longer trips "Numbers backed".
6. **Counting is honest.** [verified] "It's 0 today" clears "never been counted". A weekly bet offers "Set this
   week" and is judged per week (binding `per: week, judge: latest`; covered by `tests/binding.test.ts`). Tract's
   own bet counts products with a result by ref.
7. **Agents keep their answers.** [verified] All 10 runs ended with their final answer in the request, and the
   steps after a proposal were kept (round 1 lost 3 of 3).
8. **The 100-product home is fast.** [verified] See [the 100-product check](#the-100-product-check).

## What didn't move

1. **Nothing has reached a buyer of RodentRadar or Buffalo.** [verified] RodentRadar's reply is blocked again,
   by a different false positive (bug 1). Buffalo's find run found no one.
2. **Finding people still mostly fails.** [verified] RodentRadar's find run ($0.23) found only Mumsnet threads
   from early 2026, said "Reddit blocked my fetches", and asked me to paste links. Buffalo's ($0.15) said "my
   search tool can't reach Reddit, and the open web only returned job boards." Tract's run found 3 Indie Hackers
   threads but couldn't open them (403), so the finds are post titles with unconfirmed dates. A plain web search
   of my own shows fresh r/pestcontrol threads exist about mice under the sink [assumption: through secondhand
   summaries, not opened]. The buyers are on Reddit, and the agent can't read it.
3. **`begin_run` is still blocked** in every in-app run that shows its steps (9 of 10). The ship agent now says
   so out loud: "I couldn't start a run grouping… the changes may not appear as one run."
4. **Proof still matches single figures.** [verified] "Alexander Central School District 4 open roles" and
   "Things to Do… (Dec 4–6)" are still pinned to the CC BY 4.0 fact ([shot 7](./shots/round-2/07-buffalo-false-proof-match.png)).
   RodentRadar's "25 ÷ 4" is still "confirmed" by the $25/month pro price.
5. **RodentRadar is still offered a changelog** it can't publish (decision #4 on the home), and pasting a
   thread still files it as answered (`src/server/http.ts:444`).
6. **Telling the people who asked isn't built.** [verified] After the changelog merged, nothing drafted a "you
   asked, we shipped" note to the 3 askers. Their group still reads "replies drafted".
7. **Starter debris remains**: a "New group of people" audience on RodentRadar's canvas, and empty "New GTM"
   pages.

## Each piece, on each product

| Piece | RodentRadar | Buffalo Projects | Tract |
|---|---|---|---|
| **Count it** | Proposes Stripe, total of payments; "Count it from Stripe" says "Grant Stripe to RodentRadar", but no Stripe connector exists. 0 recorded by hand | Proposes Vercel weekly visits, which can't see the site. The home first said "Add PostHog", whose connector Tract then refuses | Counts itself: 1 product with a result |
| **Find and answer** | Web search, no fresh thread, Reddit blocked ($0.23). Given a thread URL: a good 7-step reply with `?ref=`, blocked by "Numbers backed: $295," ($0.12) | No finds; Reddit unreachable ($0.15) | 3 finds, 1 group, 1 reply approved ($0.16). The finds are titles only (403) |
| **Ship and tell** | Still proposes a changelog (wrong job) | "50+ changes" waiting; not run (wrong job too [assumption]) | Changelog plus X post, then a PR, then merge detected ($0.14). Doesn't tell the askers |
| **Change the product** | `ref` to `client_reference_id`, 4 files, PR, merge detected ($0.25 in all). PHP not run: the copy has no PHP | `ref` kept beside UTM, plus tests, PR ($0.34). Tests not run (no `node_modules` in the copy) | not tried |
| **Prove it** | Eight sensors proven (1 click); human review is now a single "Night 1 or every kit" call | 4 proofs in 1 click; Tuesday-nights contradiction found; "refreshed daily" proven only by admin-tab copy ("next daily refresh") [assumption: weak proof] | 5 of 5 facts already proven |

**Cost per useful outcome:**

| Outcome | Cost |
|---|---|
| Re-proving both products' facts | $0.03 |
| The RodentRadar attribution PR (diagnosis plus change) | $0.25 |
| The Buffalo `ref` PR | $0.34 |
| Tract's grouped finds plus an approved reply | $0.16 |
| Tract's changelog PR plus X post | $0.14 |
| RodentRadar's reply draft (useful, but blocked) | $0.12 |
| The two find runs that found nobody (wasted) | $0.38 |

About $0.20 per outcome that moved something.

**RodentRadar manual steps now** (my count, against round 1's 17):
- **Essential (9):** decide Night 1 vs every kit, ask once, approve the reply, post it, start the PR, merge
  it, add and grant a Stripe connector, keep or kill on Feb 15, and accept the eight-sensor proof (a click
  ADR 0001 keeps).
- **Avoidable (7):** register, commit the untracked `.tract`, the commit-hook decision, hunting threads, editing
  around the comma false positive, dismissing the changelog, and counting 0 by hand.

## The portfolio home with three products

[verified] [Shot 1](./shots/round-2/01-portfolio-home.png):
- It showed "14 things to decide" in 7 rows: "3 bets have never been counted" (3 products), "3 fixes Claude
  suggests to facts" (2 products) and "3 products: check facts on every commit. Set it up for all?".
- The budget line read "$0.00 of $5.00 today" and tracked to $1.386 after the runs.
- `/api/portfolio` answers in 3 ms (7.6 KB).
- `tract status` says "7 things to decide" for the same 14, because it counts rows, not decisions (small
  disagreement).

## The 100-product check

`scripts/hundred.ts generate 100`, then `measure 100`, on this `main` [verified]:

| | Round 1 (before) | After build/hundred (hundred.md) | Round 2 |
|---|---|---|---|
| Home, server | 6,568 ms | 18 ms; 7.4 s cold | 24 ms; 7.1 s cold |
| Home in a browser | 12 to 19 s | 0.12 s | 0.1 s (`/api/state?lean=1` 67 ms, `/api/portfolio` 98 ms) |
| MCP `get_portfolio` | 852 KB | 20 KB text | 20.4 KB text, 39 ms |
| Decisions / rows | 972 / 972 | 1,052 / 15 | 1,052 / 15 |
| `tract status` | 6.7 s | 0.36 s | 0.39 s, 572 lines |
| `tools/list` | 68 KB | n/a | 74.5 KB (grew) |
| Bets that can't count | bookings, calls, donations, listings never count | n/a | 16 of 100; 12 name the missing tool, 4 name nothing |

[Shot 8](./shots/round-2/08-hundred-home.png). The first home after a start still costs about 7 s.

## Remaining blockers, by commercial impact

### Only Jacob can do

1. **Add a Stripe connector to Claude, then grant it to RodentRadar, and review and merge the attribution PR**
   for real. Without both, no kit sale can be counted or credited. The PR here exists only in a scratch clone.
   The real one is one start click in Tract once these fixes are live, but its PHP has never run
   [assumption: `setcookie` runs before any output; not tested].
2. **Give Buffalo a counter that can see buffaloprojects.com.** GA4 read access (no GA connector exists), or a
   first-party weekly-visits endpoint. Today's Vercel project has no Web Analytics, and the site isn't served by
   Vercel (round 1).
3. **Decide RodentRadar's promise**: "every kit" vs "Night 1" review. It's the one real judgment call left, and
   it gates every sentence that mentions review.
4. **Commit `rodentradar.tract` and `buffalo-projects.tract`.** Untracked files also mean a code-change PR
   can't check facts in its fresh copy (the PR body says so).
5. **Post the replies** from your own accounts. Tract can't, by design.

### Tract should fix

1. **The comma false positive in "Numbers backed"** (hard, no override). "It costs $295, and…" fails because
   the figure is read as `$295,`. Every reply that states a price mid-sentence is blocked. This is the last
   thing between RodentRadar and its first approved reply.
2. **Count it recommends sources that can't count.**
   - Buffalo was told "Grant Vercel", and before that "Add PostHog". The site isn't on Vercel, and Tract
     refuses the PostHog connector as not read-only (it's a single `exec` tool).
   - The code-tool scan matches substrings. Buffalo "uses" Stripe, Lemon Squeezy, Paddle, Plausible (from
     "implausible"), Cal.com, Beehiiv and Kit. Tract "uses" all 21 tools, because its own source lists them.
   - The honest answer for Buffalo is "nothing connected can see GA4: add GA4 read access, or merge a
     first-party counter".
3. **Discovery can't reach Reddit, where RodentRadar's and Buffalo's people ask.** Two of three find runs
   produced nothing, for $0.38.
4. **"Kits sold" counts every Stripe payment.** The binding is `kinds: [payment], how: total` with no offer
   filter, so a pro's $95 install or a $39.95 renewal would count as a kit [assumption from the binding's shape;
   no Stripe data to test].
5. **`begin_run` is still blocked** in the runner, so runs aren't grouped. The server's instructions still say
   to call it first.
6. **Tell the askers.** Nothing closes "you asked, we shipped" after a merge.

## New bugs

| Severity | Bug | Evidence |
|---|---|---|
| High | "Numbers backed" reads a trailing comma as part of the figure (`$295,`) and hard-fails; the override is refused ("Fix these first: Numbers backed ($295,)") | `unbackedFigures` script: "It costs $295, and…" gives `["$295,"]`, and without the comma gives `[]` (`src/core/claimtext.ts:146`) [verified] |
| High | Count it points Buffalo at Vercel (can't see the site), and the home said "Add PostHog" before connectors loaded; the PostHog connector is then refused: "PostHog can't be limited to reading" | `countProposal`, `tract status`, `POST …/connectors` [verified] |
| Medium | The code-tool scan matches substrings: "implausible" becomes Plausible; Tract's own pattern list matches all 21 tools | `codeTools()` on the three clones (`src/truth/codetools.ts:32`) [verified] |
| Medium | A code-change PR can't check facts when the `.tract` file is untracked, and its body says both "Tract checked the facts itself" and "Tract couldn't read the facts in this copy, so they weren't checked" | `body-1`, `body-2` from the fake gh [verified] |
| Medium | The agent saw "Plausible" in the binding and told the person, adding a third source for one count | Buffalo run 5 answer [verified] |
| Low | `TRACT_PULLS=off` also turns off merge watching and fact re-proving; the open app never noticed a merged code PR (`tract changes` did) | `src/cli.ts:260` [verified] |
| Low | While a copy PR is open, "Publish Changelog" and "Tell people what you shipped" both still wait | waiting list after the PR [verified] |
| Low | The contradiction decision quotes the passage from its start and cuts it off before "Includes human review of your Night 1 recordings", the words that matter | [shot 4](./shots/round-2/04-rodentradar-waiting.png) [verified] |
| Low | Tract's status reads "Products with results 1" beside "chance: Count once to see the chance of passing" | `tract status` [verified] |
| Low | `tract status` says "7 things to decide" where the home says 14 for the same list | [verified] |
| Low | A suggestion shows `{agents-cant-send}` raw in its preview; the accepted copy renders it | [shot 5](./shots/round-2/05-tract-grouped-finds.png) [verified] |
| Low | The changelog left out the biggest user-facing changes (code PRs, Count it, grouped decisions, the budget) and described older ones | Its text vs `get_shipped` [verified; the judgment is mine] |
| Info | `tract register` now blocks for 23 to 75 s while it proves. It's worth it, but it's silent until done | timings [verified] |

**Still open from round 1** [verified]:
- `begin_run` is blocked.
- Proof matches single figures.
- A paste marks the thread answered.
- An accepted but blocked reply drops out of the waiting list.
- An outcome is accepted for copy that was never delivered (`tract outcomes add` on the unsent reply).
- RodentRadar is still offered a changelog.
- Starter debris stays on the board.
- Facts are labelled "by you" whoever drafted them.

## The next 3 moves that matter most

1. **Unblock the first reply** (Tract, small). Strip trailing punctuation in `FIGURE`. Keep an accepted but
   blocked reply in the waiting list, with the failing check named. Let `begin_run` through. RodentRadar's
   drafted reply then goes from blocked to one approval.
2. **Make Count it name a source that can really see the number.**
   - Use word boundaries in `codeTools`.
   - Check the host before proposing Vercel.
   - Treat PostHog's `exec` as read-only only for query commands, or say plainly that it can't be used.
   - When nothing can see the number, propose the code change that makes it countable (a first-party counter
     for Buffalo, as an ADR 0010 PR).
   - Filter "kits sold" by offer.

   Paired with Jacob adding Stripe, this turns RodentRadar's attribution PR into counted, credited sales.
3. **Give Discover a way to read where buyers ask.** Add Reddit search and thread reads (public JSON or a
   connector) with the freshness cut, as a daily standing job under the budget. Close the loop after a merge
   by drafting "you asked, we shipped" for the askers in a group. This is what turns $0.38 of empty searches
   into a queue of answerable people.

## Screens

| | |
|---|---|
| ![Portfolio home](./shots/round-2/01-portfolio-home.png) | ![RodentRadar canvas](./shots/round-2/02-rodentradar-canvas.png) |
| Home: 14 decisions in grouped rows, budget line | RodentRadar canvas while pictures load |
| ![Count from Stripe](./shots/round-2/03-rodentradar-count-from-stripe.png) | ![Contradiction](./shots/round-2/04-rodentradar-waiting.png) |
| "Count it from Stripe", with no Stripe connector to grant | Night 1 vs every kit, as one decision; "0 of 10" counted |
| ![Grouped finds](./shots/round-2/05-tract-grouped-finds.png) | ![Buffalo canvas](./shots/round-2/06-buffalo-canvas.png) |
| Tract: one reply for a theme of 3 finds | Buffalo: "Count it from Vercel", "Set this week" |
| ![False match](./shots/round-2/07-buffalo-false-proof-match.png) | ![100 products](./shots/round-2/08-hundred-home.png) |
| "4 open roles" still pinned to CC BY 4.0 | 100 products: 1,052 decisions in 15 rows |

## Not verified

- Whether the RodentRadar PR's PHP runs. There's no PHP in the copy, `setcookie` ordering wasn't checked, and
  no Stripe session was created. Whether Buffalo's new tests pass (no `node_modules`).
- Whether any real Stripe or GA4 connector exists that Jacob could add, or what it returns.
- Fresh Reddit threads: seen only through search summaries, never opened.
- The cold-start (`tract init` on a bare repo) path, the phone layouts and the MCP surface from an outside
  harness were not rerun this round.
- Buffalo's and RodentRadar's "Tell people what you shipped" runs (skipped as the wrong job for these buyers).
- Real connector pulls at 100 products; the 100-product store uses stub pulls.
