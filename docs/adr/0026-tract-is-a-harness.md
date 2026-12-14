# Tract is a harness for market work

Builds on 0023 (git for your market) and 0024 (dogfood first, agent first, the pipeline in the file).
Changes none of their rules.

Claude Code is a harness for coding: state (the repo), tools, permissions, a loop that runs until the
job is done, and a test suite that grades the work. Tract is the same thing for a market:

| Harness part | Coding | Tract |
|---|---|---|
| State | The repo | The `.tract` file (truth) and Postgres (people) |
| Tools | Read, Edit, Bash, MCP | Tract's MCP, Tract's own people readers, the web, read-only connectors |
| Permission boundary | Approve a tool call | The person's yes on anything that reaches a person (0001, 0010) |
| The loop | Agent turns until done | Each branch's pipeline, run on a schedule with no one asking |
| Tests | The test suite | Real people: replies, asks and payments, graded against the branch's prediction |
| Instant checks | Typecheck, lint | Proof against code, first-touch rules, community rules |
| Budget | Tokens, time | The day's budget for agent work, per run and across products |
| Workers | One agent, subagents | The built-in runner, the person's Claude Code session, any MCP agent |

Seen this way, most of Tract existed already but was scattered: six hard-coded run kinds, four separate
tickers, per-machine switches on cards, and nothing running at all unless the app was open or the
8:30 digest was installed. On 2026-12-14 neither was, so a branch made over MCP never found anyone.

Decided, 2026-12-14:

- **The loop lives in the file.** Each branch's page carries a `pipeline`: the stages Tract runs on it
  by itself, each with a cadence. Today: `find` (fill the branch's own card until `want` people are on
  it) and `draft` (a first touch for each person found with nothing written to them). New branches get
  `find` daily until 20 and `draft` daily. Agents change it with `set_pipeline`; `get_branches` shows
  each branch's pipeline and what's due. Main runs nothing by itself.
- **One pass runs every branch's due stages**, finding before drafting, within the day's budget and the
  same leases as every other job. A card owned by a pipeline is not also filled by its card job.
- **The loop runs without anyone asking.** `tract jobs` runs every job once; `tract jobs --on` installs
  an hourly LaunchAgent so pipelines and results move with the app closed. The digest still tells the
  person once a day.
- **Every stage stops short of a person.** A stage finds and drafts. Each first touch waits on its own
  yes, exactly as before. No MCP tool approves, and none was added.

What comes next in the loop, in this order, each a stage in the same field: follow up on a told person
with no answer after N days; build when enough people ask for one thing; judge at 7 to 14 days. Later,
the tickers that aren't pipelines (results, code reading) move onto the same pass, and what one product
learned becomes the next branch's starting point.

Why: the bottleneck was never features. It was that nothing ran unless Jacob started it, and the step
between "found" and "written to" was manual. A harness makes the default state "working", with the
person's attention spent only on yes or no.
