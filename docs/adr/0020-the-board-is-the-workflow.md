# The board is the workflow; a card's list holds the rows

Superseded in direction by 0023 (git for your market). The code stays until docs/done.md replaces it.

A board of one card per person stops working at a few dozen. A go-to-market that Claude runs
continuously finds hundreds or thousands of people, events and places. They can't each be a card.

Decided:
- **A card's list is the finds pinned to it.** The finds are signals linked to the card through
  `arch_evidence`, the same link `add_signal` with `card` already makes. That means no new table:
  the rows stay in Postgres with the rest of the people data (0007, 0011). The card shows the
  count and what's new this week ("1,042 · +38 this week"), both on its face and zoomed out. The
  rows open as a table in a sheet, a hundred at a time, with search. The person drops a row that
  doesn't belong (the signal's dismissed status) or puts it back. A dropped row stays in the data
  but leaves the count. The logic lives in `src/core/lists.ts` and `web/src/views/board/List.tsx`.
- **What belongs on a list is GTM content.** It's the card's `find` in the .tract file, a sentence
  like "events in Buffalo this month, with a link". It travels with the repo and Claude can propose
  it like any card change.
- **Claude fills a list as a job the person turns on.** The on/off switch and how often it runs
  (daily or weekly) are a setting on this machine (`product_settings`, key `job:<card>`). They
  aren't kept in the file, because running Claude is this machine's choice. A job can't be turned on
  until its list says what belongs on it. While Tract runs, a pass every half hour
  (`startListSchedule`) files the request for each job that's due, one at a time per card, and
  starts Claude on it. It stops once the day's budget for agent work is spent. Claude gets the
  board run's tools: it searches, reads and saves with `add_signal`, keyed by source URL so a repeat
  is a duplicate. It adds at most 25 per run, and its instructions say never to contact anyone.
  Nothing is sent (0001).
- **Links carry the funnel.** When both ends of a link have a size (a tool's number, else the
  list's count) and the second is smaller, the link says how many got through and what share
  ("140 · 13%").
- **Each step says how far it has come.** It's a Sketch, done By hand (it has rows or a number), or
  Claude runs it (its job is on). Zoomed out, a card Claude fills has a pulsing dot.

Why: the board stays the size of the workflow, a few dozen steps, however big the market gets.
Claude's continuous work shows where it lands, as counts that move and links that say where the
workflow leaks. A finished workflow is one where every step runs and every link has a number.

The cost: a list's quality is only as good as Claude's finds, so the person still reads and
drops. The schedule only runs while Tract is open; there is no background service yet.

Decided 2026-12-07.
