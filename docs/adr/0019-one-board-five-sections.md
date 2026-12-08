# One board, in five sections, with four capabilities on every card

Superseded in direction by 0023 (git for your market). The code stays until docs/done.md replaces it.

Replaces the experience's "a product opens on a canvas of the real things" (architecture.md, step 9).
The Things view and the Map were two drawings of the same cards: a page widget on Things was keyed by
its Map card, a rival was its card, an audience its subject's card. They disagreed, and each had half of
what a person needs. Dogfooding Buffalo Projects, the first question was where to start.

Decided:
- **One canvas.** The Map is the board; the Things view and its switch are gone. What Tract reads from the
  real world (a page's picture, the facts its sentences state and their proof, what changed on a rival's
  page) is now part of the card: its glance on the card ("2 facts · 2 to check"), its detail in the card's
  panel (`views/things/Live.tsx`).
- **Five sections, left to right:** Market (where can we win: audiences, demand, rivals), Product (why choose
  us: the promises), Presence (how the world meets us: the product's own pages), Distribution (how we reach
  people: channels, partners, loops) and Growth (is it growing: sign-up and payment steps, and the bet).
  They're the board's lanes (`COLUMNS` in `views/story/plain.tsx`); the stored kinds don't change. A page on
  the product's own site is Presence; a place elsewhere is a channel, so it's Distribution. Tidy frames
  each section, so a person can rename, merge or split them like any frame.
- **The board is a diagram in lanes.** Tidy is a layered layout (`src/core/layout.ts`): each section is a
  lane, every lane starts at the same top and runs the same height, and its groups stack in order under
  their own headings (Market: People, Demand, Rivals; Distribution: Channels, Partners, Loops; Growth:
  Bet, Steps). A tall group wraps into a grid, and inside a group cards are ordered so linked cards line up
  and links cross less. A lane's heading is its pastel dot, name, count and question. Zoomed out, a card's
  face shows its kind: a pill for people and channels, a speech bubble for demand, a bold statement for
  a promise, and an icon or picture for the rest. A board never sorted into sections offers "Lay out by
  section".
- **Four capabilities on every card:** Observe (what's real), Explore (other ways to win), Execute (make the
  change) and Measure (put a number on it), in the card's hover bar and its panel (`powersFor` in
  `plain.tsx`). Each is an ask of Claude about that card; Claude proposes, the person decides (0001).
- **Infrastructure stays off the board by default.** The bet is a widget in Growth. Sources, facts, what
  shipped and the drafts are widgets too (`views/board/Widgets.tsx`), put on the board from ⌘K when useful.
  Tasks, activity, research, evidence and history live where they are.

Why: one place to look, organised the way a business meets its market, where each object says at a glance
what's real and what Claude can do with it. The cost: existing boards keep their positions until Tidy
runs, and a card's own line moves off its face into its panel.

Decided 2026-12-07.
