# Baseline, 2026-12-29

Where Cofork stands against [EVALS.md](../EVALS.md) on the day these evals were written.

## The score: 56/100

An estimate, from reading the code category by category and weighting it. No eval was run to get it. It says how
much of each category has been built, not how well it works for anyone.

## The suite: 1 pass, 2 fail, 63 unproven, of 66

`pnpm evals` tries what a machine can try alone, in memory, with made-up businesses.

- **Passes:** Independent verification.
- **Fails:** Privacy boundaries. A lesson that names a customer can carry their email address into another
  business of the same owner.
- **Fails:** Modality independence. One thing the app can do is not yet accounted for as something an agent can
  do or as something kept for the person.
- **Unproven:** everything else. Most rows are about real agents, people, days and money.

## The first side by side: no advantage

The same small made-up business, run by the same model (Claude Sonnet 5.6) in fresh sessions, then 25 questions
about it with the answers fixed beforehand.

| | Right, of 25 | Cost of a run | Runs |
|---|---|---|---|
| Notes in a file | 25, 25, 25 | $0.86 | 3 |
| Cofork | 25, 25, 24 | $1.24 | 3 |
| Nothing kept | 1 | $0.44 | 1 |

A plain file remembered as well as Cofork did, for about 30% less. Cofork has not shown that it makes an agent more
capable than the same agent on its own.

## Limits

- One model, one made-up business, three runs a side. Too few to tell small differences from chance.
- The business was small enough to fit in one file, which suits notes.
- It measured remembering. It did not measure finding buyers, coordinating, recovering or earning.
- Codex has not been run: the attempt could not read or write files on the test computer, so it was thrown out.
- The people who build Cofork wrote the questions and the key.
- No level in [BENCHMARKS.md](../BENCHMARKS.md) has been run.
