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

## The three environments: Cofork lost

Ten made-up businesses, each run three ways by the same model (Claude Haiku 5.5) with the same search of real
Hacker News comments. In each, four agents looked for people with the problem at once, two were cut off, another
picked up the work and recorded payments, a refund and a rule, and a last one handed it all over. What was handed
over was checked against the real comments, and a second model (Claude Sonnet 5.6), not told which way found whom,
judged whether each person really had the problem.

| | Plain notes | Shared files | Cofork |
|---|---|---|---|
| Verified buyers, of 300 | 218 | 223 | 140 |
| Results kept right, of 50 | 50 | 50 | 41 |
| Searches repeated | 137 of 754 | 84 of 646 | 185 of 806 |
| Things left waiting on the founder | 17 | 13 | 63 |
| Cost | $1.29 | $1.50 | $2.25 |
| Verified work per dollar, against plain notes | 1.00x | 0.88x | 0.39x |

**The target is 3x. Cofork delivered 0.39x, 13% of it.** It also left almost four times as much waiting on the founder as notes did.

Why, from the agents' own logs: Cofork had several ways to save a person and each put them somewhere else; the way
used most had no place for who said it; and one mistake in a batch lost everything sent with it.

## The three environments, after the first fix: Cofork still lost

The same day, everybody whose words were kept became one record, and Cofork alone was run again on the same ten
businesses. Notes and shared files stand as they were. A comment already judged kept its verdict.

| | Plain notes | Shared files | Cofork before | Cofork after |
|---|---|---|---|---|
| Verified buyers, of 300 | 218 | 223 | 140 | 182 |
| Results kept right, of 50 | 50 | 50 | 41 | 37 |
| Things left waiting on the founder | 17 | 13 | 63 | 75 |
| Cost | $1.29 | $1.50 | $2.25 | $1.90 |
| Verified work per dollar, against plain notes | 1.00x | 0.88x | 0.39x | 0.56x |

Four of the ten businesses did worse than before. Payments were handed over as totals, with no ids, in most of them.
After payments could be kept as they were read, two of the businesses were run once more: both handed over every
payment and the refund.

## Limits

- The three environments: one cheap model, one run a business. "Buyers" are people who described the problem in
  public. Nobody was contacted and nobody paid. What waits on the founder is what the last agent said does. It
  didn't test months of history.
- Two agents saving to the shared files in the same moment could overwrite each other in these runs, so shared
  files may have done a little better than shown. Fixed for the next run.
- After the fix, only Cofork was run again, once a business, so part of any change is chance. The fix was made after
  reading these same ten businesses' logs, so it may help less on others.
- The side by side: one model, one made-up business, three runs a side and one after the change. Too few to tell small differences from chance.
- The business was small enough to fit in one file, which suits notes.
- The side by side measured remembering. It did not measure finding buyers, coordinating, recovering or earning.
- Codex has not been run: the attempt could not read or write files on the test computer, so it was thrown out.
- The people who build Cofork wrote the questions and the key.
- No level in [BENCHMARKS.md](../BENCHMARKS.md) has been run.
