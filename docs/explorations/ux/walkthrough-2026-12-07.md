# Walkthrough on the live app, 2026-12-07

Main at `4089f75`, the real portfolio (Buffalo Projects, RodentRadar, Tract), 1440×900. Read only: nothing accepted, approved or moved. Judged against the verdicts log, mainly "words always quite short, more about powers to the agent" and "widgets, not cards of sentences".

## The big ones

1. **The same to-do list lives in six places.** Home's "11 things to decide", the "Since earlier today" tour that opens over the board, Start here in the Claude tab, the Inbox popover, "Getting started · 2 of 4" at the bottom of the Inbox, and the catch-up. Each words the same item differently: "Prepare the PR" / "Prepare the pull request", "By hand" / "Count by hand", "Count weekly visitors without cookies…" / "Change the product: Count weekly visitors without cookies…". Make it one list (Start here) and have everything else point at it. That's the deletion with the most words in it.
   ![](shots/walk/walk-01-board.png)

2. **Existing products don't get the board from the last four ADRs.** Buffalo Projects opens in the old free layout, with overlapping cards, links running under everything and no sections, regions or bands. "Lay out by section" is a small pill you have to find. Tract's own board shows two loose cards and no sections at all, while its loading skeleton draws five lanes. ADRs 0019–0022 only reach someone who starts fresh or clicks that pill.
   ![](shots/walk/walk-03-board-out.png) ![](shots/walk/walk-06-tract.png)

3. **Card faces are still sentences, cut mid-word.** "Every open job and event in WNY on one free map, checked daily, tied to its…", "Local press weekend roundups (Buffalo News,…", "Visit Buffa…", "Public MCP…", "Weekly dig…". The verdict asked for a short name and two or three stats. Names should be 1–4 words, and the long text goes in the sheet.

4. **The Inbox is paragraphs.** Rows quote whole facts with file paths ("“Employers can opt out of being listed.” in apps/web/src/jobs/employerOptOuts.ts; …"), and "8 live cards have no number" lists card names in quotes. A row should be the verb and the count ("Accept 5 facts", "Count 8 cards"), with the quotes only on open.
   ![](shots/walk/walk-05-inbox.png)

5. **Home rows carry their evidence.** "The code proves 5 facts only your docs backed" is followed by two lines of quoted facts and paths. "Read Claude's words for the changelog" shows Claude's whole working note ("Second pass: dropped the sensor-count sentence…"). Show the title and the action, and nothing else.
   ![](shots/walk/live-home.png)

## Smaller

- **Top bar:** the stats truncate ("Monthly Buffalo jo… 49 WNY employers read · Public MCP server … 18 npm i") and fade off the edge. Give each stat a short label, or show only the number with its icon.
- **Hint strips:** a sentence of keys sits over the canvas at all times ("Click a card to select it · double-click the board for a note · ⌘K finds anything · ? lists the keys") and changes when you select something. One "? keys" is enough after the first visit.
- **Claude tab:** old test chatter ("test", "hi", "The agent stopped (exit 1)" from 3–4 days ago) sits right under Start here. Fold anything older than a day, and drop failed runs that were already retried or abandoned.
- **Card sheet (People in WNY):** it's fine, but has four helper lines in a row: "What belongs on it" with the placeholder "Who or what, and where to look", then "Say what belongs on it, and Claude can fill it.", then "Paste what someone said, word for word". One of them would do.
  ![](shots/walk/walk-04-card.png)
- **Start a product:** the two choices are three-line paragraphs. "Already selling it · Claude reads what's out there" and "Starting fresh · Claude drafts it" would do. The footer line ("Somewhere else? Or, in Claude Code inside the repo, type /mcp__tract__start .") can go.
  ![](shots/walk/walk-07-start.png)
- **Header styles:** the product header switches between two looks, tabs ("Portfolio 11 · Buffalo Projects 5 …") while loading and the name dropdown with stats once loaded.

## Order I'd fix it in

1. One to-do list, and delete the tour, the Getting started strip and the duplicate home wording (item 1).
2. Existing boards open laid out by section once, keeping any card the person placed by hand (item 2).
3. A word budget enforced in code: card face ≤ 4 words + stats, list row ≤ 8 words, no quotes or paths outside an opened sheet (items 3–5). A test like the MCP-names one keeps it from creeping back.
