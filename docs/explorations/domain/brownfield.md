# Brownfield audit: the domain architecture as it exists, and where it stops

Round two, one of seven. This is the deliverable "existing domain architecture and limitations". It reads the
code at commit `a8f66ac` (branch `docs/ux-exploration`), not the docs. Round one's product-level findings are in
[../synthesis.md](../synthesis.md) and [../primitives-and-capabilities.md](../primitives-and-capabilities.md);
this file cites them instead of repeating them and corrects them where the code disagrees (section 5).

Labels: "verified" means I read the code at the cited `path:line`. "Assumption" means inferred, not run. Nothing
here was executed except `grep`; no exploit in section 4 was tried.

## 1. The primitives as they exist

### Where state lives

Three kinds of storage, written by up to four processes at once: the app server (`tract`), every `tract mcp`
an external harness starts, the `tract mcp` the in-app runner spawns per request, and the CLI.

| Store | Holds | Writer discipline |
|---|---|---|
| `<product>.tract` YAML at repo root | offer, facts and their locks, rules, bet, board, history, pages, copy, briefs | `updateDoc` reads, mutates, writes to a temp file and renames (`src/truth/files.ts:197-209`). Atomic per write, no lock between read and write |
| `~/.local/share/tract/tract.db` SQLite (WAL) | products, proposals, signals, entities, readings, evidence links, alerts, requests, activity, runs, checkpoints, settings | Plain statements. `sql.tx` exists (`src/shared/sql.ts:23-37`) and is never called anywhere (verified, `grep "\.tx(" src` is empty) |
| `~/.tract/you.tract` | buyer, channels, communities, voice | `writeYou`, HTTP only |

### Product Truth (file-backed)

| Primitive | Fields | Invariants and where they're enforced | Lifecycle | Events |
|---|---|---|---|---|
| Offer | `promise`, `buyer`, `offer`, `audiences[]`, `pillars[]` (max 3), `disqualifiers[]` (`src/core/types.ts:95-109`) | "One promise" is structural: a single `promise: z.string()` field (`files.ts:90`). An empty string passes; only `tract check` warns on the placeholder (`src/truth/check.ts:28`). A synthetic `default` audience is always prepended from `buyer` (`files.ts:254`) | Rewritten only by `decide` on an `offer` proposal (`src/truth/index.ts:355-357`) | none |
| Claim (fact) | `id`, `says`, `proof`, `confirmed{print,excerpt,on}` (`files.ts:98-108`) | Status computed on every read from anchor vs lock (`index.ts:108-127`). Fact ids are not checked for uniqueness (zod array, `find` takes the first). Code-anchored facts lock themselves on first sight with no person (`index.ts:132-142`, test `tests/domain.test.ts:747-763`). Markdown-anchored facts wait (`claimtext.ts:65`) | unverified → verified (auto or `confirmClaim`) → stale/removed → verified again on confirm, or revised/dropped through a fact proposal | `CodeClaimChanged` once per new fingerprint, deduped in `truth_claims_seen` (`index.ts:120-125`); `ClaimRevised` on revise or drop (`index.ts:238-241`) |
| Anchor (proof) | `file`, `lines`, `phrase`, `url` (`types.ts:10-14`) | Must resolve inside the repo (`anchors.ts:44-46`). Phrase = first line containing it (`anchors.ts:65`). A `url` anchor is always "found" and fingerprints the address string (`anchors.ts:43`). Under `TRACT_STAGED=1` reads the git index (`anchors.ts:32-39`) | n/a | n/a |
| Rule | `id`, `scope`, `kind` (avoid, replace, max_words, max_items, note), `value`, `source`, `version` | Scope regex in schema (`files.ts:113`) and MCP (`mcp/server.ts:30`). Deduped by scope+kind+value (`index.ts:206`). Non-note rules become hard copy checks (`core/rulecheck.ts:16-33`); `note` rules are filtered out and enforce nothing (`rulecheck.ts:18`). `version` is always 1: nothing increments it | added by `commitRule` (HTTP or accepted proposal); never edited or deleted by any path | `HumanRuleUpdated`, which has no handler (verified: only emit site `index.ts:211`, no `events.on`) |
| Proposal | `kind` rule/offer/fact, `payload`, `rationale`, `status` (`types.ts:111-121`, table `db.ts:31-35`) | Fact payloads validated by `FactChange` at propose and again at accept, and the new proof must exist (`index.ts:20-38`, `231-235`, `310-316`). Rule payload checked only at accept (`index.ts:350-351`). Offer payload never validated; an all-empty offer proposal is accepted as a no-op (`mcp/server.ts:421`, `files.ts:279-284`) | open → accepted/rejected. Dropping a fact auto-rejects its other open fact proposals (`index.ts:248`) | accept may emit `ClaimRevised` or `HumanRuleUpdated` |
| Bet | `stage`, `says`, `test{by,pass}`, `primary`, `count`, `tally[]`, `log[]` (`types.ts:52-66`) | Date regex (`files.ts:52`). Written only through `PUT /api/products/:p/bet` (`server/http.ts:376-406`); `withHistory` keeps tally and stamps calls (`core/bet.ts:28`) | testing → holding/scaling/killed, any direction, every call logged | none (activity line only) |
| Copy (asset) | `kind` (hero, pricing, page, post, email, changelog), `card`, `title`, `body`, `file`, `to`, `replies`, `approved`, `published`, `suggested`, `delivered` (`types.ts:341-363`) | Approval binds to a hash of title, body and recipient (`truth/assets.ts:18-22`) and is dropped on read when the hash no longer matches (`assets.ts:38`). Approve refuses a hash the person didn't see (`assets.ts:141`), an email without a recipient, failing fact checks always, failing limits without a reason (`assets.ts:137-150`). Which checks are "facts" is decided by the id prefix `claims_` (`app.ts:208`). Publish writes only approved text, only inside the repo, never over a file Tract didn't write (`assets.ts:56-70`, `169-191`) | empty → suggested → (accepted) → approved → published (page kinds) or delivered (post, email). Any edit revokes approval. Delivered is terminal | none; a delivered reply sets its signals to answered by direct call (`app.ts:226`) |
| GTM page | `page`, `pages[]{id,name,board,history,bet}` (`files.ts:128-129`) | Swap moves board, history and bet only (`truth/pages.ts:38-49`). Last page can't be removed (`pages.ts:82`) | add (opens it), open, rename, remove | none |

### The board (file-backed, owned by Truth, shown by Canvas)

| Primitive | Fields | Invariants and where | Lifecycle |
|---|---|---|---|
| Card (`ArchNode`) | `id`, `kind` (9), `label`, `status`, `surface`, `url`, `audience`, `perception`, `agentReadable`, `notes`, `at`, `by`, `shape`, `area`, `image` (`types.ts:212-233`) | Unique ids and surface-needs-type in `problems` (`core/architecture.ts:6-24`), checked on every read and write. A card with no `by` counts as the person's (`truth/architecture.ts:36`). Any content change by a person sets `by: "you"` (`architecture.ts:51-54`) | idea, building, live; authorship you/claude |
| Edge | `from`, `to`, `label` | Both ends must exist (`core/architecture.ts:19-22`) | no authorship |
| Frame | `id`, `label`, `at`, `size`, `area` | Unique ids only. No `by` field, so no protection | membership by corner (`activity.ts:71-77`) |
| Board change (`BoardChange`) | `at`, `by`, `why`, `added`, `changed`, `removed`, `kept`, `settled`, `run`, plus the board before (`files.ts:63-80`) | Last 20 kept (`truth/architecture.ts:13`, `102`). First draft of an empty board, or any change while the trust switch is on, lands settled (`architecture.ts:100-101`) | unsettled → settled (keep) or undone (this change and every later one, `architecture.ts:137-138`) |
| Brief | `text`, `next`, `adopted`, `by`, `at` per node, `""` for the product (`files.ts:154`) | Node must exist (`mcp/server.ts:399-400`). New `next` resets `adopted` (`canvas/board.ts:22-25`) | replaced on each write; `next` cleared by a person or by an agent passing `""` |

### Live Signal and the shared tables (SQLite)

| Primitive | Table | Invariants | Lifecycle |
|---|---|---|---|
| Signal (find) | `signals` (`db.ts:43-49`) | `unique(product, source_url)`; strength clamped (`signal/signals.ts`). `truth_version` stamped from the offer | open → answered (reply delivered or quote pinned) / dismissed → open (reopen). Three dismissals with the same reason emit `SignalsDismissed` (`signal/index.ts:79-91`) |
| Entity | `entities` (`db.ts:40-42`) | `email unique`, `url unique`; resolved by email then url (`signal/entities.ts:26-40`). `owner_product` is whoever filed first | created, never updated except email backfill |
| Reading | `signal_readings` | none beyond types; value, label, period, source are free text from the caller | append-only |
| Evidence link | `arch_evidence` | primary key only; no check that the node exists or that the signal belongs to the product (`index.ts:339`, `mcp/server.ts:355-358`) | link / unlink |
| Alert | `canvas_alerts` (`db.ts:61-64`) plus computed `promise_vs_product` (`canvas/index.ts:39-49`) | `key unique`; stored `claim_changed` alerts hide while the claim is verified (`canvas/index.ts:50-58`). Kinds `cross_channel_drift` and `category_overlap` are declared (`types.ts:184`) and never raised | raise → resolve |
| Request | `agent_requests` (`db.ts:66-70` plus v2.1 columns) | Duplicate open ask returns the first (`canvas/requests.ts:49-55`). `branch` is always `'production'` | open → running → done/failed; running → failed on restart |
| Agent run | `agent_runs` | none | begun by `begin_run`, or implicitly when the same agent name writes within 20 minutes (`canvas/activity.ts:15`, `206-215`) |
| Run log | `runs` | none | append-only; read only by `state()`, which the web app never reads (verified: no `.runs` use of `State` in `web/src`) |
| Activity | `activity` (`db.ts:79-84`) | newest 800 per product (`activity.ts:17`, `168`) | append-only, with the board after each board write |
| Checkpoint | `checkpoints` | none | save, restore. Board only, in SQLite, so not in git |
| Setting | `product_settings` | only the trust switch uses it | HTTP only |
| Click | `clicks` | only dismissals are written (`signal/index.ts:83`) | append-only |
| Domain event | `domain_events` | four types (`types.ts:454-460`) | append-only |

Two engineering facts sit under all of this. Domain events run their handlers synchronously in the emitting
process, with no transaction (`shared/events.ts:19-22`), despite the comment on line 3 and ADR 0006. And a
read is not a pure read: `truth.offer()` can write the lock into the `.tract` file, adopt legacy versions,
update `truth_claims_seen` and emit `CodeClaimChanged` (`index.ts:280-284`). The commit hook is the one read
that records nothing (`index.ts:106-119`).

## 2. The AI implementation

### Where a model runs

There is no model call inside Tract (verified: no SDK import; `canvas/requests.ts:1-5` says so). Models act in
two ways.

1. The in-app runner spawns the Claude Code CLI headless (`src/canvas/runner.ts`). Three spawn sites: a request
   (`spawnFor`, `119-157`), an approved email to Gmail drafts (`mail`, `180-214`), and starting a product
   (`start`, `219-290`). Connector discovery also spawns the CLI but stops at its init event, before any model
   call (`signal/connectors.ts:66-104`).
2. Any external harness (Claude Code, Codex, Cursor, T3 Code) on `tract mcp`, with whatever else that harness
   is allowed to do.

The runner's sandbox is real and deterministic: `--restricted`, `--permission-mode dontAsk`, built-ins limited to
Read, Grep and Glob, an explicit allow list of 13 Tract tools plus the granted connectors' read tools, no
session persistence, a 6-minute kill (`runner.ts:18`, `21`, `133-149`). The mail run gets exactly one Gmail
tool and `resolve_agent_request` (`runner.ts:189-210`). External agents get none of this.

### Every MCP tool

27 tools and 3 prompts (`src/mcp/server.ts`). Class: R reads, P proposes (waits on a person), W writes directly,
C controls runs and views.

| Tool | Class | What it touches | What's checked deterministically |
|---|---|---|---|
| `get_portfolio`, `list_products`, `get_offer`, `get_signals`, `get_coherence_alerts`, `get_assets`, `get_architecture`, `get_activity`, `get_runs`, `get_checks`, `list_checkpoints` | R | reads; note `get_offer` and others may write locks and alerts as a side effect of reading | product exists |
| `start_product` | W | creates the `.tract` file, appends to `.ignore` and `AGENTS.md`, installs a git pre-commit hook, registers the product (`89-128`, `truth/start.ts:51-60`) | no existing `.tract`, absolute dir, every claim's proof resolves, name not taken by another dir |
| `open_board` | C | starts the app if needed | block id exists |
| `add_signal` | W | signal and maybe a shared entity | zod shape, dedupe by url |
| `suggest_asset` | P | `assets[id].suggested`, or a new empty asset that carries it (`assets.ts:97-123`) | kind for new copy, card exists, target path safe, replies belong to the product, not delivered |
| `propose_architecture` | W | the open page's board, applied at once (`319-346`) | board schema, `problems`, person's cards untouched |
| `link_evidence` | W | `arch_evidence` | signal exists. Not the node, not the product match. No activity line, no run |
| `record_reading` | W | `signal_readings`, activity line with `who` = the agent's `source` string (`383`) | node exists, finite number |
| `write_brief` | W (advice is P) | `briefs` in the file; `next` shows in the gate as advice | node exists |
| `resolve_agent_request` | W | closes any open request with any text (`408-412`, `requests.ts:74-79`) | request is open. Not who filed it, not which product |
| `propose_offer_change`, `propose_rule`, `propose_fact_change` | P | `truth_proposals` | fact: full `FactChange` plus proof found now; rule: scope regex; offer: nothing |
| `begin_run` | C | new `agent_runs` row, kept in the connection's memory (`38`, `473-478`) | product exists |
| `save_checkpoint` | W | `checkpoints` | none |
| `restore_checkpoint` | W | board, as an agent change (agents' cards only) (`app.ts:379-386`) | checkpoint is on the open page |
| `fork_gtm` | W | adds a page and opens it for everyone (`547-562`, `pages.ts:54-67`) | none |

Prompts: `start`, `status`, `ship` (`mcp/prompts.ts`) plus the server `INSTRUCTIONS` (`server.ts:21-27`). The
runner builds its own request prompt (`runner.ts:57-78`). That prompt still says "Start from branch", asks for
"a short new branch name" that `propose_architecture` has no field for, and tells the model to talk about
"suggestion (not branch)" (`runner.ts:63`, `66`, `72`). It predates ADR 0008 and the direct-edit board.

### The agent's actual contract

What an agent can do without anyone's click: edit the open board (its own cards and any frame), add finds and
entities, record numbers, pin finds to cards, write briefs, group work into runs, save and restore checkpoints,
fork and switch the open page, close any request, and start a product, which writes into the repo and its git
hooks. What waits on a person: copy (as a suggestion), rules, offer lines, fact changes, and advice. What no MCP
tool can do: approve, confirm, commit a rule, set the bet, keep a run, flip the trust switch, grant a
connector, publish, deliver. The name test pins the last list (`tests/domain.test.ts:304-310`,
`tests/watch.test.ts:128`).

| Guarantee people rely on | Enforced by code | Trusted to the model |
|---|---|---|
| Agents never change a person's card | yes, `applyByAgent` (`truth/architecture.ts:73-83`) | |
| Agents keep the person's frames | no: `next.frames ?? now.frames` replaces them (`architecture.ts:103`, test `pages.test.ts:120`) | the tool description asks it to |
| Copy waits for a yes | yes, over MCP; approval is a hash check | over HTTP or the YAML, see 4(e) |
| A fact is true | only that the anchor string exists in a file | that the words match what the anchor means |
| Agent-drafted facts start unconfirmed | no: code-anchored ones lock on first sight | `start_product`'s own description says the opposite (`server.ts:94`) |
| Numbers are real | no | "Never invent numbers" (`server.ts:367`) |
| Quotes are what someone said | no | "Never invent facts, numbers or customers" (`runner.ts:76`) |
| Who did what | no: `agent` is a free parameter, default the client name (`server.ts:36`) | the agent names itself honestly |
| Gmail draft exists before "sent via Gmail" | yes: only a successful `tool_result` for the named tool counts (`runner.ts:327-328`, `app.ts:223`) | |
| Agent work is grouped as the person's ask | only for in-app requests (`server.ts:40-46`) | external agents calling `begin_run` |

## 3. How people and agents share objects

Writers. The person writes through the HTTP API on 127.0.0.1 (`server/http.ts:476-479`). Agents write
through MCP in their own process, against the same file and database. Hand edits and git checkouts write the
file. The app learns of all of them through `server/live.ts`: a folder watch plus an mtime poll on each
`.tract` file, and a second read-only SQLite connection polling `pragma data_version` with per-product
signatures (`live.ts:1-60`). Changes nobody recorded are attributed to "file" after 1.5 seconds of quiet
(`http.ts:92-118`).

Runs. One prompt's worth of an agent's writes. `begin_run` opens one; otherwise writes join the same agent
name's run if it was active in the last 20 minutes (`activity.ts:206-215`). A run's net effect is folded from
board history (`activity.ts:216-249`). Only board changes are keepable; copy suggestions, proposals, readings
and finds carry a run id in activity but have their own accept paths or none.

Keep and undo. Board changes apply immediately. "Keep" only sets `settled` so windows stop marking them
(`architecture.ts:115-121`); it is review after the fact, not a gate. Undo restores the board before a change
for agents' cards and drops that change and every later one, whoever made them (`architecture.ts:125-139`). The
UI ghosts and the cursor follow only the newest change or run (`web/src/views/ProductView.tsx:151-163`,
`1039-1047`); older unkept runs are listed in Activity. Unkept changes are not gate items (`app.ts:261-328`).

Checkpoints. A named copy of one page's board in SQLite. A person's restore replaces the board through
`saveProduction` with no base, so cards whose content differs become the person's; an agent's restore goes
through `applyByAgent` (`app.ts:379-386`).

Activity. One feed per product: board diffs in words with the board after, copy, numbers, advice, bet, pages,
checkpoints, keep, undo (`types.ts:522`). It is a second event log beside `domain_events`, and the one the UI
and agents actually read.

The cursor. Not a position stream. It sits on the selection of the running in-app request, labelled with its
progress, or on the newest unkept change's cards (`ProductView.tsx:1042-1047`, `FreeCanvas.tsx:767-776`).
External MCP agents never show a cursor while working.

The gate. `waiting()` builds it on every read from file and DB state: call, bet, copy to send or read, fact
fixes beside their facts, unproven facts, outdated copy that's out, ship, up to 8 unpinned finds, rule and offer
proposals, setup, advice (`app.ts:261-328`). Its order is hardcoded. The same "is the bet due" logic is written
again in `portfolio()` (`app.ts:465-478`), `tract check` (`truth/check.ts:29-31`) and the GTM checks
(`canvas/gtmchecks.ts:37-48`).

Trust switch. Per product, HTTP only (`http.ts:241-244`). When on, agents' changes land settled
(`server.ts:338`). Copy and sending are unaffected.

## 4. Findings

### (a) Hardcoded, where agents could compose

- The board's vocabulary: nine `NODE_KINDS`, four lanes in `COLUMN` (`core/architecture.ts:55`), shapes and
  areas inferred in `core/shapes.ts`, and the runner prompt restating what each column means
  (`runner.ts:73`). Areas already exist as a looser axis. An agent could propose kinds and lanes per product
  if cards referenced domain objects (round one's `ref` option).
- GTM checks are a fixed list of seven families in code (`gtmchecks.ts:37-94`). Rules are the only
  person-authored checks, and they apply only to copy. Checks as rule data (scope: board, bet, page) would let
  an agent propose a check and a person accept it, using the proposal path that exists.
- The gate's kinds and order (`types.ts:483`, `app.ts:261-328`). A per-kind policy (wait, auto-keep, batch)
  is the shape round one asked for; today the only policy knob is the board trust switch.
- The connector filter is two word lists (`connectors.ts:26-40`). Deliberately so; but it means safety
  depends on vendors' tool names, and a catch-all tool can never be used.
- Asset kinds and their skip rules for checks are spread over `ASSET_KINDS`, `ASSET_CHANNEL`, `DELIVERED`
  and `app.ts:195`. A `listing` channel exists with no asset kind (`types.ts:45`, `334`).

### (b) Exists, but too thin to carry weight

- Rules: `note` rules do nothing deterministic, `version` never moves, nothing edits or deletes a rule. The
  one learning loop, three identical dismissals, proposes a `note` rule "Score down signals like these"
  (`app.ts:154-156`) that nothing reads. The loop ends in prose.
- Events: four types, one with no handler, two alert kinds never raised, no transaction. Most cross-context
  effects are direct calls in `app.ts` (confirm resolves the alert, `413`; deliver answers signals, `226`).
- Evidence links: no node check, no product check, no feed line, no run.
- Entities: no history, no relation to a product beyond the first filer, no MCP read beyond the `state()` dump.
- Play: a glossary entry and a nullable column no tool sets (`signal/index.ts:53`).
- `runs` table and `clicks`: written, never read by the app.
- Edges: no author. An agent can't remove or relabel any edge, its own included; existing edges win the merge
  (`truth/architecture.ts:91`).
- Checkpoints cover one page's board only, not copy, facts or bet.
- The agent cursor is a decoration over request state, not presence.
- Requests: `branch` column fixed at `'production'`; external agents never call `start`, so their work shows
  no progress.

### (c) Duplicated

- Four "run" records: `runs`, `agent_runs`, `agent_requests`, and `history[].run`.
- Two event logs read by different consumers (`domain_events`, `activity`), plus `live.ts` signatures as a
  third way of noticing change.
- Five finding shapes: `Check`, `GtmCheck`, `CoherenceAlert`, `truth/check.ts` `Finding`,
  `canvas/coherence.ts` `Finding`, all projected again into `GateItem`.
- "Bet is due" in four places (section 3). "People kinds" twice with different members (`app.ts:162` vs
  `254`). The agent-name list twice (`activity.ts:103-114`, `ProductView.tsx:62`). `content()` and `edgeKey`
  in three files.
- Round one's audience, competitor and surface duplications stand (primitives doc, "Duplicated").

### (d) Strong, and worth protecting

- Person-card protection in `applyByAgent`, defaulting unknown authorship to the person.
- Approval bound to a hash of exact words and recipient, plus the "hash you read" check. Edits revoke by
  construction, not by bookkeeping.
- Publishing: approved text only, inside the repo, symlink-safe, never over foreign words without "replace".
- Gmail confirmation read from the CLI's tool result stream, not from the model's text.
- The in-app runner's sandbox flags.
- Three-way `rebase` for a person's saves, so an old window can't roll back an agent's change.
- Copy checks are pure functions in `src/core`, shared by server and web.
- `FactChange` validated at both ends; the commit hook reads the git index and records nothing.
- Every read of the `.tract` file is schema-validated; every write is atomic by rename.
- Human-only switches (trust, connector grants, bet) have no MCP path, with tests.

### (e) Invariants that depend on model behaviour and shouldn't

1. The gate holds only for agents that use MCP and nothing else. The HTTP API has no auth or origin check and
   reads any body as JSON whatever its content type (`http.ts:73-81`). Any local process, including a coding
   agent with a shell, can approve copy (the hash is in `get_assets`), confirm facts, accept proposals or keep
   runs. `tract facts confirm --all` confirms every fact from a shell (`src/cli.ts:266-268`), and the commit
   hook's failure message points the agent at exactly that situation. The YAML can be edited directly to set
   `approved`, `confirmed`, `by: you` or `settled`; the feed then says "file", nothing more. Assumption, not
   tested: a web page could send `text/plain` POSTs to these routes, since there is no CORS or origin check.
   What stops all of this today is the line in AGENTS.md and `.ignore`.
2. "Copy can't be approved on an unverified fact" reduces to "on a fact whose anchor string exists". An agent
   drafting facts in `start_product` gets every code-anchored one verified with no person
   (`index.ts:132-142`), the opposite of what the tool tells it. Nothing relates the fact's words to its
   proof. A `url` proof is auto-verified too, because `writtenOnly` only looks at file extensions
   (`claimtext.ts:65`), and it never goes stale. So a product can be started with every fact verified and no
   code at all.
3. The hard "Numbers backed" check accepts any figure found in buyer quotes (`core/checks.ts:53`, `app.ts:183`).
   Quotes are signals of a "people" kind pinned to a card, and an agent can create both with `add_signal` and
   `link_evidence`. A number can be laundered into approvable copy in two tool calls.
4. Readings drive decisions. `record_reading` values are unverified, and `primaryOf` matches labels by
   substring (`core/bet.ts:20-24`), so an agent's number can become the bet's count, its pace, the portfolio's
   "It passed. Keep and scale?" and the `n` stamped on the person's own keep/kill call (`http.ts:398-399`).
5. Attribution is self-declared: the `agent` parameter, the reading's `source`, and the 20-minute grouping by
   name. Two sessions both called "Claude Code" merge into one run.
6. A person's frames are protected only by instruction (above).
7. Review can expire. History keeps 20 changes; an unkept change that falls off can no longer be undone or
   kept, and its cards stay. Undo takes every later change with it, including other agents' runs.
8. Agents overwrite each other. `propose_architecture` takes a whole board with no base, so a second agent
   working from an older read removes the first agent's unkept cards. Person saves have `rebase`; agent saves
   don't.
9. `fork_gtm` switches the page everyone is looking at; the person's next edits land on the agent's fork.
10. No transaction anywhere, and no lock on the `.tract` file across processes. `decide` writes the file then
    marks the proposal (`index.ts:348-359`); a failure in between leaves an applied change still open.
    Assumption: concurrent lost updates are rare because each read-modify-write is milliseconds long.

## 5. Corrections to round one

| Round one says | The code says |
|---|---|
| "A product can only start in a folder that has code" (synthesis §2, citing `start.ts`); "Product can't exist without a repo" (primitives) | `checkStartable` needs a directory without a `.tract` file, nothing else (`start.ts:44-48`). Blank starts need no claims. Git is optional (`server.ts:124`). `start_product` needs one claim whose proof resolves, and a URL proof always resolves |
| A url-backed claim never goes stale | True, and incomplete: it is also verified on first sight without a person (`index.ts:135`), contradicting `anchors.ts:7` |
| Rules scoped to an audience never fire because copy is checked with `audience: "default"` | True for named audiences. `audience:default` rules do fire, since `readTruth` injects a `default` audience from `buyer` (`files.ts:254`) |
| "Waiting for a yes" has four shapes and "the gate flattens them by hand in `waiting()`" (primitives) | Three of the four. An unkept board change is never a gate item; it lives in Activity and the ghosts |
| Only four domain events exist | Effectively three: `HumanRuleUpdated` has no handler. And events are not transactional, contrary to ADR 0006 and `events.ts:1-3` |
| Facts are "re-checked on every commit" (synthesis §2) | Only once the hook is installed (a gate setup item, `app.ts:324`). The hook records nothing, so alerts appear on the next app or MCP read |
| Agents work "with keep and undo" | Keep and undo cover board changes only, and keep is after the fact: the change is already live |
| "Agents get only tools whose names read" (README, echoed in round one) | True for the in-app runner. External agents get whatever their own harness allows |
| Run has two tables (primitives) | Four run-like records (section 4c). The `runs` table has no reader in the app |
| Contexts per README: three. ADR 0006 still says four, with Execution & Safety | Three in code. ADR 0006 is stale (not a round one claim, but round one leaned on its event model) |

Everything else in synthesis §2's table checked out against the code: `results` dropped in v3 (`db.ts:118`),
page swap limited to board, history and bet (`pages.ts:44`), email can't publish (`assets.ts:25`), the 20%
drop rule (`web/src/views/board/Watch.tsx:95-100`), opening on the busiest product (`web/src/App.tsx:44`), the
`exec` block (`connectors.ts:30`).

## 6. What this means for the rest of round two

The first-round engines (one proposed-change shape, a decision record, an outcome record) would sit on a base
whose own gate is enforced only at the MCP boundary. Before widening what agents may do, the cheapest
structural moves the code suggests are: a per-launch token on the HTTP API and an origin check; an author and
an "auto-verified" mark on facts, so agent-drafted facts wait like doc facts; provenance on readings and
quotes (which tool, which run) before they can back a number or count a bet; a base board on
`propose_architecture`, reusing `rebase`; and one run record. Each removes a duplicate or a trust gap without
adding a destination. These are options, not decisions.
