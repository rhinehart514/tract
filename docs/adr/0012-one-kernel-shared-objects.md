# One kernel of shared objects; domains are lenses

Every commercial domain (research, strategy, distribution, creative, revenue, customers, experiments, performance, portfolio) works on the same six kinds of object:
- **Subject:** a real thing with stable ids. A product, a market, a rival, a group of buyers, a channel, a customer account.
- **Evidence:** immutable and dated. A page snapshot, a quote, a reading, a code check.
- **Claim:** an interpreted statement tied to evidence or code, with `valid_from`, `valid_to`, confidence and who made it. Facts, beliefs about the market, assumptions used in math, and locked decisions are kinds of claim.
- **Asset:** copy and other market-facing work.
- **Bet:** a scoped move with its claims, assets, target number and stop rule.
- **Outcome:** a measured result tied back to its bet, asset and subject.

No domain gets its own schema unless it can't be expressed as these.

Each object exists once:
- Cards, copy and views reference objects; they don't copy them.
- An offer or an audience is a reusable component, and each GTM uses it with overrides.
- Prices and facts are named values that copy refers to.

This follows pen.dev's components, instances and variables.

Why: separate models per domain would become nine disconnected tables. Today one audience already has five unlinked representations.

The cost: editing a card edits the shared object, and `.tract` diffs reference ids.

Decided 2026-12-06.
