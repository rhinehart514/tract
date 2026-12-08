# One idea does one job: the old ways to branch, undo, check and review go

The board fold (0023) left the concepts it replaced in place. The audit of 2026-12-08
(`.product/audit/code.md`) counted six ways to branch, eight ways to undo, about eleven lists asking for a
look, and 51 MCP tools. Each pair did one job twice, so agents and people had to pick, and the MCP told
agents to use the ones the app had hidden.

Decided:
- **One board per product.** GTM pages, Compare, `fork_gtm` and the per-GTM offer go. A frame with its
  own values, Fork a frame, fork_cards and Ship do what they did.
  - An older file's pages fold into frames on read (`foldPages` in `src/core/foldpages.ts`), the way 0023
    folds map cards. The open page is the board. Every other page with something on it becomes a frame
    right of it, named after it, with its cards inside. Ids are kept; a card whose id is taken gets the
    page's id after it. The frame sets each line the page read differently from the product. A page's
    own groups of buyers and its bet become comments on its frame. An empty page goes.
  - The open-GTM server state goes, so agents always write to the one board.
  - `{price.<gtm>}` goes. `propose_offer_change` loses `gtm`. The person's own value edit is `PUT
    /api/products/:product/offer`; the pages routes and `PUT pages/:page/offer` are deleted, and with them
    Delete GTM, which had no undo.
- **Going back is a run and undo.** Board checkpoints go: three MCP tools, two routes, the ⌘K commands
  and the `checkpoints` table.
- **A check's finding is a flag.** `canvas_alerts` and `get_coherence_alerts` go. `check_board` flags a
  fact whose proof moved and copy that leans on it. Copy that's out and still says a fact's old words is
  a flag Tract pins on that copy when the fact changes. The Inbox and `get_checks` read both.
- **`draw_line` goes.** A conflict is `flag_cards`; anything else is `comment_on_board`.
- **`propose_fact_change` goes.** `propose_claim_change` does everything it did.
- **In-app board runs get the canvas tools outside agents get** (get_view, place_cards, bind_card,
  comment_on_board, check_board, flag_cards, clear_flag, fork_cards, propose_claim_change, get_subjects,
  get_checks), not the whole-board `propose_architecture`. A start still drafts the first board with it.
- **Board widgets lay out beside the board.** Their dragged positions in Postgres (`things-layout`) and
  `PUT things/layout` go; a drag moves one for the visit only.
- **What waits on you is one list in two densities** (`web/src/views/Decisions.tsx`): wide on the home,
  narrow in Start here, the Inbox, an opened item and the phone. The Gate, the phone deck, Start here
  and the home's rows were four. A kind of decision is one entry in `KINDS` there.
- **Dead storage goes:** the `embeddings` table nothing used, the `runs` log nothing read (`get_runs`
  reads `agent_runs` and `board_history`), and `POST /api/signals/:id/reopen`. Migration 18 drops the
  tables.

Why: two ways to do one thing is two things to learn and one to forget. Every cut here has a survivor
that already does the job, so nothing a person or agent could do is lost.

The cost:
- An agent that calls a removed tool gets "unknown tool". The MCP instructions and the session-start
  text name what remains.
- An older file's closed GTM pages lose their own undo history, and a page's own groups of buyers stop
  scoping its copy's rules; both survive as words on the frame.
- A widget dragged somewhere goes back beside the board on the next visit.
- Rows the import finds in the dropped tables are kept beside the store as leftovers, not copied in.

Counts: MCP tools 51 to 44, HTTP routes 79 to 71, CLI commands 31 (unchanged), Postgres tables 37 to 33.

Decided 2026-12-08.
