# The map: every loop in every business, moving

One picture of how a person's businesses grow. It's the canvas from further away, not another screen: out for all of it, in for
one loop, in again for one box and the people in it. Built on [flows](flows.md); the sums are `src/core/growth.ts`.
Complexity comes from many small loops that start each other, never from one big drawing.

## Loops start loops

A `signal` box that something leads to (`announces`) files that signal when somebody gets to it, so another flow can start from it. It starts nobody in its own flow, on screen try-outs too. Only a word
that isn't one of Tract's own (`isTracts`): a loop can't claim a payment. Who it came through is believed only from Tract's own announcing, never from a filed event's facts. The engine files it as an event from Tract, in the same transaction as the step,
once for each item, with the person, the words, the link and the facts carried on, and `hops` one more than it came with. At 6
hops it isn't filed and the step says so, so two loops can't start each other for ever. `troubles` stops one whose word is Tract's, and one that starts its own flow.
A result ties to every loop its person came through, not only the last: each item keeps the refs of those before it.

## What a flow says about itself

More `values` on kind `flow`, all worked out on read, null when nothing is known:

- `in`, `won` and `won-as`, the word for it: "paid" when it has a money box, asks whether they paid or has a goal that counts money or buyers; else "got there" for a goal; else "replied". `cost` (what agents spent on it, ever) and `per`, cost for each one won. `paid`, `replied` and `amount` are as in [flows](flows.md).
- What changed lately: the same counts again with the days on the end, `in:7`, `in:30`, `won:7`, `won:30`, `amount:7`, `amount:30`. People in by the day they started, won and money by the day it came back. 7 days is today and the six before. No second look is needed.
- `on:<box>`, `ended:<box>` beside `been:` and `here:`; `rate:<from>><to>`: how many really went each way, a count, shown beside a drawn guess. Going straight to a note that leads nowhere, without having won, counts as ended at the box that sent them.
- `leak` (the box) and `leak-says`: "30 of 40 stop at “Reply”", or "Too early: 5 of the 20 it takes".
- `race:<box>`: "Too early: 14 more each way", "“Short note” is ahead, not sure yet" or "“Short note” wins". Nobody a turn-off took counts, and nothing wins while the other way's waiting ones could still draw level. `take-winner` is offered then (input `box`, `winner`), only while the latest drawing still has the two ways that ran: it redraws the flow with the other way gone, and says how many on that way will stop. It needs nothing; running it still takes a yes.
- `started:<flow>`, and `links` as `starts`: the flows it feeds, with how many it has started.
- `warn`: the same shape of loop was tried in another product and nobody got anywhere: "Tried on X: 40 in, none paid."

A result counts for every loop its person came through, and its money once in each. `at: ""` with kind `flow` is the whole map: no new verb, kind or route.

## Who's on the way

Kind `step`, listed when asked for by kind (at `""` or a product): the live ones, a dot each, with `box`, `flow`, `since`, `ref`, a link to its signal and `heard`. People-gated. Moves, `who` and `said` are on the step when it's looked at on its own.

## What works in one business is offered to the next

Thing kind `worked` on a product, listed when asked for: a flow in another of the person's products that has won at least 5 out of at least 20 and isn't here in the same shape, best first.
The counts and the drawing offered are the one that ran, never a redraw since. Says the counts, over which days, at which price, from which signal; how the two businesses differ where Tract knows; and that it may not hold here. `values`: `from`, `in`, `won`, `won-as`, `starter` (the ready-made flow with the same shape), `since`, `until`, `price`.
`can`: `use-here`, which draws it here with nothing turned on. Never the other product's people, words, or results by person, and only from products the speaker may read. It's offered starting on this business's own word for the same happening when exactly one matches; otherwise it says nothing here has said that yet. A loop that was tried and lost (20 in, none won) is listed with state `lost` and no `can`.

## The one thing most worth fixing

Kind `next`, at `""` (one across everything) or a product, listed when asked for. In this order: money somebody is waiting on, a test with a winner, people being lost, a loop out of money or days, a signal sort nothing is on. `values`: `fix` (`money`, `winner`, `leak`, `out`, `unwatched`), `weight`, `product`. It has one `can`, asked on its link `on`; a waiting yes is never a `can`, so there the link is `answer`, the thing to open.
What a drawing's counts ask for comes already drawn, as `data.change` ([flows](flows.md), [adr 0059](../adr/0059-a-business-is-its-drawing-and-the-next-change-is-ready.md)). A redraw that isn't running yet (`changed`) comes first for its flow, then a winner, then an idea, one at a time.

## The map

`#/map`, one key (`m`) and one zoom step out from any flow; it opens from home. Web only, from `look` alone.

- Each business is a light area with its name and what it earned; each loop inside it a small card at rest: its name, whether it's on, people in, won, what it needs.
  Lines between loops where one starts another, thicker the more go through. Nothing else until there is something true to show.
- Zoom chooses the detail: far, businesses and money; nearer, loops and the leak in one mark; nearer still, the loop's real boxes, which are the flow canvas itself. Going in and out is one
  continuous movement, and every level can be clicked, tapped, pinched or reached by keyboard.
- One dot for each person really on the way, moving when they move. Never a made-up one. Clicking one shows who, what they said, and every step so far.
- A line at the top says the one thing most worth fixing across all of it: a leak, a yes that has waited, a winner to take, a loop out of money. One button does it.
- `Over`: 7 days, 30 days, all; what changed since then.
- A sentence box that knows what's selected: "when these two reply, start a third".
- 10 businesses, 60 loops, 5,000 people: 60 frames a second panning on a laptop, first picture under a second.
- On a phone: the same picture, one business wide, swiped between. With a screen reader: a list of businesses, their loops, and what starts what.

One payment told by a person (`heard`) and by the tool that took it, for the same ref within seven days, is one result with the tool's details. A reply only an agent told of shows in the counts; it helps pick a winner only when it carries the tool's own id for it, and the winner says how many of its replies are an agent's word.
