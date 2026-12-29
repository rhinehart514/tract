# Every surface sums itself up

Status: built, 2026-12-29. Asked for by Jacob: "Complexity should be available, not visible. Every surface should know
how to summarize itself, expand into an interactive experience, and expose its underlying evidence and capabilities.
This should be an architectural property of Tract's interface system."

## Decided

1. **One function says what any surface comes to** (`src/core/brief.ts`): a line, what in it may not be missed, and
   whether anyone is needed. The server and the app run the same one, so a folded card, `tract look` and an agent read
   the same words. A new kind of surface has all three depths without drawing them.
2. **What may not be missed is never folded away**: a decision, a failure, a day coming in the next week, and a guess
   that a decision rests on. A folded card shows the first three of these and says how many more there are.
3. **What needs nobody folds itself**, and sits under what does. Only between visits: a card never folds while it's
   being read. Somebody saying how they want it (`fold`) wins, whether that's a person or an agent.
4. **At a glance** (G) folds everything, for whoever is looking and nobody else. The button carries the count.
5. **The inspector is there when something is picked.** Everything else about a thing is one press further.
6. **A kind can say what several of its things come to** (`Kind.tells`): a sheet's money, a page's prices, what's asked
   for most. Left out, it's a count.
