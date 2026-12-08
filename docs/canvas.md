# The canvas: living spec

What the board is, as built. Update this file in the same PR as any change to the canvas; when it and the
code disagree, the code wins and this file is the bug. The decision behind it is
[adr 0023](adr/0023-five-primitives.md); the design history is
[explorations/visual-canvas.md](explorations/visual-canvas.md). Last checked against `canvas/foundation`
after PRs #63–#66, 2026-12-08.

## What it is

One spatial surface where the product and its go-to-market sit side by side. Every card is a live piece
of the repo, a real channel preview, a live number, or a value the copy uses, and every line is derived
from what the cards point at. It lives in the product's `.tract` file. The person edits it in the app,
coding agents through the tract MCP, and nothing an agent does is kept, approved, shipped or sent without
the person.

## The five primitives

| Primitive | Card | Points at |
|---|---|---|
| Truth | `named` | `{promise}`, `{price}`, `{offer}`, a fact used as a value (`fact:<id>`), or a person or company (`subject:<id>`: the buyer, a rival, a partner) |
| Code | `fact` | A claim and its proof: `file`, `lines`, `phrase`, `url`, `route`, `stripe:<price>`, or `event:<name>` (an activation event the product's code sends) |
| Surface | `copy` | A piece of copy, drawn in one of eleven real frames |
| Signal | `number` | Results by ref for a piece of copy, a tool's reading on a card, or the bet's count |
| Frame | `board.frames` | A named region. It can set its own values, be forked, raced and shipped |

A `note` is a comment, never free text on its own: `on` is the card or frame it's about, and a write
without it is refused. There are no other card kinds.

## Wires

Lines are derived from pointers (`wiresOf` in `src/core/cards.ts`), never drawn by hand or stored:

- `uses`, data flow: a value card to each copy card whose words name it. Solid.
- `proves`, verification: a fact card to copy that cites it (`{fact-id}`) and to the value card that shows
  it. Dashed.
- `counts`, attribution: a copy card to the number card that reads its results. Dotted.

Each starts at a dot and ends in a small arrow into the card it feeds. Hovering a wire lights it, names its
kind and rings both cards. A disagreement is a check's flag on the card, not a red line.

## Where it lives

`<product>.tract` (YAML, adr 0007), read and written only by `src/truth/files.ts`.

```yaml
board:
  nodes:            # sorted by id, so reordering never shows in a diff
    - { id: price, kind: named, value: price }
    - { id: buyer, kind: named, value: subject:solo-devs }
    - { id: hero-a, kind: copy, copy: hero-a, frame: hero-desktop }
    - { id: setup-time, kind: fact, claim: setup-time }
    - { id: hero-signups, kind: number, label: sign-ups, source: { from: results, asset: hero-a, kind: signup } }
    - { id: why-price, kind: note, label: "Is $19 too low?", on: price }
  frames:
    - { id: pricing-fork, label: "Pricing (fork)", at: [700, 0], size: [600, 500], values: { price: "$24 a month" }, of: pricing }
layout:             # one line per card; `you` means a person placed it (pinned)
  hero-a: [640, 120, you]
  price: [80, 120]
```

- A card stores only its pointer. Its words, fit and numbers come from the object it points at.
- Positions live in the `layout` block, so moving and rewording land in different hunks.
- Undo history is in Postgres (`board_history`), not the file.
- `tract init` and `tract hooks` write `*.tract merge=tract` to `.gitattributes` and register the driver.
  `tract merge` reads each side in today's shape before merging, keeps both sides' separate changes, and on
  a true clash keeps this side and leaves the other's as a comment on the card or frame. It always leaves
  valid YAML.

### Older files fold on read

`foldBoard` (`src/core/fold.ts`) runs on every board read, including boards stored in Postgres; the first
save writes the new shape. Ids are kept, so readings and evidence still attach.

- An audience, rival or partner card becomes a `subject:` value card.
- A conversion or loop card becomes a number card reading that same card's readings.
- Every other old map card becomes a comment on the frame it sat in, keeping its words, notes and address.
- A loose note becomes a comment on its frame, else the nearest card, else a "From the old board" frame.
- A hand-drawn line with words becomes a comment on its first card; a line without words is dropped.
- Old section regions stay as plain frames. Section bands, sheets and lists are gone (adr 0023).
- GTM pages fold into frames (`foldPages`, `src/core/foldpages.ts`, adr 0024): the open page is the board;
  every other page with something on it becomes a frame right of it, its cards inside with their ids (a
  clash gets the page's id after it), carrying the lines it read differently as frame values; its own
  buyers and its bet become comments on the frame. The first save writes no `pages`.

## The card union

`resolveCards()` in `src/core/cards.ts` turns every stored card into one `BoardCard`, the same in the server,
the MCP and the web app.

```ts
type BoardCard = NoteCard | NamedCard | CopyCard | FactCard | NumberCard | MissingCard;
// every card: id, at, pinned, by ("you" | "claude"), race?, flags[]
NoteCard   { text, on, act }
NamedCard  { value, label, reads, own, usedBy: copyIds, proof }
CopyCard   { asset, frame, title, shown: {title, body}, fit: FrameFit, state: draft|suggested|approved|lapsed|out }
FactCard   { claim, text, status, proof: Anchor, excerpt, was, unchecked }
NumberCard { source, label, value, before, history, period }
MissingCard{ was, says }   // the object it pointed at is gone; it says so instead of guessing
```

Copy inside a frame that sets its own values reads those values instead of the product's (`offerIn`).
A kind of customer's frame (going wide) also names its `subject` and sets `buyer` and `asks`, who it's for
and what they ask for every day; its copy was written from them. A cut frame carries `cut: <day>`.

A number card can count a whole frame: `{ from: "frame", frame, kind? }` adds up what came back by ref to
every piece of copy in it (`frameTotalsOf`); a kind of customer's frame shows the same totals after its name.

## Frames for copy

`src/core/distribution.ts`; every cut names a limit with a source and the date it was checked. Fit is
counted, not measured in a browser. Over its limit, copy reads "Doesn't fit X: 304/280"; under it,
"Fits X: 200/280".

| Frame | Drawn as | Cut by |
|---|---|---|
| `hero-desktop`, `hero-mobile` | Homepage on a laptop or phone, fold line drawn | Headline words, props, hero words |
| `email-inbox`, `email-open` | Gmail on a phone | Subject length, body length, 39-char preheader |
| `x-post` | A post on X, with X's 2:1 large-image card when the body has a link | Post length (weighted) |
| `bluesky-post` | A post on Bluesky | Graphemes |
| `linkedin-post` | A post in LinkedIn's feed, folded behind "see more" where the feed folds it (about 210 chars, a convention, drawn not cut) | 3,000 chars (LinkedIn Help), checked 2026-12-08 |
| `reddit-post` | A text post in a subreddit's list: title, a few lines | Title 300, body 40,000 chars (Reddit's composer, via a third-party count; Reddit publishes no page), checked 2026-12-08 |
| `video-script` | A short video as a phone screen: the hook, three beats, the ask, and its spoken length | 150 words, about a minute spoken (Shorts take up to three, YouTube Help), checked 2026-12-08 |
| `listing`, `search-result`, `link-card` | A directory row, a search result, a shared link | Listing length, title width |
| `onboarding` | The app's first screen after sign-up: headline, line, first step as the button, checklist | Checklist at 5 items (Chameleon). No headline cut: no source gives one |
| `ai-answer` | An assistant's answer citing the product, with a source chip | Snippet at 160 chars (Portent's search snippet). No assistant publishes a number |

## Writes

Every write is a batch of ops against the file's revision (`Rev`: sha256 of the file, first 16 hex),
`POST /api/products/:product/ops`, applied by `applyOps` in `src/core/boardops.ts`.

```ts
type BoardOp =
  | { op: "add"; card; place: { at } | { near } | { into } | { view: true } }
  | { op: "words"; card; label?; notes? }
  | { op: "edit"; card; set?; unset? }
  | { op: "move"; card; at; pin }
  | { op: "bind"; card; to: CardRef }
  | { op: "remove"; card }
  | { op: "frame"; frame };
```

Ops name cards by id, so a batch made on an older revision replays instead of merging; the only refusal is
a deleted target. A card a person drags is pinned; Tidy and agent placement never move it. Tidy packs each
frame's cards inside it, keeps a race whole (arms side by side, the race frame wrapping them, nothing else
packed in), and packs cards outside frames to the right. It's one step with Undo.

## The loop

Ripple (`src/core/ripple.ts`). One change to a value gives every piece of copy that names it: words before
and after, fit, the values that changed, and whether its approval lapses. The app runs it on every
keystroke in a value card: about 4.4ms for 30 copy cards. Copy in a frame with its own values reads those;
a change aimed at a frame ripples only that frame's copy.

Fork and race (`src/core/race.ts`). `fork_cards` or the hover bar wraps up to 12 cards in a race frame
("Hero: A / B") and copies it per arm, up to four. Each arm's copy is its own, with its own `?ref=`. The
verdict is beta-binomial on visits against the bet's success kinds: "B leads, 97%" once one arm is 95% likely
best. Until then it's honest about small traffic: "Too few visits to call: about 7,600 more needed" (two
proportions at 95% and 80% power, from the rates so far, to two figures), or "Too few visits to call: 40 of
100 visits" before the arms differ. It shortens to "Too few visits" or "B leads" when the frame is narrow, so
Keep always shows. Keep drops the other arms; ⌘Z or the toast undoes it.

Go wide (`src/core/wide.ts`, `src/truth/wide.ts`). One angle, every kind of customer: the person (⌘K Go wide)
or an agent (`draft_for_customers`) picks kinds of customer and channels; Tract makes one frame per kind of
customer, its value card first, then the angle drafted per channel, each its own copy (`x-home`, `li-dental`)
with its own ref. The person's step lands as their drafts, an agent's as suggestions in its run; either undoes
as one, copy included. Home shows kinds of customer beside channels (`compareChannels` grouped by frame).
On the day the person sets (default a week after the first of it went live) home asks once: "Home services
brought 9 sign-ups, real estate 0. Cut real estate and write the next ten for home services?" Cut marks the
frame cut (dimmed, out of the totals and the call; Bring it back on the board). Write ten drafts the next ten
in the leader's frame: channels in proportion to what each brought, opening with what the best piece opened
with, then each everyday ask. Both are the person's alone and recorded as yeses (`cut`, `double_down`).

Fork a frame. A frame's hover head or right-click offers Fork and Fork with a different price, promise or
offer. The frame is copied beside itself with its own copy, and the new value is focused to type in place.
⌘Z undoes it, copy included.

Opt-in check (`src/core/flagchecks.ts`, flags in Postgres). Nothing is flagged until someone checks some
cards, a frame, the view or the board. Checks: `proof`, `drift`, `price`, `coherence`, `limit`, `hygiene`,
`trail`. Each flag sits on one card, says one plain sentence and cites what it rests on. Event facts read
"No code sends X any more" or "The line that sends X changed". Onboarding copy that promises a step ("in 2
minutes", "your first …") without citing an event fact gets a `trail` flag. In Think mode a card shows only
what a check in this session found; in Run mode every open flag shows.

Price gate. `record_price` takes Stripe's Price object as Stripe returned it. Tiered, customer-chosen,
metered and sub-cent prices are kept as such and said in words. Approving or shipping copy that names
`{price}` is held while the price's Stripe proof is stale, disagrees, or the price is archived.

Event proof. An `event:<name>` fact is verified by the line in the product's code that sends it (PostHog,
Segment, Mixpanel, gtag, Amplitude, Firebase and server SDK calls first, then the name as a string; outside
dependencies, builds and tests). Moving the line keeps it verified; changing it makes it stale; nothing
sending it makes it removed. Proposals refuse an event proof no code sends.

Ship a frame (`src/core/ship.ts`, `src/truth/ship.ts`, `board/ShipDrawer.tsx`). Ship on a frame opens a
drawer with the dry run:

- what holds it, each with its way out: the price gate, failing checks in the frame, copy that needs a
  yes, a stale base;
- the values that change;
- each piece of copy in its real frame, before and after, and whether its approval stays, lapses or needs a
  yes; copy elsewhere that names a changed value;
- the price against Stripe, read-only;
- the exact `.tract` file as a unified diff.

"Apply to the GTM" makes the frame's values the product's own, puts each forked piece of copy's words on
the copy it came from (unless that copy was sent), and clears the frame's values; the toast has Undo until
anything else writes the file (kept in the store, so a restart doesn't lose it). "Open a pull request" merges the same change by card into origin's copy on a `tract/` branch
and opens it through the person's own `gh`; nothing changes locally and merging is their yes. Both wait
while anything holds it, and a ship made on an out-of-date diff is refused with the new one. No MCP tool
ships, forks or opens a pull request.

Results come back on their own (`src/core/live.ts`, `src/canvas/live.ts`, `board/GoLive.tsx`;
docs/explorations/next-results-and-first-board.md, part 1):

- **Going live.** After Ship the drawer turns into "Put it out": each piece of copy with where it goes (by its
  frame: the homepage, a post on X, an email), each link with its ref already on (`tagUrl`, so a Stripe
  Payment Link carries `client_reference_id` too), and It's live, which stamps the time (`canvas_live`,
  migration 18; Undo in the toast). A copy card's inspector and the copy panel show the same once it's
  approved. Copy is also live when a pull request Tract opened for it merges, when a frame shipped as a pull
  request merges (`onMerge`, settled through the same cached `gh pr view`), or when a post or email is marked
  sent. Whichever came first is when its results count from; copy that's live never asks to be published.
- **Where results come from, once.** The first time anything goes live, one sheet asks "Where do sign-ups and
  payments show up?", listing the read tools already connected to Claude (Vercel, PostHog, Stripe and other
  analytics). Ticking one grants it for the product, read-only under the existing read rules.
- **Faster at first.** Results are read every five minutes for the first hour after the newest copy went
  live, every hour for the 48 hours after it, then daily (`readDue`, cadence `minutes`, `hour`, `day`). The
  schedule wakes every five minutes; a pass with nothing due costs nothing. Each first-hour read is capped at
  $0.02, and once those reads have spent half the product's daily ceiling the rest of the hour reads hourly.
  Those reads include today's counts so far; a day's count read again under the same source id keeps the
  bigger count. Copy the person said is live is read by its ref like copy that was published or sent. Every
  read still goes through `pullNow`, so the product's daily ceiling and the portfolio's daily budget hold.
- **The call.** When every version of a race is live and one is 95% likely the better one, or 14 days pass
  with no clear winner, the product's Inbox and home get one decision, kind `keep`: "B got 2.1× the sign-ups
  per visit. Keep B?" with its numbers, or "14 days and no clear winner. Keep B?" with what calling it would
  take. Keep (person-only, `POST races/:race/keep` with `called`) keeps B even though A's copy is out; A's
  copy stays in the file and wherever it went. Not yet puts it away for a week. The morning digest leads with
  it. There's no MCP tool for any of this.
- **Which post or channel brought sign-ups** (`compareChannels`). Headline races rarely finish on indie
  traffic (2% against 3% needs about 7,600 visits, `.product/audit/market.md`). Posts and channels differ
  far more, often 10×, so results by ref are also compared across copy grouped by channel (its frame, else its
  kind) with the same model: "Posts on X brought 31 sign-ups, 10× posts on bluesky's 3 · Posts on X ahead,
  99%". It shows under the going-live list and is on the workspace as `channels`.
- **Progress on the bet.** Home opens with "1 of 3 products has results tied to its links" (results whose
  ref names a piece of copy), and each product's row says what came back in the last seven days.

First run is a first post (`src/core/firstpost.ts`, `src/canvas/firstpost.ts`, `board/FirstPost.tsx`;
docs/explorations/go-wide.md, 2 and 7):

- **Five drafts, not the bet form.** The first open of a board with no copy and no bet (and `tract start`,
  at its end) drafts five posts for the channel the product most likely gets its first visit from
  (`firstChannel`: X for builders and developers and by default, Bluesky when the product names it, a
  directory listing for an extension or an app), from the name and promise with simple templates, each with
  the site's link (a fact proved by a URL, else a link in copy, else package.json's homepage or the README's
  first site link). They're drafts (`first-1` … `first-5`, nothing approved) in one frame, "First posts ·
  Posts on X". Seeded once per product (`product_settings` `first-run`); a board that started another way
  is marked skipped. Not while Claude is still starting the product. `tract start` prints the five with
  their tagged links.
- **The first post section.** The Claude tab (and the phone's list) opens on "Post one of these": whether the
  product can count, the five with where each goes, its tagged link and It's live, then how often results
  are read. "Write the bet" isn't asked for, and `get_checks` has no "No bet written", until the first
  result comes back.
- **First visit.** The first visit or sign-up any live draft brings is one line, from the time the tool gave
  (else when it was recorded): "First visit from your X post, 12 minutes after it went out." Said once in
  Activity too. The drafts step aside for what's live.
- **The bet comes after.** Then the bet opens pre-filled from it: "One of these posts brings 3 or more
  sign-ups by Dec 22" (14 days, pass at 3 sign-ups), with Use this bet. Writing the bet ends the first run.

Can this product count (`src/core/count.ts`, `src/canvas/count.ts`; go-wide 1). Before anything goes out,
Tract reads the product's code (tracked files, as text, no tests or build output) and opens its live site
once with `?ref=tract-count-check`, a normal read-only load following redirects. It fails when a redirect
drops the query, when an analytics filter (`beforeSend` and the like) rebuilds a pageview without its query
and never names the ref (Strelva's `analytics-privacy.ts` before PR 680), or when the sign-up (a waitlist,
sign-up, register or join route or form) never carries the ref. A failure is one line on the first post (and
over the bet) and a `count` fail in `get_checks`, with the files in its detail, and Tract proposes one code
change, "Keep the link's ref on pageviews and sign-ups", through the existing runs (`proposed_by` Tract): the
person starts it, Claude opens the pull request in the product's own repo, the person merges it. A change the
person let go isn't offered again. The check runs on the first open, at the end of `tract start`, from the
code schedule when HEAD moved or a day passed, and on `POST count-check`. Its verdict is kept in
`product_settings` (`count-check`); a failure, and the fix landing, are said once in Activity.
`TRACT_COUNT_CHECK=off` keeps the page load off the network (tests run that way).

Approval. No MCP tool approves, confirms, keeps, ships or sends (adr 0001), and no MCP tool removes a result.
Everything an agent does over MCP lands in a run; the run review shows its cards, copy and proposals with the
ripple of each, and the person keeps or undoes it. Undoing a change takes back that change only: a later change
that touched the same card refuses it, by name, until that one is undone first. MCP is not the whole boundary,
though: an agent on this machine can also reach the app's API, the CLI and the file. What holds there is under
Trust.

## Trust

Tract runs on the person's own machine, where it can't tell a person from a program they run. So it doesn't
pretend to. What it does:

- **Other websites can't drive the app.** The API answers only requests made to `127.0.0.1` or `localhost`
  on its own port (a rebound domain is refused, reads included), refuses a write whose `Origin` isn't the
  app's or that the browser marks `Sec-Fetch-Site: cross-site`, takes bodies only as `application/json`
  (415 otherwise), and wants the launch key on every call: made fresh each time the server starts, written
  only into the page the server serves, never to disk or an env var an agent inherits
  (`src/server/guard.ts`). The live stream and page pictures are the only keyless reads.
- **Every yes says where it was said.** Approving copy, confirming or locking a fact, accepting a proposal,
  keeping a run, a race or a change, shipping, editing the promise, offer line or price, cutting a kind of
  customer or bringing it back, doubling down, and saying a result isn't real are recorded in the store
  (`yeses`) as said in the app or at a terminal. What Tract locks itself (a fact the code proves) is
  "tract"; what a file already held the first time this machine saw it is "before".
- **The CLI's yeses need a person at the keyboard.** `tract facts confirm` (`--all` lists what it covers
  first), `tract outcomes add`, raising `tract budget` (capped at $10,000, as in the app) and
  `tract check --adopt` run only with a terminal and a typed word; without one they say "This needs a person
  at the keyboard". A program can fake a terminal: this is a step an agent has to mean to take, not a wall.
- **A yes written into the file is caught.** The `.tract` file carries approvals and fact locks, so anything
  that edits it can write one. `tract check` (and so the commit hook) fails on an approval or lock no
  recorded yes explains, in a sentence. If it was the person (by hand, or on another computer), `tract check
  --adopt` at the keyboard takes it as theirs. A store that never saw the product (CI) has nothing to hold
  the file to and skips this.
- **Results show where they came from.** Each is pulled from a tool (Tract's own pull), recorded by an agent,
  or added by a person; the copy's panel lists them that way, the bet card says how many of its count an
  agent recorded, and Not real takes any one out of every count (Undo in the toast).
- **Board runs read the repo, not its secrets.** Read, Grep and Glob in a board or start run stay inside the
  product's repo and never open `.env` files, keys, credentials or `~/.ssh`.
- **One writer at a time.** Every read-modify-write of the `.tract` file holds `<file>.lock` across
  processes; a lock whose writer died is taken over. A file from a newer Tract (`format:` above this
  build's) is refused in one sentence that says to update.

## MCP

Seven names went in adr 0024 (`draw_line`, `fork_gtm`, `get_coherence_alerts`, `propose_fact_change`,
`save_checkpoint`, `list_checkpoints`, `restore_checkpoint`); 44 remain, and going wide added one. For the canvas:

| Tool | Does |
|---|---|
| `get_view` | The cards in the person's view as `BoardCard`s; with `picture: true`, a PNG of it |
| `place_cards` | Up to 12 cards near a card, into a frame, at a point, or in the largest clear spot in view; real sizes, no overlap, nothing existing moves. A note needs `on`. Draft copy is filed as a suggestion |
| `bind_card` | Points one of the agent's cards at a value, copy, fact or number |
| `fork_cards` | Races a group of cards or a frame's cards |
| `draft_for_customers` | One angle for up to six kinds of customer on up to six channels: a frame per kind (its buyer and everyday asks as values), a suggestion per channel inside it, one change in the run. Never cuts or doubles down |
| `check_board` | Runs the checks over a scope and pins what fails |
| `flag_cards` / `clear_flag` | Pins or takes back the agent's own judgment, with citations |
| `record_price` | Records the Price object a read-only Stripe tool returned, and says which facts disagree |
| `comment_on_board` | A comment on a card or frame (required) |
| `group_notes` | Merges comments on one target; the person's stay |
| `propose_claim_change` | A fact's new words or proof, a new fact, or dropping one; the person accepts |
| `get_architecture`, `propose_architecture` | The five primitives and frames; return `cards` and `wires`. Board runs in the app don't get `propose_architecture`; a start drafts the first board with it |

## HTTP

All under `/api/products/:product`:

- `POST ops`
- `POST check`
- `POST flags/:id/clear`
- `POST races/fork`, `POST races/:race/keep`, `POST races/:race/later`, `POST races/undo`
- `POST frames/:frame/fork { base, value? }`
- `POST frames/:frame/ship { base, dry: true }` or `{ base, how: apply|pr, holds }`
- `POST frames/:frame/ship/undo { step }`
- `POST wide { angle, customers: [{ subject?, name, asks }], frames, site? }`, `POST wide/undo { step }`
- `POST wide/answer { cut?, winner? }`: the call answered, person-only; `POST frames/:frame/back` brings a cut frame back
- `PUT wide/day { day | null }`, `POST wide/later`
- `POST results/:id/not-real`, `POST results/:id/real`
- `POST count-check`: can this product count, run now (reads the code, opens the site once with a test ref)
- `PUT view`
- `GET runs/:run/review`
- `PUT claims/:claim`
- `PUT offer { message?, offer?, price? }`: the person's own edit of a value card, recorded as a yes (`offer`) and a line in Activity

`GET /api/portfolio` also carries the scoreboard (revenue traced to links this month, and per hour of the
person's approving, timed from the yeses) and, per product that went wide, its kinds of customer and channels.

The whole-board `PUT architecture` is deleted, and so are the GTM pages routes, `PUT pages/:page/offer`,
the checkpoint routes, `PUT things/layout` and `POST /api/signals/:id/reopen` (adr 0024).

## Storage

Migrations 11–20 in `src/shared/schema.ts`: board history, Stripe prices, canvas flags, race steps, board
views, run ids, the Stripe price scheme (tiered, metered, archived), copy live (18), and trust (19: yeses,
ship undos, results said not real, the frames each change touched). Migration 20 drops `checkpoints`,
`canvas_alerts`, `runs` and `embeddings`, and the widgets' dragged spots (adr 0024): copy that's out and
says a fact's old words is a flag Tract pins in `canvas_flags` (by `tract`). All through the storehost.

Going wide adds no table: its steps (the step, a cut, a double down) are kept in `race_steps` for undo, the day
the call comes and the day it was answered in `product_settings` (`wide:day`, `wide:asked`), and frames,
their values and the cut day in the `.tract` file.

## In the app

- Place tool: Value or Copy, then click where it goes.
- A fact card shows its proof's place and one plain sentence. Its panel has the whole excerpt, what changed
  when stale, Open in editor, the fix/drop actions and the copy that cites it.
- A value card's panel edits it in place with the ripple per piece of copy; `{price}` shows its Stripe
  proof. A person or company value is read-only on the board.
- Zoomed out, every card keeps a face.
- On a phone, copy frames scale to the column.

## Not verified

- The live Stripe tool: every Stripe shape is from fixtures built on Stripe's documented Price object.
- Three-decimal currencies (BHD, JOD, KWD, OMR, TND), from memory of Stripe's docs.
- A real `gh pr create` from Ship; tested with a fake `gh`.
- X's 2:1 card ratio could not be re-read today (X's docs refused an automated read).
- Event lookup speed on a large repo, and `tract check --staged` with an event fact.
- The app has no dark theme.
- The count check's page load against a real site, and its code reading beyond Strelva's site and the
  fixtures (Next.js with Vercel Analytics); other stacks (PostHog's `sanitize_properties`, server-rendered
  forms) are read by pattern and may miss.
- Claude rewriting the five first posts: today they're the templates, with or without Claude.

## Known gaps

- Event facts don't refresh on a file save; they update on the next read or Check.
- The count check reads code, not the running page's scripts: a site whose analytics strip the query in a
  tag manager or a third-party script it doesn't hold passes the code reading.
- Undo of an applied ship lasts only while the app runs.
- Copy isn't anchored to a span in code yet, so Ship's Files shows only the `.tract`.
- A person or rival value card's panel still carries Claude's four asks, "What Tract read from it" and Add
  copy, because those features live there.
