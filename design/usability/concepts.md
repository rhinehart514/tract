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
| Waiting on you | Every decision only a person can make, one count everywhere: an agent's run to keep or undo and a branch with no prediction included, setup and warnings not | Waiting on you | gate, `get_openings` |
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

## Fixed after the walkthroughs (2026-12-22)

Checked against the stuck points in `runs/2026-12-16-after.json` by running the app at 1440px and 390px.
Nobody has walked it cold since, so the next run says whether these worked.

- **One list of decisions.** Waiting on you now holds an agent's run to keep or undo (one item a run) and
  every running branch with no prediction. The pill, the rail, the product menu, the home and the phone
  read the same count (`isDecision` in core/decide.ts).
- **Switching branch changes no count.** Main and every running branch ask for their own first count,
  named, whichever is open.
- **Keep means it's gone.** "Keep or kill X?" waits once the date you set has passed. Keep and scale, or a
  later date, clears it for good, and Tract stops saying it would kill a branch you scaled. Before that
  date a kill Tract would make is a line on the branch, not a decision.
- **Setup isn't a decision.** "Check facts on every commit" sits under Setup on the home and the phone and
  in Checks on the board, and Checks says none of its lines is a decision.
- **You can tell yours cleared.** The list says "Cleared: Keep what Codex did?" until you decide the next
  one, even when a new item takes its place.
- **A row says who and what.** Main and each branch say "For" and the buyer; a branch says what it changes
  from main and from what.
- **Nothing sent reads as nothing sent.** "Nothing has gone out yet" replaces four zeros and an empty
  chart. "None of 22 steps", "live cards have no number" and "Not counted" are gone: "Nothing measured
  yet", "live cards have nothing counting them", and one phrase on the bet. "Too early" shows only once
  something is counted.
- **Finding people has a name you can type.** ⌘K answers find, people and customers with Find people, and
  each branch row has Find 5 to talk to. With no agent connected it gives the words to paste, a Copy
  button, and the card and row where the people will show. Asking twice shows the ask that's waiting.
- **The prediction form.** One field is "The number that gets scored", the other is "In a sentence (not
  scored)", and the button says Save. A prediction nothing went out on offers no Kill it.
- **A branch counts only its own sales.** A new branch's bet panel used to read "1 of 3" from a payment
  that came through main's copy, while its row said nothing had gone out.
- **"1 to check" on a card** read as a third list of things to do. It's "1 not proven yet".

## Still more than one purpose (open)

- **Section, area and frame all group cards.** A card's section comes from its kind, its area is a
  pastel dot that can disagree with its section, and frames are regions you draw. "Distribution" is
  both a section and an area. Cutting area to colour only, or folding it into section, changes the file.
- **Branch status has two word sets.** Draft, Live, Killed, Merged in the branches view; Testing,
  Holding, Scaling, Killed in Compare and the branch list.
- **Five layouts, plus Ideas and Numbers.** Nothing says which one answers "is it working?". Needs a mock.
- **Main and branch are git words.** Both walkthroughs reached New branch only because it was the one
  button that creates something. The rows now name the buyer; the word itself is Jacob's call.
- **Two card moves sound like finding people.** "Who else feels it" and "Find 5 to talk to" sit side by
  side on a buyer's card.
- **Agents still read the older words.** `get_portfolio` and `tract status` list setup with the decisions,
  and `get_branches` says "Write what you expect from X" where the app says "Write the prediction for X".
- **Finding people needs an agent.** The app says what to paste and where the people will show, but not
  how long it takes, and there's no ⌘K on a phone.
- **Activity, History, Replay and the thread** show the same edits in four places.
