# Benchmarks

Individual evals are insufficient. The entire environment runs through increasingly ambitious benchmarks, for
real. They measure Cofork itself, not how any one business built with it is doing.

| Level | Challenge |
|---|---|
| 1 | One agent completes one real commercial task. |
| 2 | Multiple agents complete a connected commercial objective. |
| 3 | A business runs continuously for 30 days. |
| 4 | Ten businesses run simultaneously with one operator. |
| 5 | One hundred businesses benefit from shared capabilities and transferable learning. |
| 6 | External developers extend the environment without our involvement. |
| 7 | The environment demonstrably produces better businesses than equivalent intelligence operating independently. |

## The three environments

The regression test. The primary evaluations are in [EVALS.md](EVALS.md).

The same ten businesses, run three ways:

1. Plain agents with notes.
2. Plain agents with equivalent tools and shared files.
3. Agents operating through Cofork.

Measured: actual buyers discovered, qualified opportunities, duplicated work, verified results, human
interventions, execution costs and recovery from failures.

**Cofork cannot win merely because we gave it better tools. Its architecture must create the advantage.** It is
held to the threshold in [EVALS.md](EVALS.md).

**Do not allow agents to substitute unit tests for these benchmarks.** Unit tests prove implementation correctness.
Product evals prove the product's reason to exist.
