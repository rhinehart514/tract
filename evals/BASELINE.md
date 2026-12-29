# Baseline, 2026-12-29

Where Cofork stands against [EVALS.md](../EVALS.md) on the day these evals were written.

## The score: 56/100

An estimate, from reading the code category by category and weighting it. No eval was run to get it. It says how
much of each category has been built, not how well it works for anyone.

## The suite: 1 pass, 1 fail, 64 unproven, of 66

`pnpm evals` tries what a machine can try alone, in memory, with made-up businesses.

- **Passes:** Independent verification.
- **Fails:** Modality independence. One thing the app can do is not yet accounted for as something an agent can
  do or as something kept for the person.
- **Unproven:** everything else. Most rows are about real agents, people, days and money.

The first run of these evals also failed Privacy boundaries: a lesson that named a customer carried their email
address into another business of the same owner. That was fixed the same day, and the row is now unproven, not
passed.

## The first side by side: no advantage

The same small made-up business, run by the same model (Claude Sonnet 5.6) in fresh sessions, then 25 questions
about it with the answers fixed beforehand.

| | Right, of 25 | Cost of a run | Runs |
|---|---|---|---|
| Notes in a file | 25, 25, 25 | $0.86 | 3 |
| Cofork | 25, 25, 24 | $1.24 | 3 |
| Nothing kept | 1 | $0.44 | 1 |

Those runs had agents opening things one at a time. After one look could tell all of it, a single further run got 25
of 25 for $1.06, and the last agent took 4 steps to answer where it had averaged about 17.

A plain file remembered as well as Cofork did, and cost less, before that change and after it. Cofork has not shown that it makes an agent more
capable than the same agent on its own.

## Limits

- One model, one made-up business, three runs a side and one after the change. Too few to tell small differences from chance.
- The business was small enough to fit in one file, which suits notes.
- It measured remembering. It did not measure finding buyers, coordinating, recovering or earning.
- Codex has not been run: the attempt could not read or write files on the test computer, so it was thrown out.
- The people who build Cofork wrote the questions and the key.
- No level in [BENCHMARKS.md](../BENCHMARKS.md) has been run.
