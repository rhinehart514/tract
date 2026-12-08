# Code & Data audit: Tract @ canvas/foundation e29c7c9 (2026-12-08)

Read-only. One write made on purpose against the throwaway server at :4837 to prove CSRF:
a checkpoint named "audit-csrf-probe" on product `strelva` (e2e/.run copy). Nothing touched `tract`.

## Surface counts
- CLI: 31 `case` commands in src/cli.ts (~36 verbs incl. subcommands: facts confirm/prove/--history, outcomes add, results pull, subjects merge, share --off, store export, digest --on/--off).
- MCP: 51 tools + 4 prompts (start, status, ship, think). state.json said 38 on 12-07: +13 in a day under a "freeze surface" bet.
- HTTP: 82 `/api/` routes in src/server/http.ts.
- Postgres: 37 tables over 17 migrations. `embeddings` (migration 2) has no reader or writer.
- Web: views + board/ + story/ ~16k lines; ProductView.tsx 2,387 lines. Only unreferenced-by-UI API fn: `api.reopen` (POST /api/signals/:id/reopen).

## Findings, worst first

### HORRIFIC 1. The local API has no auth, no Origin check, no Host check, and reads any body as JSON -> CSRF + DNS rebinding
- src/server/http.ts:89-98 `anyJson` rewrites every non-GET body to application/json whatever its content type.
  A cross-site `<form enctype=text/plain>` or `fetch(..., {mode:"no-cors", body: JSON})` is a "simple request": no preflight.
- No CORS/Origin/Sec-Fetch-Site/Host/token check anywhere in src/server/*.ts (grep). Bind is 127.0.0.1 only (http.ts:707).
- Proven live: `curl -X POST :4837/api/products/strelva/checkpoints -H 'Content-Type: text/plain' -H 'Origin: https://evil.example' -H 'Sec-Fetch-Site: cross-site' --data '{"name":"audit-csrf-probe"}'` -> 200, written.
- Proven live: `Host: attacker.example:4837` -> 200 on /api/state, so DNS rebinding can READ everything (people data, copy, facts).
- What any web page the founder visits can trigger with POST (no secrets needed):
  - POST /api/products/:p/changes (http.ts:582-590) -> Sonnet run in a worktree with Edit/Write/Bash(git+test), then pushes a tract/ branch and opens a PR via the person's gh (src/canvas/changes.ts:197-213). Attacker text is the instruction.
  - POST /api/products/:p/requests (http.ts:340-350) -> board run with Read/Grep/Glob + WebSearch/WebFetch, instruction = attacker text, not fenced as untrusted. Read + WebFetch = exfil of repo files.
  - POST /api/start {dir} -> Claude run on any folder; POST /api/start/blank {dir} -> writes a .tract file into any folder; POST /api/register {dir} -> registers + Haiku prove run.
  - POST /api/proposals/:id {decision:"accepted"} with sequential integer ids -> rewrites offer lines/rules in the .tract file.
  - POST claims/:claim/confirm, runs/:run/keep, history/keep, races/:race/keep, assets/:a/gmail, assets/:a/pull-request, assets/:a/delivered, results/pull.
- Bound only by the $5/day default budget (src/canvas/budget.ts:14) and needing product ids (guessable slugs).
- Fix: require a per-launch secret header (written where the app and CLI read it), reject requests whose Origin isn't the app's, check Host is 127.0.0.1/localhost, and stop coercing non-JSON content types.

### HORRIFIC 2. ADR 0001 holds only in tool names; every human-only action is one curl away for any local agent
- The only gate on human-only routes is "it's an HTTP route" (http.ts:1-3 comment). Coding agents in this same repo have Bash.
- Approve copy: GET /api/products/:p/assets returns `hash`; POST .../approve {hash, override:"reason"} passes the limit gate (src/truth/assets.ts:339-346). The approval stores no `by`, so an agent's approval can't be told from the person's.
- CLI, same reach: `tract facts confirm --all` (src/cli.ts:530-543), `tract change "..."` ($2 PR run), `tract outcomes add` (fabricated results), `tract budget 10000` (no upper bound, cli.ts:866-873; HTTP caps 10,000), `tract share`, `tract subjects merge`.
- The .tract file itself carries approvals and the fact lock (`approved: {hash}`, `lock`), so an agent with Edit can forge them; the server only logs "file changed outside Tract" (http.ts:118-129).
- The docs say "No tool lets an agent approve" (docs/agent-guide.md, docs/canvas.md "Approval"); true only for MCP.
- Fix: same secret as #1, held by the app only (not in env agents inherit); record `by` on approve/confirm; have `tract check` flag approvals/locks whose hash appeared in a commit not made through Tract.

### HIGH 3. Undoing one agent change silently removes every later agent card, including kept work and other agents' runs
- src/truth/architecture.ts:97-121 `undoAgent`: restores the snapshot's by:claude cards (`theirs` = by === "claude", :34), so every claude card added after it vanishes; frames come back wholesale from the snapshot (`h.board.frames`), so a person's later frame edits revert too; then `history.cut` deletes every later entry, kept (settled) ones included (src/truth/history.ts:80-83).
- No rev check against the live file, so after a git pull the snapshot can drop cards authored on another machine.
- src/app.ts:1070-1075 undoRun says it outright: "Undoing it takes every later change with it."
- Fix: undo by inverse ops of that change only (ops exist: core/boardops.ts), refuse or rebase when a later change touched the same card.

### HIGH 4. Results by ref can be written by any agent and never removed
- record_outcome (src/mcp/outcomes.ts:60-100) is open to every agent, tagged only with `createdBy`; no delete route in HTTP, MCP or CLI (grep signal/outcomes.ts: no delete). Bet auto-count and race verdicts ("B leads, 97%") read these.
- Fix: person-side "Not real" on a result (soft delete), and show agent-recorded vs tool-pulled in the count.

### HIGH 5. In-app Claude can't use the canvas tools external agents get
- src/canvas/runner.ts:52 TOOLS for board runs: no get_view, place_cards, bind_card, check_board, flag_cards, clear_flag, fork_cards, propose_claim_change, get_subjects, get_checks. It does get propose_architecture (whole-board replace).
- So "Ask Claude" in the app works through the pre-fold write path while the spec (docs/canvas.md MCP table) describes the new one.

### HIGH 6. The globally installed tract (MCP, merge driver, commit hook) runs whatever branch ~/Projects/tract is on, and today that build can't read new-shape files
- ~/.local/bin/tract -> ~/Projects/tract/bin/tract.mjs; Claude Code's tract MCP -> ~/Projects/gtm/bin/tract.mjs; both on `ui/agent-thread` (23c7ebb). bin/tract.mjs runs src/ directly when present.
- That build still has `arrange_board` (removed in 6e25441) and lacks get_view/place_cards/bind_card.
- Its readDoc on a new-shape file: "board.nodes.0.kind Invalid option: expected one of audience|intent|surface..." (ran it on a copy of e2e/.run/strelva/strelva.tract). So once a board is saved in the five-primitive shape, the installed MCP errors, and `tract merge` (registered in .gitattributes, resolved via PATH) fails -> git conflict instead of a by-card merge.
- Fails loud, not silent (zod rejects), so no corruption, but every repo breaks at once on ship. Fix: install from a pinned build (dist/ or npm), and add a `format:` version to the file that an old reader refuses with "update tract".

### HIGH 7. "Delete GTM" is one click: no confirm, no undo, and it drops that GTM's undo history
- web/src/views/board/Panels.tsx:119 -> DELETE /api/products/:p/pages/:page (http.ts:275) -> removePage + boardHistory.drop (src/truth/index.ts:649-653). Only git can bring it back, and only if committed.

### HIGH 8. Board runs are a lethal trifecta even without CSRF
- Board runs get Read/Grep/Glob with no path policy (runner.ts:730, policy defaults to none) + WebFetch/WebSearch + Reddit/HN/GitHub content. Outside content is fenced (outsideHook, runner.ts:237-330), which lowers but doesn't remove injection. Read can reach ~/.ssh, .env; WebFetch can carry it out in a URL.
- Fix: changePolicy-style path guard on Read for board runs (repo only, no dotenv/keys), or drop WebFetch from runs that read the repo.

### MEDIUM 9. Concurrent writers to the .tract file: read-modify-write with no lock across processes
- src/truth/files.ts:570-575 `updateDoc` = readDoc -> change -> writeDoc (tmp+rename, :521-524). Atomic per write, but `tract open`, each `tract mcp`, the CLI, git and hand edits all write the same file with no lock or rev compare. The window is small (sync), but last writer wins.
- Race undo is two writes (src/truth/races.ts:163-170): writeProduction then updateDoc for assets; a crash between leaves board and copy out of step.
- Ship undo lives in process memory (src/truth/ship.ts:130); gone on restart. It does refuse when the file moved (good).

### MEDIUM 10. The fold on read is lossy and runs on any unrelated write
- docs/canvas.md "Older files fold on read": map cards become comments, wordless lines are dropped, then the first save of anything (confirm a fact, set the bet) writes the new shape. A legacy kind and its edges are gone from the file after one click elsewhere; git is the only way back.

### MEDIUM 11. Merge driver: non-board fields lose the other side silently on a true clash
- src/truth/merge.ts:14 "every other field merges three ways per key, and this side wins a true clash": copy body, fact text, bet fields, bet.log (array without ids -> whole array) drop theirs with no comment. Board clashes become comments; copy and facts don't.

### MEDIUM 12. Overlapping concepts (the fold left the old ones in)
- Branching: GTM pages (adr 0008/0013) + fork_gtm + frames with their own values + Fork a frame + fork_cards races + checkpoints. Only RodentRadar uses pages (pages: in 3 of 10 .tract files under ~/Projects).
- Undo: client ⌘Z stack (ProductView.tsx:338, lost on reload), board_history (agent changes), runs keep/undo, checkpoints, race_steps, ship undo map, held decisions (6s), the trust switch.
- History logs: activity, runs, agent_runs, agent_requests, board_history, domain_events, checkpoints, race_steps.
- Checks: get_checks/gtmchecks, canvas_alerts (get_coherence_alerts), canvas_flags (check_board/flag_cards), draw_line conflicts (its own description says flag_cards is the better tool: think.ts:125 vs flags.ts:71).
- Review/inbox: Gate (Inbox), InboxDeck (narrow), StartHere, PortfolioHome decisions, look pill, RunReview, ChangeReview, CatchUp, Activity, Flags, ShipDrawer holds, morning digest.
- Positions: cards in the file's layout block; board widgets (w:bet etc., a sixth kind outside the five) in Postgres product_settings THINGS_LAYOUT (src/app.ts:1222-1226, ProductView.tsx:1383-1387).
- Claims: propose_fact_change and propose_claim_change both propose fact changes.

### MEDIUM 13. Agents write to whatever GTM the person has open
- "It changes the GTM that's open" (propose_architecture, server.ts:410-414); open page is server state set by POST pages/:page/open. fork_gtm opens the fork for the person. A person switching GTM mid-run splits an agent's run across two GTMs.

### MEDIUM 14. MCP instructions push what the UI hid
- server.ts:41-44 INSTRUCTIONS lead with save_checkpoint/restore_checkpoint/fork_gtm; the shipped bet-freeze-surface moved checkpoints/forks/Compare behind ⌘K. resolve_agent_request takes a bare request id with no product (server.ts:529).

### LOW
- PUT /view "only the app on this machine" check uses c.req.url origin, i.e. the Host header, not Origin (http.ts:669-671).
- Ship as PR leaves no activity line (http.ts: observe only when how === "apply").
- `tract check` comment says it never touches the store but calls connectStore() (cli.ts:446-448).
- Tool-name test misses ship/publish/keep/pull_request in domain.test.ts:350 (races.test.ts has keep).
- `embeddings` table dead; POST /api/signals/:id/reopen has no UI caller.
- link_evidence still says "a node in the architecture" (server.ts:456-459).

## Missing states (main objects)
- Board: loading skeleton + ErrorBoundary exist; person undo is in memory only; agent undo over-reaches (#3).
- Copy: delete is two-click confirm with no undo (AssetPanel.tsx:316-319); results tied to its ref are orphaned.
- Facts: drop is held 6s then final ("kept in the file's history" = git).
- Results: no remove, no correct (#4).
- Ship: loading/error/stale handled well (ShipDrawer.tsx:447-512); apply undo dies with the process; PR has no in-app trace.
- GTM: delete has no confirm or undo (#7).
- URL keeps product, card, tab=activity, inbox, look (web/src/lib/route.ts). It loses: the open GTM (server state, so a shared link opens whatever GTM is open on the server), viewport/zoom, multi-selection, ship drawer, race, run review dialog, Compare, ⌘K, checkpoints, the undo stack.

## Deletion list
1. GTM pages + Compare + fork_gtm + per-GTM offer (pages:, PUT pages/:page/offer, Panels GTM list, Compare.tsx 221 lines). Frames with their own values + Fork a frame + Ship cover it. Cost: migrate RodentRadar's pages into frames; MCP tool fork_gtm and the `gtm` param on propose_offer_change go (ask first: agent-facing names).
2. Checkpoints (table, 3 MCP tools, 2 routes, ⌘K command). Runs + undo cover "go back". Cost: 3 MCP names removed (ask first).
3. canvas_alerts + get_coherence_alerts: fold into flags (check_board). Cost: one MCP name.
4. draw_line: its conflicts kind is flag_cards; its other kinds are comment_on_board.
5. propose_fact_change: propose_claim_change is the superset.
6. propose_architecture for in-app runs: switch runner TOOLS to place_cards/bind_card/comment_on_board (keeps the tool for external agents for now).
7. Things/Live layout in Postgres for widgets: store widget positions in the layout block or drop free-placed widgets.
8. `embeddings` table, POST signals/:id/reopen, `runs` table (agent_runs + board_history cover it) after checking get_runs.
9. InboxDeck vs Gate vs StartHere vs home decisions: one list component with two densities.
