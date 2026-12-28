# Tract design system

Fills in what `~/.agents/DESIGN.md` leaves open. Target look: pen.dev (see `design/verdicts/log.md`): a cool light-gray
canvas, white panels and white cards on a soft shadow, small quiet type, near-black ink. Colour is rare and means
something: a pastel per area of the go-to-market (tags and dots only, like pen.dev's cursor labels), the selection blue,
and three statuses. It replaced the near-black libraries.dev look on 2026-12-04.

## Open choices, filled in

- **Accent:** the foreground itself (near-black). The only hue in the chrome is the selection blue (`selection`), on what's selected.
- **Areas:** nine pastels (`--area-*`), one per part of the go-to-market. They appear only as a card's dot, a tag, or the picked area in the card panel; never as a fill or a border on a card.
- **Fonts:** Geist for everything people read; Geist Mono only for paths and code. Users read mono labels as machine output.
- **Density:** balanced on lists and forms; compact on the product page's cards.
- **The home** (`web/src/now/`): one screen at every depth, on white, one column. Four pieces make all of it: a line, a
  thing (a name and its line), a list of what was done, and one box to type in. Days line up from the top line to the
  last. Red and green mean a number fell or rose. A new need reuses a piece before it adds one.
- **Where ideas stand** (`web/src/now/Track.tsx`, `Board.tsx`, `Worth.tsx`, `Pull.tsx`; the rule in `src/core/standing.ts`):
  every idea is a number sitting at its own place on one dollar scale. The line through it is half as many buying to twice
  as many; each bar beside the mark is one page Tract checked, blue for (right), red against (left). The mark is hollow
  until more pages are for it than against. Drag it and the idea goes to its new place. Those two colours mean nothing
  else, a dashed underline is a guess you can change, and no percentage of being right is ever shown.
- **Signature:** the product page (`views/ProductView.tsx`, `views/board/Panels.tsx`, `views/story/`), laid out like a design tool: one top bar (product, the open branch, always named and marked main when it is, whose name opens the branches and the file; its numbers; one pill counting what waits on you and the checks), the canvas the full width (waiting items pin onto their cards; the layers float over its corner on request), and the rail, always there and never tabbed: what waits on you, then the product's one thread with Claude (what you asked, its steps, its answer, the cards it touched as rows with Undo and Keep), the picked card docked above the ask box with its four moves, and Activity behind a history icon. Picking a card never swaps the thread out; Details opens the full inspector in its place. ⌘K finds anything. The floating bar holds only the tools. The bar floats at the foot of the canvas; the bet floats top left. Cards are drawn as one of nine shapes (`StoryCard`), sitting in frames you draw.

## Tokens (`web/src/styles.css`, the only place colors live)

| Token | Use |
|---|---|
| background `#fff` | Panels, cards, menus |
| canvas `#eceef1` | The board behind the cards, with its dot grid |
| surface `#f7f8fa` | Inputs, frame rims |
| muted `#f0f1f4` | Hover, selected rows, icon tiles, the stage track |
| border `#e3e5e9` | Every hairline ring and divider |
| selection `#3d7bf7` | What's selected: a card's ring, a frame, the box you drag |
| ground, scale, losing, for, against | `web/src/now` only: near-white, the scale's lines and losing side, and the two colours of evidence. `on-ground` shades the greys to match |
| area pastels | One dot or tag per card or frame, never a fill on a card. A section's region is the one exception: a faint tint (16%) so the board reads as areas (adr 0022) |
| primary = foreground | The one solid pill per screen |
| success / warning / destructive | Desaturated; dots and short labels only |

Radius by role, one rule (tokens in `styles.css`): what you can pick up or that floats is `panel`
(18px: a card on the board, the bar, the editor, a panel above the bar); what sits inside one is `tile`
(14px: a copy chip, an input, a tool button, a menu or tooltip popup, a framed list); a row inside a tile
is `item` (8px); a framed group of fields on a page is `frame` (24px, a 6px rim around a `panel`).
Buttons and status chips are pills. Cards on the canvas sit on the card shadow (`shadow-card`), like objects on a
design canvas; menus, tooltips, the command list, sheets, dialogs, toasts and the floating bar get the float shadow.
Nothing in the panels has a shadow.

Stacking by name, bottom to top: canvas, card-selected, card-drag, editor, bar, overlay, sheet, popover, toast. Inside a component, `z-raised`. Never a raw z number.

Motion means something or it doesn't happen: cards glide when they move without your hand (Tidy,
Claude's board), panels grow from where they open, the inbox deck slides between cards, a count pops, deleted cards fade.
Your own drags and nudges follow the hand with no easing. `prefers-reduced-motion` turns transforms off.

## Type

Five steps, four per screen at most: `text-xs` (meta), `text-sm` (body, rows), `text-lede` (15px, the bet
sentence over the canvas), `text-base` (panel titles), `text-2xl` (one page title, weight 500,
`tracking-tight`). No arbitrary sizes. Numbers are `tabular-nums`. Section labels are plain
`text-sm` muted sentences, never all caps.

On the ground (`web/src/now`), names and numbers have their own steps, as utilities: `figure-lead`, `figure-mid`, `figure-row`, `figure-small`,
`title-lead`, `title-place`, `title-row`. One `figure-lead` per screen.

## Patterns (`web/src/components/patterns`)

| Pattern | Slots and caps |
|---|---|
| `EmptyState`, `ErrorState`, `Skeleton`, `SectionLabel` | Required states. |

## Interaction rules

- Never ask for what Tract can find: repos come from Claude Code's history and your code folders; links open the
  exact block; a started repo gets its commit hook without asking.
- Fields save on blur, in order, building on the latest edit; failures show inline.
- One solid pill per screen; everything else is the dark pill or ghost.
- Lists answer to the keyboard: type to filter, arrows to move, Enter to act.
- Explain an icon with the Tooltip primitive (and its key), never a `title=` attribute.
- Ask before only what is big and hard to take back (ConfirmDialog); everything else applies at once with Undo in the toast.
- The board at rest shows objects, not connectors or empty meters: links draw for the selected card (and preview under
  the pointer), and a section says how it's doing only once something is measured. An agent at work shows as a pen.dev
  collaborator cursor on the card it's changing, its tag saying what it's doing.
- A card's actions say what Claude would do for that card ("Find 5 to talk to", "Draft the listing", "Count sign-ups"),
  never the capability's abstract name; the four capabilities stay underneath (`powersFor`).
- A control shows once it can do something, never disabled without a reason: a list's "Claude fills it" appears once
  it has a rule, how often once it's on, Open the list once there's a row. An empty inspector section is one row with
  its + at the right (pen.dev's Fill, Stroke, Effects), and opens in place.
- The inspector's header names the kind, and the card's name too once it scrolls away under it (Linear's issue view).
- Bars over the board never cover a label: the selection bar steps above a section's name and a group's heading.
