# Brief: one adaptive environment for a person and their agents

Asked for by Jacob, 2026-12-30, sharpened from his words. "Really malleable, 2027-native", "extremely adaptable",
"digital AI lab feel, data-driven, but also being able to visually see it", "a protocol for my agents". A real
application that also runs in the browser.

## What to make

The human end of supervisory control over many businesses: agents work continuously, one person watches, steers,
decides and reshapes the place they do it in. Malleable software on a gentle slope: drag it, say it, or have an agent
build it, and it is the same small change to the same data, with undo. The same objects are open to any agent through
`look` and `say`; nothing on screen is a copy.

Start from the rawest material: the running app (`now/*.png`, taken 2026-12-30), the protocol
(`src/protocol/README.md`), what a surface already is (`src/core/workspace.ts`, `docs/adr/0043`), Jacob's own verdicts
(`design/verdicts/log.md`, `~/.agents/taste/taste.md`) and `PRODUCT.md`. Not a summary of any of them.

## What's wrong today, seen running

- Home, Waiting, Map and a workspace are four apps with four ways of moving. Only the workspace can be reshaped.
- 13 things wait, 5 of them the same sentence with the same button. At 50 businesses this is a wall.
- Agents are nearly invisible: a small tag, "1 agent working". You can't see what, where, at what cost, or stop it.
- About a second of grey blocks on every open.
- A guess and a proven number look almost the same.
- It's tidy and forgettable. Nothing on it could only be this product.

## Ten things a person must be able to do, all of them, in every direction

1. **Start.** From nothing: give a site or repo they have, or an idea in words. Something useful and real in under a minute.
2. **Come back.** After a night away, know in ten seconds what changed over every business and what needs them.
3. **Understand.** Go into one business and see why its number moved, down to the change that did it.
4. **Hand over a goal.** With limits: most to spend, last day, what it may do.
5. **Watch and steer.** See agents working where they work, what each costs, redirect one, stop one.
6. **Decide.** Clear what waits fast. Like things together; the exact words or amount visible before a yes; money and first messages never swept through by accident.
7. **Reshape.** Change the place by hand, by words, and by an agent doing it in front of them. Undo. Keep it. Use it in another business.
8. **Diverge.** Fork an offer three ways, see them beside each other, drop two, keep one.
9. **Check.** Open any claimed result down to its receipt. A guess, a claim and a proven result never look alike.
10. **See the agents' side.** The same thing as an agent sees it in a coding session (Claude Code, T3 Code), and an agent's `say` landing on the person's screen live.

Every one works at 4 businesses and at 40, by mouse, by keyboard, and on a phone (390px, recomposed, not shrunk).

## Held fixed

- The facts in `world.json`. No other numbers, names or results. It's made up, and the page says so once, quietly.
- Nothing sends, spends or goes live without a person's yes. Agents propose.
- Chat is one way in, never the only way. No fixed departments. No conventional dashboard.
- Jacob's verdicts. In short: an AI lab shipped it; quiet, exact, near-monochrome, colour only when it means something;
  show it, don't say it; one thing on screen that makes you say "holy shit"; no KPI tiles, sparkle icons, avatar
  circles, glass, gradients, all-caps labels, cards in cards, or walls of hairline rows; very few, short, plain words;
  no invented nouns.
- Motion shows what turned into what. Under reduced motion it still makes sense.

## How we'll know, other than by taste

Someone who has never seen it is given the ten tasks in plain words and no help. For each: finished or not, how many
actions, where they got lost. Then: no console errors, nothing cut off at 1440 or 390, keyboard reaches everything,
40 businesses stays smooth. These are checks on a prototype, not proof that real people want it.
