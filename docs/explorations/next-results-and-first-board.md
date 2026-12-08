# Next build: results come back on their own, and the first board is already true

Two pieces, built together. The first is what the bet needs: real results from real products on the board.
The second removes the blank page so people get to the first one fast. Written 2026-12-08 against
`canvas/foundation`.

## 1. Results come back on their own

### The goal

You change a headline on Monday. By Friday the board says "the new one got 31 sign-ups, the old one 12,
keep it?" and you didn't ask for anything. Today the parts exist, but you still have to push each step.

### What already works

- Every link in a piece of copy carries a tag, so a visit or sign-up can be traced back to the words that
  brought it.
- A daily job reads results from tools you've allowed (Stripe, Vercel, PostHog) and saves them.
- Two versions can be tested side by side, and the board works out which is ahead.
- Ship writes the change or opens a pull request.

### What's missing

1. Nothing marks the moment copy actually goes out. After Ship, the copy is in the file, but nobody says
   "it's live now", so results have no start date to count from.
2. Allowing a tool to read results is buried. If nothing is allowed, nothing comes back, and the board
   just says "nothing measures it yet".
3. Results come back once a day. The first two days after something goes live are when you care most.
4. Nobody tells you when a test is decided. You have to go look.
5. The home page doesn't show progress on the bet in plain terms.

### What to build

1. [x] **Going live.** After Ship, each piece of copy shows where it goes (the homepage, an email, a post) and
   the link to use, with the tag already on it. Copy it, put it out, and press "It's live". That stamps
   the start time, and the card says "live since Tuesday". For a pull request, it goes live by itself when
   the pull request is merged; Tract already watches that.
2. [x] **Where results come from, in one step.** The first time something goes live, the board asks once:
   "Where do sign-ups and payments show up?" It lists the tools already connected in Claude Code (Vercel,
   PostHog, Stripe), you tick them, and you're done. These reads are read-only and use the existing read
   rules.
3. [x] **Faster at first.** Read results every hour for the first 48 hours after anything goes live, then
   once a day. The existing daily spend limit stays.
4. [x] **The call, when it's made.** When one version is clearly ahead (95% likely), or after 14 days without
   a clear winner, the home page gets one decision: "B got 2.1× the sign-ups. Keep B?" with Keep and Not
   yet. The morning summary on your machine says it too. Nothing is sent anywhere.
5. [x] **Progress on the bet.** At the top of home: "1 of 3 products has results tied to its links." Each
   product row says what came back this week, in one line.

Built on `results/loop` (2026-12-08; docs/canvas.md, "Results come back on their own"). Also reframed for
small traffic: race copy says what calling it would take ("Too few visits to call: about 7,600 more needed"),
and results are compared by post and channel, where gaps are often 10×. Both "needs a yes" items were
approved; the homepage read at start belongs to part 2. Not done yet: the Strelva run for real (below), which
needs Strelva's own Vercel and Stripe granted on the founder's machine.

### Done means

Strelva, for real: ship a new homepage headline, put it out, press "It's live". Within a day the board shows
visits and sign-ups per version, read from Vercel and Stripe. When one wins, home asks to keep it. That's
the first product counted toward the bet.

### Not in this build

- Sending anything. Tract still never posts, emails or deploys.
- Paid ads, or tools beyond the three above.

## 2. The first board is already true

### The goal

Install Tract, run one command, and two minutes later the board shows your real price, your real homepage
headline drawn the way visitors see it, three to six things the product really does with the code that
proves each, and the sign-up step your app already tracks. Nothing typed by you, and nothing made up.

### What already works

- `tract start` has Claude read the code and draft the promise, who it's for, and facts tied to files.
- Prices can be checked against Stripe.
- Copy can be drawn as a laptop and phone homepage.
- Tract can find the line of code that sends a tracking event.

### What's missing

1. The price comes from Claude's guess, not from Stripe or the pricing page.
2. The homepage's actual words aren't read, so there's no copy on a new board.
3. Tracking events aren't looked for at start.
4. Old boards turned into a grid of notes when the board was simplified, and there's no way to rebuild
   them.

### What to build

1. **Read before guessing.** Run a quick scan before Claude writes anything. The scan is plain code and
   costs nothing. It finds:
   - the live site address (package.json, README, Vercel);
   - the homepage headline and the line under it, read from the live page or the page's code;
   - the pricing page, and Stripe prices if Stripe is connected;
   - tracking calls for sign-up, first use and payment.
   Claude then writes only what the scan couldn't settle, like the promise sentence and who it's for.
2. **A board in three parts.** It's laid out left to right:
   - **What you sell:** the promise, price and offer, plus the facts that back them.
   - **Where people meet it:** the homepage as it is, drawn on a laptop and a phone.
   - **What we count:** visits, sign-ups and payments, each tied to where it will come from.
3. **One click per thing.** Everything starts unconfirmed. Each card has "Looks right" and "Fix". Nothing
   counts as true until you've said so, as today.
4. **Rebuild an old board.** One button on a board that's mostly notes: "Rebuild from the code". It runs
   the same scan, places real cards, and keeps your notes attached to the closest new card. You keep it or
   undo it as one step.

### Done means

In a repo with a live site and Stripe: one command, a board in under two minutes, the real price matching
Stripe, the real headline in its laptop view, at least three facts each pointing at code, and the sign-up
event found. Run it on Strelva's old board: the notes grid becomes real cards, and your notes survive.

### Not in this build

- Reading competitors or the market at start.
- Writing new copy at start. The board shows what's live; improving it comes after.

## Order

1. The going-live step and the one-step "where results come from" (1.1, 1.2). These unblock everything.
2. The scan and the three-part first board (2.1, 2.2, 2.3).
3. Faster reads, the decision on home, and progress on the bet (1.3, 1.4, 1.5).
4. Rebuild for old boards (2.4).
5. Strelva end to end, which is the real test of both.

The two halves touch different code (going live and results on one side, the scan and the start command on
the other), so they can be built in parallel.

## Needs a yes

- Reading the live homepage at start means a network request to the person's own site. It's read-only, but
  it's new at start.
- The hourly reads in the first 48 hours spend more of the daily budget for agent work. They stay under the
  existing limit.
