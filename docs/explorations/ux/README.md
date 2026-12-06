# UX exploration: an agent-native commercial work environment

How Tract could do for commercial work what pen.dev does for design and agent-native IDEs do for
engineering. This is exploration, not a redesign. Nothing here is decided, and no product code changed.

## Contents

| File | Covers |
|---|---|
| [brownfield.md](./brownfield.md) | The running product, walked at desktop and phone width, with [shots](./shots) |
| [pen-dev.md](./pen-dev.md) | Pen.dev's actual interaction architecture and what transfers |
| [references.md](./references.md) | Mechanisms from Figma, Linear, GitHub, Claude Code, Granola, Hex, Grafana and others |
| [objects-and-interactions.md](./objects-and-interactions.md) | Objects separate from representations, native looks per object, the shared interactions, compositions |
| [domains.md](./domains.md) | The best representation for each of the ten commercial domains |
| [time-and-agents.md](./time-and-agents.md) | Time in the workspace, agents on the same objects, forms of yes, scale |
| [directions.md](./directions.md) | Five whole-product directions, three scenarios each, compared |

Compositions of the directions are in `design/explorations/ux-directions.pen` (six frames), exported to
`shots/composition-1.png` through `composition-6.png`. Product names other than Tract, Buffalo Projects
and Rodent Radar, and all numbers, are illustrative.

## What the running product showed

- **The canvas is home but the least informative thing on screen at real size.** "Fit" stops at 60%,
  titles drop to about 9px, and the answers (bet, facts, what waits) sit in side panels.
- **The same thing gets different counts in different places.** One product showed 9 waiting in the
  menu, 8 in the Inbox and 3 on the checks pill. Change shows in six places, undo works six ways, and
  what waits shows in four.
- **Agent work appears only as a chat log,** never on the cards it touched. Failures show raw ("The agent
  stopped (exit 1)").
- **The inspector leads with shape, area and picture pickers.** The card's useful next steps ("Do we
  answer this?") sit below them.
- **The phone layout reads better than desktop:** lists by lane, a deck of waiting items that ends, and a
  card sheet that leads with the action.

Worth keeping:
- the pen.dev look
- the bet as a fill-in sentence
- one action per waiting item
- ⌘K with preview
- right-click menus
- page cards with live screenshots
- the phone deck

## What transfers from pen.dev, and what Tract missed

Pen.dev's file, app, CLI and MCP all work on one artifact. Its agent API is that file's own schema.
Tract took the look and the panel layout, and missed:

- **Components and instances.** Define an offer, audience or reply template once and use it everywhere,
  with each use listing only what differs. A copied GTM drifts silently today.
- **Variables.** Facts and prices become named values that copy refers to, not literal text a matcher
  finds afterwards.
- **Selection as shared scope.** The selection is visible to every agent. Today no MCP tool reads it.
- **Work in progress shown on the object** and cleared as checks pass.
- **One write that lands whole,** with its checks in the response.
- **A manual the tool serves to agents.**

Where the analogy breaks: a design only changes when someone edits it, while commercial facts go stale on
their own. Results arrive days later from outside the file, and sending can't be undone.

## The shared architecture

- **Objects exist once and appear by reference,** each with a native look:
  - a claim is a sentence with its proof under it
  - a bet is a line toward a target ending on a date
  - a rival is their live page with what changed
  - an audience is their own words
- **Thirteen interactions work on every object:** select, open, edit, connect, compare, ask, make,
  check, watch, fork, decide, history, publish. Agents can do every one except decide and publish.
  Experiments are fork, watch, compare and decide, not an object.
- **A new capability plugs in as a new proof source, number source, make target or publish destination,**
  never as a new screen.
- **Time lives on objects:** change dots, fading with age, progress while an agent works, one history you
  can scrub. A flag appears only past a noise check.

## The five directions

1. **The board, kept true.** Evolution of today's board.
2. **The canvas of real things.** The board is made of the real pages, threads, emails and rivals' pages,
   with proof under every sentence. The most faithful to pen.dev, and the most desirable.
3. **The living document.** The product as a document with tracked changes from agents.
4. **Four views over one model, with decisions on top.** Table, document, timeline and flow. The only
   direction that works at ten products and more.
5. **The repo is the workspace.** Coding agent, status line and PRs first; the app only reviews.

The comparison in [directions.md](./directions.md) suggests direction 2 as the product, direction 4's
table and decision list as the portfolio, direction 3's tracked changes for agent edits, and direction
5's hooks and PRs for the coding agent. That's pen.dev's own pattern: a canvas of real things, a file in
the repo, and agents through MCP and a CLI.

![The canvas of real things](./shots/composition-2.png)

![Decisions over the portfolio table](./shots/composition-4.png)

## Decisions only Jacob can make

1. **Is the canvas of real things the product's home,** with the decision list and table as the
   portfolio's?
2. **Do cards become references to shared objects?** Every direction needs this. Editing a card would
   then edit something shared.
3. **Do offers and audiences become reusable components with overrides,** and facts and prices named
   values in copy?
4. **Is a sample of three plus "approve all" an acceptable yes,** and for which kinds of work?
