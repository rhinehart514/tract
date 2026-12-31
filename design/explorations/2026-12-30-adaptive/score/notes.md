# Score: time you can edit

## The model
One object: time. Each business is a track. Three stretches on one axis: two weeks (compressed), last night
(wide, because that's what you missed), ahead. Between last night and ahead is the gate: everything waiting for
a yes is parked against the now line. Say yes and it crosses left and turns solid. Nothing else crosses.

Certainty is one visual language everywhere: solid = proven, outline = claimed, hatched dots = guess,
dashed orange = needs your yes. The same rule draws clips, curves, goals, offers and receipts.

## The ten jobs
1. Start: "New business" (N). The demo site fills the track with what was read; an idea gets weekends ahead as empty slots.
2. Come back: the headline says it; the night replays itself once; drag the ruler to scrub; each finding sits at its hour.
3. Understand: Demo Lessons opens with Replies first: 9 of 21 to 5 of 42, the two sentences, the 18 Dec line.
4. Goal: end day is a handle, spending limit is an area you draw, spend fills it. Never-list is fixed.
5. Agents: playheads on their tracks with step and cost. Open one to redirect or stop. "Who" gives each its own track.
6. Decide: the gate (W). Same words are one stack; first messages one yes each; money is hold-to-spend and survives undo.
7. Reshape: drag, resize, hide, show another way, regroup, stretch time, or say it. Undo covers all. Use on another business.
8. Diverge: the offer forks into three curves computed by the model; drag a curve end to bend its join rate; keep one.
9. Check: any mark opens its receipt. A day of money opens its total.
10. Agent's side (A): look and say in a session; an arrange lands on screen with the agent's cursor; yes is refused.

## What the malleability rests on
Every mark is one element positioned by f(data, view). Regrouping, stretching, reordering and answering are changes
to one small state object, so the same element moves to its new place and you see what turned into what. Undo is a
stack of that state. Words, keys, drags and the agent all write to it.

## Onto what exists
- A lane is a Surface (src/core/workspace.ts): order is the surface list, height is `h`, "show another way" is `as`,
  hide is `drop`, the agent's change is the `arrange` act over `say`. A track group is a Workspace.
- `shows` map: Offer = canvas, Compare = compare, What it takes = model, Agents = run, Happened = proof, Replies = loop.
- New, not in the protocol: a time position on things (start, end, expected), a certainty on each, forked futures
  as branches of a model surface, and tracks across workspaces (grouping by who or how sure).
- The gate is `waiting` wants; yes is `answer`; left of now is the record; receipts are `saw` with a url.

## Worst at
- Things with no time (offers, lists, comparisons, the replies funnel) sit on a time axis they don't use.
  They're masked, but that is the idea giving way.
- Past is mostly empty: two weeks of daily money is all the history these facts hold.
- At 40 it's a fine score of money, but quiet tracks show nothing ahead.
- Phone: three time stretches in 390px makes past bars thin and clips terse.
- Keyboard: tab order follows the screen, row by row, but the overview still has many stops.
- Words are a phrase matcher, not a model; five phrasings per main intent were checked.

## Read before judging
- 11 waiting, not 13: world.json's items add to 11.
- At 40, four need you, not three: the four originals each have waiting items and the facts were held.
- Demo steps advance on a timer; agent cost rises in proportion to its steps from the given figure.
- Fork curves and every month-12 number come from the formula; "Friday box" uses 52/12 cakes a month.
- "Yes" only approves. Nothing sends or spends.
