# The eval suite

Runs [EVALS.md](../EVALS.md) against this checkout. `EVALS.md` says what counts; this folder only tries it.

    pnpm evals                 every eval, in about 45 seconds, free
    pnpm evals revoca          the ones whose name has that in it
    pnpm evals "native trust"  one category
    pnpm evals --json          the same, as data

- **pass**: everything the row asks was tried, and held.
- **fail**: something tried didn't hold. One is enough. A check that breaks is a fail.
- **unproven**: what was tried held, and part of the row wasn't tried. The part is named. It isn't a pass.

Many rows are about real agents, people, days and money. Nothing here can try those, so they say what it would
take and stay unproven until it happens. The levels in [BENCHMARKS.md](../BENCHMARKS.md) are run for real: no check
in this folder stands in for one.

`contract.ts` reads the rows from `EVALS.md` and refuses to run when a row has no check or a check has no row.
The businesses, people and money are made up, in memory: it never reads your store, sends anything, or runs a
paid agent.

`.github/workflows/constitution.yml` refuses a pull request that changes the six files or this folder together
with anything else. It runs from main, so a pull request can't change the rule it's held to.
