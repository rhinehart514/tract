# 0050: What to do next is worked out, never written

2026-12-31. Accepted. Design: [one loop](../specs/one-loop.md).

The moves worth making now are ranked from what's true (`src/core/moves.ts`, gathered by `src/env/next.ts`). A move says
what to do, why now, what it rests on, what one press says, what it could cost and how sure it is. Nothing is stored, no
person or agent can write one, and with nothing that deserves a person there are none.

One press is either a want signed by the person, which starts at once, or their yes to something already waiting, with
the digest of the words they read. An agent can say the wants; only a person's key can answer. A yes isn't offered when a
check would refuse it, and a draft whose words only need taking is called that, not approval.

Protocol: kind `next`, the same for a screen and an agent.
