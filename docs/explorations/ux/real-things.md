# Real things, with real data

Direction 2 (the canvas of real things) as RodentRadar's home, and direction 4's decision list over a
portfolio table, drawn with RodentRadar's and the portfolio's actual data on Dec 6, 2026. Design only,
for a reaction before step 9 is built. Source: `design/explorations/real-things.pen` (four frames, page
"Real things"; the page screenshots it uses sit in `design/explorations/real-things-images/`).

## The frames

**1 · RodentRadar home · canvas of real things** ([png](./shots/real-things/1-rodentradar-canvas.png))
The bet runs across the top as a line from today to "10 kits sold by Feb 15". Below it, left to right:
the three audiences, the live home page, homeowner pricing, pest-pro pricing, and the rival at the edge.
Every sentence that makes a claim has its proof under it: a green rule with the file and "confirmed Dec 3"
when the code backs it, an amber rule with "Only your docs say it. Is it true?" when only llms.txt does.
Claude's changelog draft sits on the canvas as a real thing that waits on you, not as an inbox row.

**2 · Sentence selected** ([png](./shots/real-things/2-sentence-selected.png))
The pricing bullet "…a personal review of your recordings" is selected. Claude's edit shows in place as
a tracked change (struck words, inserted words in selection blue). The popover shows the claim, its only
proof (llms.txt:17), why no file can prove it (it's a service, not code), the four places the site says
it, and three keys: It's true (Y), Keep edit (Tab), Undo (U).

**3 · Portfolio home** ([png](./shots/real-things/3-portfolio-home.png))
Five ranked decisions across the three products, then the products table: bet, a line toward the target,
chance of passing, last results, next step.

**4 · Phone** ([png](./shots/real-things/4-phone-decisions.png))
The top three decisions as cards with one full-width action each, "2 more", then the products as rows.

## Real data vs placeholder

Real, from `get_offer`, `get_subjects`, `get_architecture`, `get_checks` and `get_portfolio`:
- Every bet sentence, target, date and days left. Every count is null, so the canvas says "Not counted",
  the table says "Too early" and "Not pulled yet", and no line has a dot. The empty-state line ("Count
  once to see the chance of passing.") is Tract's own copy.
- All five verified price facts with their anchors and excerpts (`includes/order_flow.php`,
  `includes/pricing_sections.php`), confirmed Dec 3. The two unconfirmed facts (eight sensors, human
  review), anchored only in llms.txt.
- The audiences and the rival subject (Anticimex SMART). Audience "words" are the needs on the board.
  The homeowner lines were written by Jacob and are labelled that way; the other two are Claude's
  summaries. No real buyer quote exists, so each card says so.
- Claude's changelog draft, from 17 unannounced commits, and the counts behind "3 wait on you",
  "Check 6 facts" and "Check 2 facts".
- Page screenshots of rodentradar.com and its pricing page, and Anticimex's US home page, taken Dec 6.
  Pest-pro pricing is rebuilt as text from the live page. The Viking Pest sentence and "Nov 10" come from
  RodentRadar's live comparison page. The four "said in" locations came from reading the RodentRadar repo.

Placeholder or invented for the design:
- The ranking and wording of the five decisions, and Claude's suggested edit. Both are what an agent
  would plausibly produce from the data above; nothing has generated them.
- "First snapshot today" on the rival: Tract takes no rival snapshots yet, so there's no diff to show.
- "No fact behind this yet" on the $0 pest-pro tier is true (no claim exists) but the label is design.
- The ignored audience "New group of people" (a stray card in the file) is left off.

## Three open design questions

1. **Can the canvas stay the home before any number exists?** Today every product's line is empty and
   every chance is "too early". The canvas still earns its place through proof under sentences, but the
   bet line is a flat rule for weeks. Should the home lead with the next decision instead until the first
   count lands?
2. **What is the yes for a claim no file can prove?** Human review, support hours, refurbished kits are
   services. Frame 2 makes Jacob the proof ("It's true"). Does that yes expire and ask again, and does a
   claim confirmed by a person look different from one confirmed by code?
3. **Screenshot or rebuilt page?** Frame 1 mixes live screenshots (home, homeowner pricing, rival) with a
   rebuilt text frame (pest pros). Screenshots are faithful but proof can't attach to a sentence inside a
   picture; rebuilt frames take proof but drift from the real page. Which one is the object, and does the
   other become its preview?

## Built (Dec 6, step 9)

Frames 1 and 2 are built (`web/src/views/things/RealThings.tsx`); screens from the browser test against
the Strelva fixture are in [shots/real-things-built](./shots/real-things-built/) (`TRACT_SHOTS=1 pnpm e2e
things`). The three open questions were answered by Jacob's lead (reversible):

1. Until a bet's first count, the canvas leads with the next decision (top of the canvas and the
   Claude panel); the bet line shows once there's a count.
2. A yes only the person can give expires: after 90 days it comes back as a decision ("Still true?").
   A claim the person vouched for says "only your docs say it" next to the date they said yes; one the
   code proves says "Confirmed" with the date.
3. Pages are pictures for looking (taken with Playwright when a snapshot is); proof attaches to the
   page's text in its snapshot, listed under the picture.

What differs from the frames: the left panel is hidden on the canvas (the Inbox is the "wait on you"
pill and the right panel); the right panel stays, since it's where you ask about the selection; the
proof opens beside the page, at screen size; a rival with no address says so instead of showing a page.
