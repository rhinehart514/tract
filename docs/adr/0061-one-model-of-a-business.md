# One model of a business, and everything learned sits on a part of it

Date: 2027-01-01

Builds on [0060](0060-the-business-is-a-model-and-the-canvas-is-a-view.md) and takes in [0049](0049-a-business-is-a-working-system.md).

## What was wrong

There were two models of every business. The older one held the steps from strangers to money, with their numbers, tests and what holds them back. The newer one held parts, ties and costs. They could disagree, each had its own pages, and what was learned from a test was nowhere near the thing it was about.

Jacob, 2027-01-01, on moving everything onto one: "get fully over -".

## The decision

**One model.** The steps (`src/core/path.ts`) are part of the business (`src/core/operating.ts`), and so is the one line that says what holds it back. Every page, every agent and every comparison reads that. The kind `system` and the pages for numbers and tests are gone. Addresses, aims, guesses and tests kept before still open and still count.

**Everything learned sits on its part** (`src/core/known.ts`). Pick the price and under it are the tests of it, other prices tried, what people paid, what they said about it and when it changed. It's worked out on read by matching words, so nobody files anything and nothing is claimed about what somebody meant.

**Every business together is the same model of each** (`src/env/across.ts`). One that can't be read is named, and the others still show.

**The frame around it is Linear's** ("i want linear like ux and ui"). Places at the left, one panel, a command menu, keys. Home is an inbox. The picture of a business stays the main view.

## What was considered

- *Keeping the steps as a page of their own, fed by the model.* Two places to look for one answer, which is what was wrong.
- *A list of a business's parts instead of its picture, as Linear would.* It loses what goes round and where it stops. The list is still there in words for a screen reader and an agent.
- *Having an agent file each thing learned under a part.* Minutes, money and a judgement nobody can check, for what matching words does at once.

## Not done

- Words are matched, not understood: a complaint about the price that uses none of its words isn't under the price.
- Money, attention and lessons move between businesses one at a time. There's no one plan across all of them.
