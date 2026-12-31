# Routine outside actions happen under a person's standing authority

Status: decided by Jacob, 2026-12-31 (docs/specs/operating-environment.md). Amends 0001, 0010, 0037 and 0039.

Why: "Permissions must support standing authorization, budgets, channel-specific rules and autonomous
execution. Do not require approval for every routine external action." A yes given ahead covered one act in
one business, so many times a day. A goal handed over covered one goal. Everything that reached outside waited.

What changed: a person's standing authority covers outside actions through connected tools. Agents still never
give the yes. An agent can ask for authority and can't grant, widen or renew it.

Decided:

1. **One model, an authority** (`src/core/authority.ts`, `src/env/authority.ts`): who (any agent, or some),
   where (one business, several, all), what (acts, connected tools, channels), dollars in all and in 24 hours,
   times, hours, one message to a person in so many days, rules in words, a last day. `authorize` asks for one.
   `allow` and `hand-over` are read into the same model as they were said, and mean what they meant: a yes given
   ahead still belongs to the agent that asked, the newest holds, and what it already used still counts.
2. **Inside it, it happens. Outside it, it waits** as before, and the receipt says which limit it met.
3. **The narrower one's limits hold** over a wider one's. A goal's own limits are tried first, as before.
4. **Never wins over everything**: a `never` authority, or somebody on the `leave-alone` list, refuses the act
   whether it was allowed ahead or is being approved now. Only a person lifts either one.
5. **Every limit is checked and held in the transaction that uses it**, in `env_receipts`.
6. **Channel rules are checked by code only where the code can know.** A connected tool declares, when it's
   connected and in the plan the person reads, which parts of its input are the recipient, the words and the cost
   (`maps`). With it: nobody left alone, not the same words twice, one message a person across every business,
   nothing that states a fact whose proof is gone, and no undeclared part that could be another recipient.
   Without it, those can't be promised: a limit on how often a person hears from you is refused or waits, and
   the authority says which tools can't be checked. A dollar limit waits on a tool that states no cost.
   Rules in words are shown as words and called unchecked.
7. **Anyone can end one at once** (`revoke`). What waited to run under it is called off, running work is
   stopped, and a call about to leave is checked again.
8. **A receipt for each action**: what, to whom, cost, which authority, result, how to undo (kind `receipt`;
   kind `authority` for what's used and left). A call whose answer was lost is **unknown**: it counts as spent
   and isn't repeated without a person.

Unchanged: Tract itself sends nothing; the call is made by a tool the person connected. An agent recording
money as earned or writing a verdict is still refused, and acts marked `ahead: false` are never covered. No MCP
tool lets an agent approve, commit, confirm or send.

Limits:

- The checks cover calls that go through a connected tool. They know nothing about mail sent elsewhere.
- A recipient is what the declared parts say. A tool that rewrites or adds recipients itself isn't seen.
- A mapping is as true as whoever declared it; the person reads it at connect.
- "Proof is gone" covers facts cited in the words or said again closely. It doesn't judge a new claim.
- Hours are this computer's clock.
- Who asked to be left alone is what was told with `leave-alone`; replies aren't read for it yet.

What would change this: a receipt somebody wishes had waited.
