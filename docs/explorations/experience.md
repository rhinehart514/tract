# Exploration: the product experience

One of nine parallel lenses in the deep exploration of Tract. This one looks at the experience itself:
information architecture, interaction, spatial layout, time and history, and how people and agents work
on the same objects. It proposes no roadmap and builds nothing. It reads
[the method](../exploration.md), [the product map](../product-map.md), [research](./research.md) and
[research-opportunity](./research-opportunity.md), whose three experience directions (the canvas
listens, evidence under the copy, the app reviews while the terminal works) are taken as given here and
pushed further.

Claims are marked **verified** (with a file or source), **assumption** or **speculation**.

## The experience today (verified)

Tract opens on the product with the most waiting on you (`web/src/App.tsx`, `busiest`). From 1024px the
whole window is one product, laid out like pen.dev (`DESIGN.md`, `design/verdicts/log.md`, accepted
2026-12-04).

What is on screen at once, counted from `web/src/views/ProductView.tsx`:

- **Top bar:** product menu, the open GTM with its bet line, "Claude is working", the checks pill,
  History, Find (⌘K), the file name. Seven controls.
- **Numbers strip** under it (`board/Watch.tsx`, `NumbersStrip`).
- **Left panel:** the GTMs with rings, Getting started, the Inbox, the layers by frame
  (`board/Panels.tsx`).
- **Canvas:** free-placed cards in nine shapes and nine areas (`src/core/shapes.ts`), frames, links with
  kinds, pins for waiting items, a floating tool bar, a hint line, and in turn the catch-up pass, the
  replay bar and error lines, all stacked above the tools.
- **Right panel:** Card, Claude and Activity tabs, or, when an inbox item is open, that item instead.
- **Sheets:** Compare, History, Checks, Keys (ProductView), Settings, Start (App). Plus ⌘K, a
  right-click menu per target, and a selection bar.

Below 1024px it becomes a different product: GTM chips, a swipeable deck of what waits, the bet, then
cards as lists (`board/InboxDeck.tsx`).

Three things stand out.

1. **Time is split across six surfaces.** Claude's last change (`ChangeReview.tsx`), History
   (`History.tsx`), the Activity tab with runs and every write (`Watch.tsx`), Replay (`ReplayBar`),
   catch-up (`CatchUp.tsx`) and `tract watch` in the terminal (`src/cli.ts`). Each answers a version of
   "what changed", each with its own grouping and its own undo.
2. **Undo has six paths.** ⌘Z, U on Claude's change, undo to a point in History, Undo the run in
   Activity, checkpoints (Go back), and "Go back to this" in Replay. They follow different rules (yours
   step back in order, Claude's take later changes with them, a checkpoint only takes agents' cards). The
   rules are correct; the person has to hold all of them.
3. **What waits on you shows in four places.** The Inbox list, pins on cards, the Gate in the right
   panel, and the catch-up steps. The Gate calls itself "the only list in Tract that asks for a click"
   (`views/Gate.tsx`), which is the right idea, but the click is reachable from four directions.

The portfolio is a menu with a count per product (`App.tsx`, `switcher`). Everything above one product
lives in the CLI (`tract status`) and the MCP (`get_portfolio`). Agents reach the same objects through 29
MCP tools (`src/mcp/server.ts`), named in domain words, and they never approve, confirm, keep or send.

The board model is strong where it is literal: a card is a person, a quote, a page, a number. It is weak
where the content is a sentence: the bet, the promise and facts are sentences, and a sentence placed on a
canvas gains a position that means nothing (assumption).

## Principles from other products

Eight lookups. For each: what to take and what to reject.

1. **Linear's agent sessions.** Delegating an issue to an agent leaves the person as the assignee, and
   the session's state (working, waiting for input, errored, finished) is derived from the agent's last
   activity, not set by hand (verified,
   [linear.app/developers/agent-interaction](https://linear.app/developers/agent-interaction)). *Take:*
   agent state is a property of the object being worked on, shown where that object is. *Reject:* the
   issue as the universal object; GTM work is not a ticket.
2. **Cursor's agents sidebar and per-file review.** Every agent, local and remote, listed in one sidebar;
   changes reviewed file by file with Keep and Reject
   ([cursor.com/changelog/1-4](https://cursor.com/changelog/1-4),
   [forum report](https://forum.cursor.com/t/review-diff-navigation-bar-missing-after-agent-changes-v2-6-20/155587)).
   *Take:* review at the size of one object, with next and previous. *Reject:* a separate agents window;
   users report the review controls moving between versions, a sign of two places for one job.
3. **Figma branching.** A branch is a named version; review shows main and branch side by side; a merge
   is one checkpoint in history ([help.figma.com](https://help.figma.com/hc/en-us/articles/5693123873687)).
   Users ask for finer-grained conflict handling and for discarding single changes in review
   ([forum](https://forum.figma.com/t/feature-request-branching-ability-to-revert-discard-changes-in-the-branch-review-overlay/9071)).
   *Take:* GTMs as pages already follow this (ADR 0008); Compare is the side by side. *Reject:* merge
   that collapses history into one checkpoint and archives the branch.
4. **Ink & Switch, Patchwork.** Every change is saved; history can be grouped by author or by time;
   diffs are exact because every change is kept; the same model worked for prose, diagrams and
   spreadsheets ([notebook 03](https://www.inkandswitch.com/patchwork/notebook/03),
   [notebook 10](https://www.inkandswitch.com/patchwork/notebook/10/)). *Take:* one history for every
   object, viewed through different groupings rather than built as different features. This is the
   strongest single principle for Tract's six time surfaces. *Reject:* nothing in principle; it is a
   research prototype, so the cost is unknown.
5. **Attio's Ask.** Opened from a record, it takes that record as context; every change it suggests
   needs the person's approval ([attio.com/help](https://attio.com/help/reference/attio-ai/ask-attio/chat-with-ask-attio)).
   *Take:* the selection is the agent's scope (Tract already does this, `scopeOf` in ProductView).
   *Reject:* conversations private to one person as the place where decisions live.
6. **Clay's tables.** Rows are entities, columns are questions an agent answers per row, and a sandbox
   lets you preview an AI column before credits are spent ([clay.com/claygent](https://www.clay.com/claygent),
   [changelog](https://www.clay.com/changelog?page=5)). *Take:* when there are many similar things (100
   products, 200 prospects, 40 posts) a table where each column is a question is easier to understand
   and act on than cards. *Reject:* the table as the whole product; Clay users build machines and then
   operate them.
7. **Superhuman's split inbox and auto drafts.** Work arrives sorted into splits with a count that goes
   to zero; follow-ups arrive drafted in your voice; the person reviews and sends
   ([help.superhuman.com](https://help.superhuman.com/hc/en-us/articles/38458392810643),
   [TechCrunch](https://techcrunch.com/2025/02/19/superhuman-introduces-ai-powered-categorization-to-reduce-spammy-emails-in-your-inbox)).
   *Take:* the person's job is reading finished work and saying yes, and the queue has an end.
   *Reject:* the message as the container for everything.
8. **Agent logs with history in place (Replit, Basecamp, 21st tool approval).** Replit's agent log puts
   "Rollback here, Changes, Preview" on each checkpoint row; Basecamp's Latest Activity is one timeline
   across projects, filtered by person; approval cards on 21st.dev state the exact action and what it
   touches, with "allow once" and "always allow" (verified, Mobbin screens
   [Replit](https://mobbin.com/screens/c946ae27-89cf-40b5-bd3d-7026754dcad6),
   [Basecamp](https://mobbin.com/screens/3119c9f0-832e-448d-b750-03e5a806e9f6);
   [21st.dev tool approval](https://21st.dev/@sarmaasis/components/tool-approval)). *Take:* history rows
   you act on where they are; one timeline across products; approvals that say their consequence and
   offer the next level of trust ("every reply from this template"), which the method already allows (per
   item, batch, template, or by merging a PR). *Reject:* chat logs as the main record; they are long and
   unsearchable by object.

## What the experience must do at each scale

| Scale | Who | What must be true |
|---|---|---|
| 1 product | A solo founder, a few hours a week | Open, see the one thing that matters, act, leave. The board is useful for thinking. Under 2 minutes from open to first yes (assumption). |
| 10 products | One operator | Open on the portfolio, not on a product. Know which three products need attention and why without opening any. Patterns repeat across products, so one decision should apply to many. |
| 100 products, small team | A studio | Nobody looks at a board per product. Work is reviewed by kind (all replies, all launch posts) and by exception (red checks, stale facts, a bet past its stop rule). Several people need to see who decided what. Agents do almost all the making. |
| An ecosystem | Many businesses, many agents | The objects (bet, fact, copy, outcome) are read and written by agents Tract never sees. The experience is mostly the file format, the MCP, and the moments a person says yes. The app is one client among several. |

The common thread: as scale grows, the person stops looking at objects and starts looking at
**decisions and exceptions**. The board does not scale past about 10 products in one head (assumption).
The queue and the table do.

## Four directions

### A. Additive: one timeline on the canvas

Keep the design-tool layout. Replace the six time surfaces with one.

- **On open:** the board, as today. At the foot, where the tool bar sits, a thin timeline of the day:
  segments for each run (who, what it was asked), dots for your edits, a marker for "you were last here".
  If you were away, the part since then is highlighted; pressing Play steps through it (today's catch-up),
  dragging scrubs (today's replay).
- **What you do:** click a segment to see that run's edits on the board, faded in place, with Keep and
  Undo on the segment. Select one card and the timeline filters to that card's history, with "go back to
  here" on any point. History, the Activity tab, ChangeReview and catch-up become views of this one strip.
- **Agents:** a run is a segment that grows while the agent works; its cursor is on the board (exists).
  A run waiting on you is a segment with an outline. `tract watch` prints the same entries.
- **Time and history:** one model, grouped by run, by person or by card, after Patchwork. Undo is
  always "go back to here" on the strip, with one rule: going back never touches a person's cards unless
  that person is you.
- **At 100 products:** it doesn't help much. Zooming out past the GTM could show each product as a frame
  with its totals (the zoomed-out view, `frameSummary`, exists), which holds for about 10 to 20 (assumption).
- **Screenshot moment:** dragging the strip back to Monday and watching Codex's run rebuild the
  landlord funnel card by card, the number under it dropping 46% at 3:12.
- **Removes:** the History sheet, the Activity tab, the replay bar, ChangeReview's separate place, the
  catch-up as its own mode, four of six undo paths.

### B. Consolidative: the decision queue is home

Open on what waits on you across every product, as one queue that ends. The canvas becomes the place you
go to understand why.

- **On open:** a single column, `FormLayout` width. Top line: "7 decisions, about 6 minutes. Strelva 3,
  Rodent Radar 4." Each item is finished work with its consequence stated: "Reply to 14 people who asked
  for offline mode. It shipped in a3f9. Drafts checked against 3 facts." Primary action on the first item
  is the screen's one solid button.
- **What you do:** Enter says yes, the right arrow skips, E edits in place, Space opens the context
  (the card, the copy, the evidence) beside the item. A yes can widen: "Yes to this one", "Yes to every
  reply from this template this week". When the queue is empty, it says so and shows the next scheduled
  thing.
- **Agents:** they work in the background and put finished items in the queue. An item carries the run
  that made it, so undoing a run removes its items. Agents never see the queue as a place to write; they
  write objects, and the server decides what needs a yes (as today, `Gtm.waiting`).
- **Time and history:** each item shows "changed since you last saw it" when it was there before.
  Decisions you made go into a "Decided" list under the queue, newest first, each undoable until the
  thing leaves Tract.
- **At 100 products:** the queue groups by kind ("31 replies, 8 posts, 4 bets past their stop rule"),
  and a whole group can be read as a stack and approved by template. Several people share one queue with
  "taken by" on items.
- **Screenshot moment:** "0 decisions. You approved 23 things in 4 minutes this week. 3 products grew."
- **Removes:** the left panel's Inbox, the pins, the Gate in the right panel, catch-up, the phone deck as
  a separate layout (the queue already is one), Getting started (the first items are the first steps),
  and the product menu as the way in.

### C. The terminal and coding agent are primary; the app reviews

Most GTM work already starts in Claude Code (`/mcp__tract__start`, `ship`, `status` in README). Make that
the main place, and make the app a review page you open from a link.

- **On open:** you don't open Tract. Claude Code's status line shows "Strelva · 2 waiting · checks pass ·
  bet 4 of 10, 9 days left" (status line takes any command's output, verified,
  [code.claude.com/docs/en/statusline](https://code.claude.com/docs/en/statusline)). When you read or edit
  a file, the relevant facts and asks arrive in the agent's context through a hook (proposed in
  research.md).
- **What you do:** ask in the terminal ("write the launch post for offline mode"). The agent works the
  `.tract` file through MCP. At the end it prints one link: "Review in Tract: 1 post, 2 card changes". The
  link opens a page with exactly that run: the post rendered as it will appear, the board diff, the facts
  it used. Yes, Edit, No. For a team, the same diff appears as a PR comment, and merging the PR is the yes
  for board changes; copy still waits for a per-item yes (ADR 0001).
- **Agents:** the person and the agent share one conversation in the terminal, so Tract's own ask box
  and Claude tab are not needed. Any harness works, since the contract is the file and the MCP.
- **Time and history:** git is the history. `tract watch` is the live feed. The review page shows the
  run's diff; older runs are commits.
- **At 100 products:** a scheduled agent opens one weekly PR per product, or one portfolio PR: "keep 61,
  kill 9, scale 4, with the reasons". The review is a PR review.
- **Screenshot moment:** a terminal where the agent says "your hero says 'works offline'; that's true
  since commit a3f9; 14 people asked for it; replies drafted" and a single link.
- **Removes:** most of the app: the left panel, the ask box, the Claude tab conversation, Getting
  started, the numbers strip as a destination. What's left is a review page and the board for when you
  want to think spatially.

### D. A different representation: the portfolio as a table, the product as a document

Choose representations by the kind of content. Many similar things become a table. Sentences become a
document. The canvas stays only for what is spatial: who, where, and how they reach you.

- **On open:** a table. Rows are products (or, one level down, GTMs, prospects or pieces of copy).
  Columns are questions: Bet, Count, Pace, Stale facts, Last thing out, What came back, Next move. Each
  cell is answered and kept current by an agent, with its source and age on hover (after Clay's AI
  columns). Adding a column is asking a question of every row ("Who is their cheapest rival?"); the
  sandbox preview shows five answers and the cost before it runs on all.
- **Inside a product:** a document, not a board. The promise, the bet and its stop rule, the facts (each
  with its proof as an inline citation), the audiences, the copy, in reading order. Agents edit it in
  suggestion mode: their changes appear as tracked changes, accepted per sentence or all at once. Live
  numbers sit inline ("4 of 10 sales"). The canvas is one block in the document: the map of who and
  where, opened when you want it.
- **Agents:** cells and suggestions are the two places agents write. A column question is a saved
  instruction that reruns when its sources change.
- **Time and history:** each cell has "changed since you looked" as a dot; a cell's history is its past
  answers with dates. The document has tracked changes and a version list (after Patchwork's grouping by
  author and time).
- **At 100 products:** this is the direction built for it. Sort by Pace, filter to red, select 12 rows,
  ask once. A team shares the table.
- **Screenshot moment:** a 100-row table sorted by pace, one column of "Next move" every cell of which is
  a finished draft, and one row turning amber as you watch.
- **Removes:** the product menu, Compare (the table compares), Getting started, the nine card shapes for
  sentence content, the checks pill (red is a cell), free placement for things that have no place.

## Comparison

| | A: one timeline | B: decision queue | C: terminal primary | D: table and document |
|---|---|---|---|---|
| Open to first yes | Same as today | Fastest | Fast, if in a terminal | Medium |
| Human minutes per outcome at 1 product | Lower than today | Lowest | Low | Medium |
| Works at 100 products | No | Yes, with batching | Yes, through PRs | Best |
| Agents' fit | Good | Good | Best | Good |
| Who it shuts out | Nobody new | Nobody | Founders who don't code | Nobody, but less fun at 1 |
| Cost from today | Low: merges existing parts | Medium: Gate exists, cross-product queue does not | Low to medium: MCP, `watch`, CLI exist; review page and hooks don't | High: two new representations |
| Fits the pen.dev verdict | Fully | Partly (no canvas on open) | Partly | Weakest |
| Surfaces after | About 60% of today | About 40% | About 25% | About 50% |

These are not exclusive. They differ in **what is home**: the board (A), the queue (B), the terminal
(C), the table (D). Everything else can be reached from any home.

**The bet:** B as home, with C as the main way work gets made and A's single timeline inside the board.
Reasons: attention is the scarce resource (exploration.md), and the queue is the only representation that
spends it on decisions instead of on looking. The Gate already holds the server's notion of what needs a
yes, so B is mostly a promotion and a cross-product join, not new machinery. C is where the founders who
pay already work. The board keeps its job as the place to think, but stops being the place you must
visit. D is right for 100 products and should come in as one view (the portfolio table replacing the
product menu) before it becomes a home (speculation).

## Interaction system

The same small set of actions on every object: a card, a piece of copy, a fact, the bet, a run, a GTM, a
product, a queue item, a table row.

1. **Select.** It becomes the scope for everything else, for keys, and for agents.
2. **Ask.** An agent works on the selection. The result returns as a change you can see, never only as
   chat.
3. **Decide.** Yes, No, or Edit, with the consequence stated, and one wider option ("every one like
   this"). One key each.
4. **History.** The object's own timeline: who changed it, when, why, with "go back to here".
5. **Compare.** Two versions of it, or two of its siblings, side by side.

Plus ⌘K to find any object or action. Today each surface implements its own version of these; the
right-click menus and selection bar (`ContextMenu`, `selectionBar`) are the closest thing to a shared
system, and they would be the place to make it one.

## What disappears

Across the directions, the things that can go without losing a capability:

- Five of the six time surfaces, folded into one history with groupings.
- Four of the six undo paths, folded into "go back to here" with one rule.
- Three of the four places that show what waits on you.
- The product menu as the way into the portfolio.
- Getting started, once the first queue items are the first steps.
- The separate phone layout, if the queue is home (it already works at phone width).
- The Claude tab's conversation, if the terminal is where you talk to the agent.
- The ask box as a separate idea from "Ask" on a selection.
- Placing sentences on a canvas.

## Contradictions and risks

- **Spatial memory versus agents that move things.** A free canvas works because you remember where
  things are. Agents that tidy or rebuild the board break that memory. Today Claude's board glides cards
  into place (`FreeCanvas`). The more agents do, the less the canvas can be trusted as a map (assumption).
- **The pen.dev verdict versus the bet.** The founder accepted the design-tool look on 2026-12-04. B and D
  move the canvas off the home screen. The look can stay; the home changes. That is a call for the
  founder, not for this document.
- **Batch yes versus "nothing reaches a buyer without a person's yes".** A yes per template is allowed by
  the method, but at 100 products it can turn into approving without reading. Every widened yes needs a
  visible sample and a stop ("pause this template") on every item it sent.
- **The queue as a commodity.** An inbox of approvals looks like every other tool. The screenshot moment
  has to be the finished work inside the item, not the list.
- **Terminal-primary narrows the market.** The research exploration suggests the payer is a portfolio
  operator, who likely codes, which helps C. Founders who don't code lose the app's main surface.
- **Two homes is no home.** The pull to keep the board and add a queue and a table ends with more
  surface, not less. Whichever home wins, the others must become views reached from it.
- **History in git versus history in the database.** The board history lives in the `.tract` file;
  activity and runs live in SQLite (`src/canvas/activity.ts`). One timeline needs one model; that may
  force a data-shape decision.
- **Desktop and mobile split.** Today they are two products (verified, ProductView). Any direction that
  keeps the canvas as home keeps that split.

## Questions

For the founder:

1. What is home: the board, the queue, the terminal, or the table? Everything else follows from it.
2. Can merging a PR be the yes for board and rule changes, while copy keeps its per-item yes?
3. Does the app stay a single-person local tool, or does a studio of several people need to share a queue
   and see who decided what? That changes whether decisions are stored with names.
4. Is "yes to every one like this" acceptable for replies and posts, and what sample must a person see
   before it?

Open for the next explorations:

- Do people actually return to the board to think, or mostly to approve? Logging what people click
  would answer it in two weeks.
- Which content is spatial? A working list: audiences, channels and the links between them are; the bet,
  facts and copy are sentences.
- At what number of products does the board stop being used? The portfolio exploration should measure
  it, not assume 10.
- Can one history model cover both the file's board history and the database's activity without moving
  people data into git?
