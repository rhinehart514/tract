# Next build: go wide

Written 2026-12-08 against `canvas/foundation`, after the results loop, the lockdown and the cuts. It
replaces "first number in a day" from the same week, which this absorbs.

## The idea

A team of one should run a week of go-to-market like a lean team does: try several kinds of customer, on
several channels, with many angles, all at once, and let sign-ups decide what to keep. Not one careful
post at a time for two weeks.

Tract already has the parts. A frame with its own values is a version of the pitch for one kind of
customer. Copy inside it refills from those values. Every link carries its ref, and results come back on
their own. What's missing is doing it wide in one step, counting per frame, and making the cut.

Strelva is the first run of this by hand (`.product/dogfood/strelva.md`): four kinds of agency client, four
channels, 20 pieces, drafted in one day. Writing it took 16 separate calls and the totals are done by hand.
This build makes that one step.

## Low floor, high ceiling, wide walls

- Low floor: the first run is one post, one link, one number. No bet form first. The bet comes after the
  first number, written from it.
- High ceiling: many kinds of customer times many channels times many angles, races inside each, several
  products, and later a loop that runs every week.
- Wide walls: any channel (posts, email, directory listings, replies, AI answers, short video scripts) and
  any stack, because the counting lives in the product's own code, not in a vendor.

## What to build

1. [x] **Can this product count?** Before anything goes out, Tract opens the product's site with a test ref and
   follows it to the sign-up: does the ref survive the page's analytics, and does a sign-up say which link
   brought it? If not, it says so in one line and offers a small pull request in the product's own code
   that fixes it (keep a short ref on the pageview, add it to the sign-up record). The person merges it;
   Tract never does. Strelva needed exactly this (PR 680).
2. [x] **First run is a first post.** `tract start` (and the empty board) ends on five drafts for the channel
   the product is most likely to get its first visit from, each with its link, not on the bet form. Post
   one, press It's live, and the first hour is read every few minutes, so the first visit shows the same
   day: "First visit from your X post, 12 minutes after it went out."
3. **One angle, every kind of customer.** Pick the kinds of customer (subjects) and the channels; Tract makes
   one frame per kind of customer, each with its own buyer and everyday asks as values, and drafts the
   angle for each channel inside it, every fact still checked. One step, one run to keep or undo.
   - [x] Built (`wide/frames`): ⌘K Go wide in the app, `draft_for_customers` for agents (suggestions only),
     `src/core/wide.ts`, `src/truth/wide.ts`. Tract's own drafts are plain templates to rewrite; an agent
     can pass its own words per piece.
4. **Totals per frame.** A number card can count a whole frame (every piece of copy in it) as well as one
   piece. Each frame's label shows visits and sign-ups; home shows the kinds of customer and channels side
   by side.
   - [x] Built: number cards `{ from: "frame" }`, "140 visits · 9 sign-ups" after a kind of customer's name,
     and kinds of customer beside channels on home.
5. **Cut and double down.** On a date the person sets (default a week), home asks once: "Home services
   brought 9 sign-ups, real estate 0. Cut real estate and write the next ten for home services?" Cut
   archives the frame (kept, undoable). Double down drafts the next ten pieces for the winner from what
   worked. Person-only, never an MCP tool.
   - [x] Built: a `cut` decision ("Cut and write ten", "Only cut", "Not yet"), the day changeable on home,
     Bring it back on the board, yeses `cut` and `double_down`.
6. **More places to draw copy.** Frames for a LinkedIn post, a Reddit post and a short video script (hook,
   three beats, the ask), each with limits from a cited source and date, like the others.
   - [x] Built: `linkedin-post`, `reddit-post`, `video-script`, checked 2026-12-08.
7. [x] **The bet comes after.** Once the first result is in, the bet form opens pre-filled from it: "One of
   these kinds of customer brings 3 or more sign-ups by <date>."
8. **The scoreboard.** Top of home: new revenue traced to links this month, and per hour of the person's
   time spent approving (from the yes log the lockdown added). It's the number that says whether this is
   working, and a page someone would share.
   - [x] Built: the line at the top of home. Not yet a page to share.

Built on `wide/count` (2026-12-08): 1, 2 and 7, as `docs/canvas.md` describes them ("First run is a first
post" and "Can this product count").

## Done means

On Strelva: the count check passes after PR 680; four frames for four kinds of agency client drafted in one
step; each frame's label shows its visits and sign-ups from live reads; on Dec 15 home asks to cut the
weakest and double down on the leader, and Double down drafts the next ten. On a fresh repo: install, run
one command, post one draft, see the first visit the same day.

## Not in this build

- Sending, posting or emailing. Tract never does; the person does, with the tagged links.
- Paid ads.
- The weekly loop that runs on its own (results in, losers cut, next posts drafted, threads found). That's
  the build after this, once Strelva shows a winner by hand.

## Needs a yes

- The count check opens the person's live site (read-only, a normal page load with a test ref).
- Reads every few minutes for the first hour after something goes live spend more of the daily budget; they
  stay under the existing limit.
