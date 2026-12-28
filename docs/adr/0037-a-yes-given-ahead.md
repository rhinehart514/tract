# Money waits for a yes or a receipt, and a yes can be given ahead

Status: building on `build-to-vision`, 2026-12-28. Waiting on Jacob.

Why: EVALS.md failed on both ends of trust. An agent could write down a payment that never happened, and it
counted as earned. And a person had to say yes to every single act, so ten agents meant ten times the yeses.

Decided:

1. **Money an agent tells of doesn't count until a person says it happened, or Stripe shows it.** A payment or
   a donation becomes a want, `result`, that waits. When Tract itself pulls results through the Stripe tool a
   person granted, a Checkout Session that is paid, live and matches the ref, amount, currency and id settles
   it with no yes. Anything short of a whole match leaves it waiting. Counts (visits, sign-ups, replies) are
   kept as before. The same payment told by two agents is one ask, and a no is remembered.
2. **A yes can be given ahead**: `allow` lets one agent do one act so many times a day or a week, until a day.
   The person signs it like anything else. `stop-allowing` ends it at once, and is offered on the yes itself. The newest one holds, so a tighter
   limit replaces a looser one. It's worked out from what was said each time, never stored as a permission.
3. **Some acts are never covered**, because each one is its own judgment: `allow` itself, money, predictions,
   the bet, and those marked `ahead: false` in `src/env/acts.ts`. Putting a pack in again ends what was allowed
   of its acts, since the same name may now mean something else.
4. **Small acts that can be undone need no yes**: starting a version, drafting copy, renaming, setting finds
   aside.
5. **What an agent can do, any client can ask for.** Predictions, versions, copy, finds, results and the bet
   are acts on the protocol now, listed in `~` with where and how.
6. **Tract's own work can run on Claude Code or Codex** (`TRACT_AGENT=claude` or `codex`; otherwise whichever is
   here, Claude Code first; `TRACT_CLAUDE` and `TRACT_CODEX` name the program, `TRACT_CODEX_MODEL` the model). Codex answers requests from the board only. It gives no cost, so each run takes its
   whole share of the day's budget.

Limits:

- Agents over `tract mcp` are told apart by the name they give. One that gives another's name uses what was
  allowed to it. A key from `tract key add` can't be borrowed that way.
- The Stripe match was written from Stripe's documents and tested on made-up answers, never on a real account.
  If the shape differs, payments keep waiting for a person; none is counted wrongly.
- A program that has taken over the person's own computer account can still give their yes (adr 0036).

What would change this: people saying yes to payments without looking; an allowed act somebody regrets.
