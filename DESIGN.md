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
- **Signature:** the product page (`views/ProductView.tsx`, `views/board/Panels.tsx`, `views/story/`), laid out like a design tool: one top bar (product, the GTMs as chips, the open GTM whose name opens the rest and the file, on a branch Today | Board, its numbers, one pill for the checks; the layouts and Think are ⌘K commands, named by a chip only while on). On a branch with drafts, Today is the view: one first touch at a time, what blocks the rest at its right, the canvas the full width (waiting items pin onto their cards; the layers float over its corner on request), and the rail, always there and never tabbed: what waits on you, then the product's one thread with Claude (what you asked, its steps, its answer, the cards it touched as rows with Undo and Keep), the picked card docked above the ask box with its four moves, and Activity behind a history icon. Picking a card never swaps the thread out; Details opens the full inspector in its place. ⌘K finds anything. The floating bar holds only the tools. The bar floats at the foot of the canvas; the bet floats top left. Cards are drawn as one of nine shapes (`StoryCard`), sitting in frames you draw.

## Tokens (`web/src/styles.css`, the only place colors live)

| Token | Use |
|---|---|
| background `#fff` | Panels, cards, menus |
| canvas `#eceef1` | The board behind the cards, with its dot grid |
| surface `#f7f8fa` | Inputs, frame rims |
| muted `#f0f1f4` | Hover, selected rows, icon tiles, the stage track |
| border `#e3e5e9` | Every hairline ring and divider |
| selection `#3d7bf7` | What's selected: a card's ring, a frame, the box you drag |
| area pastels | One dot or tag per card or frame, never a fill on a card. A section's region is the one exception: a faint tint (16%) so the board reads as areas (adr 0022) |
| primary = foreground | The one solid pill per screen |
| success / warning / destructive | Desaturated; dots and fills. As text, the `-ink` step (`text-warning-ink`, `text-success-ink`, `text-selection-ink`, `text-destructive-ink`): same hue, 4.5:1 or more on white, surface, muted, canvas and a section's 16% tint (not on a full pastel). White text on blue sits on `selection-ink`, never on `selection` (3.9:1). The destructive button is `destructive-ink` on a 15% fill (5.7:1, 4.9:1 on hover) |
| muted-foreground `#5f636a` | Secondary text; 4.5:1 on white, surface, muted, canvas and a section's 16% tint |
| control-edge `#7c8087` | The edge of a field or a switch you type in or flip (3:1 on white and surface, at full strength) |

Colour never says a thing alone: a check flag carries its icon (× fails, triangle to look at), a GTM that runs by
itself carries the repeat mark and its name says so to a screen reader. Everything eases on one curve (`ease-out`,
0.23 1 0.32 1); keyboard actions (⌘K, zoom steps, nudges, Today's keys) don't animate. Reduced motion stops every
movement and keeps short fades, and nothing centred moves off centre (dialogs and ⌘K centre with margins, not a
translate). Focus is always drawn: fields and buttons get a 2px `ring` ring, rows a 2px inset `selection` ring;
forced colours draw a real edge where a ring was and a 2px Highlight outline on focus. Single-letter shortcuts
can be turned off in Settings; ⌘ shortcuts and Enter, Tab and Escape always work. Deleting a GTM is held with
Undo in the toast, like every decision on what waits.
Focus never falls onto the page: Tab from the top first offers "Skip to Claude"; Tab from a picked card goes to
its toolbar, then the next card; Skip or a yes on Today puts focus on the next draft; ⌘K and Escape give focus
back to where you were. Forced colours mark what's chosen (the open GTM, Today, a pressed tool) in SelectedItem.
Popovers open below their button and never flip above it. A bet's number to reach is its "pass mark" ("Passes at
10 kits sold by Feb 15; fewer, and it stops"), and results are counted "from your links", never "by ref". A blank
GTM starts as "Untitled GTM".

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
- Count things to do, not rows: checks with one cause are one item, named by the fix ("9 first touches need the
  prediction"), and the fix sits on that row and lands you where it's done. A fix Tract can make itself (a quote put
  back in their exact words) is made already, said in words, with Undo. One action per need per view: a draft held by
  a blocker carries the blocker's button, and the blocker list hides its copy.
- Claude's answers lead with what happened in bold; older answers fold behind More. The one next step sits above the
  ask box as a Next card, not as a fourth chip, and only while the Waiting on you list is out of view: never twice on one
  screen.
- A board opens where its names read: whole if that keeps it at 50% or more, else on one section, the one with the most
  waiting on you (Shift+1 still fits everything).
