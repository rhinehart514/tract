# What a person sees: the concepts

Tract's conceptual model, as the screen shows it: each concept with its one purpose and its one word.
Settle a new thing here before it gets a screen. A concept that shares a purpose with another one is
merged, or cut. The words are kept in GLOSSARY-MAP.md's "Retired words" table, and a test enforces them.
How we check that a person understands these is in [walkthrough.md](walkthrough.md).

## The concepts

| Concept | Its one purpose | Word on screen | Agents and CLI say |
|---|---|---|---|
| Main | What's proven: the product's offer as it sells today | Main | main |
| Branch | A bet on one change from main (buyer, promise or price) | branch, New branch | branch, `branch_from_main` |
| Prediction | What a branch expects: a number of whom by a date | prediction, Write the prediction | prediction (a bet in the file) |
| Board | The cards for one branch, placed by hand | Board (the layout), card | board, card |
| Section | Where on the board a card sits: Market, Product, Presence, Distribution, Growth | the five names | section |
| Waiting on you | Everything that needs a person's yes, one count everywhere | Waiting on you | gate, `get_openings` |
| Check | Whether everything said is still true and can go out | check | `get_checks`, `tract ci` |
| Claude's changes | What an agent did, with Undo and Keep | the thread, Activity | runs, `get_runs` |

Layouts look at the same branch's cards in other ways (Board, Flow, Tree, List); Branches looks at main
and its branches side by side. Ideas and Numbers are what the board brings forward, not two boards.

## Merged in this pass (2026-12-16)

- **GTM and branch.** One thing had two names: about a dozen labels said GTM, the rest said branch, and
  the glossary had to say "a branch (a GTM page)". Now it's branch everywhere a person reads.
- **Write the bet, Finish the bet, Count the bet, Write the prediction.** Three names for writing one
  number by a date. Now it's the prediction; a branch is the bet.
- **Four names for what waits on you.** The top pill said "1 check to look at" while the rail said
  "Waiting on you · 2" and the branches view said "Your branches need nothing right now". The pill was
  built to count both and was never passed the waiting count. Now it does, and lists them when opened.
- **A branch could only be started by an agent.** The view said "Fork one from main" and had no control.
  New branch now makes the same one-change branch an agent's `branch_from_main` makes.
- **Main or a branch, unsaid.** The top bar showed the open branch's name only once there were two. It
  always shows now, marked main when it is.

## Still more than one purpose (open)

- **Section, area and frame all group cards.** A card's section comes from its kind, its area is a
  pastel dot that can disagree with its section, and frames are regions you draw. "Distribution" is
  both a section and an area. Cutting area to colour only, or folding it into section, changes the file.
- **Branch status has two word sets.** Draft, Live, Killed, Merged in the branches view; Testing,
  Holding, Scaling, Killed in Compare and the branch list.
- **Claude's changes waiting for Keep aren't in the waiting count.** Both walkthroughs counted them as
  waiting on the person.
- **Activity, History, Replay and the thread** show the same edits in four places.
