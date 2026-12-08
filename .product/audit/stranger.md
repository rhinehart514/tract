# Stranger walkthrough: Tract, canvas/foundation @ e29c7c9, 2026-12-08

Shots are in this folder. d-* and m-* are first-load screenshots of every route (walk1.log). d2-* through d7-* are click-throughs (walk2.log through walk7.log).
Servers: 4837 (the existing throwaway Strelva copy) and 4851 (mine: an empty store, killed afterwards). Temp repos are in tmp/.

## Worst first
1. "Turn it on" (check facts on commit) says it worked when it didn't. Home: toast "Turned on" and "Nothing to decide". Server: 409 "This folder isn't a git repo". The repo is a git worktree, and installHook only looks for .git/hooks (src/truth/start.ts:72-74). The error is swallowed and the board still asks. "Set it up for all" skips the same repos without saying so: /api/portfolio/commit-check returns `skipped`, and the UI ignores it (src/server/http.ts:374). Shots: d6-01-turn-it-on, d6-02, d5-14.
2. The bet sentence (the first thing the home asks you to do) saves after the first blank and collapses. Typing in "who" and pressing Tab saved the bet as "Agency owners". The second blank became "Agency owners pay $49/mo". Then the date and count blanks disappeared, replaced by "No stop rule yet. Click to write one" plus Not counted / Too early / It's 0 today / +1 / Set / Keep and scale K / Test longer T / Kill it X. The pill turned red: 3 checks. Shots: d5-06, d5-07.
3. The demo board fails the 10-second test. The promise isn't on the board. There are no headings or frames, just 22 near-identical cards. The bet panel is a row of empty blanks titled "What is Main betting on?". A "Tidied the board" toast the person didn't cause covers Map/List/Think/Run for about 5.5s, and Activity then says "You moved 21 cards". Shots: d-board, d2-01, d5-05.
4. Ship and Fork only exist on a right-click menu on a frame label. Searching "ship" in ⌘K finds only "Put on the board: Shipped". The Ship sheet is mostly empty: +0 −0, two dead buttons, and "Ship" there means writing the .tract file or opening a PR, not reaching buyers. Fork puts the copy off-screen, so all you see is a toast. Shots: d3-01, d4-02, d4-03, d4-05.
5. With no agent, after "Claude Code isn't on this computer... Start blank", the blank board's main button is "Draft from the code (in Claude Code, /mcp__tract__start)". The promise read from the README is in the file but not shown. Shots: d6-05, d7-02.
6. Front door: the README never mentions `tract setup`, but the CLI and `tract doctor` tell you to run it. Node 24.15 is required. Without Claude, `tract start` writes the literal placeholder strings into buyer and offer, takes the promise from package.json instead of the README tagline, and adds .gitattributes, .ignore and a pre-commit hook. It says "Commits are now checked against the facts" when there are 0 facts. `--no-open` prints a link to a server that isn't running. An empty *.tract file in the cwd makes `tract open` die with a raw schema dump. Unknown-command help leaves out proof, merge, share and budget.
7. Bad links fail silently. A bad product id redirects home with no message. A bad card id (desktop) turns into "About nope-not-real" in the ask box. Shots: d-bad-product, d-bad-card.
8. Home numbers that don't add up: "4 things to decide" over 3 rows. Tract shows "No board yet" though it has one. "Measured: None of 9 steps" became 12 after a fork. "$0.00 of $5.00 today" is never explained. Shot: d-home.
9. Layout. The note panel text has no left padding (d-deep-note). The frame rename box is tiny (d3-10). Framing 2 cards made a frame around 14 (d3-10). The "Claude" cursor tag permanently covers a card's text. The Ask Claude/More bar overlaps the card above. Think and Run look the same (d2-04 vs d-board). Notes turn into yellow stickies at 100% zoom and white cards at 75%. There are two solid buttons side by side (d6-05).
10. Phone: there's no way to reach ⌘K, frames, Ship or Fork. The Observe result lands below the fold (m6-09).

## Not verified
- `tract start` with a real Claude Code agent (time to first board, draft quality).
- `npm install -g tract-gtm` from the registry.
- `/plugin install`.
- `tract setup`.
- The macOS app.
