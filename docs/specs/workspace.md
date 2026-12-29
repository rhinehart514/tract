# The workspace

What "done" means for the app as an environment for building and growing businesses (ADR 0043). Jacob's rubric,
2026-12-29, kept as he gave it. It scores the product, not the businesses run with it.

| What | Points |
|---|---|
| Adaptive, agent-programmable interfaces | 15 |
| Excellent direct manipulation and keyboard interaction | 10 |
| Universal contextual input | 10 |
| Bring-your-own-agent interoperability | 10 |
| Composable capabilities and integrations | 15 |
| Persistent, concurrent and resumable work | 10 |
| Independent branches and experiments | 10 |
| Inspectable execution and evidence | 10 |
| Cross-business reuse | 5 |
| Exceptional visual design and responsiveness | 5 |

"Chat is an input modality, not the product." Everything below works by hand, in words, by key, over MCP and over the API.

## How it's put together

- `src/core/workspace.ts`: what a workspace is, how it's changed, how it's undone, how it's laid out. Pure.
- `src/core/model.ts`: numbers to play with: formulas, thousands of versions, what matters, what it would take. Pure.
- `src/core/workask.ts`: what an agent is told when somebody points at things and says something.
- `src/env/workspaces.ts`, `workstore.ts`: the kinds `workspace` and `surface`, and their acts.
- `src/env/runs.ts`: handing work to an agent and steering it.
- `src/env/capabilities.ts`: finding, connecting and using what Tract doesn't have.
- `web/src/work/`: the app. `types.ts` is what a surface is given; `surfaces/` has one file for each kind.

## The screen

Four regions, none of them permanent (PRODUCT.md): a rail (businesses, workspaces, what waits), the workspace, an
inspector for what's picked, and one input that knows where you are and what's picked. Rail and inspector fold away; a
surface can take the whole screen; on a phone it's one column and the input stays at the bottom.

Look: pen.dev's, as DESIGN.md has it. The workspace is the cool grey canvas; each surface is a white card on the soft
shadow with an 18px corner. A surface's head is one quiet line: its name, and its tools only when the pointer or
keyboard is on it. No boxes inside the card: rows, space and hairlines. Picked is a 2px `selection` ring. An agent
working on a surface shows as its small name tag on that surface's edge, never as a banner. Colour only means
something: picked, good, bad, or a small dot. Few words: a name, a number, a line. One solid pill on the screen, the input's.

## Keys

`⌘K` or `/` the input. `V`-free: a click picks, Shift adds, Escape lets go, one level at a time. Arrows move between
surfaces when one has the ring; Enter goes in; `F` fills the screen; `⌘Z` undoes; Backspace takes away; `[` and `]` fold
the rail and the inspector. `E` explore, `C` compare, `D` fork, `S` simulate, `X` execute, `W` watch, `Y` verify, `R` use
elsewhere, `T` turn into, on whatever is picked.
