# Tract design system

Fills in what `~/.agents/DESIGN.md` leaves open. Target look: Linear (Jacob, 2027-01-01: "i want linear like ux and ui",
see `design/verdicts/log.md`): a quiet gray frame around one near-white panel, hairlines instead of shadows, tight rows, small
type, square-ish corners, and a key for everything. What's ours inside it is the picture of a business, which stays the main
view and the one place with real colour, apart from other tools' logos. It replaced the pen.dev look on 2027-01-01.

## Open choices, filled in

- **The frame** (`web/src/lab/shell/`): where you can go is always at the left, in the same order: every product,
  each one with its own colour and a dot when it waits on you, Agents, finding, Settings. It's a narrow rail; `[` opens it out to names and what's
  in each, and it comes over from the side on a phone. One panel beside it holds the page, under a 44px line saying where you are.
- **Keys:** `⌘K` finds anything and goes there. `/` is the input. `G` then `H` or `A` is every product, Agents. Escape goes one out. On a product
  `J` and `K` go through what leads, `Y`, `N` and `L` answer, `W` is who's next, and the arrows go from part to part. A tooltip says the key of what it's on.
- **Accent:** the foreground itself (near-black). The only hue in the chrome is the selection blue (`selection`), on what's selected.
- **Pastels:** (`--area-*`, `--agent-*`) a flow box's dot, its tile's icon in a drawing seen from far off, or an agent's tag; never a fill or a border anywhere else.
- **Fonts:** Geist for everything people read; Geist Mono only for paths and code. Users read mono labels as machine output.
- **Density:** balanced on lists and forms; compact inside a flow's boxes.
- **An environment** (`web/src/environment/`): the screen work is done on. Panes share one surface, parted by
  hairlines, never floating cards. Each is as wide as what it holds. The selection blue says what narrows what.
  Numbers are drawn only where the drawing helps someone decide; small blue text uses `selection-ink`.
- **What waits on you** (`web/src/now/`): a list beside whatever is open. A line, a thing (a name and its line),
  a list of what was done, one box to type in. Red and green mean a number fell or rose.
- **A product** (`web/src/whole/`, [adr 0067](docs/adr/0067-the-whole-product-is-the-main-screen.md)): a sentence of its state, its parts, and one panel
  it speaks from. A hairline is live, a dash is changed or not out yet, dots are what nobody could tell, and red is errors seen. What isn't known is
  said, with one way to connect it. The picture leads with what the product is: its pages, the work its AI does, both, or its parts ([adr 0068](docs/adr/0068-the-picture-takes-the-shape-of-the-product.md)). The work is one
  straight line, a person checking above it and AI below, filled in only when jobs were counted. What it needs, who's on it and the line to type in
  are one panel in the product's voice, in the flow under the picture, so it never covers anything.
- **Every product** (`#/`): a row each, its parts small, its state in a sentence, who's on it and what waits.
- **Agents** (`web/src/agents/`): one plain page of what goes on without the person: the work, with Stop and Pause, what came back, who
  they're waiting to hear from, and what they've allowed. Headings and lines, nothing else, until it's designed.
- **How old it is:** opened again, a screen is the last one that was there. Until it's caught up, one line says "As of 9:40 AM. Getting the
  latest.", and when nothing answers, "Cofork isn't answering." with a way to try now. Never a spinner over something that can be read.
- **A business** (`web/src/business/`): one canvas whose parts move to answer what's asked. What's sold is a filled poster in the
  business's own colour (`--ink-1` to `--ink-6`, picked from its name), the one place a colour fills anything. People are dots,
  each sale is a coin, a line is as wide as what goes along it. Solid is counted, a dashed underline is someone's number, blue
  is what would be, a dashed outline is not known. Cards open at the side, away from what's picked. What steps back loses its colour
  and its lift and never its contrast (`stepped-back`): nothing with words on it is made see-through.
- **Logos** (`web/src/logos/`): an outside tool is shown by its own logo, in its own colours, on a small white tile with a hairline, wherever
  it's named. Dashed means nothing was read from it yet, or, on the steps to money, that the step is missing. So a logo never looks like proof. One we don't know gets a plain gray icon.
  No wordmarks, no logo on a coloured square, no wall of them, and never one as decoration: it stands for something this business uses.
- **Signature:** a business's canvas first, then a flow's canvas (`web/src/flow/`) and an environment's panes (`web/src/environment/`).

## Tokens (`web/src/styles.css`, the only place colors live)

| Token | Use |
|---|---|
| frame `#f3f3f5` | The sidebar and what's around the panel |
| canvas `#fbfbfc` | The panel, and behind a flow's boxes with its dot grid |
| background `#fff` | Cards, menus, inputs |
| surface `#f8f8fa` | Quiet blocks inside a card |
| muted `#f0f0f3` | Hover, selected rows, icon tiles |
| border `#e6e6ea` | Every hairline ring and divider |
| selection `#3d7bf7` | What's selected: a box's ring, what has the keyboard |
| selection-ink `#2560d2` | The same blue as small text, dark enough to read |
| pastels | A dot or a tag, never a fill |
| primary = foreground | The one solid button per screen |
| success / warning / destructive | Desaturated; dots and short labels only |

Radius by role, one rule (tokens in `styles.css`): what floats or can be picked up is `panel` (10px), what sits inside one is
`tile` (8px), a row, a button or a control is `item` (6px). Only dots and counts are round. A card (`shadow-card`) is a hairline and
barely a shadow; menus, tooltips, sheets, dialogs and toasts get `shadow-float`.

Stacking by name, bottom to top: card-selected, card-drag, bar, overlay, sheet, popover, toast. Inside a component,
`z-raised`. Never a raw z number.

Motion means something or it doesn't happen: boxes glide when they move without your hand, panels grow from where
they open. Your own drags follow the hand with no easing. `prefers-reduced-motion` turns transforms off.

## Type

Five steps, four per screen at most, and `text-4xl` for the one sum of money a business's canvas is about: `text-xs` (meta), `text-sm` (body, rows: 13px, and 15px under a finger), `text-base` (panel titles), `text-2xl` (one page title, weight 500,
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
- One solid button per screen; everything else is white with a hairline, or ghost.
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
