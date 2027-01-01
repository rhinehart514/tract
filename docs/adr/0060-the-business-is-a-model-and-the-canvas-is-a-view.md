# The business is a model, and the canvas is one view of it

Date: 2027-01-01

Builds on [0059](0059-a-business-is-its-drawing-and-the-next-change-is-ready.md). It changes one thing decided there: a business opens on the whole of it, and a drawing is one part of that.

## What was wrong

A business was shown as one of its flows, so it could only ever look like a line of steps from strangers to money. Real ones go round (buyers send friends), run several ways of doing one thing at once, and stop at what can be made. There was no place for what things cost, and nothing said which numbers were counted and which were somebody's word.

Jacob, 2027-01-01: "Do not make this a prettier funnel builder ... The canvas should be a generated representation of the business, not the underlying data structure. Agents should understand and operate the business independently of how it's displayed." And: "Build the operating model beneath this interface properly."

## The decision

**A model, worked out on read** (`src/core/operating.ts`). From what's drawn, said and counted it gives parts (who buys, ways in, what's sold, its price, what runs, the money, making it, limits, what it needs), ties between any two of them in any direction, and the rounds those ties make. It holds no positions, and nothing of it is stored. An agent reads the same model in words: `look` at `<business>/business/now`.

**Every number says what it stands on**: counted, set by you, somebody's number, worked out for something that hasn't happened, or not known. A sum is as good as the worst thing in it. What isn't known is shown as not known, with what would tell.

**What only a person can know is said, never counted** (`shape-business`): what one costs to make, costs by the month, ads, limits and needs. There's no way to say a number that is measured. An agent's word stands until a person says, and never after.

**What you're after decides what you see** (`src/core/view.ts`, kind `view`). The words are the address. They pick one of eight ways of looking and what has to hold ("without making more"), and the same parts move to answer it. It's plain code, so it's there as you press Enter, and it's tested with at least five ways of saying each.

**A change is worked through the model before anyone makes it.** It comes back as a projection, with what it rests on and what would have to be true for it to be worth it. It never says how likely that is.

**A past day is the same model over the facts up to that day.** What's only written down, like the price, has no history, and the screen says so.

**However much goes on, a few parts stand for it.** What starts each other folds into one, then what matters least. Any of it opens again.

**Nothing an agent may do has changed.** Trying something beside the business, drawing it in another one and turning it on are the acts that were already there, with the yes each already needed.

## What was considered

- *Saving the canvas: boxes and lines a person arranges.* Then the picture is the business, an agent has to read a picture, and it goes stale as soon as something happens.
- *An agent drawing each view.* Minutes and money for every question, and it can't be tested. It's still who you ask when the words aren't about looking.
- *A screen for each question.* Eight places to learn where one is enough.

## Not done

- Which view answers a sentence is decided by patterns. A sentence none of them knows becomes work for an agent.
- The day before a price or a promise was changed shows today's.
- With several kinds of buyer, nothing says which one somebody is.
- An agent can start a way beside the business, and `next` offers what the counts ask for. Neither yet goes looking across the whole model for the best thing to try.
- The separate pages for numbers, tests and workspaces are still there, a step away. Whether they go is Jacob's to say.
