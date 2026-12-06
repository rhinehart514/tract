# Brownfield UX: what the running product is today

One of six parallel explorers in the agent-native UX exploration. This one walked the running app at
`http://127.0.0.1:4317` on 2026-12-06 with Playwright, at 1440 by 900 and at 390 by 844, across the three
products on this machine (Buffalo Projects, RodentRadar, Tract). Nothing was approved, sent, deleted or
confirmed. No `.tract` file changed (modification times checked before and after).

Claims are marked **verified** (seen on screen, with the shot in `shots/`, or read in a file) or
**assumption**. Grounding read first: `DESIGN.md`, `COMPONENTS.md`, `design/verdicts/log.md` (pen.dev look
accepted 2026-12-04), `~/.agents/DESIGN.md`, `docs/explorations/experience.md`, `docs/explorations/synthesis.md`.

## What you see on open

Verified, `shots/02-board-fit.png`. The app lands on Buffalo Projects (the product with the most waiting).
Three columns and a top bar:

- **Top bar:** product menu, "/ Main" (the open GTM), the checks pill ("3 to look at"), History, Find ⌘K,
  the file name `buffalo-projects.tract` with a green dot.
- **Left panel, 256px:** GTMs (Main, New GTM, New GTM, each "No bet yet" with an empty ring), Getting
  started (1 of 4), Inbox · 8 (six "Is this true?" facts, a changelog prompt, a commit hook prompt), then
  Layers (25 rows). The Inbox alone fills the visible height; Layers is below the fold.
- **Canvas:** 25 cards at 60%, most of them off the right and bottom edges. Card text at 60% is about 9px
  and hard to read. A hint line and the tool bar (select, card, note, zoom) float at the foot.
- **Right panel, 320px:** Claude tab. An empty bet form ("I'm betting who will pay what..."), then the
  conversation: "test", then four asks that each ended in red "The agent stopped (exit 1)." with Try again.

What is missing on open: the numbers strip (it renders only with a connected tool's reading or a bet
count, `web/src/views/board/Watch.tsx` line 110, and this product has neither), Claude's last change (the
first board was kept 3 days ago), and the catch-up pass.

The first impression is a sparse, well-made design tool that does not show its own content: the one
thing the product holds (the board) is the hardest thing on screen to read, and the most legible thing is
a list of six questions about facts.

## Surface inventory

| Surface | What it's for | How you reach it | Shot |
|---|---|---|---|
| Product menu | Switch products, each with a waiting count; Start another product; Settings | Product name, top left | `14-product-menu.png` |
| GTM list | The file's go-to-market plans with their bet ring and card count | Left panel, top | `02-board-fit.png` |
| Getting started | Four first steps, ticked from the file | Left panel | `02-board-fit.png` |
| Inbox | What waits on you, one row each | Left panel | `02-board-fit.png` |
| Gate (one waiting item) | The item and its one action ("It's true" / "Drop it") | Click an Inbox row; replaces the right panel | `12-inbox-item-open.png` |
| Layers | Cards grouped by frame, then loose | Left panel, below the Inbox | `17-rodentradar-open.png` |
| Canvas | Cards in nine shapes, links with labels, frames | Centre | `04-card-selected.png` |
| Tool bar and zoom menu | Select, Card, Note; Fit everything, Fit the selection, Zoom to 100%, Overview, Tidy | Foot of canvas | `02-board-fit.png` |
| Hint line | One line of keys chosen by what's on screen | Above the tool bar | `04-card-selected.png` |
| Selection bar | Edit, Ask Claude, Frame, Open, More | Select a card | `04-card-selected.png` |
| Right-click menu | Edit here, Open in the panel, Ask Claude about it, Put it in a frame, Center it, Delete | Right-click a card | `05-right-click-menu.png` |
| Card tab | Shape (nine), Area (nine), Picture, then the card's prompt, What they said, copy, name, delete | Select a card | `04-card-selected.png` |
| Claude tab | Bet form or bet card, Claude's last change, the conversation, the ask box | Right panel tab | `11-claude-tab-thread.png` |
| Activity tab | Live status, trust switch, Replay today, Every write, Checkpoints | Right panel tab | `09-activity.png` |
| Replay bar | Step or scrub through the day's writes; Go back to this | Replay today | `10-replay.png` |
| History sheet | Your edits and Claude's runs, newest first, undo to a point | History in the top bar | `07-history.png` |
| Checks sheet | Reds and ambers with Show; Ask Claude to fix the reds; Check links now | Checks pill | `08-checks.png` |
| Command palette | Cards, GTMs, facts, commands, with a preview | Find ⌘K or / | `06-command-palette.png` |
| Keys sheet | Every key | ? | not shot; text verified |
| Compare sheet | GTMs side by side with ring, bet, date, Open | Compare in the GTM header | `13-compare.png` |
| Settings sheet | Tools Claude may read, You (buyer, where you post, voice), rules for copy | Product menu | `15-settings.png` |
| Start sheet | 40 repos newest first, Start or Open | Product menu, or `#/.../s/start` | `16-start.png` |
| Numbers strip | Bet count and connected numbers with sparklines | Under the top bar, only with data | not seen (no data) |
| Change review | Claude's last change edit by edit, Keep all / Undo all | Top of Claude tab, only when unkept | not seen (none pending) |
| Catch-up | What happened since you were away, one step at a time | Opening a product after an hour | not seen; `pagehide` resets the last-seen time on reload, so it could not be triggered (`views/ProductView.tsx` lines 206 to 219) |
| Phone layout | Product tabs, GTM chips, Needs you deck, the bet, cards as lists by lane | Below 1024px | `18-phone-deck.png` |
| Phone card sheet | The card's prompt, what they said, copy, name, ask box | Tap a card in the list | `20-phone-card-sheet.png` |

That is 22 reachable surfaces on desktop for one product, plus 3 conditional ones that did not appear.

## Modalities and modes

Verified unless marked.

1. **Looking at the board** (nothing selected). Right panel is the Claude tab.
2. **A card selected.** Right panel switches to the Card tab; the selection bar floats over the card; the
   hint line changes. URL gains `/b/<card>`.
3. **Editing a card in place** (double-click). Not entered, to avoid writing to the file.
4. **A waiting item open.** The right panel's tabs disappear and the panel becomes "Waiting on you" with
   one item (`12-inbox-item-open.png`). Getting back to the tabs needs the close button.
5. **Asking Claude.** The ask box at the foot of the Claude tab, scoped to the selection ("Ask about Main",
   "Ask about People in WNY looking for work").
6. **Replaying.** A bar over the canvas foot; the board shows the past; Esc returns to now (`10-replay.png`).
   Opening replay also cleared the card selection.
7. **Zoomed out.** Below 55% the hint changes to "Each frame shows its totals" even on a board with no
   frames (`03-overview-zoomed-out.png`), and the Overview menu item is disabled.
8. **A sheet open** (History, Checks, Compare, Settings, Start, Keys). Each dims the board and takes the
   right 45 to 60% of the window.
9. **Command palette.** Centred, blurs everything.
10. **Right-click menu.** Takes every key while open.
11. **Catching up** (code only, not seen).
12. **Phone.** A different layout with its own navigation (product tabs, GTM chips, a deck).

Moving between them is mostly one click or one key and Esc always works (verified for palette, menu,
sheets, replay). The cost is not the switching itself but that the right panel means four different
things (Card, Claude, Activity, a waiting item) and changes without being asked: selecting a card swaps
Claude for Card, opening an inbox row hides all tabs, opening replay drops the selection.

## Redundant surfaces and states

Verified on screen.

- **The bet is asked for in six places at once** on Buffalo Projects: the GTM row ("No bet yet"), Getting
  started ("Write the bet"), the Claude tab bet form, the Checks sheet ("No bet written"), Compare ("Nothing
  written yet", three times), and on the phone both the first deck card ("Write the bet") and the bet
  sentence directly under it (`18-phone-deck.png`).
- **Facts to confirm show in four places:** the Inbox (six rows), the Checks sheet ("6 facts aren't
  confirmed"), the command palette's Facts group, and the phone deck. None of them pins onto a card, because
  facts are not cards.
- **The waiting count disagrees with itself:** the product menu and phone tabs say 9, the desktop Inbox
  says 8 (the bet is counted in one and not the other), the checks pill says 3 (`14-product-menu.png`). On
  RodentRadar the menu says 4 and the Inbox says 3 (`17-rodentradar-open.png`).
- **Card actions in three places:** the selection bar, the right-click menu and the Card tab offer the
  same Edit, Ask Claude, Frame, Open (`05-right-click-menu.png`). This is the design-tool norm and is
  defensible; it is listed because together with the hint line there are four places teaching the same keys.
- **Change over time in five places:** History sheet, Activity tab's Every write, Replay, Change review,
  catch-up. They disagree in content: History lists Claude's two runs from 3 days ago and none of your
  edits (`07-history.png`); Every write lists your three moves and "started following" rows but not
  Claude's runs (`09-activity.png`). Both claim to be the record.
- **Time in four formats:** "3d" and "45h" in the Claude thread, "3d ago" in History, "3:52 PM" with no day
  in Every write and Replay. "Replay today" plays events stamped 3:52 PM that happened yesterday (the file
  was last written Dec 5 at 15:52; the walk was Dec 6 at 10:42).

## Representations used, and whether each fits its object

| Representation | Used for | Fit |
|---|---|---|
| Card on a free canvas | People, quotes, pages, stages, competitors | Good for people, quotes and pages, which are things; the page card with its screenshot (`04-card-selected.png`) is the best object on screen. Weak for the 5 "Who they'd pick instead" cards, which are a list of alternatives and read better as the phone's list. |
| Labelled curved links | "search", "asks an AI", "picks instead" | The label is 8px at 60% and the curves cross the whole board; at 25 cards the lines are a tangle (`02-board-fit.png`). Assumption: they carry less meaning than they cost in noise. |
| Frames | Grouping by lane | On RodentRadar a frame "Who" holds overlapping cards (`17-rodentradar-open.png`); Buffalo Projects has none, so Overview is disabled. |
| Fill-in sentence | The bet | Fits: the bet is a sentence with four blanks, and it is shown as one. The starting bet "From your file" with "Use this bet" on RodentRadar is the strongest agent moment in the app. |
| Inbox list rows | Facts, changelog, hook | Fits as a list, but the open item gives no evidence: "Is this true? ... Only your docs say it." with It's true / Drop it and no link to the line in README.md or docs/product.md (`12-inbox-item-open.png`), though the palette knows the file. |
| Chat thread | Asks to Claude | Shows raw failure ("exit 1") four times in a row with the same Try again; the one success's "1 step" opens to a single "Thinking" row. |
| Flat log | Every write | "You started following 25 cards", "Tract started following 0 cards": machine events in a person's feed. |
| Ring | Bet progress | Every ring on this machine is empty, so it reads as a loading indicator. |
| Card grid in a sheet | Compare | Three cards that all say "Nothing written yet" and "No date". |
| Deck | Waiting items on phone | Fits: one decision at a time with a clear count (`18-phone-deck.png`). |
| Lists by lane | Cards on phone | Fits better than the canvas does for 25 cards (`18-phone-deck.png`, `20-phone-card-sheet.png`). |

## Agent visibility today

Verified unless marked.

- The top bar's file dot is green; the Activity tab says "Live: you, every agent on tract mcp, the file".
  That is the only always-visible sign that agents can act.
- Claude's past work is visible as two History rows (3 days ago) and as the thread in the Claude tab. There
  is no presence for an agent working now, because none was; the code has a Claude cursor and a "Claude is
  working" top-bar item (`COMPONENTS.md`, FreeCanvas `claude`), not seen.
- Four of five asks in the Buffalo Projects thread failed with "The agent stopped (exit 1)." The person is
  told a process exited, not what went wrong or what to do.
- The trust switch ("Keep agents' board changes as they land") is off, inside the Activity tab, which is
  the third tab of the right panel.
- On the card, the agent offers next steps as buttons ("Do we answer this?", "Who else answers it?", "Find
  five to talk to"). These are the clearest agent affordances in the product and they are below the
  Shape, Area and Picture pickers (`04-card-selected.png`).
- Nothing shows which agent (Claude Code, another MCP client) wrote what on the board itself; the Activity
  rows say who in words.

## Time and change today

Verified: History (`07-history.png`), Every write and Checkpoints (`09-activity.png`), Replay
(`10-replay.png`). Change review and catch-up exist in code but had nothing to show. Undo paths seen: none
were exercised. The prior exploration's "six places" holds (`docs/explorations/experience.md`); what the
running app adds is that the places disagree in content and in time format, and that on a quiet product
four of them are empty or near-empty, so the person sees the machinery for change without any change.

The checks pill changed from "3 to look at" (amber) to "2 red" between two loads with no action by the
person: the background link check found two pages that didn't answer (`08-checks.png` shows the amber
state; the red text was read from the sheet). Nothing on the board marked the two cards.

## Visual and interaction craft

Composed (verified):

- The palette, menus and right-click menu: white, quiet, good keyboard hints, the card itself as preview
  (`06-command-palette.png`, `05-right-click-menu.png`).
- The page card with a real screenshot and its URL in mono (`04-card-selected.png`).
- The bet as a fill-in sentence; the starting bet from the file (`17-rodentradar-open.png`).
- The phone deck and the phone card sheet (`18-phone-deck.png`, `20-phone-card-sheet.png`).
- The keys sheet: complete and plainly worded.
- Colour discipline matches the accepted pen.dev verdict: a gray dotted canvas, white objects, area
  colour only as dots. No console errors or warnings in the whole walk.

Assembled (verified):

- **The board does not fit.** "Fit everything" leaves 25 cards spanning 1,600 by 1,400 px in an 864 by
  852 canvas, because fit is clamped to at least 60% (`components/signature/FreeCanvas.tsx` line 261,
  `Math.max(0.6, ...)`). So the signature surface never shows the whole plan.
- **Type at board zoom is too small.** At 60% card titles are about 9px, link labels about 7px.
- **The right panel's order inverts importance.** On a card: Shape, Area, Picture first; the agent's
  suggestion and the person's evidence below.
- **Sheets are wide and mostly empty.** History is two rows in a 450px sheet; Compare is three identical
  empty cards.
- **Two solid pills on one screen** in Compare ("Open" twice), against the one-solid-pill rule in
  `DESIGN.md`.
- **Copy slips:** "1 cards" (GTM rows, Compare); the card prompt double-quotes a quote card ("“"Who's
  hiring..."”"); "You started following 25 cards".
- **Overlaps:** the hint line sits on top of a card near the canvas foot (`04-card-selected.png`); the
  replay bar covers the tool bar area (`10-replay.png`); RodentRadar's frame stacks one card over another.
- **Loading shows a different shell.** Opening RodentRadar first renders the phone-style product tabs and
  a lane skeleton at desktop width, then the three-column layout (seen live; shot replaced after load).
- **Motion and feedback:** panels and sheets open quickly with a fade; the checks pill changed colour with
  no transition or note. Not verified: card glide, count pop, Undo toasts (no edits were made).

## Phone

Verified at 390 by 844 (`18-phone-deck.png`, `20-phone-card-sheet.png`). No horizontal scroll. Product
tabs with counts (the + and Settings run off the right edge), GTM chips, "Needs you · 9" as a deck with
previous and next, the bet sentence, then every card as a list under its lane ("Who", "What they want",
"Who they'd pick instead", "Where" with URLs). Tapping a card opens a full-height sheet with the agent's
suggestion first ("Talk to five people... Find five to talk to"), then What they said, copy, name, and an
ask box at the foot.

The phone version reads better than the desktop board: the lanes are a clearer representation of this
content than free placement, the deck makes the queue finite, and the card sheet leads with the action.
The one fault seen: the first deck card ("Write the bet") and the bet sentence under it ask for the same
thing.

## What to preserve

- The pen.dev look as accepted: gray canvas, white objects, colour only as small dots, quiet type.
- The bet as a fill-in sentence, and "From your file" with Use this bet.
- One action per waiting item, the item worded as a question the person can answer ("Is this true?").
- The command palette with preview, the right-click menu with keys, the keys sheet, Esc everywhere.
- Page cards that show the live page's screenshot.
- The agent's next-step buttons on a card ("Do we answer this?", "Find five to talk to").
- The phone deck and the lanes-as-lists layout.
- The card URL in the address bar (`#/p/<product>/b/<card>`), so a card can be linked.
- Checks that explain themselves in a sentence and offer Show.

## What fundamentally limits the experience

1. **The canvas is the home, but it cannot show the plan.** With 25 cards the board is wider than any
   fit allows, unreadable at the zoom that comes closest, and crossed by labelled curves. The person's
   real questions on open (what's the bet, what's true, what waits on me, what changed) are all answered
   in the side panels, not on the board. The centre of the screen is the least useful part of it.
2. **One object, many homes, no single count.** The bet, facts, waiting work and change each live in
   four to six places that disagree (9, 8, 3; History versus Every write; "3d" versus "3:52 PM"). The person
   has to reconcile the product's own views of itself.
3. **Agent work is a chat log, not a presence on the work.** What Claude did, is doing or failed at lives
   in a thread in the second tab and a log in the third, with raw failures ("exit 1") and no tie from an
   outcome to the cards or facts it touched. The two most agent-native moments (the starting bet from the
   file, the next-step buttons on a card) sit below form controls rather than leading the screen.

## What I changed

Nothing in the product or its files. The board's zoom and pan moved (Fit everything, Fit the selection,
⌘ minus), which is view state, not file content. I set `tract:seen:buffalo-projects` in the Playwright
browser's localStorage to try to trigger catch-up; the app reset it on reload. Playwright's own snapshot
folder (`.playwright-mcp/`) was deleted after the walk.
