# Tract and agents: an evaluation on Tract's own go-to-market

Run on 2026-12-06 against `main` at `cb0f1d3`. Nothing in the product code was changed.

Tract's own bet is the test bed: *"Running a product's GTM through Tract makes its results visible"*,
which passes at *3 products with results tied to their links by 2027-02-01*. I ran the four loops
(research, execute, measure, improve) with real Agent SDK runs on a clone of this repo, then drove the
MCP server as a cold client.

**How it was isolated.** Every run used a fresh scratch folder:
- `TRACT_DB`, `TRACT_STORE`, `TRACT_YOU`, `XDG_DATA_HOME` and `TRACT_PORT=4550`. `tract store`
  confirmed the scratch Postgres folder.
- The product repo was a `git clone` of this worktree, with its `origin` repointed to a temp bare repo.
- `TRACT_GH` pointed at a fake `gh` that logs and prints a fake URL.

Nothing touched `~/.local/share/tract`, port 4317, the main checkout or any real account. Nothing was
sent, published or opened as a real PR.

**Spend.** Three real runs, **$0.643 total** (cap was $4):

| Run | Model | Cost | Time |
|---|---|---|---|
| Research | Sonnet 5.5 | $0.353 | 66 s |
| Ship, through the app's own runner | Sonnet 5.5 | $0.082 | 15 s |
| Cold agent with MCP only | Sonnet 5.5 | $0.208 | 27 s |

Everything else was deterministic: HTTP clicks as the person, the MCP over raw JSON-RPC, and the CLI.

**Labels.** "Verified" means I ran it and saw the result. "Code" means I read it in the source but
didn't run it. "Assumption" means neither.

## Top 10 findings, by impact

1. **Measuring is broken on this machine: connector discovery finds zero tools.** (Verified)
   - `discoverWithClaude` (`src/signal/connectors.ts:70`) runs `claude -p … --restricted`. In Claude Code
     2.1.332, `--restricted` "ignores user, project and local settings files", so the init event
     reports `mcp_servers: []`.
   - Without the flag, the same command lists the claude.ai PostHog, Vercel, Gmail and Google Drive
     connectors and more, all `connected`.
   - Result: `GET /api/products/tract/connectors?refresh=1` returns `[]`. `tract results pull` says
     *"Grant Stripe, Vercel or PostHog"*, but there is nothing to grant. The once-a-day pull, the bet's
     count and "Count it from a tool" can't start.
   - The flag has been there since `0011710` (Dec 1), so a CLI change probably flipped its meaning.
     The tests use a fake `discover`, so they can't catch it.
2. **Tract's own bet can never count itself.** (Verified)
   - `measureOf("Products with results")` returns `null` (`src/core/outcomes.ts:109`). The pass line
     counts *products*, not visits, sign-ups or payments.
   - I recorded a sign-up by ref through `record_outcome`. `tract status` then showed
     `results: 1 sign-up`, but the bet still read `not measured yet` and the first decision is still
     *"The bet has never been counted"*.
   - The number the bet needs is a portfolio query: products with at least one outcome by ref.
     `get_portfolio` has the data, but nothing computes it.
3. **"Write it up" fails for any repo with more than about 10 unannounced commits.** (Verified, see
   screenshot 03)
   - `shipAsk` (`web/src/views/story/plain.tsx:312`) lists up to 30 commit subjects.
   - `POST /api/products/:product/requests` caps `instruction` at 2000 characters
     (`src/server/http.ts:307`). Tract has 50+ unannounced commits, so the request is 3,376 characters.
     The person sees *"instruction: Too big: expected string to have <=2000 characters"*.
   - Only 10 of Tract's commit subjects (73 characters on average) fit. The decision that waits on
     Tract today can't be acted on from its own button.
4. **In-app agents can't do research.** (Code, then confirmed by both agent runs)
   - The board runner grants Tract tools plus `Read`, `Grep` and `Glob` only (`src/canvas/runner.ts:32`,
     `:35`). There is no `WebSearch` and no `WebFetch`.
   - The PostToolUse fence for web content exists and works (my research run used it), but no in-app
     run can reach the web. Discover and Expand only work when a coding agent brings its own web tools.
   - The cold MCP-only agent said the same thing unprompted: *"No web or search tool, so I could only
     review the 5 existing signals."*
5. **The ship run drafts from commit titles alone.** (Verified)
   - `shipAsk` tells the agent to *"Read what they changed with git show"*, but the runner has no
     shell. The agent said so in its answer: *"I couldn't run git show here."*
   - The changelog it wrote has a factual slip: *"people data now lives in a local database instead of
     your .tract file"*. People data moved from SQLite to Postgres; it was never in the `.tract` file.
   - Every copy check passed, because the changelog cites no fact. Checks guard facts. They don't
     guard a sentence that sounds true and isn't tied to anything.
6. **Copy can be over a channel's hard limit while the header says "Checks pass".** (Verified,
   screenshots 02 and 03)
   - The launch post came back at 447 characters, against "Fits X: 447/280".
   - `suggest_asset` returns its failing checks and asks the agent to fix and suggest again once. The
     agent didn't.
   - `get_checks` and the header's "Checks pass" look only at approved or current words, not at
     suggestions waiting for a yes. The suggestion panel doesn't show the failure before Accept either.
7. **A template item can ship with an unfilled placeholder.** (Verified)
   - I put a named value inside one item's fill-in (`with: { ask: "… {agents-cant-send}" }`).
   - The item rendered with a literal `{agents-cant-send}`, passed every check, and was approved by the
     template yes (`state: approved`).
   - Named values render in the template body but not inside fill-ins, and no check catches leftover
     braces.
8. **Research floods the inbox instead of grouping it.** (Verified, screenshot 01)
   - 8 signals from one research run became 8 separate "Write a reply" decisions. The portfolio went
     from 3 decisions to 13.
   - The agent tagged them with themes (build-no-sell ×5, many-products ×3, agent-approval ×2), but
     themes only group into one decision after a shipped commit or copy names them ("you asked, we
     shipped").
   - The ranked list buries "The bet has never been counted" under eight replies. Three of those
     signals rested on post titles alone, because Indie Hackers returned 403.
9. **The loop that changes the next agent run barely exists.** (Code and verified)
   - What exists:
     - Checks feed back within a run. Both runs fixed an amber after `propose_architecture` returned
       it.
     - Hand edits become rules once the person clicks (`src/core/edits.ts`, swap rules are hard
       checks).
     - Three dismissals with one reason propose a note rule (verified: *"New rule: Score down signals
       like these"*).
   - What doesn't:
     - Rejections carry no reason and never reach a prompt. `historyOf` passes the last 6 requests'
       answers, not what was kept or rejected.
     - Note rules are text the runner prompt never tells the agent to read.
     - The chance of passing doesn't steer what the agent does; `decide.ts` ranks by days left.
   - Bug: the dismiss API isn't atomic. A call with one bad id wrote two rows before failing, and the
     rule then said "Dismissed 5 times" for 3 signals.
10. **The MCP surface has grown to 36 tools and 68 KB before the first call.** (Verified)
    - The audit counted 27. `tools/list` is 67,911 bytes, about 17k tokens. Only 9 tools are typed, and
      those return the payload twice: `get_offer` is 6.7 KB of text plus 5.3 KB structured,
      `get_channels` 12.2 KB plus 8.2 KB.
    - `get_architecture` on a one-card board is 14 KB, and 6.9 KB of it is the 50 unshipped commits.
    - The server's own instructions say *"call begin_run first"*, but the app's runner doesn't allow
      `begin_run`. Every in-app run logs *"Blocked begin_run: not allowed"* as its second step.

## Loop by loop

### 1. Research: find who's asking, record it, group it, check it against the code

**Ran:** Sonnet 5.5, Tract's own `outsideHook` and allow-list `gate`, plus `WebSearch` and `WebFetch`.
$1.25 cap; it spent $0.353.

| Measure | Result |
|---|---|
| Time to first signal | 38 s; done in 66 s, 32 turns, 31 tool calls |
| Signals recorded | 8, all with `source_url` and themes; no emails |
| Quotes checked by me against the live page | 2 of 2 verbatim ("I built ten products and marketed zero of them", "How do you actually get people to notice your side projects") |
| Weak signals | 3 on title only (IH 403), 2 from search snippets; the agent flagged every one and scored them lower |
| Grouped | 5 themes; `build-no-sell` 5 signals, `many-products` 3, `agent-approval` 2, `results-tracking` 1, `announce-shipped` 0 |
| Checked against code | Each theme got yes/partly/no with a path; spot-checked: `src/truth/shipped.ts`, `src/core/ref.ts`, `src/mcp/server.ts` are right |
| Board change | 1 idea card ("Indie Hackers and DEV threads"), fixed once after the amber check |
| Cost per usable ask | about $0.07 (5 asks with real quotes) |

**Works:**
- Evidence is immutable and deduplicated, and quotes are fenced as untrusted.
- People land in `tract people` as "Asked" with their words.
- The brief became the product's next step.

**Breaks:**
- No web in-app (finding 4).
- No Reddit or HN results came back; the agent said so.
- Nothing tells the agent to pin a signal to an audience card. The canvas still says *"No quote from
  a real buyer yet"* under both groups of buyers while 5 quotes sit in the inbox.
- Themes are free strings, so grouping depends on one agent reusing its own spelling.
- `list_products` isn't in a sensible research allow-list, and the agent tried it first.

**The honest market read:**
- The loudest ask is "I build and can't sell". Tract answers that only partly: it organizes, it
  doesn't find buyers.
- Nobody in the results asked for "a sales plan kept with the code".
- "Review before publishing" shows up as a real preference, and it's one Tract owns.

### 2. Execute: "Tell people what you shipped: 50+ changes"

| Step | What happened | Person needed? |
|---|---|---|
| Click "Write it up" | Rejected: 3,376 > 2,000 characters (finding 3) | Avoidable (bug) |
| Same ask with 10 commits | The runner took it; 15 s, $0.082, Sonnet | No |
| Changelog | Drafted from commit titles, no `git show`; one wrong clause; all checks pass vacuously | No |
| Launch post | Drafted; uses a real buyer's words and the confirmed `agents-cant-send` fact; 447/280 for X | Avoidable (the agent should fix it) |
| Accept the suggestion | One API call | Essential |
| Publish as a pull request | Branch `tract/changelog-ef4c5d5` pushed to the temp bare repo with `CHANGELOG.md`; fake `gh pr create` called with a plain body; default branch untouched; throwaway worktree removed | Essential (one click) |
| After the PR | The "Tell people what you shipped" decision came back straight away: `published` is only set by publish, not by a PR, and Tract never learns the PR merged | Avoidable |
| Template, a 3-person "you asked, we shipped" email | `approve-template` correctly refused while the subject was 41/35 (hard check), and correctly refused a stale "touches" line. After a shorter subject, one approval covered 3 items. One item went through with a literal placeholder (finding 7) | Essential: 1 accept + 1 approve |

- **End to end, as designed:** 2 clicks from a draft to a PR, and that part works.
- **On Tract today:**
  - The first click fails.
  - The post needs a fix the agent was told to make and didn't.
  - The decision reappears after the PR.
- **Time to value:** about 1 minute of agent time, $0.08, and 3 person actions where 2 should do.

### 3. Measure: can results come back for Tract?

- **Can a result land?** Yes. `record_outcome` by ref works. It took a sign-up on
  `launch-portfolio-home`, tied it to the copy, and `get_outcomes` and `tract status` show it.
  - It also accepts an outcome for copy that was never approved or published, with no warning. An
    agent could log results for words that never left.
- **Can one come back on its own?** No, on two counts:
  - Discovery is broken (finding 1).
  - Tract has nothing that carries a ref yet: no site, no landing page, no Stripe link. Its only card
    is an idea ("Show HN post").
- **Does a pull spend money with nothing granted?** No. `tract results pull` with nothing granted
  exits in 0.3 s and spends nothing. Good.
- **What "3 products with results tied to their links" should mean in code:** the count of products
  in the portfolio with at least one outcome by ref since the test started. It's a pure function over
  `get_portfolio` rows. Until it exists, the person types the count by hand. Two smaller changes would
  help:
  - Tract's own copy should publish through each product's README or changelog link with a `?ref=`.
  - "Count it" should offer this portfolio number when a bet's primary names products.

### 4. Improve: does an outcome change what the agent does next?

| Signal | Reaches the next run? | Evidence |
|---|---|---|
| A check's result after a write | Yes, inside the same run | Both runs re-proposed the board to fix "number lacks a trail" |
| `suggest_asset`'s failing checks | Sometimes | The changelog was fixed ("Removed the flagged name"); the post wasn't |
| Hand edits to copy | Yes, after a person clicks the offered rule; swap rules are hard checks | `src/core/edits.ts`, `AssetPanel.tsx:186` |
| Dismissals | Proposes a note rule after 3 dismissals with one reason | Verified; the count was inflated by the non-atomic dismiss |
| Rejecting a suggestion | No: no reason is captured, and nothing feeds it to a prompt | `historyOf` in `runner.ts:91` |
| Approvals, PR merges | No: a merge is invisible to Tract | Verified (the ship decision reappeared) |
| Outcomes raising or lowering a claim's confidence | Not built | No code path found (architecture lists it) |
| Chance of passing steering priorities | No: the ranking uses days left and the kind of decision | `src/core/decide.ts:66`, `:105` |

**Where it breaks:** the learning store is the person's clicks, and the agent never reads them back.
A rejection teaches nothing, a note rule is a string nobody is told to read, and outcomes never reach
claims.

## The six operations, as code paths today

| Operation | Deterministic half that exists | Judgment half, reachable through MCP alone? | Needs app clicks? |
|---|---|---|---|
| Discover | `add_signal` (dedupe, immutable evidence, fencing), `get_evidence` | **Partly.** Only if the agent brings its own web tools; Tract's runner has none | No |
| Expand | `propose_architecture` with `subjects`, `get_subjects`, `propose_same_subject` | **Partly.** Same web gap; adding a rival only happens inside a whole-board resend | A subject merge needs a yes |
| Compare | `fork_gtm`, a GTM offer per page, `get_offer` | **Partly.** No compare tool: an agent can fork but can't diff two GTMs or a rival against our facts | Compare view is app-only |
| Verify | `get_checks`, `tract check`, `get_coherence_alerts`, `propose_fact_change` | **Yes.** The cold agent did it fully | Confirming a fact is a click (by design) |
| Monitor | Daily results pull (blocked, finding 1), page snapshots on preview refresh | **No.** No watch, schedule or alert primitive; the cold agent recorded "open signals = 5" as a reading because nothing else existed, which pollutes readings | Watch is "still to come" |
| Synthesize | `write_brief` (kept as a belief), `suggest_asset`, `propose_claim_change` | **Yes** | Accept and approve are clicks (by design) |

**Cold agent, MCP only:**
- It was told nothing but "you're connected to tract". In 27 s for $0.21 it did Verify and
  Synthesize, and the other four only partly.
- It listed 10 points of friction. The ones I confirmed:
  - It has to resend the whole board.
  - `get_architecture` is huge.
  - There's no way to put a source on a number in a card note, so it deleted the numbers.
  - `write_brief` with node `""` is unclear.
  - There's no watch tool.
  - Subjects are hidden inside `propose_architecture`.
  - The offer's `default` audience duplicates `solo-builders` and is missing from `get_subjects`.

## The MCP surface as a cold agent meets it

| | Value |
|---|---|
| Tools / prompts | 36 / 3 (`start`, `status`, `ship`) |
| `tools/list` | 67,911 bytes, about 17k tokens; the largest is `get_offer`'s schema at 11.2 KB |
| Server instructions | 1,317 characters; good, but they tell agents to `begin_run`, which the app's runner blocks |
| Typed (`outputSchema`) | 9 of 36; typed tools send the same data twice (text and structured) |
| Read payloads on Tract | `get_channels` 21.9 KB, `get_architecture` 14.2 KB, `get_offer` 12.9 KB, `get_portfolio` 3.8 KB, the rest under 1.3 KB |
| Latency | init 211 ms; reads 0 to 89 ms |
| Failure messages | Good and actionable: *"Unknown product "nope". Run `tract init` in its repo, or /mcp__tract__start."*, *"No node "nope" in production. Use an id from get_architecture…"*; zod enum errors list the valid values. One unclear: `get_evidence` with no args says "Pass id or url" but doesn't say where ids come from |
| `get_checks` on Tract | `pass`, with zero checks, while the bet has never been counted and a post sits at 447/280; a green that means "nothing checked" reads as "all good" |

**What a fresh agent has to read to be useful:**
- The server instructions.
- `get_offer`, `get_architecture` and `get_signals`. That's about 28 KB of state before doing anything.
- Plus the `suggest_asset` description, which is 1.5 KB and carries the copy rules.

**Overlap:**
- `link_evidence` overlaps `add_signal`'s `card`.
- `propose_fact_change` is a narrower `propose_claim_change` (the code says so).
- `get_coherence_alerts` is a subset of `get_checks`.
- `list_products` overlaps `get_portfolio`.
- `get_runs` overlaps `get_activity`.
- `resolve_agent_request` overlaps every writer's `request_id`.
- `record_reading` and `record_outcome` are two ways to store a number.
- `save_checkpoint`, `list_checkpoints` and `restore_checkpoint` are three tools for one idea.

### Consolidation proposal: 36 tools to 16

No capability is lost. Approve, confirm and send stay off the MCP (ADR 0001). This renames and removes
MCP tools agents depend on, so it needs your yes before anyone builds it.

| New tool | Replaces |
|---|---|
| `get_product` (typed; `include: offer, board, copy, signals, checks, commits`) | `get_offer`, `get_architecture`, `get_assets`, `get_signals`, `get_coherence_alerts`, `get_checks` |
| `get_portfolio` (typed) | `list_products`, `get_portfolio` |
| `get_history` (`kind: activity, runs, checkpoints`) | `get_activity`, `get_runs`, `list_checkpoints` |
| `get_channels` (optional id) | `get_channels`, `get_channel` |
| `get_evidence`, `get_subjects`, `get_outcomes`, `get_relationships` | unchanged |
| `add_signal` (with `card`) | `add_signal`, `link_evidence` |
| `propose_board` (a patch: add, change or remove cards and subjects, not the whole board) | `propose_architecture` |
| `propose_claim` (fact, belief, rule, offer line) | `propose_claim_change`, `propose_fact_change`, `propose_rule`, `propose_offer_change`, `write_brief`'s belief |
| `propose_same_subject` | unchanged |
| `suggest_copy` | `suggest_asset` |
| `record_result` (by ref or by card) | `record_outcome`, `record_reading` |
| `run` (`begin`, `checkpoint`, `restore`, `fork`, `answer`) | `begin_run`, `save_checkpoint`, `restore_checkpoint`, `fork_gtm`, `resolve_agent_request` |
| `start_product`, `open_board` | unchanged |

Rules that go with it:
- Every tool is typed and returns `structuredContent` only, with a one-line text summary.
- `get_product` defaults to a summary under 4 KB.
- `get_checks` reports suggested copy as well as approved copy.

## Workflows that should each become one reusable capability

Each should be one prompt and one runner `kind`, with its own model, tool list and cap. That replaces
asks hand-built in React (`shipAsk`, `askedAsk`, `replyAsk`, `proofAsk`) and the MCP prompts.

| Capability | What it does | Runner kind and cap |
|---|---|---|
| `research` | Web search and fetch (fenced), `add_signal` with card and theme, check against the code, `write_brief`; returns themes | New `research` kind: Sonnet, Read/Grep/Glob plus WebSearch/WebFetch, $1 cap |
| `ship` | Reads the commits server-side (no 2,000-character prompt), with `git show --stat` run by Tract and passed in, then changelog, one post, and a fix to each failing check before returning | `board` kind; Tract supplies the diff, so no shell is granted |
| `reply-to-asks` | One theme, one template, items from the signals; the template yes | Exists as "you asked, we shipped"; extend to themes before anything ships |
| `pull-results` | Exists (`collect`) | Needs discovery fixed first |
| `verify` | Fact proofs, links, counter-evidence search | New; deterministic half is `tract check --web` |
| `weekly-status` | Exists as the `status` prompt and `tract status` | Keep |

## What agents can do on their own within budgets, and what needs a person

**Agents can do on their own:**
- **Research:** $1 a run, at most one a day per product.
- **Results pulls:** $0.25 a day, as today.
- **Verify:** proof checks are free; a web counter-evidence pass costs $0.25.
- **Drafting:** changelog, posts and replies, about $0.10 each.
- **Proposing:** board changes as tracked changes.
- **Monitoring:** page snapshots of rivals and channels.

Each run lands as one run the person keeps or undoes. The measured cost of a useful outcome is
$0.07–$0.35, so a $5 a week per-product ceiling covers daily research and every draft.

**A person is needed for these:**
- Every send and publish, and the merge of a PR.
- Confirming a fact.
- Accepting a rule or an offer change.
- A template's yes after reading a sample.
- Granting a connector.
- Calling a bet keep or kill.

All of these are essential by ADR 0001 and 0010.

**Interventions in this evaluation that were avoidable:**
- The 2,000-character failure.
- A post the agent should have trimmed.
- The ship decision returning after the PR.
- Three title-only signals to dismiss.
- Eight separate reply decisions.
- The bet that can't count itself.

That's 6 avoidable against 5 essential.

## What I didn't verify

- Results coming back from a real connector, because discovery returned none. I didn't grant anything
  real, by design.
- Whether the runner's tract MCP child inherits `TRACT_YOU` and `TRACT_PORT`. It's passed only
  `TRACT_STORE` and `TRACT_DB` (`runner.ts:277`). If the SDK doesn't merge `process.env`, an in-app
  run's `get_portfolio` would read `~/.tract/you.tract`. No tool I granted reads it, so I didn't test
  it. (Assumption.)
- Gmail drafts, Stripe and the phone deck.
- Page pictures; I ran with `TRACT_PAGE_PICTURES=off`.
- One run per loop, so the numbers have no variance behind them.

## Screenshots

- `shots/tract-and-agents/01-home-after-research-and-ship.png`: the portfolio home after one research
  run. 13 decisions, 8 of them single replies.
- `shots/tract-and-agents/02-launch-post-draft.png`: the post suggestion at 447 characters for X, with
  Accept and no warning.
- `shots/tract-and-agents/03-write-it-up-too-big.png`: "Write it up" failing on the 2,000-character
  cap while the header says "Checks pass".
