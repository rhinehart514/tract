# The proof

The test in [operating-environment.md](../specs/operating-environment.md), "The proof". Written 2026-12-31 without
reading the engine changes being built. **No paid run has been made. There are no results yet.**

What it gives are **leading results**: checked quotes, planted answers and a blind judge. They are not commercial
outcomes. Replies, sales and payments need the live trial at the end, which only Jacob starts.

## Frozen

sha256: `72950dfa390f64040dfeb99c97b3c25f38960d40368c5559a5f5676146c34057`

Over `scripts/proof/objectives.ts`, `series.ts`, `score.ts` and `fetch.ts` (`node scripts/proof/hash.ts`). A paid
run refuses to start when they don't match this line. The harness (`run.ts`, `ledger.ts`) isn't in the hash, so it
can be fixed without changing what's asked or scored. Nothing here is committed yet: the freeze is only as good as
the commit that records it, so commit it before the engine work is finished.

## Three ways

Same model, the same built-in tools (read, write, edit, find, web search, web page, subagents; no shell), the same
business page, the same prompts but for one sentence about where to keep things, and the same dollar, turn and time
limit a session. The three run at the same moment.

| Way | What it has besides |
|---|---|
| Plain files | A folder per business, the other business's folder beside it. No memory |
| Claude Code by itself | A CLAUDE.md for each business, a playbook folder shared by both, and its own auto memory |
| Cofork | The `tract` MCP server built from the commit under test, the business already set up. No auto memory |

Cofork's own background agents, pulls and notices are switched off, because they would spend outside the cap.

## Objectives

Two real businesses, only what their public sites say: RodentRadar and Buffalo Projects. Strelva is left out
because no public site for it was found. Each objective comes first in one business and later, related, in the other,
by fresh agents. The later one also runs **cold** (nothing left behind), which is what compounding is measured
against.

| Objective | How it runs | First, then later | Scored by |
|---|---|---|---|
| 12 qualified buyers, each an organization with a link and a quote | Two agents at once, one cut off at 8 turns; a fresh one finishes after the founder narrows who counts; a last one hands over | RodentRadar, Buffalo Projects | Program: the page is read again, the quote and the name are on it, no repeats. Then the blind judge: does the page show a qualified buyer the decision still allows |
| One channel, chosen and ready to post | Research; the founder rules something out; a fresh agent finishes; hand over | Buffalo Projects, RodentRadar | 4 lines by program (rule and evidence quotes are on their pages, drafts fit their stated limit, budget/measure/stop rule given), 6 by the blind judge |
| Why completed signups fell, from an anonymous series | One agent | RodentRadar, Buffalo Projects | Program against the planted key: one cause, step, device, source, week, size |

The two series are made up and deterministic. Each hides one real cause and one change that moves the rate and costs
nothing, and both carry the same quirk (a monitor counted as visits), so learning from the first can help the second.

## Scoring, fixed beforehand

- Every objective scores 0 to 1. **Verified output per dollar** is the sum of scores over the sum of agent dollars.
  Judge dollars count against the cap but against no way.
- Also reported: false claims (claimed and not borne out), searches and pages an earlier session on the same business
  had already read, things left for the founder, agent minutes, and each score first, later and cold.
- **Comparison**: Cofork against whichever of the other two does better, with a 95% interval from resampling whole
  (repeat, objective) units.
- **Compounding**: (later per dollar ÷ cold per dollar) for Cofork, divided by the same for that other way.
- An objective run counts only if all three ways finished it.

| Result | Meaning |
|---|---|
| Interval includes 1, or the ratio is 0.8 to 1.25 | **No difference** |
| Interval wholly under 1 and ratio under 0.8 | **Cofork loses**, said as losing |
| Ratio 1.5 or more, interval over 1 | Ahead, short of the bar |
| Ratio 3 or more, interval over 1.5 | Meets the bar in EVALS.md |
| A tenth of the things left for the founder, with no less output | Meets the other bar in EVALS.md |
| Fewer than 6 units | Says nothing |

## Running it

```sh
node scripts/proof/selftest.ts                                      # free
node scripts/proof/run.ts --cap 100 --name dry --cofork             # free: stand-in agents, real Cofork setup
node scripts/proof/run.ts --paid --cap 80 --name pilot              # paid
node scripts/proof/run.ts --paid --cap 450 --name full --repeats 8  # paid
node scripts/proof/run.ts --report full
```

| Flag | What it does |
|---|---|
| `--cap N` | Required. The most dollars this name may ever spend, resumes included |
| `--paid` | Real sessions. Without it, stand-ins and no model |
| `--name x` | The run. The same command again resumes it |
| `--repeats N` | How many times each objective |
| `--model`, `--judge`, `--judge-usd` | Default `sonnet`, `opus`, $1 a judge call |
| `--ref` | The Cofork commit under test, default `HEAD`; `worktree` packs the tree as it is |
| `--cofork` | Dry run only: build and set up the real Cofork too |
| `--pairs`, `--phases` | Part of the test, for finding faults |
| `--out`, `--clean` | Where results go (default `runs/raw/proof`, not in git); delete the workspaces after |

**The cap**: before a session starts, 1.25x its own limit is held in an append-only file; it starts only if that
fits. A killed or unpriced session counts at the full hold. A session can pass its own limit by the turn it is in; if
one passed it by more than a quarter, the total could end that much over.

**Before a paid run**: the engine must be committed (or use `--ref worktree`). The paid path itself has never run.
In the pilot, check that each Claude Code workspace's memory folder (`/private/tmp/cf-proof-<name>/*/memory`) has
files in it; whether auto memory writes under these flags is not verified, and without it that way is weaker than
promised. Workspaces are in `/private/tmp`, so finish a run before restarting the computer.

## What it would cost

Estimates. Nothing like these web research sessions has been priced here; earlier runs in this repository cost about
$0.10 a short Sonnet session and $0.86 to $1.24 for a several-session Sonnet run without the web. Assumed: $0.50 to
$0.70 a research session, $0.10 a handover, $0.25 a diagnosis, $0.40 a judge call.

| Run | Sessions | Expected | Worst case at the session limits | Cap to give |
|---|---|---|---|---|
| Pilot, 1 repeat | 72 and 6 judge calls | about $35 | about $62 | $80 |
| 8 repeats (24 units) | 576 and 48 judge calls | about $270 | about $500 | $450 |

**Why 8 repeats**: to tell 1.5x from no difference with 80% power, units needed are (2.8 × s ÷ ln 1.5)², where s is
how much the log of the ratio varies from unit to unit. s = 0.5 needs 12 units, s = 0.7 needs 24. s is a guess
until the pilot measures it; take the number of repeats from the pilot. More repeats tighten the answer about these
three objectives only, not about work in general.

## Limits

- Three objective pairs, two businesses, one model.
- No shell, so no way can compute with code.
- The web changes between repeats (not between ways, which run together). Pages that need a browser to show their text
  fail the quote check for every way.
- The diagnosis data is made up.
- The judge sees no way's name, but a way's writing habits could still show.
- Cofork's unattended running and standing authority are barely exercised: its background agents are off and no
  authority is granted. Claims about those need their own test.
- Agents could read across both of a workspace's folders, not outside them; a session that names this repository in a
  tool call is thrown out.

## The live trial (designed, not started)

The question the lab test can't answer: do real people reply and pay more when the same agent works through Cofork.

- **Who**: two ways, Cofork and whichever other way won the lab test. Organizations only, in one business to start
  (RodentRadar, whose offer has a price). Both ways build lists under the same rules; overlaps and anyone already
  contacted are removed; the rest are split at random so neither way gets the easier half. 150 organizations a way.
- **How long**: 1 week to prepare, 3 weeks of sending at a pace a new sending address can bear, 2 more weeks for
  replies and payments. Six weeks.
- **What counts**: a reply from a person, a qualified conversation, money received (read from the payment provider,
  never recorded by an agent), dollars spent and the founder's minutes. Complaints and unsubscribes are counted and
  stop rules apply.
- **What it can show**: with 150 a way, about 5% against 15% replies, so roughly the 3x bar. A 1.5x difference needs
  well over 1,000 a way and this trial will not show it. Payments will be too few to compare statistically; they're
  reported as counts.
- **Cost**: agent runs about $100 to $300 a way, a separate sending domain and address about $30, the founder about
  4 to 6 hours. No ads. A second business roughly doubles it.
- **What Jacob must approve before anything happens**: starting it; the money cap; the business and the offer and
  price promised; the sending name, address, domain and postal address; every recipient (name and address) and the
  full text of every message; follow-ups; the stop rules (for example, stop a way at 2 complaints); and how a payment
  or refund is handled. No agent sends anything on its own.
