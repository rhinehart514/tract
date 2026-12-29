# A goal, handed over once

First version built, 2026-12-28 ([adr 0039](../adr/0039-a-goal-handed-over.md)).

"Sell 10 inspection kits by the end of January. Spend $150 at most. You may ask agents for work and run ads."
A person says that once and signs it. From then on nothing inside it waits, whichever agent does it.

## What the yes covers

| | |
|---|---|
| Reached at | A number of sales, or dollars earned |
| Money | The most it may spend in all, agents' own work included |
| Last day | A date |
| May | Named acts, Cofork's own and packs' |
| A day | The most things in any 24 hours |
| Rules | Words every agent is given each time |

## Promises

1. **The limit is checked by Cofork, in the same step that uses it up.** Two agents asking at once can't both
   have the last dollar.
2. **Money is set aside at the most an act could cost** and corrected when it's known. An unknown cost counts as
   all of it.
3. **Only a person or Stripe's own receipt moves the target.** An agent saying it sold one doesn't.
4. **Past a limit it asks, and says why.** It isn't refused or dropped.
5. **Agents are replaceable.** Nothing about the goal lives in an agent. The next one gets what earlier rounds
   found and what's still open.
6. **Anyone can take it back and it holds at once.** What hadn't started is called off.
7. **It never covers** approving words, confirming money, writing to anyone, or widening itself.

## A round

Once a day while Cofork is open, or when asked: look at where it stands, find the one thing in the way, do something
about it, say what to look at next. Doing nothing is a fine answer. Work left without an agent is started
again.

## Not yet

- **It stops when the laptop sleeps.** Needs an always-on home ([live.md](live.md)).
- **Money outside Cofork is trusted.** A pack reports what it spent. Holding it takes a limit on the other side
  too: an ad platform's own campaign cap, or a card with one.
- **Refunds aren't taken off.** Dollars earned counts US dollars only.
- **No most-per-sale limit.** Derived from the two numbers, it's $15 in Jacob's example. It should hold back new
  spending once a sale is costing more, and only after enough has been spent to tell.
- **Targets other than sales and money**, such as replies or booked calls: people can't be counted that strictly
  yet.
- **Filling lists daily and trying versions** can't be handed over, because they'd go on spending after it ends.

## Done when

- [x] Every promise above has a test (`tests/handover.test.ts`), and a person can do it all in the app.
- [ ] One real goal runs for a week with two different agents, and what it says it spent matches the bills.
- [ ] It goes on with the laptop closed.
