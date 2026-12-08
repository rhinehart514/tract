# The board holds five things: Truth, Code, Surface, Signal and Frame

Replaces 0019 (one board in five sections), 0020 (a card's list holds the rows), 0021 (each section says
how it's doing) and 0022 (sections are regions). Those boards drew a go-to-market as a diagram of kinds:
audiences, intents, surfaces, loops, with lines a person drew between them. That made a whiteboard of
sticky notes about the product. The canvas (`docs/canvas.md`) shows the product itself instead. Every card
is a live piece of the repo, a real channel preview or a live number, and every line is a real binding.

Decided:
- **A card is one of four kinds, and every card points at a real object.**
  - Truth is `named`: a value copy uses. It can be `{promise}`, `{price}`, `{offer}`, a fact used as a
    value (`fact:<id>`), or a subject (`subject:<id>`), which is the buyer, a rival or a partner.
  - Code is `fact`: a claim and its proof in the repo. The proof can be a file, lines, a phrase, a URL, a
    route, a Stripe price, or a product event (`event:<name>`, new here).
  - Surface is `copy`: a piece of copy drawn in one of its real frames. Two frames are new: `onboarding`
    and `ai-answer`.
  - Signal is `number`: results by ref, a tool's reading, or the bet's count.
  A card stores only its pointer; its words come from the object.
- **Frame is the fifth primitive.** It's a named region (`board.frames`). The old section regions become
  plain frames with the same name and place. Sections have no bands, sheets, asks or lanes any more, and
  Tidy packs each frame's cards inside it. A frame can carry its own values (`values`). Copy inside it
  then reads those instead of the GTM's, which is how a fork changes one value. A frame can be forked,
  and shipped through a diff the person reads.
- **No free text.** A note is only a comment, and `on` is required: a card or a frame.
- **Lines are bindings, never drawn by hand.** `edges` leave the file. What the board draws is derived
  from the pointers (`wiresOf` in `src/core/cards.ts`):
  - `uses`, from a value to copy that names it;
  - `proves`, from a fact to copy that cites it;
  - `counts`, from copy to the number that reads its results.
  A disagreement is a check's flag on the card (a check badge), not a red line. `draw_line` keeps its
  name: `conflicts` files a flag and the other kinds leave a comment.
- **Old files fold on read** (`foldBoard` in `src/core/fold.ts`), and the first save writes the new shape:
  - an audience, rival or partner with a subject becomes a `subject:` value;
  - a conversion or loop becomes a number reading the same card's readings (same id, so readings stay);
  - anything else becomes a comment on the frame it sat in, keeping its words, notes and address;
  - a loose note becomes a comment on its frame or its nearest card;
  - a line with words becomes a comment on its first card, and a line without words is dropped.
  Ids are kept, so evidence linked to a card still finds it.
- **Ship goes through a diff, and only a person ships.** `POST /api/products/:product/frames/:frame/ship`
  with `dry: true` returns the diff. It shows the `.tract` file before and after, each piece of copy
  before and after, the billing consequences against Stripe, and what holds it. Then the person applies
  it to the file or opens a pull request through their own `gh`. The price gate and failing checks hold a
  ship. No MCP tool ships (0001).
- **The whole-board `PUT /api/products/:product/architecture` is deleted.** Every write is ops against a
  revision.

Why: the board should be the product and its market side by side, not a drawing about them. A
card that can't go stale (because it only points), a line that can't lie (because it's derived), and a
region that can be forked and shipped make the board a place to work rather than a place to plan.

The cost:
- Lists filled by a job (0020), section bands (0021) and the bento Tidy (0022) are gone. Their data stays
  in Postgres, the finds pinned to cards included.
- An old board's audiences without a subject, intents, pages and loose ideas become comments. Their words
  survive, but they lose their face on the board.
- A file written by this Tract can't be read by an older one.

Decided 2026-12-07.
