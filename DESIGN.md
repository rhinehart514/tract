# Tract design system

Fills in what `~/.agents/DESIGN.md` leaves open. Target look: pen.dev (see `design/verdicts/log.md`): a cool light-gray
canvas, white panels and white cards on a soft shadow, small quiet type, near-black ink. Colour is rare and means
something: a pastel dot per kind of box in a flow (like pen.dev's cursor labels), the selection blue,
and three statuses. It replaced the near-black libraries.dev look on 2026-12-04.

## Open choices, filled in

- **Accent:** the foreground itself (near-black). The only hue in the chrome is the selection blue (`selection`), on what's selected.
- **Pastels:** (`--area-*`, `--agent-*`) a flow box's dot, its tile's icon in a drawing seen from far off, or an agent's tag; never a fill or a border anywhere else.
- **Fonts:** Geist for everything people read; Geist Mono only for paths and code. Users read mono labels as machine output.
- **Density:** balanced on lists and forms; compact inside a flow's boxes.
- **An environment** (`web/src/environment/`): the screen work is done on. Panes share one surface, parted by
  hairlines, never floating cards. Each is as wide as what it holds. The selection blue says what narrows what.
  Numbers are drawn only where the drawing helps someone decide; small blue text uses `selection-ink`.
- **What waits on you** (`web/src/now/`): a list beside whatever is open. A line, a thing (a name and its line),
  a list of what was done, one box to type in. Red and green mean a number fell or rose.
- **Home** (`web/src/desk/`): a pile of what's ready, one card in front. Under it, each business as a small drawing.
- **A business** (`web/src/business/`): one canvas whose parts move to answer what's asked. What's sold is a filled poster in the
  business's own colour (`--ink-1` to `--ink-6`, picked from its name), the one place a colour fills anything. People are dots,
  each sale is a coin, a line is as wide as what goes along it. Solid is counted, a dashed underline is someone's number, blue
  is what would be, a dashed outline is not known. Cards open at the side, away from what's picked.
- **Signature:** a business's canvas, home's pile, an environment's panes (`web/src/environment/`) and a flow's canvas (`web/src/flow/`), after pen.dev.

## Tokens (`web/src/styles.css`, the only place colors live)

| Token | Use |
|---|---|
| background `#fff` | Panels, cards, menus |
| canvas `#eceef1` | Behind a flow's boxes, with its dot grid |
| surface `#f7f8fa` | Inputs |
| muted `#f0f1f4` | Hover, selected rows, icon tiles |
| border `#e3e5e9` | Every hairline ring and divider |
| selection `#3d7bf7` | What's selected: a box's ring, what has the keyboard |
| selection-ink `#2560d2` | The same blue as small text, dark enough to read |
| pastels | A dot or a tag, never a fill |
| primary = foreground | The one solid pill per screen |
| success / warning / destructive | Desaturated; dots and short labels only |

Radius by role, one rule (tokens in `styles.css`): what you can pick up or that floats is `panel` (18px: a box in a
flow, a panel, a sheet section); what sits inside one is `tile` (14px: an input, a tool button, a menu or tooltip
popup, a framed list); a row inside a tile is `item` (8px). Buttons and status chips are pills. Boxes on a canvas sit
on the card shadow (`shadow-card`); menus, tooltips, sheets, dialogs and toasts get the float shadow.

Stacking by name, bottom to top: card-selected, card-drag, bar, overlay, sheet, popover, toast. Inside a component,
`z-raised`. Never a raw z number.

Motion means something or it doesn't happen: boxes glide when they move without your hand, panels grow from where
they open. Your own drags follow the hand with no easing. `prefers-reduced-motion` turns transforms off.

## Type

Five steps, four per screen at most, and `text-4xl` for the one sum of money a business's canvas is about: `text-xs` (meta), `text-sm` (body, rows), `text-base` (panel titles), `text-2xl` (one page title, weight 500,
`tracking-tight`). No arbitrary sizes. Numbers are `tabular-nums`. Section labels are plain
`text-sm` muted sentences, never all caps.

## Patterns (`web/src/components/patterns`)

| Pattern | Slots and caps |
|---|---|
| `EmptyState`, `ErrorState`, `Skeleton`, `SectionLabel` | Required states. |

## Interaction rules

- A screen brings the next move already made, with a count for its reason, and asks for a yes or a no. It never
  opens on a form or a row of choices when Cofork could have worked out what's next.
- A change is shown where it would go: new parts dashed in the selection blue, parts going faded.
- Never ask for what Tract can find: repos come from Claude Code's history and your code folders; a started repo
  gets its commit hook without asking.
- Fields save on blur, in order, building on the latest edit; failures show inline.
- One solid pill per screen; everything else is the dark pill or ghost.
- Lists answer to the keyboard: type to filter, arrows to move, Enter to act.
- Explain an icon with the Tooltip primitive (and its key), never a `title=` attribute.
- Ask before only what is big and hard to take back (ConfirmDialog); everything else applies at once with Undo in the toast.
- A flow's lines are what the drawing says, so they're always drawn, with what's on them.
- A control shows once it can do something, never disabled without a reason.
- A yes is given only over words held still on screen (`now/Answer.tsx`): if they change underneath, they're shown again and asked about again.
- What can't be read says so. It's never drawn as nothing needing you.
- A list of things says each one in its first line (who it goes to, which approach, which objective), never an internal address.
- On a phone a table has no header, so a value carries its name. Nothing scrolls sideways but the form switch and the ways of looking.
- A state is told exactly: "Worked there" only where someone answered or paid.
