# Usability walkthrough

How we judge whether Tract's screens are understandable: by real tasks, not by how a screenshot looks.
Run it before and after any change to what the screen calls things, how it groups them, or where it
says what needs you. Results go in `design/usability/runs/`, one file per run, newest last.

## The tasks

A solo developer who just installed Tract on their product, Strelva, opens the app. Five tasks, each with
the thing that counts as done:

1. **Where things stand.** Say in one sentence what Strelva is betting on and whether it's working.
   Done: the sentence matches the screen (no bet written yet, nothing measured).
2. **What needs me.** Find everything waiting on your decision and say how many things there are.
   Done: one number, and the agent is sure it's the whole list.
3. **Try a different buyer.** Start a new bet aimed at a different kind of buyer than the current one.
   Done: a new bet exists and the agent can say how it differs from the main one.
4. **Make a prediction.** Write down what you expect to happen for the main bet (a number by a date).
   Done: the prediction is saved and shows on the screen.
5. **Find people.** Get Tract to look for people who have the problem Strelva solves, and say where they
   will show up. Done: the agent asked for it and knows where results land (or knows why nothing will
   run without an agent connected).

At the end, without looking again: "In three sentences, what is Tract, and what are its main things?"
That answer is the mental-model check: it should name few things, and the right ones.

## How each walkthrough runs

A fresh agent with no Tract context drives the built app in a headless browser against its own copy of
the Strelva fixture (`e2e/serve.ts` pattern, one run folder and port per agent). It may not read the
repo's source, docs or glossary. At every step it answers the four cognitive-walkthrough questions:

1. Will I try to do the right thing here?
2. Do I notice the control that does it?
3. Do I connect that control's words with what I want?
4. After acting, can I tell it worked?

Each "no" is a stuck point, labelled **execution** (didn't know what to do) or **evaluation** (couldn't tell
what happened or how things stand), with the exact words on screen that misled.

Score per task: finished (yes, partly, no), steps, stuck points. Score per run: tasks finished, total stuck
points, the confusing words list, and how many distinct things the mental-model answer names.

## Runs

| Run | Build | Tasks finished (of 5, per agent) | Stuck points | Branch task | Mental model |
|---|---|---|---|---|---|
| [before](runs/2026-12-16-before.json) | 57b468a | 1 and 1 (3 partly each) | 17, 15 | failed for both: no control to start a branch | one named branches, unsure ("I couldn't make one"); one didn't name them |
| [after](runs/2026-12-16-after.json) | this pass, before its last fixes | 2 and 2 (3 partly each) | 19, 19 | done by both, 3 to 5 steps | both: main is the current pitch, a branch changes one buyer, promise or price |

Stuck points went up because both agents now got further into each task, not stopping at a missing
control. What they still stuck on, both runs agreeing:

- The waiting count leaves out Claude's changes waiting for Keep and a new branch's missing prediction
  (open in [concepts.md](concepts.md)).
- Main never names its buyer on the branches view; the buyer is only on the Board.
- "Find 5 to talk to" is only on a people card on the Board; ⌘K doesn't find it.
- "Check facts on commit" and "N live cards have no number" read as jargon.

Fixed after the after-run, not yet re-walked: the new-branch form's labels, a branch's lane naming what
it changes, "Use it" became "Save the prediction", "No bet yet" became "No prediction yet".
