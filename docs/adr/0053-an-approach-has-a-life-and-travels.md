# An approach has a life, is taken in on a person's word, and travels without the people

Status: decided by Jacob, 2026-12-31 (docs/specs/operating-environment.md). Amends 0023: a payment is no longer what lets a branch into main.

Why: "Forks must support branching, merging, coexistence, pausing, resuming and reuse across businesses. Not every
task requires a fork, and not every experiment needs a single winner." A fork could be branched, stopped and, once
somebody had paid, kept, which ended every other fork of the same goal.

An approach is what the code calls a fork: an idea or a version. Plain work needs none.

Decided:

1. **One table says what may follow what** (`src/core/forks.ts`). Going, paused, kept running, stopped, taken in.
   Where one is, is read from the yeses said about it, so there's no table in the store and nothing to fall out of step.
2. **It starts from anything**: an idea goes on a goal, another idea, a version, a step, something brought in or the
   business itself.
3. **Pause holds, stop ends.** `pause-fork` turns off its search for people and holds each run where it is;
   `resume-fork` turns the same search on and opens the same runs. `stop-fork` ends them, with why.
4. **Several can stay.** `keep-running` says who each is for; it's never asked to win. Taking one in ends no other
   unless the person says `others: "stop"`.
5. **`take-in` replaces `keep-fork` and `merge`.** Whole, or by parts: buyer, promise, price, offer line. No payment
   is required. What's proven and what isn't is said. A part the business changed since the branch left it (kept on
   the branch as `base`) is a conflict: shown, and taken only with `anyway`.
6. **`combine`** makes a third from two, asking wherever they differ. Both stay.
7. **It travels with what it worked under** (`reuse`, `src/env/carry.ts`): what was swapped, the conditions and
   results there, what differs here. Names the source has on record, addresses, numbers and links are taken out.
   Evidence, finds and people never go. Each use is read back at the source: where, how far it got.
8. **A play** (`save-play`) is an approach, a workspace and what it has to be allowed to do, written as `authorize`
   takes it. Using one files that ask for the person's yes. No authority travels, and no agent, business or last
   day is carried.
9. **What worked elsewhere is offered at a goal** where its words fit, with why it might not carry.

Limits:

- The scrubbing knows the names the source has recorded. A name nobody recorded, written into an approach's own
  words, would travel.
- "Fit" is shared words. It will miss matches and offer weak ones.
- A branch made before this has no `base`, so no part of it is ever called a conflict.
- An approach taken in part by part is not marked as taken; the parts it gave are on the record.

What would change this: a taken-in approach that someone wishes had needed a payment.
