# Tract is where you work out what your product should become

Builds on 0023, 0027 and 0031. Replaces 0023's "git for your market" as the center: branches, people and
results stay, and serve the product. Changes how 0030 (the control plane, not merged) picks its work.

Jacob, 2026-12-23: "im going to want /product-thinking to drive tract and be part of tract." Shown the line
below in place of "git for your market", with what it gives up: "yes boom done - agreed and get this done".

> Tract is where you work out what your product should become, and every agent you run builds and sells that
> same product.

Why: on 2026-12-23 RodentRadar had nine branches beside main, and all nine carried main's promise word for
word, the ones for pest companies and home inspectors included. Agents changed who and how much. Nothing in
Tract could ask whether those buyers need a different product, or hold the answer.

Decided 2026-12-23:

1. **One line steers every agent.** What the product does today, and what it's becoming. `tract context` puts
   it at the start of each session and `begin_run` returns it, so it reaches agents that never thought about
   the product. It lives in the `.tract` file under one top-level key, `becoming`.
2. **The person agrees it.** An agent proposes a line; it waits with the other suggestions in the app and
   steers nobody until a yes. A new one says what was learned, and the old one is kept. One they turn down is
   kept too, so no agent brings it back as new. Starting a product isn't done until a first line waits: as an
   optional step, none of four agents took it.
3. **A mission sits above it, when the person has said one.** Where the product is going, in their words. An
   agent writes down what they declared and never its own idea. A line or a branch can fail without touching it.
4. **Agents write the rest without a yes**, like how buyers work (0031): the areas today and in what the
   product becomes, one area taken all the way down, ideas kept and turned down with the reason. Undoing it is
   git's job.
   A first sorting where every part only grows or stays is refused: told so in the method, and again after
   saving, a live agent still saved it (2026-12-23, two runs on Tract itself). Refused, one of the next two
   came back with a different product and the other mostly didn't.
5. **A branch can be a different version of the product.** It says what the product is there and makes its own
   promise; its buyer and price can change with it. That's still one change. A branch that only changes the
   buyer is told so.
6. **It never lists what exists or what's missing.** Agents read the product fresh from its code (0030, point
   2). A list of gaps gives repairs; it can't say what the product should be. So when 0030 lands, "what should
   be true and isn't" is evidence, not the work list. Its limits and scored predictions stay.
7. **What people say comes back to it.** Tract counts who has spoken since the line was agreed, and asks
   whether it still holds.
8. **One copy of the method**, `src/core/productmethod.ts`. The `product` prompt, `get_product` with `how` and
   the plugin's `product-thinking` skill all serve it. A person's own taste stays theirs, outside Tract.

Two new tools, `get_product` and `propose_product`: 55, on a list 0027 wants shorter.

Limits:
- A line written into the file by hand reads as agreed: unlike an approval (0028), nothing goes out on it, so
  no yes is recorded for it.
- What it's becoming isn't true yet. Agents are told copy states only facts, and an unbacked claim still can't
  ship, but nothing checks plain words for a future said as if it were now.
- The Product view shows it three ways: Shape, Change and Versions. Jacob, 2026-12-23: "there's nothing wrong
  with building multiple of them. Um, so I can be able to choose over time". One that nobody picks goes. A
  part's size there comes only from what happens to it (grows, fades), not from a measurement.
- Whether agents that start from the line do better work than agents that don't is unproven. If they don't,
  this decision reopens.
