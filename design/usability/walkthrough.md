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
| [climb, before](runs/2026-12-22-climb.json) | f07efe6 | 2 and 2 | 12, 11 | partly for both | |
| climb, round 1 | 781ddc9 | 3 and 3 | 11, 11 | done by both | the prediction got harder: partly for both |
| climb, round 2 | fe05c15 | 5 and 3 | 9, 12 | done by both | prediction done by both |
| climb, round 3 | 8e12c76 | 3 and 5 | 11, 8 | done by both | same score as round 2, so the climb stopped |
| [branch steps](runs/2026-12-22-branch-steps.json) | rows of steps, before its last fixes | 4 and 4 (1 partly each) | 10, 9 | done by both | both: main, branches, and predict, find, send, scored |

Stuck points went up because both agents now got further into each task, not stopping at a missing
control. What they still stuck on, both runs agreeing:

- The waiting count leaves out Claude's changes waiting for Keep and a new branch's missing prediction
  (open in [concepts.md](concepts.md)).
- Main never names its buyer on the branches view; the buyer is only on the Board.
- "Find 5 to talk to" is only on a people card on the Board; ⌘K doesn't find it.
- "Check facts on commit" and "N live cards have no number" read as jargon.

Fixed after the after-run, not yet re-walked: the new-branch form's labels, a branch's lane naming what
it changes, "Use it" became "Save the prediction", "No bet yet" became "No prediction yet".

### The 2026-12-22 climb

Four builds, two fresh agents each (Claude Sonnet, blind to the source). What moved it: one short form
for writing a prediction wherever it's asked for, a branch card that says what's new on it and when a
search is queued, and one count of what waits on the home and the product. What agents still stick on,
in most runs:

- "3 waiting on you" on the home and "2 waiting on you · 2 checks" on the product: the home counts every
  product and nothing says so. Setup and checks sit beside the count and look like to-dos.
- A new branch's buyer is cut off on its card, so the difference from main is only partly readable.
- "Find 5 to talk to" queues when no agent is connected, and says so only after the press.
- Right after a prediction is saved, the counting controls appear and it isn't clear the prediction is done.
- "What to search for, to find them" in the new-branch form: a phrase or a description?

Fixed after round 3 and not re-walked: the side panel's form names its branch. Two agents per build is a
small sample: read a one-task difference as noise.

### Branch steps, 2026-12-22

The Branches screen became a row of steps per branch. Same score as before within the noise, but both agents
now name the four steps, unprompted, when asked what Tract is. Fixed after it and not re-walked: "How many"
and "Of what" are two fields (one agent's prediction saved its unit twice), a waiting search says what to
tell the agent in its own row, and the new-branch form's last label is a question. Still open: the home's
count against a product's, and the counting controls that appear right after a prediction is saved.
