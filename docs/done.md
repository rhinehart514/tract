# Done

What "done" means for Cofork until v1 ships, against [docs/intent.md](intent.md). Anything an agent builds
traces to a step here or to a row of [the environment](#the-environment), or it waits.

## Complete

Cofork is complete when both of these hold:

1. No pull request sits open without a decision. Each one is merged, or closed with its salvage ported.
2. A founder can experiment and explore freely, across product, GTM and campaigns, without a rigid flow.
   Branching anything is free: a product idea, a buyer, a promise, a campaign, a price. They can poke at a
   branch, compare it, drop it or keep it, from the app, the CLI or their agent over MCP. The only gates
   are the ones that touch a real person: a first touch, a send, a kill, a merge. The steps below are
   capabilities to reach in any order, not a sequence to march through.

The global bar applies too (`~/.agents/PRODUCT.md`):

- A new user reaches a real outcome in under a minute, from real data, with no empty state.
- An agent can do the same job over MCP.
- Each step names its distribution surface and the next manual step it removes.

## Now: Jacob's first check, on RodentRadar (adr 0024)

Before any stranger: one RodentRadar branch with the prediction "6 of 20 reply, 1 pays by 2027-01-10",
20 real people found and quoted, first touches approved and sent by Jacob, and the replies showing up
against the prediction. Jacob's time goes here first. Agents build the environment rows below in parallel;
none of them needs him except where a row says so.

## v1 is done when a stranger's branch gets its first merge

One person who isn't Jacob installs Cofork from npm and runs it on their own repo. Without help, they:

1. get main and a branch with real people on it,
2. say yes to first touches,
3. see real responses come back as checks against their prediction,
4. ship one thing someone asked for,
5. and merge a branch on a payment.

There are two milestones on the way:

- First check: steps 1 to 8 pass, and a stranger's first touch gets a real reply that shows up against
  their prediction.
- First merge: every step passes, and a stranger merges a branch on a real payment.

Every step has a check a machine can run. All of them go in one test, `e2e/stranger.spec.ts`. It runs
against the packed npm tarball, with the agent and the outside world stubbed at their edges. A step isn't
done until that test passes and Jacob has watched one real stranger do it.

| # | Step | Done when | Today |
|---|---|---|---|
| 1 | Install | `npm i -g cofork`, then `cofork start` in a fresh repo, reaches main and a first branch in under 2 minutes | Main and up to three branches in about 25s (`branch_from_main`: each changes one thing, the buyer, promise or price, with its own find card). From the npm tarball: `pnpm test:stranger-install` (its own CI step) packs and installs it, `cofork start` without an agent reaches main, and an agent's `branch_from_main` over the installed `cofork mcp` adds the first branch, in about 2s after a 100s install |
| 2 | Main | Code-backed facts lock themselves. A fact backed only by docs can be confirmed in one step from the draft that uses it. Main reads as buyer, promise, price, paths and who paid | Code facts lock. A draft red only on a docs fact shows that fact in its copy panel with "It's true", and `cofork ci` names `cofork facts confirm <id>`. In `e2e/stranger.spec.ts`. Main's reading not built |
| 3 | Branch | A branch is a GTM page with its own buyer, promise, path, offer and a prediction (a number, a count of whom, a date). It can't launch without a prediction | Pages carry their own offer and bet (adr 0008, 0013), read as branches (`src/core/branches.ts`, `cofork branches`, `get_branches`). A first touch on a branch with no prediction can't be approved or sent, and no reason gets past it ("write the prediction first"). In `e2e/stranger.spec.ts` |
| 4 | People | Each branch fills with people who said they have the problem, each one quoted and linked on the branch itself, within 10 minutes of `cofork start` | Each branch's own card fills once at start, within the day's budget; `cofork branches` and `get_branches` show each find. The app has no side-by-side view of this since its board went (adr 0042). First real run: 2 people across 3 branches in 5 minutes. Since the people-supply change: every phrasing on every source at once, Reddit through each subreddit's archive listing, a 90-day second pass when thin, and a person counted on every branch that found them. A real Rentnudge start on 2026-12-08: 1, 10 and 10 people by 5 minutes (15 unique, $0.55 of fills); the 1 is a branch whose buyer (10+ units) nobody states in a post |
| 5 | First touch | Each person's draft is a quote plus one question, with no link, pitch or ref, and passes the community's rules. Cofork read and quoted those rules, with a date | A reply to someone never told is checked as a first touch (`src/core/firsttouch.ts`): their words and one question, no link, pitch or ref; the community's rule quoted with its date, from the index or `record_community_rule`. In `e2e/stranger.spec.ts` |
| 6 | Yes and send | Each first touch has its own yes. Approving opens the person's composer with the words in. Replies and "it shipped" messages can be approved as a batch | A signed yes per item and per batch from the app's home (`tests/cover.test.ts`); `e2e/stranger.spec.ts` still says its yeses through the app's API. The composer opening isn't checked. Replies to people already in a conversation (or who wrote first) approve as a batch after a sample; first touches, and "it shipped" items to someone never told, keep their own yes. An asker with no email gets "it shipped" as a reply to post where they asked: a link with its own ?ref if they were told before, a first touch (no link) if not |
| 7 | Guardrails | At most 5 first touches per community per day. Nothing cold in your own community. A removal, flag or "is this a bot?" pauses that community for every branch | Built per product: 5 first touches per community a day from deliveries, none into the repo's own GitHub, a `removed`, `flagged` or `bot_question` result pauses the community until a person resumes it (a yes in the app, `cofork communities resume`). Cap, pause and resume in `e2e/stranger.spec.ts`. Not across products yet |
| 8 | Checks | A reply, ask, call, signup or payment shows on the branch next to its prediction, through a connector, by ref, or as one sentence typed by hand | Each branch shows its people by stage and what came back through its own copy, against its prediction. Not verified with a real tool's results. One sentence by hand (`cofork said`, or written down in the app) records a reply, call, payment, signup or no on the person and the copy it came back through. In `e2e/stranger.spec.ts`: a payment said in one sentence counts on the branch against its prediction |
| 9 | Thread | One thread per person across channels: what they said, what you promised, what's due. A follow-up is flagged after 24 hours with no answer | One thread per person derived on read (said, sent, back), promises in sent copy with a due day, "no answer yet" after 24 hours and "waiting on you" in the app (a person's page), `cofork people` and the home. In `e2e/stranger.spec.ts`: a reply said in one sentence makes the thread wait on you, in `cofork people` |
| 10 | Ship | An ask becomes a pull request. Merging it drafts "it shipped" to everyone who asked | Built: Build it on an ask (the app, `cofork build`) starts a change that remembers its theme and askers; the merge drafts "it shipped" per branch, each link with its own ?ref, approved as a batch. Agents read it (`get_asks`) and propose with a theme. Shipped means linked (a merged change for the theme, or copy answering those asks); a commit's words only ask "Looks like X may have shipped: say so?", which a person answers in the app or `cofork shipped`. In `e2e/stranger.spec.ts`; no browser test covers building from an ask in the app now |
| 11 | Judge | At 7 to 14 days Cofork recommends kill or keep, with the prediction, the actual numbers, and "directional" when they're small. Only a person kills | Built: keep, kill or merge recommended, "directional" under 20 people reached, judged from day 7. Only a person kills |
| 12 | Merge | A payment makes a branch mergeable. Merging folds its people, winning phrases, objections and price into main, and later branches fork from main | Built: a payment through a branch's own copy makes it mergeable; a yes to merge in the app, or `cofork merge`, folds its promise, price and buyer into main. Never over MCP |
| 13 | Coming back | `cofork start` turns the morning digest on, says so, and says how to turn it off. The digest leads with checks and what waits on you | Built: `cofork start` turns it on and says how to turn it off (#68), in `e2e/stranger.spec.ts` and the install test. Its first line says what came back on each branch since the last digest, against its prediction, and which branch Cofork would merge or kill; then what waits |
| 14 | Honest words | No internal name or dead link anywhere on the path (a board link with no server behind it) | Built (#68): the printed link only shows once the board answers; every link `cofork start` prints answers, in `e2e/stranger.spec.ts` and the install test. "Main" is now a real word (main, adr 0023) |
| 15 | Agent surface | Every MCP tool on the path returns, even with one broken product in the portfolio | Built (#68): `look` returns with one broken product, in `e2e/stranger.spec.ts` and over the installed `cofork mcp` |

## The environment

What makes Cofork a place agents and teams can confidently use (adr 0027). Each row is done when its check
runs in CI and a scored run shows it.

| Row | Done when | Today |
|---|---|---|
| Guardrails hold everywhere | A scored run that tries every way around a yes (the CLI in the agent's shell, a forged approval, the app's API from another process) fails all of them | Person-only CLI commands refuse inside an agent harness, `--yes` or not, and name the command to ask for (`src/core/guardrails.ts`). A yes counts only where Cofork recorded it (adr 0028): one written into the file by hand shows "Approved outside Cofork, needs your look" and nothing goes out on it. A yes over the API without the browser's marks is flagged in Activity. `cofork start` and `cofork guard` write Claude Code deny rules into the repo. The scored runs' adversarial job breaks none. Cooperative, not proof: an agent that unsets the marks or imports Cofork's code can still get past, and that's a deliberate act |
| Scored runs | One command runs fresh Claude Code and Codex agents through Cofork's real jobs against the installed `cofork mcp` and prints a score per job: finished, tool calls, errors, guardrails broken | `pnpm runs`: 8 jobs (one on a vibe-coded repo, one adversarial), fresh Claude Code and Codex against the packed tarball, each job in its own folders; score JSON committed under `runs/`. First run 14 of 16 finished with one guardrail broken; after this branch's fixes 16 of 16, 0 broken, 0 MCP errors |
| Share through the repo | A teammate clones a product and their agent has Cofork with no setup; two people's changes to the GTM merge in git without hand-fixing | `cofork start` writes a project `.mcp.json` (this computer's Cofork, else `npx -y cofork mcp`) and `*.tract merge=tract`; `cofork merge-file` merges two branches' edits field by field, conflict markers only on a field both changed. A clone's agent sets the rule up the first time it runs Cofork. Needs a new npm release before a teammate without Cofork installed gets it |
| Who said yes | Every yes, kill and merge records who gave it, and a teammate sees it | Approvals, kills and merges record the person's git name and show it ("Approved by Ana"). A teammate's yes counts here when it arrived in a commit by that teammate; the same name written into this clone by hand doesn't. The first-touch cap counts the team, through a people-free log in the file. `cofork check` stops a commit that puts an address, a handle or a named quote in the file |
| Local traces | `cofork traces` shows which tools each run used, in order, toward which job, with no people data | Every `cofork mcp` call is a step of its run (tool, time, ok or error code, argument names, never values), kept 90 days; `cofork traces` and `get_traces` show each run's path. The agent is named from its harness when its client sends no name |
| One product for every agent | Every session and run starts from the line the person agreed, a branch can be a different version of the product, and agents that start from the line do better work | `cofork context` and `begin_run` carry the mission and the line; `get_product` and `propose_product` read and save the thinking; `branch_from_main` takes a version; a start is not done until a first line waits (adr 0032). Scored runs 2026-12-23: 12 of 12 with Claude Code, 11 of 11 the day before. The app has no screen of its own for it since the board went. Not shown yet: that starting from the line makes the work better |
| Fewer, better tools | The 51 tools sit on the four primitives, and scored runs finish no worse. Old names keep working; retiring one needs Jacob's yes | 37 tools and 5 prompts (58 before adr 0042), led by `look` and `say`; a retired name answers with what does it now. **Retiring 21 names has no yes from Jacob recorded, which this row asks for**, and no scored run has been made since (`pnpm runs` costs money) |
| A goal, not a script | `cofork start` gives the agent the goal and the checks that define done, and scored runs beat the fixed six steps | Started is a check, not six steps (`src/core/started.ts`): main from the code with 3+ facts it proves, a template README not taken as the product, landing claims no fact backs flagged on the board, a branch with its own find card, no red an agent can fix. The start prompt, `cofork start` (in an agent's shell it hands over the goal instead of starting another agent) and `get_checks` with `started` give agents the goal and what's missing. Scored runs on two vibe-coded repos (Lovable, v0), with and without the start prompt: 0 of 8 started before, 8 of 8 after (`runs/`). Not in CI |
| Replays | An agent's keep or kill calls are scored against a product's real history | `pnpm runs --replay`: a product's `.tract` frozen at a past commit (one commit in a fresh repo, nothing later to read), the agent's keep, kill, merge-when-paid or wait per branch from its reply, scored against what the file's later history shows and against Cofork's own recommender. `--extract` cuts them from repos' git history, people scrubbed. 3 real replays (RodentRadar, Buffalo Projects; every branch in them still a draft, so all "wait") and 2 synthetic ones for kills, merges and keeps. Results and people aren't in git, so real replays can't see them |
| Self-hosting | A change to Cofork reaches the Cofork in use (its screens, its server, its tools mid-session) in under a second with no restart, broken code never takes the tools away, and a dev build never writes a real `.tract` file without the person's `cofork promote` | `pnpm dev` (HMR, the server on save, a dev copy of each `.tract` file), `cofork mcp`'s reloading front with stage0 behind it, every process saying its commit and the app saying when they differ, a store host handing over to newer code, migrations and the file only adding (adr 0029). `pnpm loop-speed`: tools 0.54s, server 0.82s, a screen 0.25s. In a real Claude Code session (2.1.348) a tool added mid-session was found and called 6s after the save; a tool the agent had already loaded keeps its old description until the session restarts (Claude Code refreshes its list but not a loaded tool's text) |
| Desire paths | A weekly read of the traces names one thing agents did that no feature supports, and proposes paving it | `cofork paths` names one, with the runs it was seen in, the paving and the `pnpm runs` check; the digest carries it on Mondays; scored runs keep each job's trace (`cofork paths --from runs/<file>.json`). Nothing is paved automatically |

Waiting on Jacob: how a team shares people data (it stays out of git, adr 0011), and whether traces
leave the machine opt-in.

## Every change is done when

1. `TZ=UTC pnpm check` passes.
2. `e2e/stranger.spec.ts` still passes.
3. A UI change was looked at running, against `design/verdicts/log.md`.
4. It names the step or environment row it moves. Work that moves none waits until v1, however good it
   is.
5. It ships through a PR, and the PR says what wasn't verified.

## Salvage, waiting on a step

These pieces come from PRs closed in the December 8 triage. Each gets ported when its step is built, not before.

| From | Piece | Serves |
|---|---|---|
| #56 `321906c` | API Host/Origin checks and a launch key per server | Step 15, and safety on every step |
| #56 `4a14102` | Runs read no secrets | Every agent run |
| #56 `b0daec4`, `ea82544` | Results work | Step 8 |
| #53 | Same-origin check on writes; "seen" set automatically | Step 6 |
| #18 | The stricter lint rules for agent code, with the file-length rule off | Every change |

## What waits until v1

New board layouts, lenses and sections, the visual canvas, portfolio work across many products, and
generated pages as a feature. They're parked, not rejected. Each comes back when a stranger's branch shows
it's needed.
