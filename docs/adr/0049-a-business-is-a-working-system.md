# 0049: A business is held as a working system

2026-12-30. Accepted. Since [0061](0061-one-model-of-a-business.md) the steps are part of the one model of a business (`src/core/path.ts`); what's decided here about them still holds. Design: [the business laboratory](../specs/business-lab.md).

Each business is read as the steps by which a stranger becomes money and stays. Which steps it has is worked out from how
it earns (`src/core/system.ts`): a subscription, a one-off sale, job-by-job services, a marketplace, free with ads, free
with nobody paying, a developer tool, each with its own steps, named from what's on its map. A person or an agent can say
otherwise (`set-system`); a person's word isn't overwritten by an agent's.

Numbers are never said. A step's number is counted from a source (search readings, results in the ledger, what Tract
holds about people found) or the step shows it isn't measured, with what would have to be connected. Share to the next
step, its history, the constraint, working back from an aim, what an experiment could be worth, and what came of it are
worked out on read (`systemread.ts`, `systemaim.ts`), as with what a change did (0034). What a person or agent can say is
an aim, a guess (kept and shown as a guess) and what they expect of something they're trying.

The constraint is found in this order: a measured step that fell and hasn't come back; an aim that needs more than arrive
even if all went through; the first step nothing measures (dark beats a poor-looking rate); a share below its own best
week; otherwise it says it can't tell and what would tell. No benchmark is used.

The lineup compares only what's counted the same way, and says when it can't. The day's agent budget (0009) can be split:
a business's share is set by `give-budget`, which needs a person's yes and can't be allowed ahead. A business with a
share gets no more, and no other uses it.

Protocol: kinds `system` and `lineup`; acts `set-system`, `aim`, `assume-step`, `expect`, `give-budget`.
