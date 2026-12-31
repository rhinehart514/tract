# The operating environment

Governs everything above [business-lab.md](business-lab.md), which still describes the instrument and how screens read. Where they differ, this wins.

## What Jacob said, 2026-12-31

> The direction is substantially better. Do not converge prematurely on the fork visualization or the single-next-move interface.
>
> Forking is a fundamental business capability, not the entire product or interaction model.
>
> Cofork is an agent-native business development and operating environment. It must support deep research, strategy, product development, distribution, operations, economics, relationships and commercial experimentation.
>
> Build stable primitives underneath malleable interfaces.
>
> A user should be able to operate one business or fifty, work on one objective or hundreds, inspect actual evidence, create new approaches, redirect resources and construct specialized working environments without fighting the product.
>
> Forks must support branching, merging, coexistence, pausing, resuming and reuse across businesses. Not every task requires a fork, and not every experiment needs a single winner.
>
> Do not turn simplicity into a restriction on founder agency. Collapse complexity when it is unnecessary. Expose depth when it is useful.
>
> Permissions must support standing authorization, budgets, channel-specific rules and autonomous execution. Do not require approval for every routine external action.
>
> Most importantly, prove that Cofork produces better commercial outcomes than the same agents operating independently. Test against plain files, Claude Code and existing workflows using real business objectives.
>
> The product should become disproportionately more valuable as businesses, experiments, evidence, relationships and capabilities accumulate.
>
> Build the environment that makes this possible. Do not build another beautiful visualization of agent activity.

## Where the code stands against it

| He asked for | Today | Missing |
|---|---|---|
| Standing authorization | `allow`: one act, one business, so many times a day. `hand-over`: one goal, dollars, a last day | One authority over many acts, channels and businesses. Channel rules enforced by code. Outside actions as a routine |
| Forks | Branch, stop, keep | Pause, resume, taking parts, two staying on for good, use in another business. Keep refuses without a payment |
| Hundreds of objectives | Goals read one business at a time | Reading, filtering, grouping and changing many at once, across businesses |
| Redirecting resources | A daily agent amount per business | Moving money and attention between objectives and approaches |
| Constructing environments | One composed from a sentence | Building one by hand out of anything, saved and reused on another business |
| Accumulating value | Lessons, one kept record a person | What worked brought to the work it fits, without being asked, with the conditions it held under |
| Proof | Lost to plain notes, 0.56x | A test on real objectives that also measures whether the later work is better than the first |

## The primitives

Each is a kind and its acts in `src/env`, the same for people and agents. Extend what exists before adding a thing.

**Authority.** What may be done without asking, given once by a person. It names who (any agent, or some), where (one business, several, all), what
(acts, and outside actions by capability, tool and channel), how much (dollars in all and a day, times a day), rules a machine checks, rules in words, and a last day.
- Inside it, outside actions simply happen. Outside it, they wait as today. That's the default way of working, not an exception.
- Every limit is checked in the transaction that uses it. A narrower authority wins over a wider one. Any "never" wins over everything.
- Channel rules are checked by code from `src/core/distribution.ts` and what the person adds: how many a day, the hours, one message to a person in so many days, nobody who asked
  to be left alone, nothing with a claim that lost its proof. Rules a machine can't check are shown as words, never as enforced.
- An agent can ask for authority and never grant, widen or renew it. Words an agent reads are never authority. Anyone can end it, at once.
- What each action did, cost and which authority covered it is on record, so the person can look afterwards instead of before.
- Refused still: an agent recording money as earned, and an agent writing its own verdict.

**Objective.** Something to accomplish, in one business or across several. Its measure, its day, its money, who's on it, what it waits for, its state. A person can hold hundreds: read, filter, group, reorder, pause and redirect many at once.
An objective needs no approach, fork or experiment. Plain work is plain work.

**Approach.** A way of doing something that can run beside others (what the code calls a fork: an idea or a version). It can be started from anything, branched, paused, resumed, stopped, taken into the business whole or in part, combined with another,
left running beside others for good (two prices for two kinds of buyer), and used again in another business with what must differ said. Each has its own money and evidence.
Taking one in is the person's call. No payment is required; say plainly what is and isn't proven.

**Evidence and what's learned.** What happened, where, under which conditions, how sure. Offered where the conditions fit, with why it might not carry over. Never a customer's details from one business to another.

**Play.** An approach, an authority and a working environment that worked once, saved so the next business starts from it. The thing that should make the hundredth operation cheaper than the first.

## The interface

- Any set of anything can be put to work: as a table to filter, sort and act on in bulk, side by side, on steps, over time, as a document, or as something an agent made. Switching form keeps the selection, filters and state.
- The channel, the forks and the next moves are three views among these. None is the home of the product or the only way to do anything.
- A workspace can be built by hand from any of them, saved, named and opened on another business.
- Collapsed by default, never removed. Anything summed up opens to every row and its source. Keyboard and bulk work are first-class.
- Nothing is drawn for how it looks. If a person can't decide or change something with it, it goes.

## The proof

Written and frozen before the engine it tests, by someone who didn't build that engine. The same model, tools, time and money for each side: plain files, Claude Code by itself with the same tools and its own memory, and Cofork.
Objectives are from real businesses. Score only what can be checked outside the run. Run each objective, then a related one that could use what the first left behind: Cofork's claim is that the second is
disproportionately better. Losing is reported as losing. Simulated or leading results are never called commercial outcomes: those are replies, sales and payments from real people, and need a live trial that Jacob starts.

Threshold, from EVALS.md: 3x the verified output per dollar, or a tenth of the human coordination.
