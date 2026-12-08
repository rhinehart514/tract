# The canvas: living spec

What the board is, as built. Update this file in the same PR as any change to the canvas; when it and the
code disagree, the code wins and this file is the bug. Design history and the reasoning behind each choice:
[explorations/visual-canvas.md](explorations/visual-canvas.md). Last checked against `canvas/foundation`
at `c08a0b6` (PR #56), 2026-12-07.

## What it is

One spatial surface where the product and its go-to-market sit side by side. Every card on it is either a
live piece of the repo (a fact and its proof in code), a real channel preview (copy drawn in the place it
will appear), a live number, or a named value that the copy uses. It lives in the product's `.tract` file,
it is edited by the person in the app and by coding agents through the tract MCP, and nothing an agent
does is kept, approved or sent without the person.

## The five primitives, and where each stands

| Primitive | Built as | State |
|---|---|---|
| Truth | Value card (`named`): `{promise}`, `{price}`, `{offer}`, `{fact:<id>}`. Edited in place; the ripple shows live. | Built |
| Code | Fact card (`fact`): a claim and its proof (`file`, `lines`, `phrase`, `url`, `route`, `stripe`), locked, with drift. | Built as a fact, not its own card kind. No activation-event proof. |
| Surface | Copy card (`copy`) drawn in one of nine real frames, with counted fit and the fold. | Built. No onboarding screen or AI-answer frame. |
| Signal | Number card (`number`): results by ref, a tool's reading, or the bet's count. Stripe price via `record_price`. | Built. Not drawn as a wire to the copy it counts. |
| Frame | Named board regions; race frames hold up to four arms. | Fork-and-race built. Ship on a frame and the diff drawer are not. |

Wires today:

- Data flow, from a value to the copy that uses it: faint "uses" lines from a value card to every copy
  card that names it. Derived on read, never stored.
- Verification, from code to copy: carried by the fact's proof and the `drift` and `proof` flags, not
  drawn as a line.
- Attribution, from copy to its number: carried by the number card's `source` pointer, not drawn.
- Stored lines are still the old kinds: `backs`, `because`, `conflicts`, `opening`, or a plain word.

Still on the board from before, and in conflict with the five: the map kinds (audience, intent, surface,
value, conversion, loop, partner, competitor) and free notes. A note can be attached to a card (`on`), but
a loose note is still allowed.

## Where it lives

The board is in `<product>.tract` (YAML, adr 0007), read and written only by `src/truth/files.ts`.

```yaml
board:
  nodes:            # sorted by id, so reordering never shows in a diff
    - { id: price, kind: named, value: price }
    - { id: hero-a, kind: copy, copy: hero-a, frame: hero-desktop }
    - { id: setup-time, kind: fact, claim: setup-time }
    - { id: hero-signups, kind: number, source: { from: results, asset: hero-a, kind: signup } }
  edges: [...]
  frames: [...]     # last, just above layout: a Tidy is one hunk
layout:             # one line per card; `you` means a person placed it (pinned)
  hero-a: [640, 120, you]
  price: [80, 120]
```

- A lens card (`named`, `copy`, `fact`, `number`) stores only its pointer. Its words, fit and numbers come
  from the object it points at, so a changed price can never leave a card saying the old one.
- Positions live in the `layout` block, so moving and rewording land in different hunks. Old files with
  `at` on each card are rewritten into this shape on their first save.
- Pages (other GTMs in the same file) each get their own `layout`.
- Undo history moved out of the file into Postgres (`board_history`, kept by `tract store export`).
- `tract init` and `tract hooks` write `*.tract merge=tract` to `.gitattributes` and register the driver;
  `tract merge <base> <ours> <theirs>` merges by card and always leaves valid YAML.

## The card union

Stored: `ArchNode` in `src/core/types.ts`, with `kind` one of the map kinds, `note`, or the four lens
kinds, plus the pointers `value`, `copy`, `frame`, `claim`, `source` and the race mark `race`. The schema
requires each lens kind to have its pointer.

Read: `resolveCards()` in `src/core/cards.ts` turns every stored card into one `BoardCard`, the same in the
server, the MCP and the web app.

```ts
type BoardCard = MapCard | NoteCard | NamedCard | CopyCard | FactCard | NumberCard | MissingCard;
// every card: id, at, pinned, by ("you" | "claude"), area?, race?, flags[]
NamedCard  { value, label, reads, own, usedBy: copyIds, proof }
CopyCard   { asset, frame, title, shown: {title, body}, fit: FrameFit, state: draft|suggested|approved|lapsed|out }
FactCard   { claim, text, status, proof: Anchor, excerpt, was, unchecked }
NumberCard { source, label, value, before, history, period }
MissingCard{ was, says }   // the object it pointed at is gone; it says so instead of guessing
```

Frames for copy (`src/core/distribution.ts`, each cut tied to a sourced, dated limit): `hero-desktop`,
`hero-mobile`, `email-inbox`, `email-open`, `x-post`, `bluesky-post`, `listing`, `search-result`,
`link-card`. Fit is counted (chars, graphemes, words, items), not measured in a browser. Cards are sized by
`sizeOf`, and placement, race arms and Tidy all use that size.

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
  | { op: "link" | "unlink"; from; to; label?; says? }
  | { op: "remove"; card }
  | { op: "frame"; frame };
```

Ops name cards by id, so a batch made on an older revision replays instead of merging. The only refusal is
a target card that was deleted (`gone`). The app diffs its edits into ops; agents' tools, forks and
`propose_architecture` go through the same path. A card a person drags is pinned; Tidy and agent placement
never move it.

## The loop

Ripple (`src/core/ripple.ts`). One change to a named value gives every piece of copy that names it: words
before and after, fit in its frame, the values that changed, and whether its approval lapses. The app runs
it on every keystroke in a value card; offer proposals from agents return the same ripple.

Fork and race (`src/core/race.ts`). `fork_cards` (or the hover bar) wraps a group of up to 12 cards in a
race frame ("Hero: A / B") and copies it per arm, up to four arms. Each arm's copy is its own piece of
copy, so its links carry their own `?ref=` and results come back per arm. The verdict is beta-binomial on
visits against the bet's success kinds (sign-ups by default): "Too early" under 100 visits, "B leads, 97%"
once one arm is at least 95% likely best, otherwise "Close". Keep drops the other arms and the frame; ⌘Z
or the toast undoes it, copy included.

Opt-in check (`src/core/flagchecks.ts`, flags in Postgres). Nothing is flagged until someone runs a check
on some cards, a frame, the view or the whole board. Checks: `proof`, `drift`, `price`, `coherence`,
`limit`, `hygiene`, `trail`. Each flag sits on one card, says one plain sentence and cites what it rests
on. In Think mode a card shows only what a check in this session found; in Run mode every open flag shows.
A check's flags clear themselves when it passes; the person dismisses any flag.

Price gate. `record_price` stores what Stripe returned. Approving copy that names `{price}` is blocked
while the price's Stripe proof is stale or disagrees, whether or not anyone ran a check.

Approval. Agents never approve, confirm, keep or send (adr 0001). Everything an agent does lands in a run.
The run review (`GET /api/products/:product/runs/:run/review`, `board/RunReview.tsx`) shows the run's
cards, copy and proposals with the ripple of each, and the person keeps or undoes the run.

## MCP

New for the canvas, on top of the existing tools such as `get_architecture`, `arrange_board`,
`draw_line`, `comment_on_board` and `show_working`:

| Tool | Does |
|---|---|
| `get_view` | What the person is looking at: the cards in view as `BoardCard`s, and with `picture: true` a PNG of it |
| `place_cards` | Up to 12 cards near a card, into a frame or section, at a point, or in the largest clear spot in view; measured at real size, never overlapping, nothing existing moves. Draft copy is filed as a suggestion. |
| `bind_card` | Points one of the agent's cards at a value, copy, fact or number |
| `fork_cards` | Races a group of cards or a frame's cards |
| `check_board` | Runs the checks over a scope and pins what fails |
| `flag_cards` | Pins the agent's own judgment to cards, with citations, a few at a time |
| `clear_flag` | Takes back a flag the agent filed |
| `record_price` | Records a Stripe price a read-only Stripe tool returned, and says which facts it disagrees with |

`get_architecture` now also returns `cards`, every card resolved. Proposals and suggestions carry their run
id.

## HTTP

All under `/api/products/:product`: `POST ops`, `POST check`, `POST flags/:id/clear`, `POST races/fork`,
`POST races/:race/keep`, `POST races/undo`, `PUT view` (what the person sees, for `get_view`),
`GET runs/:run/review`, `PUT claims/:claim`. The old whole-board `PUT architecture` still exists and the
app no longer calls it.

## Storage

Migrations 11–16 in `src/shared/schema.ts`: `board_history`, Stripe prices, canvas flags, race steps, board
views, run ids. All through the storehost; nothing opens PGlite directly.

## In the app

- Place tool: pick a value, fact or copy and click where it goes; new copy is saved first, then pointed at.
- Agents' cards appear live where `place_cards` put them.
- Zoomed out, every card keeps a face: a fact shows its status, a number its value and line.
- Hover bar and ⌘K: fork, check this, check the board.
- A changed fact offers It's true, Fix the wording, Drop it; an empty number offers Measure.

## Known wrong

- Copy over its limit is labelled "Fits X: 304/280 chars"; the label should say it doesn't fit.
- A fact card shows a raw markdown paragraph of its proof instead of one short line.
- The race header cuts off "Keep".
- A number card has no line to the copy it counts.
- The X frame draws no link card.
- A fact or value card's panel still shows the generic inspector sections.

## Not verified

- `tract merge` on two real branches of `tract.tract`.
- Stripe's real read-tool input shape (the read policy is tested against guessed shapes).
- `get_view`'s picture through a real `tract mcp` against `tract open`.
- The ripple's frame time with 30 copy cards.
- Tidy with a race on the board.
- The phone layout and dark mode for the new cards.

## Open

- Fold the board to the five primitives: map kinds become Truth, Surface or Signal; sections become default
  Frames; notes only as comments on a card; conflict lines become check badges; wires become bindings; Ship
  and fork-with-one-value-changed on a Frame; semantic zoom. Needs a yes, and a new ADR replacing 0019–0022,
  because it changes the file's shape and existing boards.
- Remove the unused whole-board `PUT architecture` route (needs a yes).
