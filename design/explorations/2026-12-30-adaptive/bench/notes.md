# A bench you rebuild

## How it works
- The screen is panes that tile edge to edge. It opens as one: the night drawn as a track per business.
- A pane is two choices: which business (or everything) and which view. Any pane turns into any view (`v`).
- Split, join (close), drag a header onto another pane, drag a seam, fill the screen. Up to eight panes.
- A pane "follows" what you pick in another, or is "held" on one business (`h`).
- A bench is the arrangement without the business. Save it, then pick another business at the top.
- Picking with nothing following turns the pane you're in, with Back. Shift-click opens beside.
- Proof has one look everywhere: solid is proven, hatched is claimed, dashed is a guess.

## The ten jobs
1. Start: `+` or Try 1. A site or an idea becomes a track in a few seconds, then one first thing to do.
2. Come back: the first pane. One sentence, what happened on a 9:40pm to 8:10am line, one square per decision.
3. Understand: click Demo Lessons. Money by day with the change marked, both lines of words, replies as dots.
4. Goal: limits and the exact sentence you agree to. The agent gets its own pane and fills it as it works.
5. Steer: a square tag on the track it's working on; Agents view has steps, cost, redirect, stop, restart.
6. Decide: same words grouped with names you can leave out. First messages one by one. Money is press and hold.
7. Reshape: hand, words (bottom line, `/`), or an agent. `z` undoes. Save, then use on another business.
8. Diverge: one button makes three side by side; edit, drop, keep.
9. Check: any result opens to its receipt, its two dot counts, its six pages, or "nothing backs this yet".
10. Agents' side: a Code session pane prints the panes as `look` sees them; its `say` changes the screen live.

Phone: one pane at a time, a strip of the bench at the bottom, swipe between panes, two stacked on request.

## What the malleability rests on
One binary tree of panes (`split(dir, ratio, a, b)` or `leaf(view, business)`) plus one state object.
Every view is a function of a pane and that state, so nothing on screen is a copy. Hand, words and agent
all call the same few changes, each snapshotted for undo. Spent money is the one thing left off the stack.

## Onto what exists
- A leaf is a `Surface` (`src/core/workspace.ts`): view = `shows`, business and follow = `look`.
  list/compare/model/run/proof/canvas/made map one to one. New: overnight, money, yes-or-no, goal.
- The tree is new. Today's surfaces are a 12-column flow; this needs a split tree (two new ops:
  `split`, `ratio`) or `w`/`h` derived from it. `back` from `arrange` already gives undo.
- A bench is a `Workspace` with the space left out of its queries; reuse is that field filled again.
- Follow and pick would be view state on the device, not part of the saved workspace.
- `look` returns the tree as surfaces; `say want arrange` is the act that exists. An agent's pane is a `put`.
- Yes and no stay `answer`, signed by the person. No new way for an agent to approve anything.

## Worst at
- A first-timer meets one pane, but `v`, split and follow are still tool ideas. Someone who never splits
  gets a good page with back and forth, and the point of the bench never shows.
- Two panes following the same pick is hard to see; "Follows / Held" carries more than it should.
- Four or more panes on a laptop get cramped; lower halves cut off and scroll.
- On a phone the tiling mostly disappears. It is a deck of views with a strip.
- The words line is pattern matching over a fixed list of views, not a model. "Build" knows three instruments
  plus the goal one. Agents move on a timer.
- With 40, the 36 quiet ones are names and bars. In other views only the loud four are drawn (map).
- World says "3 of the 40 need anyone"; all four original businesses keep their waiting items, so it is 4.
- Not tried: a screen reader, real touch hardware, Safari or Firefox.
