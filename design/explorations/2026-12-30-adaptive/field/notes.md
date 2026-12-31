# One place, any depth

Open `index.html`. The demo businesses are made up (world.json). "Try" (bottom left) is a helper, not the product.

## The model
- One field. Every business is drawn from its numbers: the river is people (thickness = how many, one scale for all),
  each dot a person, people who stop fall off it, money by day stands under it. Normal is grey. Ink waits on you,
  red fell, blue is an agent. Filled dot proven, ring claimed, dashed guess.
- Depth changes what a thing is made of: field, business (its loops), loop (every person), receipt.
- You act at whatever depth you are. Waiting can also be gathered beside the field, like with like.
- Click or Enter goes in, Esc out, pinch or Ctrl+wheel moves through depths. Z undoes.

## The ten jobs
1. Start: "+ New business", or say a site or idea. demo-candles.example reads out as claims; an idea as guesses.
2. Come back: the field, one headline, and a night line of five marks placed by time.
3. Understand: Lessons visibly leaks. Zoom in: both texts, 9 of 21 against 5 of 42, the day it changed, one button.
4. Goal: "Give a goal": spend, last day, what it may do; the never-rule is fixed.
5. Watch: blue marks move on the river at their loop with step and cost. Redirect or stop from the card.
6. Decide: "Waiting" (W; J K Y N). Five same replies are one yes; first messages one each and never the dark button; money is held down.
   The night (headline or "9:40pm, you left") and every agent ("working") gather beside the field the same way.
7. Reshape: drag, drop one business on another to group, Arrange (at every depth: keep, use elsewhere, let an agent),
   drag a view's title onto another to reorder or away to pull it out, or say it. Keyboard: Shift+arrows, G, "Move up".
8. Diverge: "Try it 3 ways" on the bakery offer; drop two, keep one.
9. Check: any mark or night dot opens its receipt. Proven, claimed and guessed are drawn differently.
10. Agents: "Agent's side" runs look and say; a say moves a blue cursor and changes your screen. It cannot approve.

## What the malleability rests on
One state object; every change is a function plus its inverse on one undo stack. A hand, a sentence and an agent call
the same functions. A piece is a kind name plus a business, computed on read, so it can be pulled out or reused
without copying any number.

## Against what exists
- Surfaces (`src/core/workspace.ts`): stops is `list`, compare `compare`, what it takes `model`, agent cards `run`,
  before/after and receipts `proof`, loops `loop`, the field `canvas` with `place`. Use-in is `put` of the same
  surface in another workspace; undo is `arrange`'s `back`.
- New: a field across workspaces (positions, groups, pins), and the river as a face of `loop`.
- look/say: `look at <business>/<loop>` follows the depth; `say want arrange` is the existing act.
- Needed from the protocol: per-loop counts with who is held, an agent's loop, step and cost.

## Worst at
- A river suits a chain of loops. A business whose loops branch or don't feed each other would be drawn wrongly.
- Small counts are a hairline: 3 and 2 people look alike from far out.
- Inside a business it is still cards under the drawing, so zooming feels more like opening than one continuous move.
- At 40 the quiet ones are nearly unreadable as individuals; a waiting wall of 30 things is untested.
- On a phone the field is a scroll, and zoom is mostly tap.
- The words box is a keyword parser, not an assistant. A new business has no river until it has people.
- State lasts while the page is open. Agents are simulated.
