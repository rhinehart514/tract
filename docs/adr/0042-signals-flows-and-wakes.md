# What happened, what should follow, and whose turn it is

Status: built, 2026-12-29. Asked for by Jacob ("let's build this all out and
then run subtractions as well"). 0040 and 0041 are taken by branches that haven't landed.

Why: Tract could say what happened and hold what waits, but nothing joined the two. A person had to look, decide and
ask, every time. The canvas is the protocol made visible: a line is "when this happens, wake that", and dropping an
agent on it says what it's for and whether a person sees its work first.

Two tests hold for all of it. Close the canvas and everything still runs. An agent that never saw the canvas can do
everything on it except say yes and set limits.

## Decided

1. **Still two verbs.** Three new kinds (`signal`, `flow`, `wake`) and a third form of `saw` (`event`). No route, no
   tool and no private door for the canvas.
2. **A signal is something that happened that should change what's done next.** One kind over everything Tract already
   holds: finds, results, breaks, and events any program files. Each says what it cost whoever sent it (money, words, a click), what
   proves it, when it goes stale, and what came of the last ones like it, here and in the person's other products. That
   last part is worked out on read from what flows did and what came back; nobody can write it.
3. **An agent can't file money, a broken number or a find as an event** (`fell`, `rose`, `found`, and every kind of result, like `payment`). Those have their own
   ways in, with their own proof.
4. **A flow is Mermaid text** (`src/core/flow.ts`). Drawing one needs nobody's yes, because a drawing does nothing. Every
   edit is a `draw`, so its history is the undo and any agent can edit it as text.
5. **Turning one on is a signed yes, every time**, over every box in words and three limits: how many things a day, how
   much it may spend, and the last day. Redrawing it doesn't change what runs until it's turned on again. Turning it
   off needs nothing.
6. **What's running is stored.** This departs from 0037 and 0039, where nothing is. A signal's place in a flow, and
   a wait that ends in three days, can't be worked out from what was said. Three tables: where each one is, each
   step it took and why (only added to), and each wake. A signal goes through a flow once, whoever is running it.
7. **Whose turn it is, is a `wake`**: a durable row any agent can take for an hour, do and hand back. Nobody taking it
   frees it. Tract's own runner takes what no one else has, inside the flow's money. Events (MCP Events) only nudge; the row is the truth.
8. **Tract still sends nothing** (0001). What an agent hands back waits for a signed yes over the exact words when the
   box asks first, and the person posts it. A box that doesn't ask first can write, look and decide, and has no more
   reach than an agent has today.
9. **Rules that name a fact are worked out; rules that take judgement are handed to an agent as a wake**, whose answer is
   kept as its view of which rule fits. No rule language beyond the plain words in `ruleOf`.
10. **Flows are optional.** They're one more way to use the environment, never the way through it (PRODUCT.md §8).
11. **The old board goes.** This settles what 0035 left open. What only the board could do is offered through the protocol
    first. What's in `.tract` files and the store stays as it is and stays readable.

## Limits

- It moves while Tract is open on this computer. It catches up on what came due while it was closed.
- A result ties back to the one it's about only by its ref.
- What an outside agent says a wake cost is trusted.
