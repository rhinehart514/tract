# Tract on RodentRadar: an end-to-end evaluation

Measured on Dec 6, 2026 against Tract `main` at `cb0f1d3`, using RodentRadar as the real test. RodentRadar's
bet: "Homeowners with mice will pay $295 to find where they get in", passing at 10 kits sold by Feb 15.

How it was run. Nothing real was touched:
- RodentRadar was cloned into a scratch folder, with its working-tree `rodentradar.tract` (uncommitted) copied
  over. The clone's git remote was removed.
- Tract ran from a worktree on port 4520 with its own data: `TRACT_STORE`, `TRACT_DB`, `TRACT_YOU` and
  `XDG_DATA_HOME` all pointed at scratch. `tract store` confirmed this before anything else ran.
- `TRACT_GH=/usr/bin/false`, so no pull request could open, and `TRACT_PULLS=off`.
- Four real agent runs went through the app's ask box (Agent SDK, Sonnet, Tract's $1 cap per run). Total spend: **$0.31**.
- rodentradar.com was read with plain GETs only. Nothing was posted, sent or published.

Labels: **[verified]** means I saw it happen or read it in code. **[assumption]** means an inference I didn't test.

## Findings, ranked by what they mean for 10 kits by Feb 15

1. **No sale can be attributed today, even if Tract did everything right.** [verified] rodentradar.com reads
   `?ref=` on the page you land on and sends it to GA4 (`includes/marketing_experiment.php`, `assets/js/site.js`).
   It doesn't keep it. The checkout form posts to `/checkout.php` with no ref field. The Stripe Checkout Session
   (`includes/home_checkout.php`) carries only `metadata.offer = home_diagnostic_2026_10`, with no
   `client_reference_id`. Tract's ref engine only stamps Stripe Payment Links (`buy.stripe.com`), and RodentRadar
   doesn't use them. No read-only Stripe or GA4 connector was available to the run. The chain breaks in four places:
   the ref isn't kept, isn't posted to checkout, isn't on the Stripe session, and nothing reads Stripe. Until all
   four are fixed, "kits sold" can only be counted by hand, and no sale can be credited to a reply or a page.
2. **Answering a buyer is hard-blocked by a false positive.** [verified] Claude's reply to a real "how do I find
   where mice get in" thread was good: six useful steps, then one honest line about the kit. Tract refuses to
   approve it, even with an override: `Fix these first: Numbers backed (1/4, 1, 2, 3, 4, 5, 6)`. The check counts
   the list's numbering (1 to 6) and a general mouse fact (1/4 inch) as unbacked claims. A good how-to answer
   always has numbered steps, so this blocks the one job most likely to sell the first kits.
3. **The agent can't find buyers.** [verified] "Find people asking where mice get into their house and draft
   replies" came back in 6 s for $0.11: "I can't search the web from here. Paste links." The in-app runner gets
   Read, Grep, Glob and Tract's tools, with no web search. Discover, the first of the architecture's six
   operations, has no implementation. A person has to hunt threads by hand. When I did (with my own search), the
   best match was a Brownstoner thread about four years old, so it was no longer worth replying to. Finding fresh
   threads is the whole job.
4. **Two "only your docs say it" facts are proven by RodentRadar's own code.** [verified] "Eight sensors…" is in
   `includes/order_flow.php:191` ("Base station, eight wireless motion sensors"), `index.php:11` and
   `gtm/site-truth.json`. "We review your recordings" is in `includes/order_flow.php:53`. Tract asks Jacob to vouch
   for both, puts them at #4 and #5 on the portfolio, blocks copy on them, and will ask again in 90 days. Each is
   one `propose_fact_change` to a code anchor away from closing for good. The second fact also overstates the code:
   the fact says "every kit includes a person reviewing the recordings", while checkout says "human review of your
   Night 1 recordings". That gap is a real promise risk, and nobody flagged it.
5. **The #1 decision for weeks can't be cleared.** [verified] "The bet has never been counted" ranks first on the
   portfolio, the canvas and the Claude panel. "Count it" leads to a panel with another "Count it", then back to the
   bet card. The only control there is "+ 1 more", so you can't record "counted, it's 0" (`src/app.ts:419`,
   `everCounted`). Until a sale or a connected tool lands, the top of every screen shows something Jacob can't act on.
6. **The changelog is the wrong job, and Tract can't finish it either.** [verified] The agent said "I can't read the
   git history from here." Meanwhile Tract itself lists the 17 unannounced commits (`workspace.unshipped`) without
   handing them to any MCP tool. After I approved the Dec 3 draft, the Inbox swapped it for "Tell people what you
   shipped: 17 changes", even though the approved draft covered 16 of them. Publishing failed with "Choose the file
   in the repo to write it to first": rodentradar.com has no changelog page to publish to. Homeowners with mice
   don't read changelogs. [assumption]
7. **The repo shipped 118 commits since Nov 1; the bet has zero recorded sales and no number on any surface.**
   [verified] There were 32 commits on Nov 19 alone. `tract ci` warns that 11 live cards have no number. Nothing
   in Tract today turns a commit into a buyer conversation. Its one commit-driven output is the changelog. This is
   the biggest commercial signal in the evaluation. [assumption: no sales happened outside Tract; none were
   recorded, so I can't tell]
8. **Claude's own steps say "Blocked begin_run: not allowed".** [verified] in 3 of 4 runs. The MCP server's
   instructions tell every agent to call `begin_run` first, but the in-app runner's allow-list
   (`src/canvas/runner.ts:32`) omits it. Each run wastes a turn and shows a red-sounding step to the person.
9. **The canvas's proof is good, with two accuracy holes.** [verified] Proof under every live sentence, the popover
   ("Said in 3 places", It's true / Fix wording / Drop) and page pictures all worked on the real site within about
   20 s. But the estimator's math sentence ("…25 ÷ 4, about 6 in all") is "proven" by the $25/month pest-pro price.
   The match is on the figure 25, so a coincidence reads as confirmed. Also, "Order the 8-sensor kit: $295" shows
   the price as confirmed and says nothing about the unconfirmed "8".
10. **Pasting a thread closes it as answered.** [verified] The canvas button says "Paste a review, call note or
    thread". The thread I pasted was stored with `status: "answered"` the moment I kept it (`src/server/http.ts:415`).
    Its URL stayed in the text, with no `sourceUrl`, no entity and no "asked" relationship. The reply that Tract
    then blocked (finding 2) appears nowhere in the Inbox, so the person who asked drops out of every list.

## The six measurements

### 1. Time to value

| Step | Wall-clock | Commands / clicks | What you get |
|---|---|---|---|
| `tract register <clone>` | 0.26 s | 1 command | "Registered rodentradar." |
| `tract status` | 0.33 s | 1 command | 5 ranked decisions, bet line, "71d left", "chance: too early" |
| `tract open`, then the portfolio | ~4 s to serve | 1 command, 0 clicks | 8 decisions across 2 products (Tract registered itself because the app was started from the Tract repo) |
| Portfolio to the RodentRadar canvas | instant | 1 click | Bet strip, audiences, 8 live pages "reading…" |
| Page pictures and proof under sentences | ~20 s after open | 0 | **First useful thing:** which sentences on the live site are code-proven (green) and which only llms.txt backs (amber) |
| Paste a thread and ask for a reply | 18 s (pasted 20:53:51, draft at 20:54:09) | 3 clicks, 1 paste, 1 typed ask | **First work done for you:** a forum reply draft, $0.059, 13.6 s agent time |
| Approve that reply | never | Keep edit, Read, plus 2 fact confirms; Approve stays disabled | Hard-blocked (finding 2) |
| From cold to something leaving the building | not reached | n/a | Nothing could be approved except the 3-day-old changelog, which has nowhere to publish |

The first useful insight arrives in about 25 seconds, and that's good. Nothing reaches a buyer, at any amount of
effort, without editing Claude's reply by hand to strip its numbers.

### 2. Manual interventions

| # | Where | What the person does | Essential or avoidable |
|---|---|---|---|
| 1 | Terminal | `tract register` (or start the app inside the repo) | Avoidable: `tract setup` could find repos with a `.tract` file |
| 2 | Real repo | `rodentradar.tract` is untracked in git | Avoidable: register/start should offer to commit it. Strategy that isn't in git loses Tract's lost-file recovery |
| 3 | Portfolio / canvas | "Count it" three times, with no way to say 0 | Avoidable: record 0, or count from Stripe |
| 4 | Decisions #4, #5 | "It's true" on eight sensors and human review | Avoidable: code proves both (finding 4) |
| 5 | Decision #5 (real) | Decide whether "every kit" or "Night 1" review is the promise | **Essential**: a real promise only Jacob can make |
| 6 | Inbox | "Check facts on every commit" (install the hook) | Avoidable: install it on register; it's reversible |
| 7 | Hunting threads | Search the web, copy the question and URL, paste | Avoidable: an agent with search can do it |
| 8 | Canvas | Paste, then Keep it | Avoidable once 7 is automated |
| 9 | Ask box | Type the ask | Essential the first time; avoidable as a standing job |
| 10 | Draft | Keep edit, then Read | Avoidable: two clicks for one "look at this" |
| 11 | Copy panel | Rewrite the reply to remove numbering | Avoidable: false positive (finding 2) |
| 12 | Copy panel | Approve | **Essential**: the yes on public words |
| 13 | Copy panel | Copy text, open the forum, paste, post, "I posted it" | Partly essential (posting through the person's own account); the copy-and-come-back steps are avoidable with a prefilled link per channel |
| 14 | Changelog | Choose a file to publish to | Avoidable: there's no changelog page on the site; don't propose a changelog for this product |
| 15 | rodentradar.com code | Carry ref to checkout and onto the Stripe session | Avoidable for the person: a coding-agent PR (finding 1) |
| 16 | Settings | Turn on a read-only Stripe/GA4 tool | **Essential** once: granting access is a person's call (ADR 0001) |
| 17 | Bet card | Keep and scale / Test longer / Kill it on Feb 15 | **Essential** |

That's 17 interventions: 4 essential, 1 partly essential and 12 avoidable.

### 3. Information redundancy

| Fact shown | Places (app + CLI) | Disagreement |
|---|---|---|
| Days left on the bet | 7: top bar, canvas bet strip, Claude bet card, Map GTM list, portfolio row, phone sentence, `tract status` | **Yes.** "72 days" in the portfolio, top bar, canvas and bet card; "71d left" in `tract status` and in the phone bet sentence on the same screen as a "72d left" card (shot 12) |
| "The bet has never been counted" | 8: portfolio list, portfolio row "Next step", canvas strip, Claude "Next" card, bet card ("Nothing counts it yet"), Map Inbox, phone deck, `tract status` (twice: decision 1 and "now:") | No, but 8 places for one thing you can't act on |
| The bet sentence | 6 on desktop (top bar, canvas strip, bet card, portfolio row, Map, Next panel), plus 2 on the phone screen at once | No |
| Unconfirmed eight-sensor / human-review facts | 9: portfolio (2 rows), Map Inbox (2 rows), every page sentence that uses them (11 sentences across 7 pages), checks pill, `tract check`, `tract ci`, `tract facts`, and **two** rows in the same copy checks ("Facts confirmed" and "Facts only your docs state") | Yes: after a person confirms, "Facts confirmed" turns green but "Facts only your docs state" stays amber, saying "no code shows" it |
| Footer sentences under pages ("Over the next nights…", "$295 total…", "Return within 60 days…") | Repeated under 4 to 5 page cards each | Same site-wide sentence, listed once per page |
| What the site may claim | 2 systems: `rodentradar.tract` facts and RodentRadar's own `gtm/site-truth.json` invariants (version 2026-09-03) | Not compared. The site-truth file already states the eight-sensor fact Tract calls unproven |
| History of agent work | 4: Claude panel conversation, Activity tab, History, `runs` | Not compared in this run |

### 4. Execution coverage for the real GTM jobs

| Job | Tried how | Result | Cost / time | Quality | End to end today? |
|---|---|---|---|---|---|
| Find buyers asking | Ask box: "Find people asking where mice get into their house and draft replies I can post." | "I found no one… can't search the web from here. Paste links." | $0.109 / 6.3 s | Honest and correct; no work done | **No**: no web tool |
| Answer them | Pasted one real thread, asked for a reply | Six-step how-to plus one honest kit line, stored as a suggestion | $0.059 / 13.6 s | Good: useful first, no hype, kept the "doesn't replace inspecting" caveat. No link in it, so no ref. The thread is about 4 years old, which the agent couldn't know | **No**: approval hard-blocked (finding 2) |
| Pages and listings | Canvas: proof under 8 live pages | Proof shown per sentence, popover, pictures | $0 / ~20 s | Strong; two accuracy holes (finding 9) | Read side yes; nothing proposes a page or listing change |
| Changelog | "Draft the changelog for everything we shipped since the last entry." | "A suggestion from December 3 is already waiting… I can't read the git history" | $0.043 / 5.6 s | Correct about itself, but Tract has the commit list and didn't give it | Approved the old draft; **publish failed**: no file, no page on the site |
| Price checks | "Check our $295 kit price against… pest company inspection, Anticimex SMART" | Pulled Viking Pest's $259 + $79/mo from RodentRadar's own comparison page; said it can't judge without quotes or sales | $0.099 / 6.9 s | Sensible and honest; no new data (no web) | **No** new evidence. Note: the copy I had open scoped the run ("About the copy brownstoner-mice-reply") |
| Count sales | Bet card | Only "+ 1 more" | $0 | n/a | **No**: no Stripe read, no "0" |

Agent total: **$0.310** in 4 runs and 32.4 s of agent time, all on `claude-sonnet-5-5` under the $1 per-run cap.

### 5. Attribution accuracy

| Link in the chain | Today on rodentradar.com | Evidence |
|---|---|---|
| Copy leaving Tract carries `?ref=` | Only if the copy has a link; Claude's reply had none | Reply body [verified] |
| Landing page reads `ref` | Yes, into `window.__RR_SITE__.attribution`, then GA4 events | `curl /?ref=test-eval` showed `"attribution":{"ref":"test-eval"}` [verified] |
| `ref` survives to the pricing page | **No**: not in a cookie or the session | `/pricing.php` served without it [verified] |
| Checkout form posts `ref` | **No**: the form has only a honeypot field | Live `/pricing.php` HTML [verified] |
| Stripe session carries `ref` | **No**: no `client_reference_id`, metadata only `offer` | `includes/home_checkout.php` [verified] |
| Tract reads Stripe | **No** connector granted in this run; Tract's Stripe ref support targets Payment Links only | `src/core/ref.ts`, connectors list empty [verified]; whether Jacob has a Stripe connector in Claude [not verified] |

Could a sale today be attributed? **No.** The best possible today is a GA4 `rr_link_click` with `ref`, and only when
the visitor clicks checkout on the same page they landed on. There is no purchase event with a ref.

The fix is one RodentRadar PR: keep `ref` in a first-party cookie, post it with the checkout form, and set
`client_reference_id` (and `metadata.ref`) on the session. Then grant Tract a read-only Stripe tool. Tract should
also stamp refs on `/checkout.php`-style flows, not only on `buy.stripe.com`.

### 6. Commercial outcomes

| What moves "10 kits by Feb 15" | Tract's part today |
|---|---|
| Daily replies to fresh "where are they getting in" threads (Reddit, Nextdoor, forums, Quora), each with a ref'd link | Drafts one good reply when handed a thread; can't find threads; can't approve the reply |
| A page per question people search (the field notes and mouse-count estimator already exist) | Shows proof under them; proposes nothing |
| Pest pros who claim directory pages (the "company-claims" card says "each claim is a chance to meet a pro") | A card with no address, no number and no work behind it |
| Knowing which of those produced a sale | Not possible (finding 1) |
| Watching price against alternatives | Restated a number from RodentRadar's own page |

What Tract contributed: a clear, true picture of what the site claims and what backs it, and one usable reply
draft. Nothing it did could have produced a sale. What would: a standing agent job that finds fresh threads every
day, drafts ref'd replies that pass checks, and lands them in a queue Jacob approves in one keystroke, plus the
attribution PR. [assumption: reply volume converts; there's no data either way]

## Bugs, confusions and dead ends

| Severity | What | Where |
|---|---|---|
| High | "Numbers backed" hard-fails list numbering and general figures; override refused | Copy checks, `claims_backed` |
| High | No ref survives to Stripe; Tract's refs only cover Payment Links | rodentradar.com, `src/core/ref.ts` |
| High | The board agent has no web search, so Discover can't run | `src/canvas/runner.ts` (`READERS`) |
| High | Code-provable facts are treated as docs-only | Proof on `llms.txt` anchors; no proposal to re-anchor |
| Medium | "Count it" loops; 0 can't be recorded; the decision never clears | `src/app.ts:419`, `Bet.tsx` |
| Medium | Agent can't see unannounced commits that Tract already computes | No MCP tool exposes `unshipped` |
| Medium | `begin_run` is blocked for in-app runs, which the server instructions require | `runner.ts:32` |
| Medium | A pasted thread is stored as "answered"; its URL isn't parsed; a blocked reply leaves the Inbox | `http.ts:415`, waiting list |
| Medium | "Getting started" ticks "Count your first sale" when the bet merely has a primary label | `ProductView.tsx:1393` |
| Medium | Days left: 71 vs 72 on the same phone screen and between the CLI and the app | Bet sentence vs bet card |
| Medium | Proof matched on a coincidental figure (the 25 in the estimator math against $25/month) | `src/core/things.ts` |
| Medium | `rodentradar.tract` isn't committed in the real repo | RodentRadar working tree |
| Low | Post checks assume X ("Fits X · 1852/280") for a forum reply; there's no forum channel | `distribution.ts` |
| Low | Two "Facts…" rows say the same thing; the second stays amber after a person confirms | Copy checks |
| Low | Starting the app inside the Tract repo registers Tract as a product | `cli.ts` open |
| Low | Top-bar pills wrap to two lines at 1440 px while Claude works | shot 6 |
| Low | Two GTMs named "New GTM", one empty; a stray "New group of people" audience shows on the canvas | `.tract` data, no prompt to clean |
| Low | The Map at 25% has frames empty while cards sit outside them, with text overlapping | shot 10 |
| Low | An ask is silently scoped to whatever copy is still open in the right panel | Request 4 instruction |
| Low (mine) | Two textareas on screen; an automated "type into textarea" overwrote the reply body. Not a product bug, but a person pressing Enter in the copy box gets a newline, not a send | Copy panel |

## Screens

| | |
|---|---|
| ![Portfolio home](./shots/rodentradar/1-portfolio-home.png) | ![RodentRadar canvas](./shots/rodentradar/2-canvas.png) |
| Portfolio: 8 decisions; #1 and #2 can't be acted on | Canvas: proof under each live sentence |
| ![Proof popover](./shots/rodentradar/5-proof-popover.png) | ![Map](./shots/rodentradar/10-map.png) |
| Proof popover on the eight-sensor sentence | Map: "Count your first sale" ticked with 0 sales |
| ![Reply checks](./shots/rodentradar/9-reply-checks.png) | ![Phone](./shots/rodentradar/12-phone-rodentradar.png) |
| The reply's checks: Approve blocked by list numbers | Phone: 71 days in the sentence, 72d on the card |

More: [count it](./shots/rodentradar/3-count-it.png), [count it again](./shots/rodentradar/4-count-it-again.png),
[agent working](./shots/rodentradar/6-ask-running.png), [reply draft](./shots/rodentradar/7-reply-draft.png),
[reply panel](./shots/rodentradar/8-reply-approve.png), [phone portfolio](./shots/rodentradar/11-phone-portfolio.png).

## The workflows that matter, each as one reusable component

1. **Answer someone asking.** Input: a thread (found or pasted). Output: one reply with a ref'd link, checked,
   waiting on one keystroke. The steps: search for threads, dedupe them by URL, check they're fresh, draft, check,
   queue for the person's yes, hand over a prefilled post link, and mark the find answered on "I posted it". Today
   it's split across Paste, Ask, Keep edit, Read, Approve, Copy and "I posted it". It should be one card kind
   ("Asked", with Reply on it) and one MCP operation. The same component serves pest-pro directory claims, which
   are inbound asks too.
2. **Prove what the site says.** Input: a live page. Output: each sentence with its proof, and a proposed code
   anchor whenever a fact rests only on docs while code says it. This exists and is good; it needs the re-anchor
   proposal and an exact-phrase match instead of a figure match.
3. **Count the bet.** Input: a read-only payments tool, or a person's number, including 0. Output: the count, the
   chance, and each sale's ref. One component used by the bet card, the portfolio row, the phone sentence and
   `tract status`, so days left is computed once.
4. **Wire attribution into the product.** Input: the repo. Output: a PR that carries `ref` from landing to the
   payment, made by the coding agent the first time `tract register` finds a checkout without it. It runs once
   per product and is reused across the studio.
5. **Tell people what shipped.** Keep it, but only for products whose buyers read changelogs (Tract, Strelva).
   Give the agent the commit list Tract already has.

## What to delete or merge

- **Merge** the eight places "never been counted" shows into one: the bet card. The decision list should show it
  once, and not at #1 when no action exists.
- **Merge** "Facts confirmed" and "Facts only your docs state" into one row.
- **Delete** the changelog suggestion for RodentRadar, and stop proposing it where the site has no changelog page.
- **Delete** "Check facts on every commit" as a decision: install the hook on register.
- **Merge** "Paste a review, call note or thread" with the reply flow. A thread is someone to answer; a review or
  call note is something to write from. One button shouldn't do both and close both.
- **Merge** `gtm/site-truth.json` (RodentRadar's own invariants) with the `.tract` facts, or have Tract read it as
  proof, so the site doesn't keep two lists of what it may claim.
- **Delete** empty GTMs (two named "New GTM") and stray starter cards after a week untouched, with an undo.

## What agents should do on their own

| Without asking | Asking (one keystroke) | Never |
|---|---|---|
| Search for fresh threads daily and add them as finds with URL and date | Approve each reply's words | Post, send or publish |
| Draft a reply per find, with a ref'd link, that passes checks | Confirm a promise only Jacob can make (every kit vs Night 1 review) | Approve its own copy |
| Re-anchor docs-only facts to code when code says the same words | Grant a read-only Stripe/GA4 tool | Turn on tools |
| Pull the sales count by ref once a day | Merge the attribution PR | Merge PRs |
| Open the attribution PR on RodentRadar | Keep, test longer or kill on Feb 15 | Set the bet |
| Keep the commit list in its context for changelogs | | |
| Snapshot rival pages weekly and flag price changes | | |

## Not verified

- Whether Jacob's Claude has a Stripe or GA4 connector that Tract could be granted (the scratch run's connector
  list was empty).
- Whether any kits have sold outside Tract.
- The MCP surface from an outside harness (Claude Code / Codex on `tract mcp`). The in-app runs used the same MCP
  server under the hood, but I didn't drive it directly, since this session's own Tract MCP points at the real data.
- Whether replies convert, and whether threads fresher than four years exist in volume. The one search I ran found
  only old ones.
- `tract hooks`, publishing to the repo, and the pull-request path (gh was disabled on purpose).
